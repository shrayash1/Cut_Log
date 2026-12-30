/** Weeks for the calendar on Progress. Columns run Monday to Sunday, like the week strip on Today. */
import { addDays, parseDate } from './dates'

export function weeksUpTo(end: string, n: number): (string | null)[][] {
  const start = addDays(end, -((parseDate(end).getDay() + 6) % 7) - (n - 1) * 7)
  return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, d) => { const x = addDays(start, w * 7 + d); return x > end ? null : x }))
}
/** Where to write each month's name. A first month with only a week or so on screen gives way to the next one. */
export function months(weeks: (string | null)[][]) {
  const out: { week: number; date: string }[] = []
  weeks.forEach((w, week) => { const date = w[0]!; if (!out.length || out.at(-1)!.date.slice(0, 7) !== date.slice(0, 7)) out.push({ week, date }) })
  return out.filter((m, i) => !out[i + 1] || out[i + 1]!.week - m.week >= 2)
}
/** 0 is a day with nothing logged; 1 to 4 follow the words used for the daily score. */
export const level = (score: number | null) => (score == null ? 0 : score >= 85 ? 4 : score >= 70 ? 3 : score >= 40 ? 2 : 1)
