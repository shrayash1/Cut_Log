/** Quick log: foods the person pinned, plus whatever the last month shows they eat often. */
import { addDays } from './dates'
import type { Entry, Item, SavedMeal } from './types'

export interface QuickFood { key: string; name: string; items: Item[]; photo?: string; uses: number; pinned?: string; usual?: boolean }
export const quickKey = (name: string) => name.replace(/^\s*(breakfast|lunch|dinner|snack)\s*(\(leftovers\))?\s*[:\-–]\s*/i, '').trim().toLowerCase()
const OFTEN = 3, DAYS = 30

export function quickFoods(entries: Entry[], saved: (SavedMeal & { id: string })[], hidden: string[], today: string): QuickFood[] {
  const since = addDays(today, -DAYS), seen = new Map<string, { days: Set<string>; last: Entry }>()
  for (const e of entries) {
    if (e.date < since || e.date > today) continue
    const k = quickKey(e.name), s = seen.get(k)
    if (!s) seen.set(k, { days: new Set([e.date]), last: e }); else { s.days.add(e.date); if (e.loggedAt >= s.last.loggedAt) s.last = e }
  }
  const list: QuickFood[] = saved.filter(m => m.quick).map(m => ({ key: quickKey(m.name), name: m.name, items: m.items, photo: m.photo, uses: seen.get(quickKey(m.name))?.days.size ?? 0, pinned: m.id, usual: m.usual }))
  const have = new Set([...list.map(q => q.key), ...hidden])
  for (const [key, { days, last }] of seen) if (days.size >= OFTEN && !have.has(key)) list.push({ key, name: last.name, items: last.items, photo: last.photo, uses: days.size })
  return list.sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
}
