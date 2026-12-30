import { addDays, lastDays } from './dates'
import { sumEntries } from './nutrition'
import type { Entry, Targets, Weight } from './types'

export interface WeekReport {
  days: { date: string; kcal: number; protein: number; logged: boolean }[]
  loggedDays: number
  avgKcal: number | null
  avgProtein: number | null
  /** previous week's average, for comparison */
  prevKcal: number | null
  proteinDays: number
  weightChange: number | null
}
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)

/**
 * Averages count only days with something logged, so skipped days don't look like fasting.
 * `end` is today, which isn't over yet: it joins the averages only when there is nothing else.
 */
export function weekReport(entries: Entry[], weights: Weight[], targets: Targets, end: string): WeekReport {
  const byDay = new Map<string, Entry[]>()
  for (const e of entries) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
  const row = (date: string) => {
    const es = byDay.get(date) ?? [], t = sumEntries(es)
    return { date, kcal: t.kcal, protein: t.protein, logged: es.length > 0 }
  }
  const days = lastDays(end, 7).map(row), any = days.filter(d => d.logged), past = any.filter(d => d.date < end), logged = past.length ? past : any
  const prev = lastDays(addDays(end, -7), 7).map(row).filter(d => d.logged)
  const ws = weights.filter(w => w.date > addDays(end, -7) && w.date <= end).sort((a, b) => a.date.localeCompare(b.date))
  return {
    days, loggedDays: logged.length,
    avgKcal: avg(logged.map(d => d.kcal)), avgProtein: avg(logged.map(d => d.protein)), prevKcal: avg(prev.map(d => d.kcal)),
    proteinDays: logged.filter(d => d.protein >= targets.protein).length,
    weightChange: ws.length > 1 ? ws.at(-1)!.kg - ws[0]!.kg : null,
  }
}
/** Average of the week up to each weigh-in, weighted towards the newest, which hides day-to-day water swings without lagging behind. */
export function weightTrend(weights: Weight[]) {
  const s = [...weights].sort((a, b) => a.date.localeCompare(b.date))
  return s.map(w => {
    const near = s.filter(x => x.date <= w.date && x.date > addDays(w.date, -7)).map((x, i) => ({ kg: x.kg, k: i + 1 }))
    return { ...w, trend: near.reduce((t, x) => t + x.kg * x.k, 0) / near.reduce((t, x) => t + x.k, 0) }
  })
}
export function streak(dates: Set<string>, today: string) {
  let d = dates.has(today) ? today : addDays(today, -1), n = 0
  while (dates.has(d)) { n++; d = addDays(d, -1) }
  return n
}
