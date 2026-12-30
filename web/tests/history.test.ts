import { describe, expect, test } from 'vitest'
import { history } from '../src/core/report'
import { parseLegacy } from '../src/core/legacy'
import { coachContext } from '../src/core/coach'
import { emptyProfile } from '../src/core/goals'
import { parseSteps } from '../src/core/steps'
import type { DayInfo, Entry, Row } from '../src/core/types'

const T = { kcal: 2000, protein: 100, carbs: 250, fat: 65, fiber: 28 }, END = '2026-06-18'
const ate = (date: string, kcal: number, protein: number, fiber?: number): Entry => ({ date, meal: 'lunch', name: 'x', loggedAt: 0, origin: 'manual', items: [{ id: 'a', name: 'x', manual: { kcal, protein, carbs: 10, fat: 5, ...(fiber != null && { fiber }) } }] })

describe('30-day history', () => {
  const days: DayInfo[] = [{ date: '2026-06-17', training: 'gym', steps: 8000 }, { date: '2026-06-16', training: 'rest', steps: 4000 }, { date: '2026-06-15', training: 'gym' }]
  const h = history([ate(END, 300, 20), ate('2026-06-17', 1800, 110, 20), ate('2026-06-16', 2200, 90, 30)], [{ date: '2026-06-17', kg: 73 }, { date: '2026-06-10', kg: 74 }], days, T, END, 30)
  test('lists every day, newest first, over a month change', () => { expect(h.days).toHaveLength(30); expect(h.days[0]!.date).toBe(END); expect(h.days[29]!.date).toBe('2026-05-20') })
  test('shows food, weight, steps and training on the same row', () => expect(h.days[1]).toMatchObject({ kcal: 1800, protein: 110, carbs: 10, fat: 5, fiber: 20, kg: 73, steps: 8000, training: 'gym', proteinHit: true }))
  test('a day with nothing logged is unknown, not zero', () => expect(h.days[5]).toMatchObject({ logged: false, kcal: null, protein: null, kg: null, steps: null, training: null }))
  test('fiber no food lists is unknown, not zero', () => expect(h.days[0]!.fiber).toBeNull())
  test("averages leave out empty days and today, which isn't over", () => expect(h.average).toMatchObject({ kcal: 2000, protein: 100, fiber: 25, steps: 6000, kg: 73.5 }))
  test('counts logged, protein and gym days', () => expect([h.logged, h.proteinDays, h.gymDays]).toEqual([3, 1, 2]))
})
describe('moving over from the first Cut Log', () => {
  const rows = parseLegacy({ days: { '2026-06-01': { weight: 73, waist: 84.5, steps: 5000, training: 'gym', meals: [] }, '2026-06-02': { training: 'rest', meals: [] }, '2026-06-03': { training: 'yoga', waist: '', meals: [] } }, config: { targets: { kcal: 1900, protein: 140, steps: 7000 } } })
  const of = (c: Row['collection']) => rows.filter(r => r.collection === c).map(r => r.data)
  test('keeps gym and rest days with their steps', () => expect(of('day')).toEqual([{ date: '2026-06-01', steps: 5000, training: 'gym' }, { date: '2026-06-02', training: 'rest' }]))
  test('keeps waist measurements', () => expect(of('body')).toEqual([{ date: '2026-06-01', girths: { waist: 84.5 } }]))
  test('keeps the step goal', () => expect(of('profile')[0]).toMatchObject({ stepGoal: 7000 }))
})
describe('steps from the iPhone shortcut', () => {
  test('reads one or many days', () => expect(parseSteps('steps:2026-12-08=6071 steps:2026-12-09=12,340\n2026-12-10 = 99.6')).toEqual([{ date: '2026-12-08', steps: 6071 }, { date: '2026-12-09', steps: 12340 }, { date: '2026-12-10', steps: 100 }]))
  test('ignores anything that is not a real day or a real count', () => expect(parseSteps('hello 2026-13-45=10 2026-12-08=999999 2026-12-08')).toEqual([]))
})
describe('what the coach knows', () => {
  const p = { ...emptyProfile(), kitchen: { styles: ['nepali' as const, 'indian' as const], people: 4 } }
  test('the kitchen, training and steps', () => { const c = coachContext(p, [], [], END, [{ date: END, training: 'gym', steps: 6400 }]); expect(c).toMatch(/Nepali, Indian/); expect(c).toMatch(/for 4 people/); expect(c).toMatch(/gym day/); expect(c).toMatch(/6400 steps/) })
  test('nothing is said about what is not known', () => expect(coachContext(emptyProfile(), [], [], END)).not.toMatch(/undefined|Cooks|steps/))
})
