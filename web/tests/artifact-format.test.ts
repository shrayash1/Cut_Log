import { describe, expect, test } from 'vitest'
import { configRows, dayRows, leftovers, patchConfig, patchDay, type Change } from '../src/artifact/format'
import { sumItems } from '../src/core/nutrition'
import type { Entry, Food, Profile, Row, SavedMeal } from '../src/core/types'

const DATE = '2026-12-10'
const meal = (id: string, name: string, kcal = 200, extra: object = {}) => ({ id, name, kcal, protein: 12.5, carbs: 20, fat: 7, fiber: 2, ...extra })
const day = () => ({ date: DATE, meals: [meal('a1', 'Breakfast: eggs'), meal('b2', 'Dal bhat', 640, { dinner: true }), meal('c3', 'Banana', 105)], weight: 74.7, steps: 6071, training: 'gym', healthSent: { at: '2026-12-10T15:00:00Z', kcal: 945 }, autoLunchFrom: ['z9'], mystery: 1 })
const row = <T>(rows: Row[], collection: string, id: string) => rows.find(r => r.collection === collection && r.id === id)?.data as T
const entry = (rows: Row[], id: string) => row<Entry>(rows, 'entry', `${DATE}~${id}`)
const change = (collection: Row['collection'], id: string, data: unknown, base?: unknown, deleted: 0 | 1 = 0): Change => ({ row: { collection, id, data, updatedAt: 2, deleted } as Row, base: base as Change['base'] })
const food: Food = { source: 'usda', id: '1', name: 'Rice', per100: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 } }

describe('reading a day', () => {
  test('each meal becomes an entry, in a slot taken from its name or dinner mark', () => {
    const rows = dayRows(DATE, day())
    expect(entry(rows, 'a1')).toMatchObject({ date: DATE, meal: 'breakfast', name: 'Breakfast: eggs', origin: 'import', items: [{ name: 'Breakfast: eggs', manual: { kcal: 200, protein: 12.5, carbs: 20, fat: 7, fiber: 2 } }] })
    expect(entry(rows, 'b2').meal).toBe('dinner')
    expect(entry(rows, 'c3').meal).toBe('snack')
    expect(entry(rows, 'a1').loggedAt).toBeLessThan(entry(rows, 'b2').loggedAt)
  })
  test('weight, steps, training, the Health mark, waist and water come with it', () => {
    const rows = dayRows(DATE, { ...day(), waist: 80, water: [{ id: 'w1', ml: 250, at: 480, loggedAt: 5 }] })
    expect(row(rows, 'weight', DATE)).toEqual({ date: DATE, kg: 74.7 })
    expect(row(rows, 'day', DATE)).toEqual({ date: DATE, steps: 6071, training: 'gym', healthSent: { at: '2026-12-10T15:00:00Z', kcal: 945 } })
    expect(row(rows, 'body', DATE)).toEqual({ date: DATE, girths: { waist: 80 } })
    expect(row(rows, 'water', 'w1')).toEqual({ date: DATE, ml: 250, at: 480, loggedAt: 5 })
  })
  test('the richer items are used only while they still add up to the meal', () => {
    const items = [{ id: 'x', name: 'Rice', grams: 200, food }], app = { rowId: 'u1', meal: 'lunch', items, loggedAt: 9, at: 780, origin: 'scan' }
    const exact = { id: 'u1', name: 'Rice', kcal: 260, protein: 5.4, carbs: 56, fat: 0.6, fiber: 0.8, app }
    expect(row<Entry>(dayRows(DATE, { meals: [exact] }), 'entry', 'u1')).toMatchObject({ meal: 'lunch', items, loggedAt: 9, at: 780, origin: 'scan' })
    const edited = row<Entry>(dayRows(DATE, { meals: [{ ...exact, kcal: 400 }] }), 'entry', 'u1')
    expect(sumItems(edited.items).kcal).toBe(400)
  })
})

describe('writing a day', () => {
  test('nothing to change means nothing to write', () => {
    const rows = dayRows(DATE, day())
    expect(patchDay(day(), DATE, [])).toBeNull()
    expect(patchDay(day(), DATE, rows.map(r => change(r.collection, r.id, r.data, r.data)))).toBeNull()
  })
  test('a new meal is added and everything already there is left exactly as it was', () => {
    const items = [{ id: 'x', name: 'Rice', grams: 200, food }]
    const next = patchDay(day(), DATE, [change('entry', 'uuid-1', { date: DATE, meal: 'dinner', name: 'Rice', items, loggedAt: 99, at: 1180, origin: 'scan' })])!
    const before = day()
    expect(next.meals.slice(0, 3)).toEqual(before.meals)
    expect(next.meals[3]).toEqual({ id: 'uuid-1', name: 'Rice', kcal: 260, protein: 5.4, carbs: 56, fat: 0.6, fiber: 0.8, dinner: true, app: { rowId: 'uuid-1', meal: 'dinner', items, loggedAt: 99, at: 1180, origin: 'scan' } })
    expect({ ...next, meals: [] }).toEqual({ ...before, meals: [] })
  })
  test('a new day is created for its first meal', () => {
    const next = patchDay(undefined, DATE, [change('entry', 'u', { date: DATE, meal: 'snack', name: 'Apple', items: [{ id: 'i', name: 'Apple', manual: { kcal: 90, protein: 0.5, carbs: 23, fat: 0 } }], loggedAt: 1, origin: 'manual' })])!
    expect(next).toMatchObject({ date: DATE, meals: [{ name: 'Apple', kcal: 90 }] })
    expect(next.meals[0]).not.toHaveProperty('fiber')
  })
  test('moving a meal to dinner keeps its numbers and marks it for tomorrow', () => {
    const was = entry(dayRows(DATE, day()), 'c3')
    const next = patchDay(day(), DATE, [change('entry', `${DATE}~c3`, { ...was, meal: 'dinner' }, was)])!
    expect(next.meals[2]).toMatchObject({ id: 'c3', kcal: 105, protein: 12.5, dinner: true })
    expect(entry(dayRows(DATE, next), 'c3').meal).toBe('dinner')
  })
  test('moving dinner elsewhere survives a reload', () => {
    const was = entry(dayRows(DATE, day()), 'b2')
    const next = patchDay(day(), DATE, [change('entry', `${DATE}~b2`, { ...was, meal: 'lunch' }, was)])!
    expect(next.meals[1]).toMatchObject({ id: 'b2', dinner: false })
    expect(entry(dayRows(DATE, next), 'b2').meal).toBe('lunch')
  })
  test('deleting removes that meal only', () => {
    const was = entry(dayRows(DATE, day()), 'b2')
    const next = patchDay(day(), DATE, [change('entry', `${DATE}~b2`, was, was, 1)])!
    expect(next.meals.map((m: { id: string }) => m.id)).toEqual(['a1', 'c3'])
    expect(next.healthSent).toEqual(day().healthSent)
  })
  test('choosing rest does not undo steps that arrived from somewhere else', () => {
    const seen = { date: DATE, training: 'gym' }
    const next = patchDay(day(), DATE, [change('day', DATE, { date: DATE, training: 'rest' }, seen)])!
    expect(next).toMatchObject({ training: 'rest', steps: 6071 })
  })
  test('clearing steps removes the field', () => {
    const was = row(dayRows(DATE, day()), 'day', DATE) as object
    const next = patchDay(day(), DATE, [change('day', DATE, { ...was, steps: undefined }, was)])!
    expect(next).not.toHaveProperty('steps')
    expect(next.training).toBe('gym')
  })
  test('weight is set and removed', () => {
    expect(patchDay(day(), DATE, [change('weight', DATE, { date: DATE, kg: 74.2 }, { date: DATE, kg: 74.7 })])!.weight).toBe(74.2)
    expect(patchDay(day(), DATE, [change('weight', DATE, { date: DATE, kg: 74.7 }, { date: DATE, kg: 74.7 }, 1)])).not.toHaveProperty('weight')
  })
  test('water and measurements are kept in the day', () => {
    const next = patchDay(day(), DATE, [change('water', 'w1', { date: DATE, ml: 250, at: 480, loggedAt: 5 }), change('body', DATE, { date: DATE, girths: { waist: 80, neck: 33 } })])!
    expect(next).toMatchObject({ water: [{ id: 'w1', ml: 250, at: 480, loggedAt: 5 }], waist: 80, body: { girths: { neck: 33 } } })
    expect(row(dayRows(DATE, next), 'body', DATE)).toEqual({ date: DATE, girths: { waist: 80, neck: 33 } })
  })
})

const config = () => ({ targets: { protein: 140, kcal: 1900, fat: 60, fiber: 30 }, startWeight: 79.5, goalWeight: 69, usual: ['eggs'], retired: [{ name: 'old' }], presets: [{ id: 'eggs', name: '2 whole eggs', protein: 12, kcal: 144, carbs: 1, fat: 10, fiber: 0, added: '2026-11-01' }, { id: 'ban', name: 'Banana', protein: 1, kcal: 105, carbs: 27, fat: 0, fiber: 3, added: '2026-11-01', auto: true }] })

describe('goals and quick foods', () => {
  test('are read from the old settings, with the old step goal when none was saved', () => {
    const rows = configRows(config())
    expect(row<Profile>(rows, 'profile', 'me')).toMatchObject({ goal: 'lose', startKg: 79.5, goalKg: 69, stepGoal: 7000, targets: { kcal: 1900, protein: 140, fat: 60, fiber: 30, carbs: 200 } })
    expect(row<SavedMeal>(rows, 'meal', 'preset~eggs')).toMatchObject({ name: '2 whole eggs', quick: true, usual: true })
    expect(row<SavedMeal>(rows, 'meal', 'preset~ban')).not.toHaveProperty('usual')
    expect(configRows(undefined)).toEqual([])
  })
  test('changing calories changes that target and nothing else', () => {
    const was = row<Profile>(configRows(config()), 'profile', 'me')
    const next = patchConfig(config(), [change('profile', 'me', { ...was, targets: { ...was.targets, kcal: 1800 } }, was)])!
    expect(next.targets).toEqual({ protein: 140, kcal: 1800, fat: 60, fiber: 30 })
    expect(next.presets).toEqual(config().presets)
    expect(next.retired).toEqual(config().retired)
    expect(next.startWeight).toBe(79.5)
    expect(row<Profile>(configRows(next), 'profile', 'me').targets.kcal).toBe(1800)
  })
  test('removing a quick food hides it the way the old page did', () => {
    const rows = configRows(config()), was = row<Profile>(rows, 'profile', 'me'), banana = row<SavedMeal>(rows, 'meal', 'preset~ban')
    const next = patchConfig(config(), [change('meal', 'preset~ban', { ...banana, quick: false }, banana), change('profile', 'me', { ...was, quickHidden: ['banana'] }, was)])!
    expect(next.presets.map((p: { id: string }) => p.id)).toEqual(['eggs'])
    expect(next.dismissed).toEqual(['banana'])
    expect(row<SavedMeal>(configRows(next), 'meal', 'preset~ban')).toMatchObject({ name: 'Banana', quick: false })
  })
  test('a new quick food is added and can be part of the usual', () => {
    const items = [{ id: 'i', name: 'Curd', manual: { kcal: 80, protein: 8, carbs: 5, fat: 3 } }]
    const next = patchConfig(config(), [change('meal', 'uuid-2', { name: 'Curd', items, quick: true, usual: true })])!
    expect(next.presets[2]).toMatchObject({ id: 'uuid-2', name: 'Curd', kcal: 80, protein: 8 })
    expect(next.usual).toEqual(['eggs', 'uuid-2'])
    expect(row<SavedMeal>(configRows(next), 'meal', 'uuid-2')).toMatchObject({ quick: true, usual: true, items })
  })
  test('deleting a quick food takes it out of the usual too', () => {
    const eggs = row<SavedMeal>(configRows(config()), 'meal', 'preset~eggs')
    const next = patchConfig(config(), [change('meal', 'preset~eggs', eggs, eggs, 1)])!
    expect(next.presets.map((p: { id: string }) => p.id)).toEqual(['ban'])
    expect(next.usual).toEqual([])
  })
  test('water goal and reminders are kept beside the old settings', () => {
    const next = patchConfig(config(), [change('watergoal', 'me', { ml: 2000, sizes: [] })])!
    expect(next.app.watergoal).toEqual({ ml: 2000, sizes: [] })
    expect(row(configRows(next), 'watergoal', 'me')).toEqual({ ml: 2000, sizes: [] })
  })
})

describe('dinner becomes tomorrow\'s lunch', () => {
  const yesterday = () => ({ date: '2026-12-09', meals: [meal('d1', 'Dinner: chicken curry', 500), meal('d2', 'Rice', 205, { dinner: true }), meal('x', 'Banana')] })
  let n = 0; const id = () => `new${++n}`
  test('each dinner is copied once, ahead of what is already there', () => {
    const next = leftovers(yesterday(), { date: DATE, meals: [meal('a1', 'Breakfast: eggs')], steps: 5 }, DATE, id)!
    expect(next.meals.map((m: { name: string }) => m.name)).toEqual(['Lunch (leftovers): chicken curry', 'Lunch (leftovers): Rice', 'Breakfast: eggs'])
    expect(next.meals[0]).toMatchObject({ kcal: 500, protein: 12.5, fromDinner: 'd1' })
    expect(next.meals[0]).not.toHaveProperty('dinner')
    expect(next.autoLunchFrom).toEqual(['d1', 'd2'])
    expect(next.steps).toBe(5)
  })
  test('a removed copy stays removed, and nothing happens without a dinner', () => {
    expect(leftovers(yesterday(), { date: DATE, meals: [], autoLunchFrom: ['d1', 'd2'] }, DATE, id)).toBeNull()
    expect(leftovers({ meals: [meal('x', 'Banana')] }, undefined, DATE, id)).toBeNull()
    expect(leftovers(undefined, undefined, DATE, id)).toBeNull()
    expect(leftovers(yesterday(), undefined, '2026-10-30', id)).toBeNull()
  })
})
