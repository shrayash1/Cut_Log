import { describe, expect, test } from 'vitest'
import { level, months, weeksUpTo } from '../src/core/calendar'
import { turnTo } from '../src/core/dial'
import { advance } from '../src/core/reminders'

describe('the calendar', () => {
  test('ends with this week, starts on Monday and leaves days to come empty', () => {
    const w = weeksUpTo('2026-06-17', 3)
    expect(w).toHaveLength(3); expect(w[0]![0]).toBe('2026-06-01'); expect(w[2]).toEqual(['2026-06-15', '2026-06-16', '2026-06-17', null, null, null, null])
  })
  test('is whole weeks across a clock change', () => { process.env.TZ = 'Europe/Berlin'; const all = weeksUpTo('2026-04-05', 4).flat(); expect(new Set(all).size).toBe(28); expect(all.at(-1)).toBe('2026-04-05') })
  test('names a month where it starts, and never two on top of each other', () => expect(months(weeksUpTo('2026-06-17', 9)).map(m => [m.week, m.date.slice(0, 7)])).toEqual([[0, '2026-04'], [2, '2026-05'], [6, '2026-06']]))
  test('nothing logged is not the same as a low day', () => { expect(level(null)).toBe(0); expect(level(0)).toBe(1); expect([39, 40, 69, 70, 84, 85, 100].map(level)).toEqual([1, 2, 2, 3, 3, 4, 4]) })
})
describe('the day dial', () => {
  test('turns the short way round', () => { expect(turnTo(0, 6 * 60)).toBe(-90); expect(turnTo(-90, 23 * 60)).toBe(15); expect(turnTo(15, 60)).toBe(-15) })
  test('stays put when the time is already on top', () => expect(turnTo(-330, 22 * 60)).toBe(-330))
})
describe('what has been shown', () => {
  const slot = (date: string, kind: 'lunch' | 'dinner', h: number) => ({ date, kind, at: new Date(`${date}T${h}:00`).getTime() }), now = new Date('2026-06-17T14:00')
  const lunch = slot('2026-06-17', 'lunch', 13), dinner = slot('2026-06-17', 'dinner', 19), old = slot('2026-06-10', 'lunch', 13)
  test('a phone delivers on its own, so past ones count as shown', () => expect(advance({ pending: [lunch, dinner], shown: [], snoozed: [] }, now, true)).toEqual({ pending: [dinner], shown: [lunch], snoozed: [] }))
  test('a closed browser showed nothing, so nothing counts as ignored', () => expect(advance({ pending: [lunch, dinner], shown: [], snoozed: [] }, now, false).shown).toEqual([]))
  test('forgets old ones', () => expect(advance({ pending: [], shown: [old, lunch], snoozed: [old] }, now, true)).toEqual({ pending: [], shown: [lunch], snoozed: [] }))
})
