import { describe, expect, it } from 'vitest'
import { EYE, Liquid, outline, REST } from '../src/ui/liquid'

const W = 390, at = (i: number) => (W * (i + 0.5)) / 5
const box = (l: number[][]) => { const x = l.map(p => p[0]!), y = l.map(p => p[1]!); return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y), get cx() { return (this.x0 + this.x1) / 2 }, get cy() { return (this.y0 + this.y1) / 2 }, get w() { return this.x1 - this.x0 } } }
const bar = (tab = 0) => { const l = new Liquid(); l.size(W); l.go(tab, tab === 2 ? 'aim' : 'open'); l.finish(); return l }
/** Every frame until it comes to rest. */
function film(l: Liquid, fps = 60) { const out: number[][][][] = []; for (let n = 0; n < fps * 3 && !l.still; n++) { l.step(1 / fps); out.push(l.shape()) } return out }

describe('outline', () => {
  it('follows a circle to within a pixel', () => {
    const loops = outline((x, y) => Math.hypot(x - 50, y - 40) - 20, 0, 0, 100, 80), b = box(loops[0]!)
    expect(loops).toHaveLength(1)
    for (const [k, v] of [['x0', 30], ['x1', 70], ['y0', 20], ['y1', 60]] as const) expect(Math.abs(b[k] - v)).toBeLessThan(1)
  })
  it('gives two shapes for two circles apart, one when they touch', () => {
    const two = (d: number) => outline((x, y) => Math.min(Math.hypot(x - 30, y - 30) - 12, Math.hypot(x - 30 - d, y - 30) - 12), 0, 0, 120, 60).length
    expect([two(50), two(16)]).toEqual([2, 1])
  })
})
describe('the liquid in the tab bar', () => {
  it('rests as a droplet on the current tab, apart from the Scan button', () => {
    const [a, b] = bar(0).shape().map(box).sort((p, q) => p.cx - q.cx); expect(Math.abs(a!.cx - at(0))).toBeLessThan(0.6); expect(Math.abs(a!.cy - REST)).toBeLessThan(0.6); expect(Math.abs(a!.w - 44)).toBeLessThan(2)
    expect(Math.abs(b!.cx - at(2))).toBeLessThan(0.6); expect(Math.abs(b!.cy - EYE)).toBeLessThan(0.6); expect(Math.abs(b!.w - 68)).toBeLessThan(2)
  })
  it('stretches on its way to the next tab, then pulls itself together', () => {
    const l = bar(3); l.go(4, 'open'); const f = film(l).map(s => box(s.toSorted((p, q) => box(p).cx - box(q).cx).at(-1)!))
    expect(Math.max(...f.map(b => b.w))).toBeGreaterThan(64); expect(Math.abs(f.at(-1)!.w - 44)).toBeLessThan(2); expect(Math.abs(f.at(-1)!.cx - at(4))).toBeLessThan(0.6)
  })
  it('pours through the Scan button when that is in between', () => {
    const l = bar(0); l.go(3, 'open'); const f = film(l); expect(f.some(s => s.length === 1)).toBe(true); expect(f.at(-1)).toHaveLength(2)
  })
  it('joins the Scan button, which then stands ready as a smaller shutter', () => {
    const l = bar(1); l.go(2, 'aim'); const end = film(l).at(-1)!; expect(end).toHaveLength(1); expect(Math.abs(box(end[0]!).w - 54)).toBeLessThan(2)
  })
  it('turns the shutter into a small square while a photo is read', () => {
    const l = bar(2); l.go(2, 'busy'); const end = film(l).at(-1)![0]!, b = box(end), corner = Math.min(...end.map(p => Math.hypot(p[0]! - b.x1, p[1]! - b.y1)))
    expect(Math.abs(b.w - 27)).toBeLessThan(2); expect(corner).toBeLessThan(4.2) // a circle this size stays 5.6 away from the corner
  })
  it('turns round from where it is when another tab is tapped on the way', () => {
    const l = bar(0); l.go(4, 'open'); for (let i = 0; i < 9; i++) l.step(1 / 60); const before = l.head; l.go(1, 'open'); l.step(1 / 60); expect(Math.abs(l.head - before)).toBeLessThan(40)
    film(l); expect(Math.abs(l.head - at(1))).toBeLessThan(0.6)
  })
  it('comes to rest within a second, also at 30 frames a second', () => {
    for (const fps of [30, 60, 120]) { const l = bar(0); l.go(4, 'open'); expect(film(l, fps).length / fps).toBeLessThan(1.1) }
  })
  it('stays inside the bar on a wide screen, where the tabs sit in the middle', () => {
    const l = new Liquid(); l.size(900); l.go(0, 'open'); l.finish(); expect(Math.abs(l.head - (194 + 51.2))).toBeLessThan(0.6)
  })
})
