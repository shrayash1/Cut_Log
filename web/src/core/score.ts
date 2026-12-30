/** A day out of 100. Points build up as the day goes on; eating too little earns less, not more. */
import { sumEntries } from './nutrition'
import type { Entry, Targets } from './types'

export type PartId = 'calories' | 'protein' | 'water' | 'fiber' | 'meals'
export interface ScorePart { id: PartId; points: number; max: number }
export interface DayScore { total: number; parts: ScorePart[]; word: string; tip: string | null }
const WEIGHT: Record<PartId, number> = { calories: 35, protein: 30, water: 15, fiber: 10, meals: 10 }
const cap = (n: number) => Math.min(1, Math.max(0, n)), n0 = (n: number) => Math.round(n).toLocaleString()
/** Rounds so the parts add up to the rounded whole. */
function shares(xs: number[], total: number) {
  const out = xs.map(Math.floor), left = total - out.reduce((a, b) => a + b, 0)
  xs.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, left)).forEach(([, i]) => out[i]!++)
  return out
}
export const scoreWord = (t: number) => (t >= 85 ? 'Great' : t >= 70 ? 'Good' : t >= 40 ? 'Building up' : 'Just started')

/** Null until something is logged. Parts nobody can judge (no water goal, fiber not listed) are left out, never scored zero. */
export function dayScore(entries: Entry[], t: Targets, water: { ml: number; goal?: number }): DayScore | null {
  if (!entries.length && !water.ml) return null
  const s = sumEntries(entries), r = s.kcal / Math.max(1, t.kcal), main = new Set(entries.map(e => e.meal).filter(m => m !== 'snack')).size
  const got: [PartId, number][] = [
    ['calories', r <= 0.9 ? r / 0.9 : r <= 1.05 ? 1 : cap(1 - (r - 1.05) / 0.35)], ['protein', cap(s.protein / Math.max(1, t.protein))],
    ...(water.goal ? [['water', cap(water.ml / water.goal)] as [PartId, number]] : []), ...(s.fiber != null && t.fiber > 0 ? [['fiber', cap(s.fiber / t.fiber)] as [PartId, number]] : []), ['meals', main / 3],
  ]
  const all = got.reduce((n, [id]) => n + WEIGHT[id], 0), max = shares(got.map(([id]) => (WEIGHT[id] / all) * 100), 100), raw = got.map(([, v], i) => v * max[i]!)
  const total = Math.round(raw.reduce((a, b) => a + b, 0)), points = shares(raw, total), parts = got.map(([id], i) => ({ id, points: points[i]!, max: max[i]! }))
  return { total, parts, word: scoreWord(total), tip: tip(parts, r, s.protein, s.fiber, t, water) }
}
function tip(parts: ScorePart[], r: number, protein: number, fiber: number | undefined, t: Targets, w: { ml: number; goal?: number }) {
  const open = (id: PartId) => { const p = parts.find(x => x.id === id); return p ? p.max - p.points : 0 }, worth = (n: number) => `worth ${n} ${n === 1 ? 'point' : 'points'}`
  if (r > 1.05) return open('water') > 1 ? `${n0(w.goal! - w.ml)} ml more water is ${worth(open('water'))}.` : 'Past your calorie target today. Tomorrow starts fresh, with nothing to make up for.'
  const roomFor = (g: number) => (1.05 - r) * t.kcal > g * 4
  const steps: [number, string][] = [[open('water'), `${n0((w.goal ?? 0) - w.ml)} ml more water is ${worth(open('water'))}.`]]
  if (roomFor(t.protein - protein)) steps.push([open('protein'), `${n0(t.protein - protein)} g more protein is ${worth(open('protein'))}.`])
  if (fiber != null) steps.push([open('fiber'), `${n0(t.fiber - fiber)} g more fiber is ${worth(open('fiber'))}. Try dal, beans or fruit.`])
  const best = steps.filter(x => x[0] > 0).sort((a, b) => b[0] - a[0])[0]
  return best?.[1] ?? null
}
