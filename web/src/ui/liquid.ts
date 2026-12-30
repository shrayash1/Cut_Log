/**
 * The liquid in the tab bar: a droplet on the current tab and the round Scan button, drawn as one fluid.
 * When the droplet travels it stretches between two springs, thins in the middle and merges with Scan where they meet.
 * Nothing here touches the page, so it can run in a worker and stay smooth while the next page is being drawn.
 */
export const HEAD = 46, BAR = 80, WIDE = 512
/** Heights of the tab icons and of the Scan button, measured from the top of the drawing. */
export const REST = HEAD + 26.5, EYE = HEAD + 10
const TABS = 5, SCAN = 2, DROP = 22, STEP = 1 / 240, GRID = 3
export type Mode = 'open' | 'aim' | 'busy' | 'again'
/** Half the size of the Scan shape, and how round it is: 1 is a circle. */
const SHAPE: Record<Mode, [size: number, round: number]> = { open: [34, 1], aim: [27, 1], again: [27, 1], busy: [13.5, 0.5] }

type Point = [x: number, y: number]
type Field = (x: number, y: number) => number
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** The nearer of two distances, rounded off where they are close: this is what makes the shapes flow together. */
const join = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
class Spring {
  to: number; speed = 0
  constructor(public v: number, private k: number, private c: number) { this.to = v }
  step(dt: number) { this.speed += (this.k * (this.to - this.v) - this.c * this.speed) * dt; this.v += this.speed * dt }
  end() { this.v = this.to; this.speed = 0 }
  get still() { return Math.abs(this.to - this.v) < 0.05 && Math.abs(this.speed) < 0.5 }
}
/** The outlines of every area where the field is below zero (marching squares). */
export function outline(f: Field, x0: number, y0: number, x1: number, y1: number): Point[][] {
  const nx = Math.ceil((x1 - x0) / GRID) + 1, ny = Math.ceil((y1 - y0) / GRID) + 1, off = nx * ny, v = new Float32Array(off), next = new Int32Array(off * 2).fill(-1), loops: Point[][] = []
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const d = f(x0 + i * GRID, y0 + j * GRID); v[j * nx + i] = i && j && i < nx - 1 && j < ny - 1 ? d : Math.max(0.01, d) }
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const T = j * nx + i, B = T + nx, L = off + T, R = L + 1
    switch ((v[T]! < 0 ? 1 : 0) | (v[T + 1]! < 0 ? 2 : 0) | (v[B + 1]! < 0 ? 4 : 0) | (v[B]! < 0 ? 8 : 0)) {
      case 1: next[T] = L; break; case 2: next[R] = T; break; case 3: next[R] = L; break; case 4: next[B] = R; break; case 5: next[T] = L; next[B] = R; break; case 6: next[B] = T; break; case 7: next[B] = L; break
      case 8: next[L] = B; break; case 9: next[T] = B; break; case 10: next[R] = T; next[L] = B; break; case 11: next[R] = B; break; case 12: next[L] = R; break; case 13: next[T] = R; break; case 14: next[L] = T
    }
  }
  const at = (e: number): Point => { const down = e >= off, o = down ? e - off : e, t = v[o]! / (v[o]! - v[down ? o + nx : o + 1]!), x = x0 + (o % nx) * GRID, y = y0 + Math.floor(o / nx) * GRID; return down ? [x, y + t * GRID] : [x + t * GRID, y] }
  for (let s = 0; s < next.length; s++) if (next[s]! >= 0) { const loop: Point[] = []; for (let e = s; next[e]! >= 0;) { loop.push(at(e)); const n = next[e]!; next[e] = -1; e = n } loops.push(loop) }
  return loops
}
export class Liquid {
  private tab = 0; private x0 = 0; private w = 0; private inside = true
  private hx = new Spring(0, 430, 29); private tx = new Spring(0, 125, 18); private hy = new Spring(REST, 430, 30); private ty = new Spring(REST, 125, 18); private r = new Spring(DROP, 240, 20)
  private scan = new Spring(34, 420, 22); private round = new Spring(1, 300, 26)
  private all = [this.hx, this.tx, this.hy, this.ty, this.r, this.scan, this.round]
  private col = (i: number) => this.x0 + (this.w * (i + 0.5)) / TABS
  /** The tabs sit in the middle of a wide bar. */
  size(width: number) { this.w = Math.min(width, WIDE); this.x0 = (width - this.w) / 2; for (const s of [this.hx, this.tx]) { s.to = this.col(this.tab); s.end() } }
  go(tab: number, mode: Mode) {
    if (tab !== this.tab) this.inside = false
    this.tab = tab; const on = tab === SCAN; this.hx.to = this.tx.to = this.col(tab); this.hy.to = this.ty.to = on ? EYE : REST; this.r.to = on ? 6 : DROP; [this.scan.to, this.round.to] = SHAPE[mode]
  }
  /** Scan gives a little under a finger. */
  press() { this.scan.speed -= 240 }
  finish() { this.all.forEach(s => s.end()); this.inside = true }
  step(dt: number) {
    for (let t = dt; t > 1e-6; t -= STEP) { const h = Math.min(t, STEP); this.all.forEach(s => s.step(h)); if (!this.inside && Math.abs(this.tx.v - this.tx.to) < 20) { this.inside = true; if (this.tab === SCAN) this.scan.speed += 150 } }
    if (this.still) this.finish()
  }
  get still() { return this.all.every(s => s.still) }
  get head() { return this.hx.v }
  shape(): Point[][] {
    const ax = this.tx.v, ay = this.ty.v, bx = this.hx.v, by = this.hy.v, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, d = Math.sqrt(l)
    const front = this.r.v / (1 + d / 260), back = front * clamp(1 - d / 420, 0.45, 1), neck = Math.min(front, back) * clamp((d - 12) / 95, 0, 0.8), sx = this.col(SCAN), size = Math.max(1, this.scan.v), corner = size * clamp(this.round.v, 0, 1)
    return outline((x, y) => {
      const t = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0, thin = Math.sin(Math.PI * t), drop = Math.hypot(x - ax - dx * t, y - ay - dy * t) - (back + (front - back) * t - neck * thin * thin)
      const qx = Math.abs(x - sx) - size + corner, qy = Math.abs(y - EYE) - size + corner, scan = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner
      return join(drop, scan, 15)
    }, Math.min(ax, bx, sx - 40) - 30, 6, Math.max(ax, bx, sx + 40) + 30, HEAD + 66)
  }
}

export interface Look { hot: string; accent: string; on: string; icons: Record<number, string[]> }
export type Message = { width: number; dpr: number } | { look: Look } | { tab: number; mode: Mode; calm: boolean } | { press: true }
type Canvas = HTMLCanvasElement | OffscreenCanvas
/** Draws the liquid on a canvas and keeps it moving until it settles. Send it messages; it takes no time while nothing changes. */
export function runLiquid(canvas: Canvas): (m: Message) => void {
  const x = canvas.getContext('2d') as CanvasRenderingContext2D, l = new Liquid()
  let look: Look | null = null, dpr = 1, width = 0, last = 0, asked = 0
  function draw() {
    if (!look || !width) return
    const p = new Path2D()
    for (const loop of l.shape()) { const n = loop.length, mid = (i: number): Point => { const a = loop[i % n]!, b = loop[(i + 1) % n]!; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; p.moveTo(...mid(0)); for (let i = 1; i <= n; i++) p.quadraticCurveTo(...loop[i % n]!, ...mid(i)); p.closePath() }
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, width, HEAD + BAR)
    const g = x.createLinearGradient(0, HEAD - 26, 0, HEAD + 52); g.addColorStop(0, look.hot); g.addColorStop(0.55, look.accent); x.fillStyle = g; x.fill(p)
    // icons turn dark exactly where the liquid covers them
    x.save(); x.clip(p); x.strokeStyle = look.on; x.lineWidth = 2.5; x.lineCap = x.lineJoin = 'round'; const w = Math.min(width, WIDE), x0 = (width - w) / 2
    for (const [i, paths] of Object.entries(look.icons)) { x.save(); x.translate(x0 + (w * (Number(i) + 0.5)) / TABS, REST); x.scale(25 / 24, 25 / 24); x.translate(-12, -12); for (const d of paths) x.stroke(new Path2D(d)); x.restore() }
    x.restore()
  }
  const frame = (t: number) => { asked = 0; l.step(last ? Math.min(0.034, (t - last) / 1000) : 1 / 60); last = t; draw(); if (l.still) last = 0; else wake() }
  const wake = () => { asked ||= requestAnimationFrame(frame) }
  return m => {
    if ('width' in m) { ({ width, dpr } = m); canvas.width = width * dpr; canvas.height = (HEAD + BAR) * dpr; l.size(width); draw() }
    else if ('look' in m) { look = m.look; draw() }
    else if ('press' in m) { l.press(); wake() }
    else { l.go(m.tab, m.mode); if (m.calm) { l.finish(); draw() } else wake() }
  }
}
