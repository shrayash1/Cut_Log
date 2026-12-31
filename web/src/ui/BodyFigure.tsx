/** A sculpted figure built from tape measurements: change a number and the shape follows. Drag to turn it. */
import { useEffect, useRef } from 'react'
import type { Girths } from '../core/body'
import type { Sex } from '../core/types'

type V = [number, number, number]
interface Ring { c: V; rx: number; rz: number }
export type Spot = keyof Girths
/** Typical build, used for anything not measured yet. */
const TYPICAL: Record<Sex, Required<Girths> & { h: number }> = {
  male: { h: 178, neck: 38, shoulders: 116, chest: 99, waist: 86, hips: 98, arm: 32, forearm: 27, thigh: 56, calf: 37 },
  female: { h: 165, neck: 32, shoulders: 101, chest: 91, waist: 75, hips: 99, arm: 28, forearm: 24, thigh: 57, calf: 36 },
}
/** Half-width of an ellipse from the length around it, for a given depth-to-width ratio (Ramanujan). */
const half = (around: number, k: number) => around / (Math.PI * (3 * (1 + k) - Math.sqrt((3 + k) * (1 + 3 * k))))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Fills in rings between the measured ones, on a curve that passes through them without creases. */
function smooth(keys: Ring[], n: number): Ring[] {
  return Array.from({ length: n }, (_, i) => {
    const at = (i / (n - 1)) * (keys.length - 1), j = Math.min(keys.length - 2, Math.floor(at)), t = at - j
    const k = (d: number) => keys[Math.max(0, Math.min(keys.length - 1, j + d))]!
    // Catmull-Rom through the four keys around this point
    const f = (v: (r: Ring) => number) => { const a = v(k(-1)), b = v(k(0)), c = v(k(1)), d = v(k(2)); return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))) }
    return { c: [f(r => r.c[0]), f(r => r.c[1]), f(r => r.c[2])], rx: Math.max(0.2, f(r => r.rx)), rz: Math.max(0.2, f(r => r.rz)) }
  })
}
export function buildBody(g: Girths, sex: Sex, heightCm = TYPICAL[sex].h) {
  const typ = TYPICAL[sex], H = heightCm, s = H / typ.h, build = Math.sqrt((g.waist ?? typ.waist * s) / (typ.waist * s)), v = (k: Spot) => g[k] ?? typ[k] * s * (k === 'waist' ? 1 : build), y = (f: number) => f * H
  const ring = (f: number, rx: number, k: number, z = 0): Ring => ({ c: [0, y(f), z], rx, rz: rx * k })
  const waist = half(v('waist'), 0.76), hips = half(v('hips'), 0.74), chest = half(v('chest'), 0.68), neck = half(v('neck'), 0.95), shoulder = half(v('shoulders'), 0.42) * 0.84
  const torso = smooth([ring(0.468, hips * 0.62, 0.8), ring(0.5, hips * 0.97, 0.76), ring(0.525, hips, 0.74), ring(0.575, mix(hips, waist, 0.6), 0.75), ring(0.62, waist, 0.76, 0.4), ring(0.675, mix(waist, chest, 0.55), 0.72, 0.6), ring(0.725, chest, 0.68, 0.8), ring(0.775, mix(chest, shoulder, 0.55), 0.6), ring(0.812, shoulder * 0.94, 0.5), ring(0.834, shoulder * 0.62, 0.56), ring(0.85, neck * 1.2, 0.9), ring(0.868, neck, 0.95, 0.6), ring(0.885, neck * 0.98, 0.98, 1.2)], 40)
  const hr = H * 0.044, head = smooth([ring(0.878, hr * 0.72, 1.05, 1.6), ring(0.895, hr * 0.92, 1.12, 2), ring(0.925, hr, 1.22, 1.6), ring(0.955, hr * 1.02, 1.24, 0.8), ring(0.98, hr * 0.82, 1.24, 0.2), ring(0.995, hr * 0.42, 1.2), ring(1, 0.3, 1)], 14)
  const limb = (side: number, keys: [f: number, x: number, z: number, r: number, k: number][], n: number) => smooth(keys.map(([f, x, z, r, k]) => ({ c: [side * x, y(f), z], rx: r, rz: r * k })), n)
  const arm = half(v('arm'), 1), fore = half(v('forearm'), 1), wrist = fore * 0.62, sx = shoulder * 0.93, out = H * 0.075, hang = Math.max(sx + out * 0.4, hips + fore + 3)
  const arms = [-1, 1].map(d => limb(d, [[0.822, sx * 0.86, 0, arm * 0.55, 1], [0.8, sx * 0.97, 0, arm * 1.18, 1], [0.76, sx + 1.4, 0, arm * 1.1, 1.05], [0.69, mix(sx, hang, 0.5), -0.4, arm, 1.08], [0.63, mix(sx, hang, 0.8), -0.2, fore * 0.98, 1], [0.595, hang, 0.4, fore, 1], [0.53, hang + out * 0.3, 1.6, mix(fore, wrist, 0.6), 0.95], [0.485, hang + out * 0.42, 2.4, wrist, 0.8], [0.455, hang + out * 0.46, 2.8, wrist * 1.25, 1.35], [0.425, hang + out * 0.45, 3, wrist * 0.95, 1.3], [0.395, hang + out * 0.42, 3, 0.6, 1.6]], 34))
  const thigh = half(v('thigh'), 1.05), calf = half(v('calf'), 1.05), knee = mix(thigh, calf, 0.72) * 0.86, ankle = calf * 0.6, lx = Math.max(thigh * 1.03, hips * 0.5)
  const legs = [-1, 1].map(d => limb(d, [[0.5, lx * 0.96, 0, thigh * 0.94, 1.05], [0.455, lx, 0, thigh, 1.05], [0.38, lx * 0.98, 0, mix(thigh, knee, 0.5), 1.05], [0.285, lx * 0.92, 0.3, knee, 1.05], [0.21, lx * 0.92, -1.2, calf, 1.05], [0.12, lx * 0.9, -0.9, mix(calf, ankle, 0.65), 1.05], [0.055, lx * 0.9, -0.4, ankle, 1.1], [0.032, lx * 0.93, 2.4, ankle * 1.12, 1.9], [0.012, lx * 0.96, 4.6, ankle * 1.3, 2.5], [0, lx * 0.96, 4.8, ankle * 1.2, 2.45]], 36))
  const at = (rs: Ring[], f: number) => rs.reduce((a, b) => (Math.abs(b.c[1] - y(f)) < Math.abs(a.c[1] - y(f)) ? b : a)), front = (r: Ring, x = 0): V => [r.c[0] + x * r.rx, r.c[1], r.c[2] + r.rz * Math.sqrt(1 - x * x)]
  const spots: Record<Spot, V> = {
    neck: front(at(torso, 0.868)), shoulders: front(at(arms[0]!, 0.795), -0.3), chest: front(at(torso, 0.725), -0.45), waist: front(at(torso, 0.62), 0.05), hips: front(at(torso, 0.525), 0.3),
    arm: front(at(arms[0]!, 0.69)), forearm: front(at(arms[1]!, 0.595)), thigh: front(at(legs[0]!, 0.43)), calf: front(at(legs[1]!, 0.21)),
  }
  return { parts: [torso, head, ...arms, ...legs].map((rings, i) => ({ rings, seg: i < 2 ? 48 : 30 })), spots, H, wide: hang + out * 0.46 + wrist }
}
/** One light from the upper left, in front: how bright a piece is, and how much it glints. Both 0 to 1. */
const LIGHT: V = [-0.48, 0.5, 0.72]
export function shade([x, y, z]: V) {
  const d = Math.max(0, x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2])
  return { lit: 0.22 + 0.78 * d, glint: d ** 24 }
}
/** A corner on screen: position, depth (larger is nearer) and colour. */
export interface Dot { x: number; y: number; z: number; rgb: V }
/** Fills a triangle pixel by pixel, keeping the nearest, with the colour blended between its corners. */
export function triangle(px: Uint8ClampedArray, depth: Float32Array, w: number, h: number, a: Dot, b: Dot, c: Dot) {
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y); if (!area) return
  const x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x))), y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
  for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= x1; x++) {
    const sx = x + 0.5, sy = y + 0.5
    const u = ((b.x - sx) * (c.y - sy) - (c.x - sx) * (b.y - sy)) / area, v = ((c.x - sx) * (a.y - sy) - (a.x - sx) * (c.y - sy)) / area, t = 1 - u - v
    if (u < -1e-4 || v < -1e-4 || t < -1e-4) continue
    const i = y * w + x, z = u * a.z + v * b.z + t * c.z; if (z <= depth[i]!) continue
    depth[i] = z
    for (let k = 0; k < 3; k++) px[i * 4 + k] = u * a.rgb[k]! + v * b.rgb[k]! + t * c.rgb[k]!
    px[i * 4 + 3] = 255
  }
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as V
interface Label { spot: Spot; side: 'l' | 'r'; row: number }
/** Where each number sits beside the figure, as a share of its height. */
export const LABELS: Label[] = [{ spot: 'shoulders', side: 'l', row: 0.12 }, { spot: 'chest', side: 'l', row: 0.27 }, { spot: 'arm', side: 'l', row: 0.42 }, { spot: 'thigh', side: 'l', row: 0.6 }, { spot: 'neck', side: 'r', row: 0.07 }, { spot: 'waist', side: 'r', row: 0.23 }, { spot: 'forearm', side: 'r', row: 0.38 }, { spot: 'hips', side: 'r', row: 0.53 }, { spot: 'calf', side: 'r', row: 0.74 }]

export function BodyFigure({ girths, sex, heightCm, view, onTurn, label, theme }: { girths: Girths; sex: Sex; heightCm?: number; view: number; onTurn: (rad: number) => void; label: string; theme: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), now = useRef(view), drag = useRef<{ x: number; from: number } | null>(null)
  useEffect(() => {
    const c = canvas.current!, body = buildBody(girths, sex, heightCm), css = getComputedStyle(document.documentElement), color = (k: string) => css.getPropertyValue(k).trim(), skin = rgb(color('--kcal')), ink = color('--soft'), dark = document.documentElement.dataset.theme !== 'light'
    // the shadow side stays the same teal, only deeper, so it reads as one solid thing
    const deep = skin.map(v => v * (dark ? 0.16 : 0.34)) as V
    let id = 0
    const draw = (turn: number) => {
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w || !h) return
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
      const x = c.getContext('2d')!; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h)
      const k = Math.min((h - 16) / body.H, (w * 0.56) / (body.wide * 2)), sin = Math.sin(turn), cos = Math.cos(turn), top = (h - body.H * k) / 2, tilt = 0.05
      const p = ([a, b, z]: V): V => { const rx = a * cos + z * sin, rz = -a * sin + z * cos; return [w / 2 + rx * k, top + (body.H - b) * k + rz * k * tilt, rz] }
      const W = c.width, Ht = c.height, img = x.createImageData(W, Ht), depth = new Float32Array(W * Ht).fill(-Infinity)
      for (const { rings, seg } of body.parts) {
        const dots = rings.map((r, i) => Array.from({ length: seg }, (_, q): Dot => {
          const t = (q / seg) * Math.PI * 2
          // which way the surface faces here: outward around the ring, leaning as the body narrows or widens
          let nx = Math.cos(t) / r.rx, nz = Math.sin(t) / r.rz; const n = Math.hypot(nx, nz); nx /= n; nz /= n
          const lo = rings[Math.max(0, i - 1)]!, hi = rings[Math.min(rings.length - 1, i + 1)]!, out = (o: Ring) => (o.c[0] + Math.cos(t) * o.rx) * nx + (o.c[2] + Math.sin(t) * o.rz) * nz
          const ny = Math.max(-2.5, Math.min(2.5, -(out(hi) - out(lo)) / (hi.c[1] - lo.c[1] || 1e-3))), len = Math.hypot(1, ny)
          const normal: V = [(nx * cos + nz * sin) / len, ny / len, (-nx * sin + nz * cos) / len]
          const { lit, glint } = shade(normal), rim = (1 - Math.max(0, normal[2])) ** 3 * 0.35
          const [sx, sy, sz] = p([r.c[0] + Math.cos(t) * r.rx, r.c[1], r.c[2] + Math.sin(t) * r.rz])
          return { x: sx * dpr, y: sy * dpr, z: sz, rgb: skin.map((v, k) => mix(mix(deep[k]!, v, Math.min(1, lit + rim)), 255, glint * 0.3)) as V }
        }))
        for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
          const a = dots[i]![j]!, b = dots[i]![(j + 1) % seg]!, d = dots[i + 1]![j]!, e = dots[i + 1]![(j + 1) % seg]!
          triangle(img.data, depth, W, Ht, a, b, e); triangle(img.data, depth, W, Ht, a, e, d)
        }
      }
      x.globalAlpha = 1; x.putImageData(img, 0, 0)
      // the leader lines only make sense from the front
      const show = Math.max(0, (cos - 0.75) / 0.25); if (show > 0) for (const l of LABELS) if (girths[l.spot]) {
        const [sx, sy] = p(body.spots[l.spot]), y = l.row * h + 30, left = l.side === 'l', edge = left ? w * 0.2 : w * 0.8
        x.globalAlpha = show * 0.7; x.strokeStyle = ink; x.lineWidth = 1; x.beginPath(); x.moveTo(left ? 0 : w, y); x.lineTo(edge, y); x.lineTo(sx, sy); x.stroke(); x.globalAlpha = show; x.fillStyle = color('--ink'); x.beginPath(); x.arc(sx, sy, 3, 0, 7); x.fill()
      }
      x.globalAlpha = 1
    }
    const go = () => { const d = view - now.current; now.current = Math.abs(d) < 0.01 || drag.current || matchMedia('(prefers-reduced-motion: reduce)').matches ? view : now.current + d * 0.16; draw(now.current); if (now.current !== view) id = requestAnimationFrame(go) }
    go(); const ro = new ResizeObserver(() => draw(now.current)); ro.observe(c)
    return () => { cancelAnimationFrame(id); ro.disconnect() }
  }, [girths, sex, heightCm, view, theme])
  return <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full touch-pan-y cursor-grab active:cursor-grabbing"
    onPointerDown={e => { drag.current = { x: e.clientX, from: now.current }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={e => { if (drag.current) onTurn(drag.current.from + (e.clientX - drag.current.x) * 0.012) }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} />
}
