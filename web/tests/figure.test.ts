import { expect, test } from 'vitest'
import { bandOf, RANGES } from '../src/core/body'
import model from '../src/ui/bodyModel.json'
import { around, type Model, shapeBody } from '../src/ui/bodyShape'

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
