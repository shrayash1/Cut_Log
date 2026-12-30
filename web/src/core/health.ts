/** Apple Health has no web access, so the day's totals travel on the clipboard to an iPhone shortcut, as in the first Cut Log. */
import { round1, sumEntries } from './nutrition'
import type { Entry } from './types'

export function healthPayload(date: string, entries: Entry[]) {
  const t = sumEntries(entries), kcal = Math.round(t.kcal)
  return { kcal, text: JSON.stringify({ date: `${date}T20:00:00`, kcal, protein: round1(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat), fiber: Math.round(t.fiber ?? 0) }) }
}
/** Typed into a new Claude chat, which can read Apple Health on the iPhone and write steps into this artifact. */
export const SYNC_REQUEST = 'Sync my Cut Log with Apple Health. Read my daily step count and my strength workouts for the last 7 days, and write them into my Cut Log artifact https://claude.ai/artifact/C1hYkSmQ4QEZqQkdzC1saE (one doc per day at days/YYYY-MM-DD). Merge only the steps field, and set training to gym on days with a strength workout. Never change meals, weight or anything else. Tell me the numbers when done.'
