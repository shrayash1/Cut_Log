/** Learns when someone usually eats from their own diary. Plain statistics on the device: no AI, nothing leaves the phone. */
import { addDays, isoDate, parseDate } from './dates'
import { type Entry, type Meal, MEALS } from './types'

export interface Sample { date: string; meal: Meal; min: number }
export interface Habit {
  /** local minutes since midnight */
  at: number
  /** typical distance from `at`, in minutes */
  spread: number
  /** days this rests on */
  days: number
  /** enough steady history to act on */
  ready: boolean
}
export interface MealHabit { weekday: Habit | null; weekend: Habit | null; moved: number | null }
export type Habits = Record<Meal, MealHabit>
export interface LearnOptions { today: string; window: number; since?: string }

export const isWeekend = (date: string) => [0, 6].includes(parseDate(date).getDay())
const MIN_DAYS = 7, HALF_LIFE = 10, STEADY = 75, SPLIT = 30, BATCH = 15 * 60e3
const daysBetween = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5)

/** First time each meal was logged on each day, leaving out entries that don't show when the person ate. */
export function samplesOf(entries: Entry[], { today, window, since }: LearnOptions): Sample[] {
  const from = [addDays(today, -window), since ?? ''].sort().at(-1)!
  const first = new Map<string, Entry>()
  for (const e of entries) {
    if (e.date < from || e.date > today || e.origin === 'import') continue
    // without its own local time, an entry counts only if it was logged on the day it belongs to
    if (e.at == null ? isoDate(new Date(e.loggedAt)) !== e.date : Math.abs(e.loggedAt - parseDate(e.date).getTime()) > 38 * 3600e3) continue
    if (e.at != null && !loggedSameDay(e)) continue
    const k = `${e.date}|${e.meal}`, old = first.get(k)
    if (!old || e.loggedAt < old.loggedAt) first.set(k, e)
  }
  const list = [...first.values()]
  return list
    // a day typed in at one sitting: only the last meal was plausibly eaten then
    .filter(e => !list.some(x => x.date === e.date && MEALS.indexOf(x.meal) !== MEALS.indexOf(e.meal) && x.loggedAt >= e.loggedAt && x.loggedAt - e.loggedAt < BATCH && x !== e))
    .map(e => ({ date: e.date, meal: e.meal, min: e.at ?? minutes(new Date(e.loggedAt)) }))
}
export const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes()
/** True when the logging moment, in whatever zone it happened, was on the entry's own day. */
function loggedSameDay(e: Entry) {
  // local midnight of that day, in the zone the phone was in, is loggedAt minus `at`; it must be midnight of e.date in some real zone
  const utcMidnight = Date.UTC(...(e.date.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))) as [number, number, number]))
  const offset = (utcMidnight - (e.loggedAt - e.at! * 60e3)) / 3600e3
  return offset >= -12.1 && offset <= 14.1
}
function weightedMedian(xs: { v: number; w: number }[]) {
  const s = [...xs].sort((a, b) => a.v - b.v), half = s.reduce((n, x) => n + x.w, 0) / 2
  let sum = 0
  for (const x of s) { sum += x.w; if (sum >= half) return x.v }
  return s.at(-1)!.v
}
function learn(samples: Sample[], all: Sample[], today: string): Habit | null {
  if (!samples.length) return null
  // recent days count more, so a new routine takes over gradually
  const w = (s: Sample) => 0.5 ** (daysBetween(s.date, today) / HALF_LIFE)
  const at = weightedMedian(samples.map(s => ({ v: s.min, w: w(s) })))
  const spread = weightedMedian(samples.map(s => ({ v: Math.abs(s.min - at), w: w(s) })))
  const oldest = all.map(s => s.date).sort()[0]!
  return { at, spread, days: samples.length, ready: all.length >= MIN_DAYS && daysBetween(oldest, today) >= MIN_DAYS && spread <= STEADY }
}
const median = (xs: number[]) => weightedMedian(xs.map(v => ({ v, w: 1 })))

export function habitsOf(entries: Entry[], opt: LearnOptions): Habits {
  const samples = samplesOf(entries, opt)
  return Object.fromEntries(MEALS.map(meal => {
    const all = samples.filter(s => s.meal === meal), off = all.filter(s => isWeekend(s.date)), on = all.filter(s => !isWeekend(s.date))
    const a = learn(on, all, opt.today), b = learn(off, all, opt.today), both = learn(all, all, opt.today)
    const apart = off.length >= 3 && on.length >= 5 && Math.abs(a!.at - b!.at) >= SPLIT
    const late = all.filter(s => s.date >= addDays(opt.today, -7)).map(s => s.min), early = all.filter(s => s.date < addDays(opt.today, -7)).map(s => s.min)
    const shift = !apart && late.length >= 4 && early.length >= 5 ? median(late) - median(early) : 0
    return [meal, { weekday: apart ? a : both, weekend: apart ? b : both, moved: Math.abs(shift) >= SPLIT ? shift : null }]
  })) as Habits
}
/** The meal logged at the most regular time, or null when nothing is steady yet. */
export function steadiest(h: Habits): Meal | null {
  const ready = MEALS.filter(m => h[m].weekday?.ready).sort((a, b) => h[a].weekday!.spread - h[b].weekday!.spread)
  return ready[0] ?? null
}
