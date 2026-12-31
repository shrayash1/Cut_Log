/** Turns the stored human model into one with a person's tape measurements. */
import type { Girths } from '../core/body'
import type { Sex } from '../core/types'

export type Spot = keyof Girths
interface Sparse { i: string; d: string }
export interface Model { arm: string; clothes: Record<Sex, string>; tris: string; shapes: Record<Sex, string>; weight: Record<Sex, { more: Sparse; less: Sparse }>; spots: Record<string, { ring: number[]; at: number; incr: Sparse; decr: Sparse }> }
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer
export const indices = (s: string) => new Uint16Array(bytes(s))
const units = (s: string) => Float32Array.from(new Int16Array(bytes(s)), v => v / 1000)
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
export function shapeBody(m: Model, g: Girths, sex: Sex, heightCm = TYPICAL[sex].h) {
  const pos = units(m.shapes[sex]), { low, high } = extent(pos), perCm = (high - low) / heightCm
  const own = (k: Spot) => around(pos, m.spots[k]!.ring), waist = own('waist')
  // what hasn't been measured follows the waist, so the body stays in proportion
  const build = g.waist ? Math.sqrt((g.waist * perCm) / waist) : 1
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
  return pos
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
/** Per vertex: how much it stands out from its neighbours (brighter) or sits in a fold (darker), and how far inside the shorts it is.
    This is what lets the muscles read. */
export function paint(pos: Float32Array, nor: Float32Array, tris: Uint16Array, shorts: string) {
  const n = pos.length / 3, sum = new Float32Array(n * 3), count = new Uint16Array(n), cloth = units(shorts), out = new Float32Array(n * 2)
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = tris[t + e]!, b = tris[t + ((e + 1) % 3)]!
    for (let k = 0; k < 3; k++) { sum[a * 3 + k]! += pos[b * 3 + k]!; sum[b * 3 + k]! += pos[a * 3 + k]! }
    count[a]!++; count[b]!++
  }
  let bulge = new Float32Array(n)
  for (let i = 0; i < n; i++) if (count[i]) { const l = Math.hypot(nor[i * 3]!, nor[i * 3 + 1]!, nor[i * 3 + 2]!) || 1; for (let k = 0; k < 3; k++) bulge[i]! += ((pos[i * 3 + k]! - sum[i * 3 + k]! / count[i]!) * nor[i * 3 + k]!) / l }
  // spread it a little, so it follows muscles rather than single points
  for (let pass = 0; pass < 3; pass++) {
    const next = bulge.slice(), seen = new Uint16Array(n).fill(1)
    for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) { const a = tris[t + e]!, b = tris[t + ((e + 1) % 3)]!; next[a]! += bulge[b]!; seen[a]!++ }
    bulge = next.map((v, i) => v / seen[i]!)
  }
  for (let i = 0; i < n; i++) { out[i * 2] = Math.max(0.6, Math.min(1.3, 1 + bulge[i]! * 34)); out[i * 2 + 1] = cloth[i]! }
  return out
}
