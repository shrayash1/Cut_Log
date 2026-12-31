import { expect, test } from 'vitest'
import { type Dot, triangle } from '../src/ui/BodyFigure'

test('the nearer surface wins, whichever is drawn first', () => {
  const at = (x: number, y: number, z: number, red: number): Dot => ({ x, y, z, rgb: [red, 0, 0] })
  for (const order of [[1, 2], [2, 1]]) {
    const px = new Uint8ClampedArray(64), depth = new Float32Array(16).fill(-Infinity)
    for (const z of order) triangle(px, depth, 4, 4, at(0, 0, z, z * 100), at(8, 0, z, z * 100), at(0, 8, z, z * 100))
    expect([px[0], px[3]]).toEqual([200, 255])
  }
})
