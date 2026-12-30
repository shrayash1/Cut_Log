import { afterEach, describe, expect, test } from 'vitest'
import { habitsOf, samplesOf, steadiest } from '../src/core/habits'
import { defaultPrefs, gapDays, plan, type PlanInput, reminderId, settle } from '../src/core/reminders'
import { addDays, isoDate, parseDate } from '../src/core/dates'
import { quickFoods } from '../src/core/quick'
import { parseLegacy } from '../src/core/legacy'
import { waterDay } from '../src/core/water'
import type { Entry, Meal, ReminderEvent, ReminderKind } from '../src/core/types'

const T = (h: number, m = 0) => h * 60 + m
const at = (date: string, min: number) => { const d = parseDate(date); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, min) }
const ate = (date: string, meal: Meal, min: number, name = meal as string): Entry => ({ date, meal, name, items: [{ id: 'a', name, manual: { kcal: 300, protein: 20, carbs: 1, fat: 1 } }], loggedAt: at(date, min).getTime(), at: min, origin: 'manual' })
const TODAY = '2026-06-18' // a Thursday
const days = (n: number, f: (date: string, i: number) => Entry | null) => Array.from({ length: n }, (_, i) => f(addDays(TODAY, -(i + 1)), i)).filter(e => e !== null)
const weekend = (d: string) => [0, 6].includes(parseDate(d).getDay())
const opt = { today: TODAY, window: 28 }
const prefs = (f: (p: ReturnType<typeof defaultPrefs>) => void = () => {}) => { const p = defaultPrefs(); p.meals.lunch.on = true; f(p); return p }
const input = (x: Partial<PlanInput> = {}): PlanInput => ({ now: at(TODAY, T(8)), prefs: prefs(), entries: [], water: [], goal: null, fixes: {}, events: [], fired: [], snoozed: [], ...x })
const of = (x: Partial<PlanInput>, kind: ReminderKind) => plan(input(x)).filter(r => r.kind === kind)
const clock = (ms: number) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes() }
const event = (d: number, outcome: ReminderEvent['outcome'], kind: ReminderKind = 'lunch'): ReminderEvent => ({ date: addDays(TODAY, -d), kind, at: at(addDays(TODAY, -d), T(13)).getTime(), outcome })

describe('learning meal times', () => {
  test('makes no prediction from one or two meals', () => expect(habitsOf([ate('2026-06-17', 'lunch', T(13)), ate('2026-06-16', 'lunch', T(13))], opt).lunch.weekday).toMatchObject({ ready: false, days: 2 }))
  test('is not ready before a week of history', () => expect(habitsOf(days(6, d => ate(d, 'lunch', T(13))), opt).lunch.weekday!.ready).toBe(false))
  test('finds the usual time after a week, ignoring one odd day', () => { const h = habitsOf(days(9, (d, i) => ate(d, 'lunch', i === 2 ? T(15, 40) : T(13, 5))), opt).lunch.weekday!; expect(h.ready).toBe(true); expect(h.at).toBe(T(13, 5)) })
  test('is not ready when the times are all over the place', () => expect(habitsOf(days(12, (d, i) => ate(d, 'lunch', T(11) + (i % 4) * 90)), opt).lunch.weekday!.ready).toBe(false))
  test('keeps weekends apart when they differ', () => { const h = habitsOf(days(21, d => ate(d, 'breakfast', weekend(d) ? T(10, 30) : T(8, 20))), opt).breakfast; expect(h.weekday!.at).toBe(T(8, 20)); expect(h.weekend!.at).toBe(T(10, 30)) })
  test('shares one time when weekends are the same', () => { const h = habitsOf(days(21, d => ate(d, 'lunch', T(13))), opt).lunch; expect(h.weekend).toEqual(h.weekday) })
  test('follows a new routine and says that it moved', () => { const h = habitsOf(days(24, (d, i) => ate(d, 'dinner', i < 8 ? T(21) : T(19))), opt).dinner; expect(h.weekday!.at).toBeGreaterThanOrEqual(T(20)); expect(h.moved).toBe(120) })
  test('ignores meals filled in on a later day', () => { const e = { ...ate('2026-06-16', 'lunch', T(9)), loggedAt: at('2026-06-17', T(9)).getTime() }; expect(samplesOf([e], opt)).toHaveLength(0) })
  test('a whole day typed in at night says nothing about breakfast', () => { const d = '2026-06-17'; expect(samplesOf([ate(d, 'breakfast', T(21)), ate(d, 'lunch', T(21, 3)), ate(d, 'dinner', T(21, 5))], opt).map(s => s.meal)).toEqual(['dinner']) })
  test('forgets everything before a reset', () => expect(samplesOf(days(10, d => ate(d, 'lunch', T(13))), { ...opt, since: '2026-06-16' })).toHaveLength(2))
  test('names the steadiest meal', () => expect(steadiest(habitsOf([...days(14, d => ate(d, 'lunch', T(13))), ...days(14, (d, i) => ate(d, 'dinner', T(19) + (i % 3) * 30))], opt))).toBe('lunch'))
})
describe('meal reminders', () => {
  test('sends nothing that was not switched on', () => expect(plan(input({ prefs: defaultPrefs() }))).toHaveLength(0))
  test('starts from the time chosen in setup', () => expect(clock(of({}, 'lunch')[0]!.at)).toBe(prefs().meals.lunch.weekday))
  test('moves gradually towards the learned time', () => {
    const chosen = T(12), p = prefs(x => { x.meals.lunch.weekday = x.meals.lunch.weekend = chosen }), time = (n: number) => clock(of({ prefs: p, entries: days(n, d => ate(d, 'lunch', T(14))) }, 'lunch')[0]!.at)
    expect(time(3)).toBe(chosen); expect(time(8)).toBeGreaterThan(chosen); expect(time(8)).toBeLessThan(T(14)); expect(time(20)).toBe(T(14, 15))
  })
  test('stays put when learning is off', () => expect(clock(of({ prefs: prefs(p => { p.learn = false }), entries: days(20, d => ate(d, 'lunch', T(15))) }, 'lunch')[0]!.at)).toBe(prefs().meals.lunch.weekday))
  test('a corrected time beats the learned one', () => expect(clock(of({ entries: days(20, d => ate(d, 'lunch', T(14))), fixes: { lunch: { weekday: T(12, 30), weekend: T(13) } } }, 'lunch')[0]!.at)).toBe(T(12, 45)))
  test('is silent once that meal is logged', () => expect(of({ entries: [ate(TODAY, 'lunch', T(7, 50))] }, 'lunch').some(r => r.date === TODAY)).toBe(false))
  test('another meal does not silence it', () => expect(of({ entries: [ate(TODAY, 'breakfast', T(7, 50))] }, 'lunch').some(r => r.date === TODAY)).toBe(true))
  test('does not fire twice when the time moves later the same day', () => expect(of({ now: at(TODAY, T(12)), fired: [`${TODAY}|lunch`], prefs: prefs(p => { p.meals.lunch.weekday = T(14) }) }, 'lunch').some(r => r.date === TODAY)).toBe(false))
  test('skips weekends when asked to', () => expect(of({ prefs: prefs(p => { p.meals.lunch.days = 'weekdays' }) }, 'lunch').every(r => !weekend(r.date))).toBe(true))
  test('drops a reminder that falls in quiet hours', () => expect(of({ prefs: prefs(p => { p.meals.dinner = { ...p.meals.dinner, on: true, weekday: T(22, 30), weekend: T(22, 30) } }) }, 'dinner')).toHaveLength(0))
  test('quiet hours can sit inside one day', () => expect(of({ prefs: prefs(p => { p.quiet = { from: T(12), to: T(15) } }) }, 'lunch')).toHaveLength(0))
  test('a snooze replaces the original', () => { const later = at(TODAY, T(14)).getTime(), r = of({ now: at(TODAY, T(13, 20)), fired: [`${TODAY}|lunch`], snoozed: [{ kind: 'lunch', date: TODAY, at: later }] }, 'lunch').filter(x => x.date === TODAY); expect(r.map(x => x.at)).toEqual([later]) })
  test('a snoozed reminder still goes away once the meal is logged', () => expect(of({ entries: [ate(TODAY, 'lunch', T(7))], snoozed: [{ kind: 'lunch', date: TODAY, at: at(TODAY, T(14)).getTime() }] }, 'lunch').some(x => x.date === TODAY)).toBe(false))
  test('never says a meal was skipped', () => plan(input({ prefs: prefs(p => { for (const m of Object.values(p.meals)) m.on = true }) })).forEach(r => expect(`${r.title} ${r.body}`).not.toMatch(/skip|miss|forgot/i)))
  test('only calls a time usual when it has been learned', () => { expect(of({}, 'lunch').some(r => /usual/.test(r.title + r.body))).toBe(false); expect(of({ entries: days(20, d => ate(d, 'lunch', T(13))) }, 'lunch').some(r => /usual/.test(r.title + r.body))).toBe(true) })
})
describe('learning from reactions', () => {
  test('ignored reminders come less often', () => { expect(gapDays([event(2, 'ignored'), event(1, 'ignored')], 'lunch')).toBe(1); expect(gapDays([1, 2, 3].map(d => event(d, 'ignored')), 'lunch')).toBe(2); expect(gapDays(Array.from({ length: 9 }, (_, d) => event(d + 1, 'dismissed')), 'lunch')).toBe(7) })
  test('one useful reminder brings back the normal pace', () => expect(gapDays([event(3, 'ignored'), event(4, 'ignored'), event(5, 'ignored'), event(1, 'opened')], 'lunch')).toBe(1))
  test('the gap is applied to the plan', () => expect(of({ events: [1, 2, 3].map(d => event(d, 'ignored')) }, 'lunch')[0]!.date).toBe(addDays(TODAY, 1)))
  test('frequent snoozing moves the reminder later', () => { const base = clock(of({}, 'lunch')[0]!.at); expect(clock(of({ events: [1, 2, 3].map(d => event(d, 'snoozed')) }, 'lunch')[0]!.at)).toBe(base + prefs().snooze) })
  test('works out what happened to a past reminder', () => {
    const past = [{ date: TODAY, kind: 'lunch' as const, at: at(TODAY, T(13)).getTime() }]
    expect(settle(past, [ate(TODAY, 'lunch', T(13, 20))], [], [], at(TODAY, T(16)))[0]!.outcome).toBe('logged')
    expect(settle(past, [], [], [], at(TODAY, T(16)))[0]!.outcome).toBe('ignored')
    expect(settle(past, [], [], [], at(TODAY, T(13, 30)))).toHaveLength(0)
    expect(settle(past, [], [], [event(0, 'opened')], at(TODAY, T(16)))).toHaveLength(0)
  })
})
describe('water', () => {
  const on = prefs(p => { p.meals.lunch.on = false; p.water = { on: true, every: 120 } }), drank = (ml: number, min: number, date = TODAY) => ({ date, ml, at: min, loggedAt: at(date, min).getTime() })
  test('waits a full interval after a drink', () => expect(clock(of({ prefs: on, now: at(TODAY, T(10)), water: [drank(250, T(9, 50))] }, 'water')[0]!.at)).toBeGreaterThanOrEqual(T(11, 50)))
  test('stops for the day at the goal', () => expect(of({ prefs: on, goal: 2000, water: [drank(2000, T(7, 30))] }, 'water').some(r => r.date === TODAY)).toBe(false))
  test('stays quiet while ahead of pace', () => expect(clock(of({ prefs: on, now: at(TODAY, T(9)), goal: 2000, water: [drank(1200, T(8, 30))] }, 'water')[0]!.at)).toBeGreaterThan(T(14)))
  test('never lands in quiet hours', () => of({ prefs: on }, 'water').forEach(r => { expect(clock(r.at)).toBeGreaterThanOrEqual(T(7)); expect(clock(r.at)).toBeLessThan(T(22)) }))
  test('adds up a day and its share of the goal', () => { expect(waterDay([drank(250, 1), drank(500, 2), drank(300, 3, '2026-06-17')], TODAY, 1500)).toEqual({ ml: 750, part: 0.5 }); expect(waterDay([], TODAY, undefined)).toEqual({ ml: 0, part: null }) })
})
describe('the whole plan', () => {
  const busy = prefs(p => { for (const m of Object.values(p.meals)) m.on = true; p.water = { on: true, every: 60 }; p.weekly.on = true })
  test('has no duplicates and respects the daily maximum', () => { const r = plan(input({ prefs: busy })); expect(new Set(r.map(x => x.key)).size).toBe(r.length); expect(new Set(r.map(x => reminderId(x.key))).size).toBe(r.length); for (const d of new Set(r.map(x => x.date))) expect(r.filter(x => x.date === d).length).toBeLessThanOrEqual(busy.perDay) })
  test('keeps reminders at least half an hour apart', () => { const r = plan(input({ prefs: busy })); r.slice(1).forEach((x, i) => expect(x.at - r[i]!.at).toBeGreaterThanOrEqual(30 * 60e3)) })
  test('the weekly summary comes once, on its day', () => { const r = of({ prefs: busy }, 'weekly'); expect(r).toHaveLength(1); expect(parseDate(r[0]!.date).getDay()).toBe(busy.weekly.day) })
})
describe('clocks', () => {
  const home = process.env.TZ; afterEach(() => { process.env.TZ = home ?? 'UTC' })
  test('noon stays noon across a daylight saving change', () => { process.env.TZ = 'Europe/Berlin'; const r = plan(input({ now: new Date(2026, 2, 27, 8) })).filter(x => x.kind === 'lunch'); expect(new Set(r.map(x => clock(x.at))).size).toBe(1); expect(r.some(x => x.date > '2026-03-29')).toBe(true) })
  test('habits stay in local time after flying somewhere else', () => {
    process.env.TZ = 'Asia/Kathmandu'; const es = days(20, d => ate(d, 'lunch', T(13))); process.env.TZ = 'America/New_York'
    expect(habitsOf(es, opt).lunch.weekday!.at).toBe(T(13)); expect(clock(plan(input({ now: at(TODAY, T(8)), entries: es })).find(r => r.kind === 'lunch')!.at)).toBe(T(13, 15))
  })
})
describe('quick log', () => {
  const eggs = (d: string) => ate(d, 'breakfast', T(8), 'Eggs')
  test('offers what is eaten on three or more days, most used first', () => expect(quickFoods([...days(5, d => ate(d, 'lunch', T(13), 'Dal')), ...days(3, eggs), ...days(2, d => ate(d, 'snack', T(16), 'Cake'))], [], [], TODAY).map(q => q.name)).toEqual(['Dal', 'Eggs']))
  test('drops foods not eaten for a month unless you added them', () => { const old = [40, 41, 42].map(n => eggs(addDays(TODAY, -n))); expect(quickFoods(old, [], [], TODAY)).toHaveLength(0); expect(quickFoods(old, [{ id: 'm', name: 'Eggs', items: [], quick: true }], [], TODAY)).toMatchObject([{ name: 'Eggs', pinned: 'm' }]) })
  test('a removed food stays removed', () => expect(quickFoods(days(5, eggs), [], ['eggs'], TODAY)).toHaveLength(0))
  test('lists a pinned food once', () => expect(quickFoods(days(5, eggs), [{ id: 'm', name: 'eggs', items: [], quick: true }], [], TODAY)).toHaveLength(1))
  test('quick adds from the first Cut Log arrive as quick adds', () => {
    const rows = parseLegacy({ days: {}, config: { usual: ['p1'], presets: [{ id: 'p1', name: 'Whey', protein: 25, kcal: 120 }, { id: 'p2', name: 'Egg', protein: 6, kcal: 70 }] } }).filter(r => r.collection === 'meal')
    expect(rows.map(r => r.data)).toMatchObject([{ name: 'Whey', quick: true, usual: true }, { name: 'Egg', quick: true }]); expect(rows[1]!.data).not.toHaveProperty('usual')
  })
})
test('dates used here are what they claim', () => expect(isoDate(at(TODAY, T(23, 59)))).toBe(TODAY))
