/** Decides which reminders to schedule. Pure: the same diary, settings and clock always give the same plan. */
import { addDays, isoDate, parseDate } from './dates'
import { habitsOf, type Habits, isWeekend, minutes } from './habits'
import { type Entry, type HabitFix, type Meal, MEALS, type ReminderEvent, type ReminderKind, type ReminderPrefs, type Water } from './types'

const H = 60, MIN = 60e3
export const defaultPrefs = (): ReminderPrefs => ({
  meals: {
    breakfast: { on: false, weekday: 8.5 * H, weekend: 9.5 * H, days: 'all' }, lunch: { on: false, weekday: 13 * H, weekend: 13 * H, days: 'all' },
    snack: { on: false, weekday: 16.5 * H, weekend: 16.5 * H, days: 'all' }, dinner: { on: false, weekday: 19.5 * H, weekend: 19.5 * H, days: 'all' },
  },
  morning: { on: false, at: 7.5 * H }, evening: { on: false, at: 20.75 * H }, water: { on: false, every: 2 * H }, weekly: { on: false, day: 0, at: 18 * H }, circle: false,
  quiet: { from: 22 * H, to: 7 * H }, snooze: 30, perDay: 8, learn: true, window: 28,
})
export interface Slot { date: string; kind: ReminderKind; at: number }
export interface Reminder extends Slot { key: string; title: string; body: string }
export interface PlanInput {
  now: Date; prefs: ReminderPrefs; entries: Entry[]; water: Water[]; goal: number | null
  fixes: HabitFix['set']; since?: string; events: ReminderEvent[]
  /** `date|kind` of meal reminders already shown */
  fired: string[]
  snoozed: Slot[]
  /** today's score, for the evening note */
  score?: { date: string; total: number; tip: string | null } | null
}
/** A little after the usual time, so it asks about a meal instead of interrupting it. */
const GRACE = 15, SPACING = 30, AHEAD = 7, WATER_AHEAD = 2, WAIT = 120
const to5 = (m: number) => Math.round(m / 5) * 5
const clock = (date: string, min: number) => { const d = parseDate(date); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, min).getTime() }
export const inQuiet = (m: number, q: ReminderPrefs['quiet']) => (q.from === q.to ? false : q.from < q.to ? m >= q.from && m < q.to : m >= q.from || m < q.to)

const bad = (e: ReminderEvent) => e.outcome === 'ignored' || e.outcome === 'dismissed'
/** Days between reminders: grows while they are ignored, and returns to daily after one that helped. */
export function gapDays(events: ReminderEvent[], kind: ReminderKind) {
  const mine = events.filter(e => e.kind === kind).sort((a, b) => b.at - a.at); let n = 0
  while (mine[n] && bad(mine[n]!)) n++
  return n < 3 ? 1 : n < 6 ? 2 : n < 9 ? 3 : 7
}
/** When this meal's reminder fires, before quiet hours and pace are applied. `usual` is true once it rests on real history. */
export function mealTime(meal: Meal, weekend: boolean, p: ReminderPrefs, h: Habits, fixes: HabitFix['set'], events: ReminderEvent[] = [], now = Date.now()) {
  const side = weekend ? 'weekend' as const : 'weekday' as const, chosen = p.meals[meal][side], fix = fixes[meal]?.[side], habit = h[meal][side]
  // three snoozes in a week mean the time is too early
  const later = events.filter(e => e.kind === meal && e.outcome === 'snoozed' && now - e.at < 7 * 864e5).length >= 3 ? p.snooze : 0
  if (fix != null) return { at: fix + GRACE + later, usual: true }
  if (!p.learn || !habit?.ready) return { at: chosen + later, usual: false }
  // from a gentle nudge at one week of history to fully learned at two
  const days = Math.max(h[meal].weekday?.days ?? 0, habit.days), trust = Math.min(1, Math.max(0, (days - 5) / 9))
  return { at: to5(chosen + (habit.at + GRACE - chosen) * trust) + later, usual: trust === 1 }
}
const MEAL_TEXT: Record<Meal, { usual: string; ask: [string, string][] }> = {
  breakfast: { usual: "It's around your usual breakfast time.", ask: [['Good morning', 'Have you logged breakfast yet?'], ['Breakfast', 'A quick photo is enough.']] },
  lunch: { usual: "It's around your usual lunch time.", ask: [['Lunch time', 'Remember to log your meal.'], ['Having lunch?', 'Snap it before the first bite.']] },
  snack: { usual: "It's around your usual snack time.", ask: [['Afternoon', 'Did you have a snack?'], ['Snack time', 'Small things count too. Log it in a tap.']] },
  dinner: { usual: "It's around your usual dinner time.", ask: [['Dinner time', 'Take a quick photo to log what you ate.'], ['Good evening', "What's on your plate tonight?"]] },
}
const MORNING = ["A new day and a clean plate. What's for breakfast?", 'A glass of water first, then breakfast.', 'Yesterday is done. Today starts at zero points and a full plate.', 'Small steady days add up. Have a good one.', 'Start with some protein and the rest gets easier.', 'You showed up. That is most of it.']
const EVENING = ['See how today added up.', 'A minute to log anything you missed, then rest.', 'Today is nearly done. Take a look at your plate.']
export function plan(i: PlanInput): Reminder[] {
  const { now, prefs: p, events } = i, today = isoDate(now), t = now.getTime(), h = habitsOf(i.entries, { today, window: p.window, since: i.since }), out: Reminder[] = []
  const eaten = new Set(i.entries.map(e => `${e.date}|${e.meal}`)), shown = new Set(i.fired), snooze = new Map(i.snoozed.map(s => [`${s.date}|${s.kind}`, s.at]))
  const nth = (d: string) => Math.round(parseDate(d).getTime() / 864e5)
  const last = (k: ReminderKind) => events.filter(e => e.kind === k).map(e => e.date).sort().at(-1)
  const quiet = (ms: number) => inQuiet(minutes(new Date(ms)), p.quiet)
  const add = (kind: ReminderKind, date: string, at: number, title: string, body: string, key = `${date}|${kind}`) => { if (at > t) out.push({ key, kind, date, at, title, body }) }

  for (const meal of MEALS) {
    const m = p.meals[meal]; if (!m.on) continue
    let next = last(meal) ? addDays(last(meal)!, gapDays(events, meal)) : today; const gap = gapDays(events, meal)
    for (let n = 0; n < AHEAD; n++) {
      const date = addDays(today, n), key = `${date}|${meal}`, weekend = isWeekend(date), text = MEAL_TEXT[meal]
      if (eaten.has(key)) continue
      const { at, usual } = mealTime(meal, weekend, p, h, i.fixes, events, t), [title, body] = text.ask[nth(date) % text.ask.length]!
      const words: [string, string] = usual ? [title, `${text.usual} Remember to log your meal.`] : [title, body]
      // someone who asked for "later" gets exactly that, even in quiet hours
      if (snooze.has(key)) { add(meal, date, snooze.get(key)!, ...words); continue }
      if (shown.has(key) || date < next || (m.days === 'weekdays' && weekend) || (m.days === 'weekends' && !weekend)) continue
      const ms = clock(date, at)
      if (quiet(ms)) continue
      add(meal, date, ms, ...words); if (ms > t) next = addDays(date, gap)
    }
  }
  for (const kind of ['morning', 'evening'] as const) if (p[kind].on) for (let n = 0; n < AHEAD; n++) {
    const date = addDays(today, n), ms = clock(date, p[kind].at), lines = kind === 'morning' ? MORNING : EVENING, score = kind === 'evening' && i.score?.date === date ? i.score : null
    // the time was chosen by hand, so an early start is not held back by quiet hours
    if (!shown.has(`${date}|${kind}`)) add(kind, date, ms, kind === 'morning' ? 'Good morning' : 'Good evening', score ? `You're at ${score.total} points today. ${score.tip ?? 'Nicely done.'}` : lines[nth(date) % lines.length]!)
  }
  if (p.weekly.on) for (let n = 0; n < AHEAD; n++) {
    const date = addDays(today, n)
    if (parseDate(date).getDay() === p.weekly.day && !shown.has(`${date}|weekly`)) add('weekly', date, clock(date, p.weekly.at), 'Your week is ready', 'See how your calories, protein and weight went.')
  }
  if (p.water.on) waterTimes(i, today, t, gapDays(events, 'water')).forEach(w => { if (!quiet(w.at)) add('water', w.date, w.at, w.title, w.body, `${w.date}|water|${minutes(new Date(w.at))}`) })
  return thin(out, p.perDay)
}
function waterTimes(i: PlanInput, today: string, t: number, slow: number) {
  const { prefs: p, goal } = i, every = Math.max(60, p.water.every) * Math.min(slow, 3) * MIN, out: { date: string; at: number; title: string; body: string }[] = []
  for (let n = 0; n < WATER_AHEAD; n++) {
    const date = addDays(today, n), drinks = i.water.filter(w => w.date === date), ml = drinks.reduce((s, w) => s + w.ml, 0)
    if (goal && ml >= goal) continue
    const wake = p.quiet.from === p.quiet.to ? 8 * H : p.quiet.to, sleep = p.quiet.from === p.quiet.to ? 22 * H : p.quiet.from
    const start = clock(date, wake), end = clock(sleep > wake ? date : addDays(date, 1), sleep) - H * MIN
    const lastDrink = Math.max(0, ...drinks.map(w => w.loggedAt), ...i.events.filter(e => e.kind === 'water' && e.date === date).map(e => e.at))
    for (let at = Math.max(start + 2 * H * MIN, lastDrink + every); at <= end; at += every) {
      if (at <= t) continue
      // ahead of an even pace towards the goal: nothing to say yet
      if (goal && ml > 0 && ml / goal >= (at - start) / (end - start)) continue
      const known = n === 0 && ml > 0
      out.push({ date, at: Math.round(at / (5 * MIN)) * 5 * MIN, title: 'Time for some water', body: known ? `You've logged ${ml.toLocaleString()} ml today.` : 'Log a glass in one tap.' })
    }
  }
  return out
}
/** Meals win over water: at most one reminder per half hour, and a daily maximum. */
function thin(all: Reminder[], perDay: number) {
  const rank = (r: Reminder) => (r.kind === 'water' ? 2 : ['weekly', 'morning', 'evening'].includes(r.kind) ? 1 : 0), kept: Reminder[] = []
  for (const r of [...all].sort((a, b) => rank(a) - rank(b) || a.at - b.at))
    if (kept.every(k => Math.abs(k.at - r.at) >= SPACING * MIN) && kept.filter(k => k.date === r.date).length < perDay) kept.push(r)
  return kept.sort((a, b) => a.at - b.at)
}
/** What became of reminders that already fired. A log soon afterwards means it helped. */
export function settle(past: Slot[], entries: Entry[], water: Water[], events: ReminderEvent[], now: Date): ReminderEvent[] {
  const done = new Set(events.map(e => `${e.date}|${e.kind}|${e.kind === 'water' ? e.at : ''}`))
  return past.flatMap((s): ReminderEvent[] => {
    if (s.at > now.getTime() || ['weekly', 'morning', 'evening'].includes(s.kind) || done.has(`${s.date}|${s.kind}|${s.kind === 'water' ? s.at : ''}`)) return []
    const hit = (ms: number) => ms >= s.at && ms <= s.at + WAIT * MIN
    if (s.kind === 'water' ? water.some(w => hit(w.loggedAt)) : entries.some(e => e.date === s.date && e.meal === s.kind && hit(e.loggedAt))) return [{ ...s, outcome: 'logged' }]
    return now.getTime() > s.at + WAIT * MIN ? [{ ...s, outcome: 'ignored' }] : []
  })
}
/** What is planned, what has appeared on screen, and what was asked for again later. Kept on this device only. */
export interface ReminderState { pending: Slot[]; shown: Slot[]; snoozed: Slot[] }
export const noState = (): ReminderState => ({ pending: [], shown: [], snoozed: [] })
/** Moves the clock on. `delivers` is true where the phone shows reminders by itself; a closed browser shows nothing, so nothing counts as ignored there. */
export function advance(s: ReminderState, now: Date, delivers: boolean): ReminderState {
  const t = now.getTime(), from = addDays(isoDate(now), -3)
  return {
    pending: s.pending.filter(x => x.at > t),
    shown: [...s.shown, ...(delivers ? s.pending.filter(x => x.at <= t) : [])].filter(x => x.date >= from),
    snoozed: s.snoozed.filter(x => x.date >= isoDate(now)),
  }
}
/** Android needs a whole number per notification; the same reminder always gets the same one. */
export function reminderId(key: string) { let h = 2166136261; for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619); return (h >>> 1) || 1 }
