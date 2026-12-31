/** Where the muscles are, drawn as shapes over the unmorphed male body: front on the left half, back on the right.
    Points are [x, y] in decimetres for one side of the body (it is mirrored). Red fills a muscle, green outlines it. */
type Shape = [strength: number, points: string]
const BOTH: Shape[] = [ // seen from either side: shoulder and forearm
  [0.95, '1.35,5.85 1.95,6.12 2.45,5.72 2.72,5.0 2.4,4.9 1.95,5.3 1.55,5.55'],
  [0.65, '3.45,4.05 3.95,3.82 4.55,3.1 4.75,2.62 4.4,2.72 3.85,3.2 3.45,3.65'],
]
const FRONT: Shape[] = [
  [1.25, '0.07,5.38 0.75,5.52 1.45,5.3 1.82,4.85 1.5,4.25 0.95,3.88 0.3,3.9 0.07,4.15'], // chest
  [0.55, '0.22,6.7 0.55,6.35 1.25,5.98 0.6,5.8 0.3,5.98'], [0.5, '0.42,7.0 0.56,6.9 0.18,5.95 0.06,6.05'], // top of the back, neck
  [0.9, '2.2,5.0 2.65,5.02 3.12,4.6 3.36,4.18 3.08,4.02 2.66,4.3 2.3,4.66'], // biceps
  [0.8, '0.06,3.7 0.3,3.76 0.58,3.66 0.58,3.25 0.06,3.25'], [0.8, '0.06,3.14 0.6,3.14 0.6,2.64 0.06,2.64'], [0.75, '0.06,2.53 0.58,2.53 0.55,2.03 0.06,2.03'], [0.6, '0.06,1.92 0.53,1.92 0.4,1.1 0.12,0.6 0.06,0.6'], // abs
  [0.55, '0.98,3.98 1.45,3.82 1.05,3.62'], [0.55, '0.9,3.55 1.38,3.38 0.95,3.17'], [0.55, '0.82,3.1 1.3,2.95 0.86,2.72'], // ribs
  [0.55, '0.72,2.55 1.12,2.8 1.3,2.15 1.45,1.3 1.05,0.95 0.72,1.6'], // side of the waist
  [0.6, '1.48,1.02 1.66,0.86 1.05,-1.3 0.82,-2.95 0.66,-2.82 0.8,-1.2'], // sartorius
  [1.2, '1.28,0.35 1.55,-0.35 1.6,-1.7 1.4,-2.75 1.18,-2.65 1.02,-1.4 1.08,-0.25'], // front of the thigh
  [1.0, '1.68,0.3 1.9,-0.55 1.9,-1.75 1.66,-2.85 1.6,-1.9 1.68,-0.7'], // outer thigh
  [1.05, '0.95,-1.85 1.12,-2.45 1.18,-3.05 0.95,-3.12 0.76,-2.6'], // inner knee
  [0.55, '0.28,0.0 0.95,0.2 0.88,-0.9 0.6,-1.7 0.42,-0.8'], // inner thigh
  [0.8, '1.62,-3.85 1.9,-4.25 2.05,-5.3 2.02,-6.3 1.82,-5.5 1.55,-4.55'], [0.7, '1.28,-3.95 1.46,-4.55 1.58,-5.55 1.34,-5.05 1.2,-4.4'], // shins
]
const BACK: Shape[] = [
  [0.95, '0.05,7.0 0.4,6.45 1.55,5.9 0.9,5.2 0.35,4.3 0.05,3.55'], // trapezius
  [0.75, '0.62,5.15 1.45,5.38 1.6,4.55 0.9,4.42'], // shoulder blade
  [0.85, '1.55,4.35 1.35,3.2 0.78,2.1 0.34,1.6 0.34,2.9 0.6,4.05'], // lats
  [0.65, '0.07,3.3 0.3,3.0 0.34,1.6 0.07,1.25'], // lower back
  [0.9, '2.15,5.08 2.72,5.14 3.28,4.42 3.25,4.02 2.82,4.14 2.34,4.66'], // triceps
  [1.1, '0.07,1.2 0.9,1.52 1.66,0.9 1.6,0.0 1.0,-0.45 0.18,-0.25'], // seat
  [0.9, '1.32,-0.65 1.76,-0.8 1.82,-2.2 1.66,-3.15 1.44,-2.3'], [0.9, '0.58,-0.6 1.16,-0.72 1.32,-2.2 1.18,-3.1 0.84,-2.2'], // hamstrings
  [1.0, '1.66,-3.65 2.02,-4.1 2.02,-5.0 1.72,-5.35 1.6,-4.5'], [1.0, '1.18,-3.68 1.52,-3.9 1.56,-4.9 1.36,-5.18 1.12,-4.4'], // calves
]
/** The patch of the body the picture covers, per half. */
export const SPAN = { x: 6, low: -8.5, high: 9.5 }

export function muscleMap() {
  const half = 512, size = 1024, canvas = document.createElement('canvas'); canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.globalCompositeOperation = 'lighter'
  for (const [side, shapes] of [[0, [...FRONT, ...BOTH]], [1, [...BACK, ...BOTH]]] as const) for (const [strength, text] of shapes) {
    const pts = text.split(' ').map(p => { const [x, y] = p.split(',').map(Number); return [(side + x! / SPAN.x) * half, (1 - (y! - SPAN.low) / (SPAN.high - SPAN.low)) * size] as const })
    const path = new Path2D(), mid = (i: number) => { const a = pts[i % pts.length]!, b = pts[(i + 1) % pts.length]!; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const }
    path.moveTo(...mid(0))
    for (let i = 1; i <= pts.length; i++) { const p = pts[i % pts.length]!; path.quadraticCurveTo(p[0], p[1], ...mid(i)) }
    const ys = pts.map(p => p[1]), fill = g.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys)), red = (v: number) => `rgb(${Math.round(Math.min(1, v * strength / 1.25) * 255)},0,0)`
    // brighter towards the lower edge, where a muscle bulges
    fill.addColorStop(0, red(0.4)); fill.addColorStop(0.75, red(1)); fill.addColorStop(1, red(0.6))
    g.filter = 'blur(3px)'; g.fillStyle = fill; g.fill(path)
    g.filter = 'blur(1px)'; g.strokeStyle = `rgb(0,${Math.round(Math.min(1, strength) * 255)},0)`; g.lineWidth = 2.5; g.stroke(path)
  }
  return canvas
}
