import { describe, expect, test } from 'vitest'
import { dayScore } from '../src/core/score'
import { bodyFat, bodyStats, checkPhotoEstimate } from '../src/core/body'
import { DISHES, dishItems, forHousehold, ideas, mealBudget } from '../src/core/ideas'
import { emptyProfile } from '../src/core/goals'
import { sumItems } from '../src/core/nutrition'
import { defaultPrefs, plan } from '../src/core/reminders'
import type { Entry, Meal, Profile } from '../src/core/types'

const T = { kcal: 2000, protein: 100, carbs: 250, fat: 65, fiber: 28 }
const ate = (meal: Meal, kcal: number, protein: number, fiber?: number): Entry => ({ date: '2026-06-18', meal, name: 'x', loggedAt: 0, origin: 'manual', items: [{ id: 'a', name: 'x', manual: { kcal, protein, carbs: 0, fat: 0, ...(fiber != null && { fiber }) } }] })
const full = [ate('breakfast', 500, 30, 10), ate('lunch', 700, 35, 10), ate('dinner', 750, 40, 10)]

describe('daily score', () => {
  test('is empty until something is logged', () => expect(dayScore([], T, { ml: 0, goal: 2000 })).toBeNull())
  test('reaches 100 when everything is met', () => expect(dayScore(full, T, { ml: 2000, goal: 2000 })!.total).toBe(100))
  test('leaves water out when there is no water goal', () => { const s = dayScore(full, T, { ml: 0 })!; expect(s.total).toBe(100); expect(s.parts.map(p => p.id)).not.toContain('water') })
  test('leaves fiber out when no food lists it, instead of scoring zero', () => { const s = dayScore([ate('breakfast', 500, 30), ate('lunch', 700, 35), ate('dinner', 750, 40)], T, { ml: 0 })!; expect(s.parts.map(p => p.id)).not.toContain('fiber'); expect(s.total).toBe(100) })
  test('never rewards eating too little', () => { const low = [ate('breakfast', 200, 30, 10), ate('lunch', 300, 35, 10), ate('dinner', 300, 40, 10)]; expect(dayScore(low, T, { ml: 0 })!.total).toBeLessThan(dayScore(full, T, { ml: 0 })!.total - 15) })
  test('falls when far over, but a little over costs nothing', () => { const add = (k: number) => dayScore([...full, ate('snack', k, 0, 0)], T, { ml: 0 })!.total; expect(add(100)).toBe(100); expect(add(600)).toBeLessThan(90) })
  test('the points on show add up to the total', () => { const s = dayScore([full[0]!], T, { ml: 700, goal: 2000 })!; expect(s.parts.reduce((n, p) => n + p.points, 0)).toBe(s.total); expect(s.parts.reduce((n, p) => n + p.max, 0)).toBe(100) })
  test('names one next step that earns points', () => expect(dayScore(full, T, { ml: 500, goal: 2000 })!.tip).toMatch(/water/))
  test('never tells anyone to skip food or make up for a day', () => { const t = dayScore([...full, ate('snack', 900, 0, 0)], T, { ml: 2000, goal: 2000 })!.tip; expect(t).toMatch(/tomorrow/i); expect(t).not.toMatch(/skip|burn|less|cheat/i) })
})
describe('body composition', () => {
  // worked by hand from the US Navy equations: men 495/(1.0324-0.19077*log10(86-38)+0.15456*log10(180))-450
  test('men', () => expect(bodyFat('male', 180, { waist: 86, neck: 38 })!.pct).toBeCloseTo(495 / (1.0324 - 0.19077 * Math.log10(48) + 0.15456 * Math.log10(180)) - 450, 1))
  test('women need hips too', () => { expect(bodyFat('female', 165, { waist: 74, neck: 32 })).toBeNull(); expect(bodyFat('female', 165, { waist: 74, neck: 32, hips: 98 })!.pct).toBeCloseTo(495 / (1.29579 - 0.35004 * Math.log10(140) + 0.221 * Math.log10(165)) - 450, 1) })
  test('gives a range, not false precision', () => { const f = bodyFat('male', 180, { waist: 86, neck: 38 })!; expect(f.high - f.low).toBeCloseTo(7, 0) })
  test('refuses measurements that cannot be right', () => { expect(bodyFat('male', 180, { waist: 36, neck: 38 })).toBeNull(); expect(bodyFat('male', 180, { waist: 300, neck: 20 })).toBeNull() })
  test('splits weight into fat and everything else', () => { const s = bodyStats({ kg: 80, heightCm: 180, fatPct: 20, waist: 86 }); expect(s).toMatchObject({ fatKg: 16, leanKg: 64 }); expect(s.waistToHeight).toBeCloseTo(0.478, 3) })
  test('a photo estimate is always a wide range within reason', () => {
    expect(checkPhotoEstimate({ usable: true, low: 22, high: 23, reason: '' })).toEqual({ low: 18.5, high: 26.5 }); expect(checkPhotoEstimate({ usable: false, low: 0, high: 0, reason: 'face only' })).toBeNull(); expect(checkPhotoEstimate({ usable: true, low: 80, high: 90, reason: '' })).toBeNull(); expect(checkPhotoEstimate({ usable: true, low: 'x' })).toBeNull()
  })
})
describe('meal ideas', () => {
  const p = (x: Partial<Profile> = {}): Profile => ({ ...emptyProfile(), targets: T, ...x }), names = (x: Partial<Profile>, meal: Meal = 'dinner', kcal = 700) => ideas(p(x), meal, { kcal, protein: 40 }, 99).map(i => i.dish)
  test('every dish adds up and has a sensible size', () => { for (const d of DISHES) { const n = sumItems(dishItems(d)); expect(n.unknown, d.name).toBe(0); expect(n.kcal, d.name).toBeGreaterThan(90); expect(n.kcal, d.name).toBeLessThan(900); expect(Math.abs(n.protein * 4 + n.carbs * 4 + n.fat * 9 - n.kcal) / n.kcal, `${d.name}: macros match calories`).toBeLessThan(0.15) } })
  test('there are choices for every style at every meal', () => { for (const s of ['nepali', 'indian', 'asian'] as const) for (const m of ['breakfast', 'lunch', 'dinner', 'snack'] as const) expect(DISHES.filter(d => d.style === s && d.meals.includes(m)).length, `${s} ${m}`).toBeGreaterThanOrEqual(2) })
  test('keeps to the chosen cooking style', () => { expect(new Set(names({ kitchen: { styles: ['nepali'], people: 1 } }).map(d => d.style))).toEqual(new Set(['nepali'])); expect(new Set(names({}).map(d => d.style)).size).toBe(3) })
  test('respects diet', () => { const all = (id: string) => names({ diets: [id] }).flatMap(d => d.parts.map(x => x[0])); expect(all('vegetarian').some(i => /chicken|fish|salmon|prawn/.test(i))).toBe(false); expect(all('vegan').some(i => /chicken|fish|salmon|prawn|egg|paneer|yogurt|ghee/.test(i))).toBe(false); expect(all('vegan').length).toBeGreaterThan(0) })
  test('never offers a dish with an allergen to avoid', () => { const parts = names({ allergens: ['peanuts', 'gluten', 'eggs'] }).flatMap(d => d.parts.map(x => x[0])); expect(parts.some(i => /peanut|roti|noodle|soba|momo|egg/.test(i))).toBe(false) })
  test('sizes the staple to fit what is left', () => { const k = (left: number) => { const i = ideas(p(), 'dinner', { kcal: left, protein: 40 }, 99).find(x => x.dish.id === 'dal-bhat')!; return sumItems(i.items).kcal }; expect(k(450)).toBeLessThan(k(800)) })
  test('the first ideas stay close to the calories left', () => ideas(p(), 'dinner', { kcal: 600, protein: 40 }, 4).forEach(i => expect(Math.abs(sumItems(i.items).kcal - 600)).toBeLessThan(160)))
  test('keeps room for the meals still to come', () => { expect(mealBudget('breakfast', { kcal: 2000, protein: 100 }, new Set()).kcal).toBeLessThan(700); expect(mealBudget('dinner', { kcal: 700, protein: 50 }, new Set(['breakfast', 'lunch', 'snack'])).kcal).toBe(700) })
  test('never plans a starvation meal when the day is used up', () => expect(mealBudget('dinner', { kcal: -200, protein: 0 }, new Set(['breakfast', 'lunch'])).kcal).toBeGreaterThanOrEqual(300))
  test('gives amounts to cook for the whole household, dry where it matters', () => { const four = forHousehold(DISHES.find(d => d.id === 'dal-bhat')!, 4), rice = four.find(x => /rice/i.test(x.name))!; expect(rice.name).toMatch(/uncooked/); expect(rice.grams).toBeGreaterThan(200); expect(rice.grams).toBeLessThan(400) })
})
describe('morning and evening notes', () => {
  const at = (h: number) => new Date(2026, 5, 18, h), base = { entries: [], water: [], goal: null, fixes: {}, events: [], fired: [], snoozed: [] }, prefs = defaultPrefs(); prefs.morning.on = true; prefs.evening.on = true
  test('are off until chosen', () => expect(plan({ ...base, now: at(6), prefs: defaultPrefs() })).toHaveLength(0))
  test('greet once each morning, with different words day to day', () => { const r = plan({ ...base, now: at(6), prefs }).filter(x => x.kind === 'morning'); expect(new Set(r.map(x => x.date)).size).toBe(r.length); expect(r.length).toBeGreaterThan(4); expect(new Set(r.map(x => x.body)).size).toBeGreaterThan(2); expect(r[0]!.title).toMatch(/good morning/i) })
  test('the evening note carries the score and the next step', () => { const r = plan({ ...base, now: at(18), prefs, score: { date: '2026-06-18', total: 72, tip: '500 ml more water is worth 4 points.' } }).filter(x => x.kind === 'evening'); expect(r[0]!.body).toMatch(/72.*500 ml/); expect(r[1]!.body).not.toMatch(/72/) })
})
