/** Reads the original Cut Log's data: its phone storage (`days/<date>`, `config/main`) or its exported backup. */
import { emptyProfile } from './goals'
import { parseDate } from './dates'
import type { Entry, Item, Meal, Nutrients, Profile, Row } from './types'

const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v); return v != null && Number.isFinite(n) && n >= 0 ? n : undefined }
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const DATE = /^\d{4}-\d{2}-\d{2}$/

function nutrients(m: Record<string, unknown>): Nutrients {
  const n: Nutrients = { kcal: num(m.kcal) ?? 0, protein: num(m.protein) ?? 0, carbs: num(m.carbs) ?? 0, fat: num(m.fat) ?? 0 }
  const fiber = num(m.fiber); if (fiber != null) n.fiber = fiber
  return n
}
function mealSlot(m: Record<string, unknown>): Meal {
  const name = String(m.name ?? '').toLowerCase()
  if (m.dinner === true || name.startsWith('dinner')) return 'dinner'
  if (name.startsWith('breakfast')) return 'breakfast'
  if (name.startsWith('lunch')) return 'lunch'
  return 'snack'
}
export function parseLegacy(input: unknown): Row[] {
  const root = obj(input)
  let days: [string, unknown][] = [], config = root.config
  if (Array.isArray(root.days)) days = root.days.map(d => [String(obj(d).date), d])
  else if (root.days) days = Object.entries(obj(root.days))
  else {
    days = Object.entries(root).filter(([k]) => k.startsWith('days/')).map(([k, v]) => [k.slice(5), v])
    config = root['config/main']
  }
  const rows: Row[] = []
  for (const [date, raw] of days) {
    if (!DATE.test(date)) continue
    const d = obj(raw), at = parseDate(date).getTime() + 12 * 3600e3
    const meals = Array.isArray(d.meals) ? d.meals : []
    meals.forEach((x, i) => {
      const m = obj(x), name = String(m.name ?? '').trim() || 'Food'
      const item: Item = { id: 'i0', name, manual: nutrients(m) }
      const data: Entry = { date, meal: mealSlot(m), name, items: [item], loggedAt: at + i * 1000, origin: 'import' }
      // the id depends only on the source, so importing twice cannot duplicate
      rows.push({ collection: 'entry', id: `legacy-${date}-${String(m.id ?? i)}`, data, updatedAt: at, deleted: 0 })
    })
    const kg = num(d.weight), steps = num(d.steps)
    if (kg) rows.push({ collection: 'weight', id: date, data: { date, kg }, updatedAt: at, deleted: 0 })
    const training = d.training === 'gym' || d.training === 'rest' ? d.training : undefined, waist = num(d.waist)
    if (steps || training) rows.push({ collection: 'day', id: date, data: { date, ...(steps && { steps }), ...(training && { training }) }, updatedAt: at, deleted: 0 })
    if (waist) rows.push({ collection: 'body', id: date, data: { date, girths: { waist } }, updatedAt: at, deleted: 0 })
  }
  const c = obj(config), t = obj(c.targets)
  if (Object.keys(c).length) {
    const p: Profile = emptyProfile()
    const kcal = num(t.kcal) || p.targets.kcal, protein = num(t.protein) || p.targets.protein, fat = num(t.fat) || p.targets.fat
    p.targets = { kcal, protein, fat, fiber: num(t.fiber) || p.targets.fiber, carbs: Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4)) }
    if (num(t.steps)) p.stepGoal = num(t.steps)
    p.startKg = num(c.startWeight) || undefined; p.goalKg = num(c.goalWeight) || undefined
    if (p.startKg && p.goalKg) p.goal = p.goalKg < p.startKg ? 'lose' : p.goalKg > p.startKg ? 'gain' : 'maintain'
    rows.push({ collection: 'profile', id: 'me', data: p, updatedAt: 1, deleted: 0 })
    const usual = Array.isArray(c.usual) ? c.usual.map(String) : []
    if (Array.isArray(c.presets)) c.presets.forEach((x, i) => {
      const m = obj(x), name = String(m.name ?? '').trim()
      if (name) rows.push({ collection: 'meal', id: `legacy-${String(m.id ?? i)}`, data: { name, quick: true, ...(usual.includes(String(m.id)) && { usual: true }), items: [{ id: 'i0', name, manual: nutrients(m) }] }, updatedAt: 1, deleted: 0 })
    })
  }
  if (!rows.length) throw new Error('No Cut Log data found in that file.')
  return rows
}
