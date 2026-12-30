import type { Entry, Item, Nutrients } from './types'

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
const OPTIONAL = ['fiber', 'sugar', 'sodium'] as const
export const round1 = (n: number) => Math.round(n * 10) / 10

export function scale(n: Nutrients, factor: number): Nutrients {
  const out: Nutrients = { kcal: n.kcal * factor, protein: n.protein * factor, carbs: n.carbs * factor, fat: n.fat * factor }
  for (const k of OPTIONAL) if (n[k] != null) out[k] = n[k]! * factor
  if (n.micros) out.micros = Object.fromEntries(Object.entries(n.micros).map(([k, v]) => [k, v * factor]))
  return out
}
/** null when nothing is known about the item: the UI must ask, not guess. */
export function itemNutrients(i: Item): Nutrients | null {
  if (i.food && i.grams != null) return scale(i.food.per100, i.grams / 100)
  return i.manual ?? null
}
export interface Total extends Nutrients {
  /** optional nutrients that at least one item had no value for: the total is a minimum */
  partial: Set<string>
  /** items with no nutrition at all */
  unknown: number
}
export function sumItems(items: Item[]): Total {
  const t: Total = { ...ZERO, partial: new Set(), unknown: 0 }
  for (const it of items) {
    const n = itemNutrients(it)
    if (!n) { t.unknown++; continue }
    t.kcal += n.kcal; t.protein += n.protein; t.carbs += n.carbs; t.fat += n.fat
    for (const k of OPTIONAL) { if (n[k] == null) t.partial.add(k); else t[k] = (t[k] ?? 0) + n[k]! }
    for (const [k, v] of Object.entries(n.micros ?? {})) { t.micros ??= {}; t.micros[k] = (t.micros[k] ?? 0) + v }
  }
  // a micronutrient is complete only if every item reported it
  for (const k of Object.keys(t.micros ?? {})) if (items.some(i => itemNutrients(i)?.micros?.[k] == null)) t.partial.add(k)
  return t
}
export const sumEntries = (es: Entry[]) => sumItems(es.flatMap(e => e.items))
/** True when every item's numbers come from USDA or Open Food Facts. */
export const isDatabaseBacked = (items: Item[]) => items.length > 0 && items.every(i => i.food && i.food.source !== 'custom')
