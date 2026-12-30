import { expect, test } from 'vitest'
import { healthPayload, SYNC_REQUEST } from '../src/core/health'
import type { Entry } from '../src/core/types'

const entry = (n: { kcal: number; protein: number; carbs: number; fat: number; fiber?: number }): Entry => ({ date: '2026-12-10', meal: 'lunch', name: 'x', items: [{ id: 'i', name: 'x', manual: n }], loggedAt: 1, origin: 'manual' })

test('the day is copied in the shape the iPhone shortcut reads', () => {
  const p = healthPayload('2026-12-10', [entry({ kcal: 300.4, protein: 20.25, carbs: 30.6, fat: 9.4, fiber: 2.6 }), entry({ kcal: 100, protein: 5, carbs: 1, fat: 1 })])
  expect(p.text).toBe('{"date":"2026-12-10T20:00:00","kcal":400,"protein":25.3,"carbs":32,"fat":10,"fiber":3}')
  expect(p.kcal).toBe(400)
})
test('the sync request asks Claude to change only steps and gym days', () => {
  expect(SYNC_REQUEST).toContain('https://claude.ai/artifact/C1hYkSmQ4QEZqQkdzC1saE')
  expect(SYNC_REQUEST).toContain('Never change meals, weight or anything else.')
})
