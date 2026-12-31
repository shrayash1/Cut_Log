import { expect, test } from 'vitest'
import { feetInches, fromFeetInches, inUnit, toKg } from '../src/core/units'

test('what is typed in pounds and feet comes back the same', () => {
  for (const lb of [99.9, 160.4, 251.3]) expect(inUnit(toKg(lb, true), true).toFixed(1)).toBe(lb.toFixed(1))
  for (const [ft, inch] of [[5, 0], [5, 7], [5, 11], [6, 2]] as const) expect(feetInches(fromFeetInches(ft, inch))).toEqual({ ft, inch })
})
