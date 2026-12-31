import { expect, test } from 'vitest'
import { bandOf, RANGES } from '../src/core/body'
import model from '../src/ui/bodyModel.json'
import { around, definition, type Model, shapeBody } from '../src/ui/bodyShape'

test('the figure takes on the measurements it is given', () => {
  const m = model as unknown as Model
  for (const [sex, waist] of [['male', 72], ['male', 110], ['female', 65], ['female', 100]] as const) {
    const pos = shapeBody(m, { waist }, sex, 170)
    const ys = pos.filter((_, i) => i % 3 === 1), cm = (around(pos, m.spots.waist!.ring) / (Math.max(...ys) - Math.min(...ys))) * 170
    expect(Math.abs(cm - waist), `${sex} ${waist}: got ${cm.toFixed(1)}`).toBeLessThan(3)
  }
})

test('a value is judged on the figure that is shown', () => {
  expect(bandOf(RANGES.bmi, 18.5).name).toBe('Healthy')
  expect(bandOf(RANGES.bmi, 24.96).name).toBe('Above range')
  expect(bandOf(RANGES.waistToHeight, 0.494).name).toBe('Healthy')
  expect(bandOf(RANGES.waistToHeight, 0.5).name).toBe('Raised')
})

test('the head is a plain oval: no nose or ears stick out', () => {
  const pos = shapeBody(model, {}, 'male'), rest = shapeBody(model, {}, 'male')
  const top = [...Array(pos.length / 3).keys()].filter(i => rest[i * 3 + 1]! > 7.8)
  const xs = top.map(i => pos[i * 3]!), zs = top.map(i => pos[i * 3 + 2]!)
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1.55)
  expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(2)
})

test('the body follows weight until the waist is measured, and muscles fade with body fat', () => {
  const m = model as unknown as Model, waist = (kg: number, g = {}) => around(shapeBody(m, g, 'male', 175, kg), m.spots.waist!.ring)
  expect(waist(100)).toBeGreaterThan(waist(68) * 1.08)
  expect(waist(55)).toBeLessThan(waist(68))
  expect(Math.abs(waist(100, { waist: 80 }) / waist(60, { waist: 80 }) - 1)).toBeLessThan(0.03)
  expect(definition('male', 10)).toBeGreaterThan(definition('male', 25) + 0.4)
})
