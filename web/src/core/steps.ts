import { isoDate, parseDate } from './dates'
import type { DayInfo } from './types'
export const MAX_STEPS = 200000
/** Reads what the Cut Log iPhone shortcut copies, like "steps:2026-12-08=6071". */
export function parseSteps(text: string): DayInfo[] {
  return [...text.matchAll(/(\d{4}-\d{2}-\d{2})\s*=\s*([\d.,]+)/g)].flatMap(([, date, n]) => {
    const steps = Math.round(Number(n!.replace(/,/g, '')))
    return isoDate(parseDate(date!)) === date && steps >= 0 && steps <= MAX_STEPS ? [{ date: date!, steps }] : []
  })
}
