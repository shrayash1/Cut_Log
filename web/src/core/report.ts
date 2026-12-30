import { addDays, lastDays } from './dates'
import { sumEntries } from './nutrition'
import { type DayInfo, type Entry, type Meal, MEALS, type Targets, type Weight } from './types'

export interface WeekReport {
  days: { date: string; kcal: number; protein: number; logged: boolean }[]
  loggedDays: number
  avgKcal: number | null
  avgProtein: number | null
  /** previous week's average, for comparison */
  prevKcal: number | null
  proteinDays: number
  weightChange: number | null
  /** where an average day's calories come from, biggest first; meals never logged are left out */
  meals: { meal: Meal; kcal: number; part: number }[]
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
  const counted = new Set(logged.map(d => d.date)), sum = Object.fromEntries(MEALS.map(m => [m, 0])) as Record<Meal, number>
  for (const e of entries) if (counted.has(e.date)) sum[e.meal] += sumEntries([e]).kcal
  const total = MEALS.reduce((n, m) => n + sum[m], 0)
  return {
    days, loggedDays: logged.length,
    avgKcal: avg(logged.map(d => d.kcal)), avgProtein: avg(logged.map(d => d.protein)), prevKcal: avg(prev.map(d => d.kcal)),
    proteinDays: logged.filter(d => d.protein >= targets.protein).length,
    weightChange: ws.length > 1 ? ws.at(-1)!.kg - ws[0]!.kg : null,
    meals: MEALS.filter(m => sum[m] > 0).map(meal => ({ meal, kcal: sum[meal] / counted.size, part: sum[meal] / total })).sort((a, b) => b.kcal - a.kcal),
  }
}
export interface HistoryDay { date: string; logged: boolean; kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null; kg: number | null; steps: number | null; training: 'gym' | 'rest' | null; proteinHit: boolean }
const COLUMNS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'kg', 'steps'] as const
/** The last `n` days, newest first. Unknown values stay null, so they never read as zero or pull an average down. */
export function history(entries: Entry[], weights: Weight[], days: DayInfo[], targets: Targets, end: string, n: number) {
  const byDay = new Map<string, Entry[]>(), kg = new Map(weights.map(w => [w.date, w.kg])), info = new Map(days.map(d => [d.date, d]))
  for (const e of entries) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
  const rows = lastDays(end, n).reverse().map((date): HistoryDay => {
    const es = byDay.get(date), t = es && sumEntries(es), d = info.get(date)
    return { date, logged: !!t, kcal: t?.kcal ?? null, protein: t?.protein ?? null, carbs: t?.carbs ?? null, fat: t?.fat ?? null, fiber: t?.fiber ?? null, kg: kg.get(date) ?? null, steps: d?.steps ?? null, training: d?.training ?? null, proteinHit: !!t && t.protein >= targets.protein }
  })
  const average = Object.fromEntries(COLUMNS.map(k => { const known = rows.filter(r => r[k] != null), over = known.filter(r => r.date < end); return [k, avg((over.length ? over : known).map(r => r[k]!))] })) as Record<(typeof COLUMNS)[number], number | null>
  return { days: rows, average, logged: rows.filter(r => r.logged).length, proteinDays: rows.filter(r => r.proteinHit).length, gymDays: rows.filter(r => r.training === 'gym').length }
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
