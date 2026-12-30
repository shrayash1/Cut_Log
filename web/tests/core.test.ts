import { describe, expect, test } from 'vitest'
import { maintenance, suggestTargets, goalProgress } from '../src/core/goals'
import { parseLegacy } from '../src/core/legacy'
import { planMerge } from '../src/core/merge'
import { itemNutrients, sumItems } from '../src/core/nutrition'
import { streak, weekReport, weightTrend } from '../src/core/report'
import { coachContext } from '../src/core/coach'
import { emptyProfile } from '../src/core/goals'
import type { Entry, Food, Item, Row } from '../src/core/types'

const rice: Food = { source: 'usda', id: '1', name: 'Rice', per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 } }
const meal = (date: string, kcal: number, protein = 0): Entry => ({ date, meal: 'lunch', name: 'x', loggedAt: 0, origin: 'manual', items: [{ id: 'a', name: 'x', manual: { kcal, protein, carbs: 0, fat: 0 } }] })

describe('nutrition', () => {
  test('scales database values by grams', () => expect(itemNutrients({ id: 'a', name: 'Rice', grams: 200, food: rice })).toMatchObject({ kcal: 260, protein: 5.4 }))
  test('an item with no nutrition is unknown, never zero', () => {
    expect(itemNutrients({ id: 'a', name: 'Mystery', grams: 100 })).toBeNull()
    expect(sumItems([{ id: 'a', name: 'Mystery' }, { id: 'b', name: 'Rice', grams: 100, food: rice }])).toMatchObject({ kcal: 130, unknown: 1 })
  })
  test('marks a nutrient partial when one item does not report it', () => {
    const items: Item[] = [{ id: 'a', name: 'Rice', grams: 100, food: rice }, { id: 'b', name: 'Oil', manual: { kcal: 90, protein: 0, carbs: 0, fat: 10 } }]
    const t = sumItems(items); expect(t.fiber).toBeCloseTo(0.4); expect(t.partial.has('fiber')).toBe(true)
  })
})
describe('goals', () => {
  const p = { ...emptyProfile(), goal: 'lose' as const, sex: 'male' as const, age: 30, heightCm: 180, activity: 'low' as const }
  test('uses the Mifflin-St Jeor formula', () => expect(maintenance(p, 80)).toBeCloseTo((800 + 1125 - 150 + 5) * 1.2))
  test('gives no target to anyone under 18', () => expect(suggestTargets({ ...p, age: 17 }, 80)).toBeNull())
  test('never suggests less than the floor', () => expect(suggestTargets({ ...p, sex: 'female', age: 80, heightCm: 145 }, 40)!.kcal).toBe(1200))
  test('works in both directions and stops at 1', () => { expect(goalProgress(60, 70, 65)).toBe(0.5); expect(goalProgress(80, 70, 68)).toBe(1); expect(goalProgress(70, 70, 70)).toBeNull() })
})
describe('reports', () => {
  const t = { ...emptyProfile().targets, protein: 100 }
  test('skips empty days and leaves today out until it is over', () => {
    const r = weekReport([meal('2026-03-10', 2000, 120), meal('2026-03-11', 1000, 50), meal('2026-03-12', 300)], [], t, '2026-03-12')
    expect(r).toMatchObject({ avgKcal: 1500, loggedDays: 2, proteinDays: 1 })
  })
  test('splits an average day into meals that add up to the average, today left out', () => {
    const at = (date: string, m: Entry['meal'], kcal: number): Entry => ({ ...meal(date, kcal), meal: m })
    const r = weekReport([at('2026-03-10', 'lunch', 600), at('2026-03-10', 'dinner', 900), at('2026-03-11', 'dinner', 700), at('2026-03-12', 'snack', 400), at('2026-03-01', 'lunch', 5000)], [], t, '2026-03-12')
    expect(r.meals).toEqual([{ meal: 'dinner', kcal: 800, part: 800 / 1100 }, { meal: 'lunch', kcal: 300, part: 300 / 1100 }]); expect(r.avgKcal).toBe(1100)
  })
  test('counts today when it is the only day', () => expect(weekReport([meal('2026-03-12', 300)], [], t, '2026-03-12').avgKcal).toBe(300))
  test('the trend ignores weigh-ins older than a week', () => expect(weightTrend([{ date: '2026-01-01', kg: 90 }, { date: '2026-03-01', kg: 80 }]).at(-1)!.trend).toBe(80))
  test('a streak survives until the end of today', () => { expect(streak(new Set(['2026-03-10', '2026-03-11']), '2026-03-12')).toBe(2); expect(streak(new Set(['2026-03-10']), '2026-03-12')).toBe(0) })
  test('the coach is told that unlogged days are unknown', () => expect(coachContext(emptyProfile(), [], [], '2026-03-12')).toContain('unknown, not zero'))
})
describe('importing the first Cut Log', () => {
  const old = { days: { '2026-03-01': { weight: 74.7, meals: [{ id: 'm1', name: 'Dinner: dal', protein: 20, kcal: 500 }, { name: 'Banana', protein: '1', kcal: '105' }] } }, config: { targets: { kcal: 1800, protein: 130, fat: 60 }, presets: [{ id: 'p1', name: 'Eggs', protein: 12, kcal: 150 }] } }
  test('keeps meals, weight, targets and quick adds', () => {
    const rows = parseLegacy(old), of = (c: string) => rows.filter(r => r.collection === c)
    expect(of('entry').map(r => (r.data as Entry).meal)).toEqual(['dinner', 'snack']); expect(of('weight')).toHaveLength(1); expect(of('meal')).toHaveLength(1)
    expect((of('profile')[0]!.data as any).targets).toMatchObject({ kcal: 1800, protein: 130 })
  })
  test('gives the same ids every time, so a second import adds nothing', () => expect(parseLegacy(old).map(r => r.id)).toEqual(parseLegacy(old).map(r => r.id)))
  test('rejects a file that holds nothing', () => expect(() => parseLegacy({ hello: 1 })).toThrow())
})
describe('joining a guest diary with an account', () => {
  const row = (id: string, data: object, x: Partial<Row> = {}): Row => ({ collection: 'entry', id, data: data as Entry, updatedAt: 1, deleted: 0, ...x })
  test('keeps both sides', () => { const p = planMerge([row('a', meal('2026-01-01', 1))], [row('b', meal('2026-01-02', 2))]); expect(p.rows).toHaveLength(2); expect(p.push).toHaveLength(1) })
  test('drops an exact copy that has a different id', () => { const m = meal('2026-01-01', 1); expect(planMerge([row('a', m)], [row('b', m)]).rows).toHaveLength(1) })
  test('asks instead of overwriting when both changed the same record', () => {
    const p = planMerge([row('w', { kg: 70 }, { collection: 'weight' })], [row('w', { kg: 72 }, { collection: 'weight' })])
    expect(p.conflicts).toHaveLength(1); expect((p.rows[0]!.data as any).kg).toBe(72); expect(p.push).toHaveLength(0)
  })
  test('a deletion on the phone never deletes account data', () => { const p = planMerge([row('a', meal('2026-01-01', 1), { deleted: 1 })], [row('a', meal('2026-01-01', 1))]); expect(p.rows[0]!.deleted).toBe(0); expect(p.push).toHaveLength(0) })
})
