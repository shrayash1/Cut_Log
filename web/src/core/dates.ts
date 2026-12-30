import type { Meal } from './types'
const pad = (n: number) => String(n).padStart(2, '0')
/** Local calendar date, not UTC. */
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y!, m! - 1, d!) }
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d) }
export const lastDays = (end: string, n: number) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1))
export function dayLabel(s: string, today = isoDate()) {
  if (s === today) return 'Today'
  if (s === addDays(today, -1)) return 'Yesterday'
  return parseDate(s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}
export function mealForHour(h = new Date().getHours()): Meal {
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 22 && h >= 18 ? 'dinner' : 'snack'
}
