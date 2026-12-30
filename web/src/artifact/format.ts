/**
 * The artifact keeps the diary the way the first Cut Log did: one document per day (`days/<date>`) and one for settings
 * (`config/main`). The old page, the Apple Health sync chat and anything else that writes there keep working, so these
 * functions only ever change the fields that changed here, and leave the rest of a document as they found it.
 */
import { emptyProfile } from '../core/goals'
import { isoDate, parseDate } from '../core/dates'
import { round1, sumItems } from '../core/nutrition'
import type { Body, DayInfo, Entry, Item, Meal, Nutrients, Profile, Row, SavedMeal, Water, Weight } from '../core/types'

export type Doc = Record<string, any>
/** A row edited here, and what it was when it was last read from the documents. */
export interface Change { row: Row; base?: Row['data'] }

/** The first Cut Log's targets, shown when settings leave one out. */
const OLD = { protein: 140, kcal: 1900, fat: 60, fiber: 30, steps: 7000 }
/** The day dinners started being copied to the next day's lunch. */
const LEFTOVERS_FROM = '2026-11-02'
const CONFIG = 'config/main'

const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v); return v != null && Number.isFinite(n) && n >= 0 ? n : undefined }
const obj = (v: unknown): Doc => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Doc) : {})
const list = (v: unknown): Doc[] => (Array.isArray(v) ? v.map(obj) : [])
const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
/** Equal as stored: key order and undefined fields don't count. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const x = a as Doc, y = b as Doc
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every(k => same(x[k], y[k]))
}
/** Drops fields with no value: the database stores plain JSON. */
const clean = (o: Doc) => { for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o }

export function docPath(r: Row): string | null {
  if (r.collection === 'profile' || r.collection === 'meal' || r.collection === 'watergoal' || r.collection === 'notify' || r.collection === 'habits') return CONFIG
  if (r.collection === 'nudge') return null
  const date = (r.data as { date?: string }).date
  return date ? `days/${date}` : null
}

/* ---------- reading ---------- */

function nutrients(m: Doc): Nutrients {
  const n: Nutrients = { kcal: num(m.kcal) ?? 0, protein: num(m.protein) ?? 0, carbs: num(m.carbs) ?? 0, fat: num(m.fat) ?? 0 }
  const fiber = num(m.fiber); if (fiber != null) n.fiber = fiber
  return n
}
/** The richer items kept beside the totals, unless the totals were since changed somewhere else. */
function itemsOf(m: Doc, name: string): Item[] {
  const n = nutrients(m), kept = m.app?.items
  if (Array.isArray(kept) && kept.length) {
    const t = sumItems(kept as Item[])
    if (Math.round(t.kcal) === Math.round(n.kcal) && (['protein', 'carbs', 'fat'] as const).every(k => Math.abs(t[k] - n[k]) < 0.15)) return kept as Item[]
  }
  return [{ id: 'i0', name, manual: n }]
}
export const isDinner = (m: Doc) => m.dinner === true || (m.dinner !== false && /^\s*dinner\b/i.test(String(m.name ?? '')))
function slotOf(m: Doc): Meal {
  if (isDinner(m)) return 'dinner'
  const kept = m.app?.meal
  if (kept === 'breakfast' || kept === 'lunch' || kept === 'snack') return kept
  const name = String(m.name ?? '').trim().toLowerCase()
  return name.startsWith('breakfast') ? 'breakfast' : name.startsWith('lunch') ? 'lunch' : 'snack'
}
const rowIdOf = (date: string, m: Doc, i: number): string => m.app?.rowId ?? `${date}~${m.id ?? i}`
const make = <C extends Row['collection']>(collection: C, id: string, data: unknown): Row => ({ collection, id, data: data as Row['data'], updatedAt: 1, deleted: 0 })

export function dayRows(date: string, doc: Doc | undefined): Row[] {
  if (!doc) return []
  const rows: Row[] = [], noon = parseDate(date).getTime() + 12 * 3600e3
  list(doc.meals).forEach((m, i) => {
    const name = String(m.name ?? '').trim() || 'Food'
    rows.push(make('entry', rowIdOf(date, m, i), clean({ date, meal: slotOf(m), name, items: itemsOf(m, name), loggedAt: num(m.app?.loggedAt) ?? noon + i * 1000, at: num(m.app?.at), origin: m.app?.origin ?? 'import' })))
  })
  const kg = num(doc.weight)
  if (kg) rows.push(make('weight', date, { date, kg }))
  const day = clean({ date, steps: num(doc.steps), training: doc.training === 'gym' || doc.training === 'rest' ? doc.training : undefined, healthSent: doc.healthSent })
  if (Object.keys(day).length > 1) rows.push(make('day', date, day))
  const waist = num(doc.waist)
  if (waist || doc.body) rows.push(make('body', date, clean({ date, girths: clean({ ...obj(doc.body?.girths), waist }), photo: doc.body?.photo })))
  for (const w of list(doc.water)) if (w.id) rows.push(make('water', String(w.id), { date, ml: w.ml, at: w.at, loggedAt: w.loggedAt }))
  return rows
}

export function configRows(doc: Doc | undefined): Row[] {
  if (!doc) return []
  const app = obj(doc.app), t = obj(doc.targets), kept = obj(app.profile), rows: Row[] = []
  const p: Profile = { ...emptyProfile(), ...(kept as Partial<Profile>) }
  const kcal = num(t.kcal) || OLD.kcal, protein = num(t.protein) ?? OLD.protein, fat = num(t.fat) ?? OLD.fat
  p.targets = { kcal, protein, fat, fiber: num(t.fiber) ?? OLD.fiber, carbs: num(kept.targets?.carbs) ?? Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4)) }
  p.stepGoal = (num(t.steps) ?? num(kept.stepGoal) ?? OLD.steps) || undefined
  p.startKg = num(doc.startWeight) || undefined; p.goalKg = num(doc.goalWeight) || undefined
  if (!kept.goal && p.startKg && p.goalKg) p.goal = p.goalKg < p.startKg ? 'lose' : p.goalKg > p.startKg ? 'gain' : 'maintain'
  p.quickHidden = Array.isArray(doc.dismissed) ? doc.dismissed.map(String) : []
  rows.push(make('profile', 'me', clean(p as unknown as Doc)))
  const usual = Array.isArray(doc.usual) ? doc.usual.map(String) : []
  for (const x of list(doc.presets)) {
    const name = String(x.name ?? '').trim()
    if (name) rows.push(make('meal', x.app?.rowId ?? `preset~${x.id}`, clean({ name, items: itemsOf(x, name), quick: true, usual: usual.includes(String(x.id)) || undefined })))
  }
  for (const [id, m] of Object.entries(obj(app.meals))) rows.push(make('meal', id, m))
  for (const c of ['watergoal', 'notify', 'habits'] as const) if (app[c]) rows.push(make(c, 'me', app[c]))
  return rows
}

/* ---------- writing ---------- */

const changed = ({ row, base }: Change) => row.deleted === 1 || !base || !same(row.data, base)

/** Writes a food's totals into `out`, keeping a stored number that already says the same thing. */
function totals(out: Doc, items: Item[], old: Doc | undefined) {
  const t = sumItems(items)
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const) {
    const v = t[k]
    if (v == null) { delete out[k]; continue }
    const value = k === 'kcal' ? Math.round(v) : round1(v), was = num(old?.[k])
    if (was != null && (k === 'kcal' ? Math.round(was) : round1(was)) === value) continue
    if (old && was == null && value === 0) continue
    out[k] = value
  }
}
function mealFor(date: string, id: string, e: Entry, old: Doc | undefined): Doc {
  const out: Doc = old ? copy(old) : { id }
  out.name = e.name
  totals(out, e.items, old)
  // a name starting with "Dinner" already says so
  if (e.meal === 'dinner') { if (!isDinner(out)) out.dinner = true }
  else if ((old && 'dinner' in old) || /^\s*dinner\b/i.test(e.name)) out.dinner = false
  const own = id !== `${date}~${out.id}`, only = e.items[0]
  const plain = e.items.length === 1 && !only!.food && only!.grams == null && only!.name === e.name
  delete out.app
  if (own || !plain || e.origin !== 'import' || slotOf(out) !== e.meal) out.app = clean({ rowId: own ? id : undefined, meal: e.meal, items: copy(e.items), loggedAt: e.loggedAt, at: e.at, origin: e.origin })
  return out
}

export function patchDay(doc: Doc | undefined, date: string, changes: Change[]): Doc | null {
  const next: Doc = doc ? copy(doc) : { date, meals: [] }
  let meals: Doc[] = Array.isArray(next.meals) ? next.meals : []
  for (const c of changes.filter(changed)) {
    const { row } = c, gone = row.deleted === 1
    if (row.collection === 'entry') {
      const i = meals.findIndex((m, n) => rowIdOf(date, m, n) === row.id)
      if (gone) { if (i >= 0) meals = meals.filter((_, n) => n !== i) }
      else {
        const prefix = `${date}~`, id = row.id.startsWith(prefix) ? row.id.slice(prefix.length) : row.id
        const meal = mealFor(date, row.id, row.data as Entry, i >= 0 ? meals[i] : undefined)
        if (i < 0) { meal.id = id; meals = [...meals, meal] } else meals = meals.map((m, n) => (n === i ? meal : m))
      }
      next.meals = meals
    } else if (row.collection === 'weight') {
      const kg = gone ? undefined : Math.round((row.data as Weight).kg * 100) / 100
      if (kg) next.weight = kg; else delete next.weight
    } else if (row.collection === 'day') {
      const now = (gone ? {} : row.data) as Doc, was = obj(c.base)
      // field by field: steps may have arrived from the Health sync while training was chosen here
      for (const k of ['steps', 'training', 'healthSent'] satisfies (keyof DayInfo)[]) {
        if (!gone && same(now[k], was[k])) continue
        if (now[k] === undefined) delete next[k]; else next[k] = copy(now[k])
      }
    } else if (row.collection === 'body') {
      const b = gone ? undefined : (row.data as Body), { waist, ...rest } = obj(b?.girths)
      if (waist) next.waist = waist; else delete next.waist
      const more = clean({ girths: Object.keys(rest).length ? rest : undefined, photo: b?.photo })
      if (Object.keys(more).length) next.body = more; else delete next.body
    } else if (row.collection === 'water') {
      const others = list(next.water).filter(w => w.id !== row.id), w = row.data as Water
      const water = gone ? others : [...others, { id: row.id, ml: w.ml, at: w.at, loggedAt: w.loggedAt }]
      if (water.length) next.water = water; else delete next.water
    }
  }
  return same(next, doc ?? { date, meals: [] }) ? null : next
}

function presetFor(rowId: string, m: SavedMeal, old: Doc | undefined, today: string): Doc {
  const out: Doc = old ? copy(old) : { id: rowId.replace(/^preset~/, ''), added: today }
  out.name = m.name
  totals(out, m.items, old)
  const only = m.items[0], plain = m.items.length === 1 && !only!.food && only!.grams == null
  const own = rowId !== `preset~${out.id}`
  delete out.app
  if (own || !plain) out.app = clean({ rowId: own ? rowId : undefined, items: copy(m.items) })
  return out
}

export function patchConfig(doc: Doc | undefined, changes: Change[], today = isoDate()): Doc | null {
  const next: Doc = doc ? copy(doc) : {}
  const app = () => (next.app ??= {}) as Doc
  for (const c of changes.filter(changed)) {
    const { row } = c, gone = row.deleted === 1
    if (row.collection === 'profile') {
      if (gone) continue
      const p = row.data as Profile, was = obj(c.base), t = obj(was.targets)
      app().profile = copy(p)
      for (const k of ['kcal', 'protein', 'fat', 'fiber'] as const) if (p.targets[k] !== t[k]) (next.targets ??= {})[k] = p.targets[k]
      // zero rather than missing: a missing step goal reads as the old default
      if (p.stepGoal !== was.stepGoal) (next.targets ??= {}).steps = p.stepGoal ?? 0
      if (p.startKg !== was.startKg) next.startWeight = p.startKg ?? 0
      if (p.goalKg !== was.goalKg) next.goalWeight = p.goalKg ?? 0
      if (!same(p.quickHidden ?? [], was.quickHidden ?? [])) next.dismissed = copy(p.quickHidden ?? [])
    } else if (row.collection === 'meal') {
      const presets = list(next.presets), i = presets.findIndex(x => (x.app?.rowId ?? `preset~${x.id}`) === row.id), m = row.data as SavedMeal
      const old = presets[i], meals = obj(app().meals), usual: string[] = Array.isArray(next.usual) ? next.usual.map(String) : []
      delete meals[row.id]
      if (!gone && m.quick) {
        const preset = presetFor(row.id, m, old, today)
        next.presets = old ? presets.map((x, n) => (n === i ? preset : x)) : [...presets, preset]
        const id = String(preset.id), wants = !!m.usual
        if (usual.includes(id) !== wants) next.usual = wants ? [...usual, id] : usual.filter(u => u !== id)
      } else {
        if (old) { next.presets = presets.filter((_, n) => n !== i); if (usual.includes(String(old.id))) next.usual = usual.filter(u => u !== String(old.id)) }
        if (!gone) meals[row.id] = clean({ ...copy(m), photo: undefined })
      }
      if (Object.keys(meals).length) app().meals = meals; else delete app().meals
    } else {
      if (gone) delete app()[row.collection]; else app()[row.collection] = copy(row.data)
    }
  }
  if (next.app && !Object.keys(next.app).length) delete next.app
  return same(next, doc ?? {}) ? null : next
}
/* ---------- dinner, then tomorrow's lunch ---------- */

/**
 * Copies yesterday's dinners into `date` as lunch, once each. Removing the copy doesn't bring it back: copied ids are
 * remembered in the day. Null when there is nothing to copy.
 */
export function leftovers(prev: Doc | undefined, doc: Doc | undefined, date: string, newId: () => string): Doc | null {
  if (date < LEFTOVERS_FROM || !prev) return null
  const next: Doc = doc ? copy(doc) : { date, meals: [] }, done: string[] = Array.isArray(next.autoLunchFrom) ? next.autoLunchFrom : []
  const add = list(prev.meals).filter(m => isDinner(m) && !done.includes(m.id))
  if (!add.length) return null
  const copies = add.map(m => clean({
    id: newId(), name: `Lunch (leftovers): ${String(m.name ?? '').replace(/^\s*dinner\s*[:\-–]?\s*/i, '')}`,
    protein: num(m.protein) ?? 0, kcal: num(m.kcal) ?? 0, carbs: num(m.carbs), fat: num(m.fat), fiber: num(m.fiber), fromDinner: m.id,
  }))
  next.meals = [...copies, ...list(next.meals)]
  next.autoLunchFrom = [...done, ...add.map(m => m.id)]
  return next
}
