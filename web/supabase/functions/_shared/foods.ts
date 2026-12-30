/** USDA FoodData Central and Open Food Facts, turned into one Food shape. Values are per 100 g, exactly as published. */
import type { Food, Nutrients } from '../../../src/core/types.ts'
import type { Fetch } from './types.ts'

const num = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined }
// Energy has three codes: 1008 is standard, 2047/2048 are used by Foundation foods.
const FDC = { kcal: [1008, 2048, 2047], protein: [1003], carbs: [1005], fat: [1004], fiber: [1079], sugar: [2000, 1063], sodium: [1093] } as const
const FDC_MICRO = { calcium: 1087, iron: 1089, potassium: 1092, vitC: 1162, vitD: 1114, vitB12: 1178 }

export function fromFdc(f: any): Food | null {
  const by = new Map<number, number>()
  for (const n of f?.foodNutrients ?? []) { const v = num(n.value ?? n.amount); const id = n.nutrientId ?? n.nutrient?.id; if (v != null && id) by.set(id, v) }
  const get = (ids: readonly number[]) => ids.map(i => by.get(i)).find(v => v != null)
  const kcal = get(FDC.kcal), protein = get(FDC.protein), carbs = get(FDC.carbs), fat = get(FDC.fat)
  if (!f?.fdcId || !f.description || kcal == null || protein == null || carbs == null || fat == null) return null
  const per100: Nutrients = { kcal, protein, carbs, fat }
  for (const k of ['fiber', 'sugar', 'sodium'] as const) { const v = get(FDC[k]); if (v != null) per100[k] = v }
  const micros = Object.fromEntries(Object.entries(FDC_MICRO).flatMap(([k, id]) => (by.has(id) ? [[k, by.get(id)!]] : [])))
  if (Object.keys(micros).length) per100.micros = micros
  const serving = /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit ?? '') ? num(f.servingSize) : undefined
  return {
    source: 'usda', id: String(f.fdcId), name: tidy(String(f.description)), per100,
    ...((f.brandName || f.brandOwner) && { brand: tidy(String(f.brandName || f.brandOwner)) }),
    ...(serving && { servingG: serving, ...(f.householdServingFullText && { servingLabel: String(f.householdServingFullText).toLowerCase() }) }),
  }
}
const tidy = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s).slice(0, 120)

export function fromOff(p: any): Food | null {
  const n = p?.nutriments ?? {}, g = (k: string) => num(n[`${k}_100g`])
  const kj = g('energy-kj') ?? g('energy'), kcal = g('energy-kcal') ?? (kj != null ? kj / 4.184 : undefined)
  const protein = g('proteins'), carbs = g('carbohydrates'), fat = g('fat')
  const name = String(p?.product_name_en || p?.product_name || '').trim()
  if (!p?.code || !name || kcal == null || protein == null || carbs == null || fat == null) return null
  if (kcal > 950 || protein + carbs + fat > 105) return null // impossible per 100 g: a data-entry error
  const per100: Nutrients = { kcal, protein, carbs, fat }
  const fiber = g('fiber'), sugar = g('sugars'), sodium = g('sodium')
  if (fiber != null) per100.fiber = fiber
  if (sugar != null) per100.sugar = sugar
  if (sodium != null) per100.sodium = sodium * 1000
  // vitamins and minerals are stored in grams
  const micros = Object.fromEntries(([['calcium', 'calcium', 1e3], ['iron', 'iron', 1e3], ['potassium', 'potassium', 1e3], ['vitC', 'vitamin-c', 1e3], ['vitD', 'vitamin-d', 1e6], ['vitB12', 'vitamin-b12', 1e6]] as const)
    .flatMap(([k, off, m]) => { const v = g(off); return v != null ? [[k, v * m]] : [] }))
  if (Object.keys(micros).length) per100.micros = micros
  const serving = num(p.serving_quantity)
  const declared = Array.isArray(p.allergens_tags) && (p.allergens_tags.length || p.ingredients_text)
  return {
    source: 'off', id: String(p.code), name: name.slice(0, 120), per100,
    ...(p.brands && { brand: String(p.brands).split(',')[0]!.trim().slice(0, 60) }),
    ...(serving && { servingG: serving, ...(p.serving_size && { servingLabel: String(p.serving_size).slice(0, 40) }) }),
    ...(declared && { allergens: p.allergens_tags.map((t: string) => t.replace(/^\w+:/, '')) }),
  }
}
const FIELDS = 'code,product_name,product_name_en,brands,nutriments,serving_quantity,serving_size,allergens_tags,ingredients_text'
async function getJson(fetch: Fetch, url: string, headers?: Record<string, string>) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(12000) })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`food source answered ${r.status}`)
  return r.json()
}
export async function searchUsda(fetch: Fetch, key: string, q: string, branded: boolean): Promise<Food[]> {
  const p = new URLSearchParams({ api_key: key, query: q, pageSize: '25', dataType: branded ? 'Branded' : 'Foundation,SR Legacy,Survey (FNDDS)' })
  const j = await getJson(fetch, `https://api.nal.usda.gov/fdc/v1/foods/search?${p}`)
  return (j?.foods ?? []).map(fromFdc).filter((f: Food | null) => f !== null)
}
export async function searchOff(fetch: Fetch, q: string, headers?: Record<string, string>): Promise<Food[]> {
  const p = new URLSearchParams({ search_terms: q, search_simple: '1', action: 'process', json: '1', page_size: '20', fields: FIELDS })
  const j = await getJson(fetch, `https://world.openfoodfacts.org/cgi/search.pl?${p}`, headers)
  return (j?.products ?? []).map(fromOff).filter((f: Food | null) => f !== null)
}
export const isBarcode = (q: string) => /^\d{8,14}$/.test(q.replace(/\s/g, ''))
export async function byBarcode(fetch: Fetch, code: string, headers?: Record<string, string>): Promise<Food | null> {
  const j = await getJson(fetch, `https://world.openfoodfacts.org/api/v2/product/${code.replace(/\D/g, '')}?fields=${FIELDS}`, headers)
  return j?.product ? fromOff({ code, ...j.product }) : null
}
const STOP = new Set(['with', 'and', 'the', 'in', 'of', 'a', 'or', 'as', 'ns', 'to', 'no'])
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 1 && !STOP.has(w)).map(w => w.replace(/(?<=\w{3})s$/, '')))
/** 0..1: how much of the query the name covers, less a little for extra words. */
export function matchScore(query: string, name: string) {
  const q = words(query), n = words(name); if (!q.size) return 0
  let hit = 0; q.forEach(w => { if (n.has(w)) hit++ })
  // the first word is the food itself: "chicken curry" must not match "curry powder"
  const head = [...q][0]!
  return Math.max(0, (hit / q.size) * (n.has(head) ? 1 : 0.4) - Math.max(0, n.size - q.size) * 0.02)
}
export const rank = (q: string, foods: Food[]) => foods.map((f, i) => ({ f, s: matchScore(q, f.name) - i * 0.001 })).sort((a, b) => b.s - a.s).map(x => x.f)
export const GOOD_MATCH = 0.55
