/** Turns the stored human model into one with a person's tape measurements. */
import type { Girths } from '../core/body'
import type { Sex } from '../core/types'

export type Spot = keyof Girths
interface Sparse { i: string; d: string }
export interface Model { arm: string; tris: string; shapes: Record<Sex, string>; weight: Record<Sex, { more: Sparse; less: Sparse }>; spots: Record<string, { ring: number[]; at: number; incr: Sparse; decr: Sparse }> }
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer
export const indices = (s: string) => new Uint16Array(bytes(s))
export const units = (s: string) => Float32Array.from(new Int16Array(bytes(s)), v => v / 1000)
/** Typical build, to judge the two measurements the model has no tape line for. */
const TYPICAL: Record<Sex, { shoulders: number; forearm: number; h: number }> = { male: { shoulders: 116, forearm: 27, h: 178 }, female: { shoulders: 101, forearm: 24, h: 165 } }

/** Length of the tape around a ring of vertices. */
export function around(pos: Float32Array, ring: number[]) {
  let sum = 0
  for (let n = 1; n < ring.length; n++) { const a = ring[n - 1]! * 3, b = ring[n]! * 3; sum += Math.hypot(pos[a]! - pos[b]!, pos[a + 1]! - pos[b + 1]!, pos[a + 2]! - pos[b + 2]!) }
  return sum
}
function apply(pos: Float32Array, t: Sparse, w: number) {
  const id = indices(t.i), d = units(t.d)
  id.forEach((v, n) => { for (let k = 0; k < 3; k++) pos[v * 3 + k]! += w * d[n * 3 + k]! })
}
export function extent(pos: Float32Array) {
  let low = Infinity, high = -Infinity, wide = 0
  for (let i = 0; i < pos.length; i += 3) { low = Math.min(low, pos[i + 1]!); high = Math.max(high, pos[i + 1]!); wide = Math.max(wide, Math.hypot(pos[i]!, pos[i + 2]!)) }
  return { low, high, wide }
}
export function shapeBody(m: Model, g: Girths, sex: Sex, heightCm = TYPICAL[sex].h, kg?: number) {
  const pos = units(m.shapes[sex]), { low, high } = extent(pos), perCm = (high - low) / heightCm
  const own = (k: Spot) => around(pos, m.spots[k]!.ring), waist = own('waist')
  // what hasn't been measured follows the waist, or failing that the weight for this height
  const bmi = kg ? Math.max(15, Math.min(45, kg / (heightCm / 100) ** 2)) : 22
  const build = g.waist ? Math.sqrt((g.waist * perCm) / waist) : Math.sqrt(bmi / 22)
  if (!g.waist) apply(pos, m.weight[sex][bmi > 22 ? 'more' : 'less'], Math.min(1.2, Math.abs(bmi - 22) / 10))
  const want = Object.fromEntries((['neck', 'chest', 'waist', 'hips', 'arm', 'thigh', 'calf'] as Spot[]).map(k => [k, g[k] ? g[k]! * perCm : own(k) * build])) as Record<Spot, number>
  if (g.waist) { // the whole body gets heavier or lighter first, then each tape line is matched
    const have = own('waist'), t = m.weight[sex][want.waist > have ? 'more' : 'less'], trial = pos.slice(); apply(trial, t, 1)
    const gain = around(trial, m.spots.waist!.ring) - have
    if (Math.abs(gain) > 1e-4) apply(pos, t, Math.max(0, Math.min(1.3, (0.85 * (want.waist - have)) / gain)))
  }
  const used: Record<string, number> = {}
  // twice over, because neighbouring measurements move each other a little
  for (let pass = 0; pass < 2; pass++) for (const k of Object.keys(want) as Spot[]) {
    const s = m.spots[k]!, have = around(pos, s.ring), t = want[k] > have ? s.incr : s.decr, trial = pos.slice(); apply(trial, t, 1)
    const gain = around(trial, s.ring) - have; if (Math.abs(gain) < 1e-4) continue
    const key = `${k}${t === s.incr}`, w = Math.max(0, Math.min(2.5 - (used[key] ?? 0), (want[k] - have) / gain)); used[key] = (used[key] ?? 0) + w; apply(pos, t, w)
  }
  const scale = heightCm / TYPICAL[sex].h
  for (const k of ['shoulders', 'forearm'] as const) {
    const off = (g[k] ? g[k]! / (TYPICAL[sex][k] * scale) : build) - 1
    apply(pos, off > 0 ? m.spots[k]!.incr : m.spots[k]!.decr, Math.min(1.5, Math.abs(off) * 5))
  }
  lower(pos, new Uint8Array(bytes(m.arm)))
  egg(pos, units(m.shapes.male))
  return pos
}
/** A mannequin's head: everything above the neck is moved onto one smooth oval, so there are no eyes, nose, mouth or ears. */
function egg(pos: Float32Array, rest: Float32Array) {
  const head: number[] = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pos.length; i += 3) if (rest[i + 1]! > 7) {
    head.push(i); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, pos[i + k]!); hi[k] = Math.max(hi[k]!, pos[i + k]!) }
  }
  // narrower than the ears and shallower than the nose
  const mid = lo.map((v, k) => (v + hi[k]!) / 2), size = lo.map((v, k) => ((hi[k]! - v) / 2) * [0.86, 1, 0.9][k]!)
  for (const i of head) {
    const d = size.map((v, k) => (pos[i + k]! - mid[k]!) / v), len = Math.hypot(...d) || 1
    // eased in over the neck
    const t = Math.min(1, (rest[i + 1]! - 7) / 0.5), w = t * t * (3 - 2 * t)
    for (let k = 0; k < 3; k++) pos[i + k]! += w * (mid[k]! + (size[k]! * d[k]!) / len - pos[i + k]!)
  }
}
/** The model stands with its arms held out; this swings them down towards its sides, each about its shoulder. */
function lower(pos: Float32Array, arm: Uint8Array, by = 0.42) {
  for (const side of [-1, 1]) {
    // the shoulder joint: where the vertices only partly follow the arm
    let x = 0, y = 0, n = 0
    for (let i = 0; i < arm.length; i++) if (arm[i]! > 90 && arm[i]! < 165 && pos[i * 3]! * side > 0) { x += pos[i * 3]!; y += pos[i * 3 + 1]!; n++ }
    if (!n) continue
    x /= n; y /= n
    for (let i = 0; i < arm.length; i++) {
      if (!arm[i] || pos[i * 3]! * side <= 0) continue
      const a = -side * by * (arm[i]! / 255), dx = pos[i * 3]! - x, dy = pos[i * 3 + 1]! - y
      pos[i * 3] = x + dx * Math.cos(a) - dy * Math.sin(a); pos[i * 3 + 1] = y + dx * Math.sin(a) + dy * Math.cos(a)
    }
  }
}
/** Which way the surface faces at every vertex. */
export function normals(pos: Float32Array, tris: Uint16Array) {
  const out = new Float32Array(pos.length)
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]! * 3, b = tris[t + 1]! * 3, c = tris[t + 2]! * 3
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const i of [a, b, c]) { out[i]! += x; out[i + 1]! += y; out[i + 2]! += z }
  }
  return out
}
/** How clearly the muscles show: lean shows them, more body fat softens them. Judged from BMI until the tape gives a body fat. */
export function definition(sex: Sex, fatPct?: number, bmi?: number) {
  const lean = fatPct != null ? fatPct - (sex === 'female' ? 8 : 0) : bmi != null ? 17 + (bmi - 22) * 1.5 : 17
  return Math.max(0.3, Math.min(1.2, 1.35 - (lean - 10) * 0.04))
}
