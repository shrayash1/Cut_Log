/** Keeps the phone's reminders in step with the diary. Everything is worked out on this device; nothing is sent anywhere. */
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addDays, isoDate } from '../core/dates'
import { habitsOf, minutes, samplesOf } from '../core/habits'
import { advance, defaultPrefs, noState, plan, type Reminder, type ReminderState, settle } from '../core/reminders'
import { dayScore } from '../core/score'
import { emptyProfile } from '../core/goals'
import { MEALS, type Meal, type ReminderKind, type ReminderPrefs } from '../core/types'
import { between, getMeta, one, onLocalChange, put, remove, setMeta, uid } from '../data/db'
import { platform, type ReminderAction } from '../platform'
import { waterDay } from '../core/water'
import { toast } from '../ui/kit'

const KEEP = 90
/** Settings saved by an older version get any switch added since. */
export const withDefaults = (p?: ReminderPrefs): ReminderPrefs => { const d = defaultPrefs(); return p ? { ...d, ...p, meals: { ...d.meals, ...p.meals } } : d }
export const anyOn = (p: ReminderPrefs) => MEALS.some(m => p.meals[m].on) || p.morning.on || p.evening.on || p.water.on || p.weekly.on

async function gather(now: Date) {
  const today = isoDate(now), prefs = withDefaults(await one('notify', 'me')), from = addDays(today, -Math.max(prefs.window, 7))
  const [entries, water, goal, fix, events, profile, state] = await Promise.all([between('entry', from, today), between('water', addDays(today, -3), today), one('watergoal', 'me'), one('habits', 'me'), between('nudge', addDays(today, -60), today), one('profile', 'me'), getMeta<ReminderState>('reminders')])
  const score = dayScore(entries.filter(e => e.date === today), (profile ?? emptyProfile()).targets, { ml: waterDay(water, today).ml, goal: goal?.ml })
  return { now, prefs, entries, water, goal: goal?.ml ?? null, glass: goal?.sizes[0]?.ml ?? 250, fixes: fix?.set ?? {}, since: fix?.since, events, state: state ?? noState(), score: score && { date: today, total: score.total, tip: score.tip } }
}
const planOf = (x: Awaited<ReturnType<typeof gather>>, s: ReminderState) => plan({ ...x, snoozed: s.snoozed, fired: s.shown.map(r => `${r.date}|${r.kind}`) })

let busy = false, again = false
/** Works out the coming days and hands them to the phone. Safe to call as often as you like. */
export async function refresh(): Promise<void> {
  const n = platform.notifications; if (!n) return
  if (busy) { again = true; return }
  busy = true
  try {
    if (!(await one('notify', 'me'))) { await n.plan([]); return } // also after signing out
    const granted = (await n.permission()) === 'granted', x = await gather(new Date()), s = advance(x.state, x.now, granted && n.delivers)
    for (const e of settle(s.shown, x.entries, x.water, x.events, x.now)) { await put('nudge', `${e.date}|${e.kind}|${e.at}`, e); x.events.push({ ...e, id: '' }) }
    for (const e of await between('nudge', '', addDays(isoDate(x.now), -KEEP))) await remove('nudge', e.id)
    const list = granted ? planOf(x, s) : []
    await n.plan(list)
    await setMeta('reminders', { ...s, pending: list.map(({ date, kind, at }) => ({ date, kind, at })) } satisfies ReminderState)
    const eaten = s.shown.filter(r => x.entries.some(e => e.date === r.date && e.meal === r.kind)).map(r => `${r.date}|${r.kind}`)
    if (eaten.length) await n.clear(eaten)
  } catch (e) { console.warn('reminders not planned', e) } finally { busy = false; if (again) { again = false; void refresh() } }
}
async function shown(key: string) {
  const [date, kind] = key.split('|') as [string, ReminderKind], s = (await getMeta<ReminderState>('reminders')) ?? noState()
  if (!s.shown.some(r => r.date === date && r.kind === kind && kind !== 'water')) await setMeta('reminders', { ...s, shown: [...s.shown, { date, kind, at: Date.now() }] })
}
export async function act(key: string, action: ReminderAction) {
  const [date, kind] = key.split('|') as [string, ReminderKind], x = await gather(new Date()), s = advance(x.state, x.now, true), at = s.shown.filter(r => r.date === date && r.kind === kind).at(-1)?.at ?? x.now.getTime()
  const outcome = action === 'snooze' ? 'snoozed' : action === 'skip' ? 'dismissed' : 'opened', later = x.now.getTime() + x.prefs.snooze * 60e3
  // remembered as shown even if this is the first the app hears of it, so it can't come twice
  await setMeta('reminders', { ...s, shown: s.shown.some(r => r.date === date && r.kind === kind) ? s.shown : [...s.shown, { date, kind, at }], ...(action === 'snooze' && { snoozed: [...s.snoozed.filter(r => r.kind !== kind), { date, kind, at: later }] }) } satisfies ReminderState)
  await put('nudge', `${date}|${kind}|${at}`, { date, kind, at, outcome })
  if (action === 'snooze') toast(`You'll be reminded at ${clock(minutes(new Date(later)))}`)
  else if (kind === 'water' && action === 'log') { const today = isoDate(x.now), id = uid(); await put('water', id, { date: today, ml: x.glass, at: minutes(x.now), loggedAt: x.now.getTime() }); location.hash = 'today'; toast(`${x.glass} ml of water added`, () => { void remove('water', id) }) }
  else if (action !== 'skip') location.hash = kind === 'weekly' ? 'progress' : action === 'log' ? 'scan' : 'today'
}
export function startReminders() {
  const n = platform.notifications; if (!n) return
  n.listen((k, a) => { void act(k, a).then(refresh) }, k => { void shown(k).then(refresh) })
  let t = 0; const soon = (ms: number) => { clearTimeout(t); t = window.setTimeout(() => { void refresh() }, ms) }
  onLocalChange(() => soon(800)); platform.onResume(() => soon(300)); soon(2500) // after the diary is on screen
}

export const clock = (min: number) => new Date(2000, 0, 1, 0, min).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
export const usePrefs = () => useLiveQuery(async () => withDefaults(await one('notify', 'me')), [])
export const savePrefs = (p: ReminderPrefs) => put('notify', 'me', p)
/** What is coming up, whether or not notifications are allowed yet. */
export const useComing = (): Reminder[] | undefined => useLiveQuery(async () => { const x = await gather(new Date()); return planOf(x, advance(x.state, x.now, false)) }, [])
export const useHabits = () => useLiveQuery(async () => {
  const x = await gather(new Date()), opt = { today: isoDate(x.now), window: x.prefs.window, since: x.since }
  return { habits: habitsOf(x.entries, opt), samples: samplesOf(x.entries, opt), prefs: x.prefs, fixes: x.fixes, events: x.events, since: x.since }
}, [])
export function usePermission() {
  const n = platform.notifications, [state, set] = useState<'granted' | 'denied' | 'ask' | 'none' | null>(n ? null : 'none')
  const read = () => { void n?.permission().then(set) }
  useEffect(() => { read(); document.addEventListener('visibilitychange', read); return () => document.removeEventListener('visibilitychange', read) }, [])
  return { state, async ask() { if (!n) return; await n.ask(); read(); await refresh() } }
}
/** Corrects one meal's usual time; undefined goes back to what the diary shows. */
export async function fixHabit(meal: Meal, t?: { weekday: number; weekend: number }) {
  const h = (await one('habits', 'me')) ?? { set: {} }, set = { ...h.set }; if (t) set[meal] = t; else delete set[meal]
  await put('habits', 'me', { ...h, set })
}
export const forgetHabits = () => put('habits', 'me', { since: isoDate(), set: {} })
