import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { connectStore, type Store, type StoreOptions } from '../src/artifact/store'
import { all, db, patchDay, put, remove, wipe } from '../src/data/db'
import type { Entry } from '../src/core/types'
import { FakeDb } from './fake-artifact-db'

const Y = '2026-12-09', T = '2026-12-10'
const meal = (id: string, name: string, extra: object = {}) => ({ id, name, kcal: 200, protein: 10, carbs: 20, fat: 7, fiber: 2, ...extra })
const config = () => ({ targets: { protein: 140, kcal: 1900, fat: 60, fiber: 30 }, startWeight: 79.5, goalWeight: 69, usual: [], presets: [] })
const seed = () => new FakeDb({ [`days/${Y}`]: { date: Y, meals: [meal('a', 'Breakfast: eggs')], steps: 4000 }, [`days/${T}`]: { date: T, meals: [meal('b', 'Lunch: rice')], weight: 74.7 }, 'config/main': config() })
const apple = (date: string): Entry => ({ date, meal: 'snack', name: 'Apple', items: [{ id: 'i', name: 'Apple', manual: { kcal: 90, protein: 0, carbs: 23, fat: 0 } }], loggedAt: 1, origin: 'manual' })

let store: Store | null = null, problems: string[] = []
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
async function open(remote: FakeDb, more: Partial<StoreOptions> = {}) {
  store = await connectStore(remote, { canWrite: true, today: () => T, delay: 1e7, cache: memory(), onProblem: p => problems.push(p), ...more })
  await store.settle()
  return store
}
beforeEach(async () => { await wipe(); problems = [] })
afterEach(() => store?.stop())

describe('the artifact diary', () => {
  test('is read into the app without writing anything', async () => {
    const remote = seed(), s = await open(remote)
    expect((await all('entry')).map(e => e.name).sort()).toEqual(['Breakfast: eggs', 'Lunch: rice'])
    expect((await all('weight'))[0]).toMatchObject({ date: T, kg: 74.7 })
    expect((await all('profile'))[0]!.targets.kcal).toBe(1900)
    await s.flush()
    expect(remote.writes).toEqual([])
  })
  test('waits for the saved diary rather than an empty first look', async () => {
    const remote = seed(); remote.cacheFirst = true
    await open(remote)
    expect(await all('entry')).toHaveLength(2)
  })
  test('gives up rather than pretend the diary is empty', async () => {
    const remote = seed(); remote.silent = true
    await expect(open(remote, { timeout: 30 })).rejects.toThrow()
  })
  test('saves a new food into its own day and nowhere else', async () => {
    const remote = seed(), s = await open(remote)
    await put('entry', 'n1', apple(T)); await s.flush()
    expect(remote.writes.map(w => w[0])).toEqual([`days/${T}`])
    expect(remote.data(`days/${T}`).meals.map((m: { name: string }) => m.name)).toEqual(['Lunch: rice', 'Apple'])
    expect(await db.rows.where('dirty').equals(1).count()).toBe(0)
    await s.flush()
    expect(remote.writes).toHaveLength(1)
  })
  test('removes a food here from its day there', async () => {
    const remote = seed(), s = await open(remote)
    await remove('entry', `${Y}~a`); await s.flush()
    expect(remote.data(`days/${Y}`)).toEqual({ date: Y, meals: [], steps: 4000 })
  })
  test('shows what was changed somewhere else', async () => {
    const remote = seed(), s = await open(remote)
    remote.outside(`days/${T}`, { date: T, meals: [meal('z', 'Dinner: dal')], steps: 9000 }); await s.settle()
    expect((await all('entry')).map(e => e.name).sort()).toEqual(['Breakfast: eggs', 'Dinner: dal'])
    expect(await all('weight')).toEqual([])
    expect((await all('day')).find(d => d.date === T)?.steps).toBe(9000)
  })
  test('keeps gym chosen here and steps that arrived meanwhile', async () => {
    const remote = seed(), s = await open(remote)
    await patchDay(Y, { training: 'gym' })
    remote.outside(`days/${Y}`, { ...remote.data(`days/${Y}`), steps: 11000 }); await s.settle()
    await s.flush()
    expect(remote.data(`days/${Y}`)).toMatchObject({ training: 'gym', steps: 11000 })
    expect((await all('day')).find(d => d.date === Y)).toMatchObject({ training: 'gym', steps: 11000 })
  })
  test('saves a goal to the settings', async () => {
    const remote = seed(), s = await open(remote), [p] = await all('profile'), { id, ...was } = p!
    await put('profile', id, { ...was, targets: { ...was.targets, protein: 150 } }); await s.flush()
    expect(remote.writes.map(w => w[0])).toEqual(['config/main'])
    expect(remote.data('config/main').targets).toEqual({ protein: 150, kcal: 1900, fat: 60, fiber: 30 })
  })
  test('never writes when the view can only read', async () => {
    const remote = seed(), s = await open(remote, { canWrite: false })
    await put('entry', 'n1', apple(T)); await s.flush()
    expect(remote.writes).toEqual([])
  })
  test('keeps an edit that could not be saved, says so, and saves it next time', async () => {
    const remote = seed(), s = await open(remote)
    remote.fail = 'unavailable'; await put('entry', 'n1', apple(T)); await s.flush()
    expect(problems).toEqual(['save'])
    remote.fail = null; await s.flush()
    expect(remote.data(`days/${T}`).meals).toHaveLength(2)
  })
  test('copies yesterday\'s dinner to today\'s lunch once', async () => {
    const remote = seed()
    remote.docs.set(`days/${Y}`, { date: Y, meals: [meal('d', 'Dinner: curry')] })
    const s = await open(remote)
    expect(remote.data(`days/${T}`).meals[0]).toMatchObject({ name: 'Lunch (leftovers): curry', fromDinner: 'd' })
    expect((await all('entry')).filter(e => e.date === T && e.meal === 'lunch')).toHaveLength(2)
    await s.settle()
    expect(remote.writes).toHaveLength(1)
  })
  test('keeps photos on this device, never in the database', async () => {
    const remote = seed(), s = await open(remote)
    await put('entry', 'n1', { ...apple(T), photo: 'data:image/jpeg;base64,AAAA' }); await s.flush()
    expect(JSON.stringify(remote.data(`days/${T}`))).not.toContain('base64')
    expect((await all('entry')).find(e => e.id === 'n1')?.photo).toBe('data:image/jpeg;base64,AAAA')
    remote.outside(`days/${T}`, { ...remote.data(`days/${T}`), steps: 1 }); await s.settle()
    expect((await all('entry')).find(e => e.id === 'n1')?.photo).toBe('data:image/jpeg;base64,AAAA')
  })
})
