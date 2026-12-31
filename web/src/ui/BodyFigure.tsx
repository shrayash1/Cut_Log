/** A lifelike figure built from tape measurements: change a number and the shape follows. Drag to turn it.
    The model is MakeHuman's (CC0). */
import { useEffect, useRef, useState } from 'react'
import type { Girths } from '../core/body'
import type { Sex } from '../core/types'
import { painter } from './bodyGl'
import { definition, extent, indices, normals, shapeBody, units, type Model, type Spot } from './bodyShape'

export type { Spot }
interface Label { spot: Spot; side: 'l' | 'r'; row: number }
/** Where each number sits beside the figure, as a share of its height. */
export const LABELS: Label[] = [{ spot: 'shoulders', side: 'l', row: 0.12 }, { spot: 'chest', side: 'l', row: 0.27 }, { spot: 'arm', side: 'l', row: 0.42 }, { spot: 'thigh', side: 'l', row: 0.6 }, { spot: 'neck', side: 'r', row: 0.07 }, { spot: 'waist', side: 'r', row: 0.23 }, { spot: 'forearm', side: 'r', row: 0.38 }, { spot: 'hips', side: 'r', row: 0.53 }, { spot: 'calf', side: 'r', row: 0.74 }]
let loaded: Promise<Model> | undefined

export function BodyFigure({ girths, sex, heightCm, kg, fatPct, view, onTurn, label, theme }: { girths: Girths; sex: Sex; heightCm?: number; kg?: number; fatPct?: number; view: number; onTurn: (rad: number) => void; label: string; theme: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), now = useRef(view), drag = useRef<{ x: number; from: number } | null>(null), [model, setModel] = useState<Model>()
  useEffect(() => { void (loaded ??= import('./bodyModel.json').then(m => m.default as unknown as Model)).then(setModel) }, [])
  const shape = JSON.stringify(girths)
  useEffect(() => {
    if (!model) return
    const c = canvas.current!
    const tris = indices(model.tris), pos = shapeBody(model, JSON.parse(shape) as Girths, sex, heightCm, kg), { low, high, wide } = extent(pos)
    const body = painter(tris, units(model.shapes.male), definition(sex, fatPct, kg && heightCm ? kg / (heightCm / 100) ** 2 : undefined))
    body?.set(pos, normals(pos, tris))
    let id = 0
    const draw = (turn: number) => {
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w || !h) return
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
      const x = c.getContext('2d')!; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h); if (!body) return
      const k = Math.min((h - 24) / (high - low), (w * 0.9) / (wide * 2)), mid = (low + high) / 2, sin = Math.sin(turn), cos = Math.cos(turn)
      body.draw(c.width, c.height, turn, k * dpr, mid)
      // a soft glow around the outline
      x.shadowColor = 'rgba(60, 190, 220, .55)'; x.shadowBlur = 16 * dpr; x.drawImage(body.canvas, 0, 0, w, h); x.shadowBlur = 0
      // the leader lines only make sense from the front
      const show = Math.max(0, (cos - 0.75) / 0.25); if (show > 0) for (const l of LABELS) if (girths[l.spot]) {
        const i = model.spots[l.spot]!.at * 3, sx = w / 2 + (pos[i]! * cos + pos[i + 2]! * sin) * k, sy = h / 2 - (pos[i + 1]! - mid) * k, y = l.row * h + 22, left = l.side === 'l', edge = left ? w * 0.2 : w * 0.8
        x.globalAlpha = show * 0.7; x.strokeStyle = 'rgba(190, 235, 245, .8)'; x.lineWidth = 1; x.beginPath(); x.moveTo(left ? 0 : w, y); x.lineTo(edge, y); x.lineTo(sx, sy); x.stroke(); x.globalAlpha = show; x.fillStyle = '#fff'; x.beginPath(); x.arc(sx, sy, 3, 0, 7); x.fill()
      }
      x.globalAlpha = 1
    }
    const go = () => { const d = view - now.current; now.current = Math.abs(d) < 0.01 || drag.current || matchMedia('(prefers-reduced-motion: reduce)').matches ? view : now.current + d * 0.16; draw(now.current); if (now.current !== view) id = requestAnimationFrame(go) }
    go(); const ro = new ResizeObserver(() => draw(now.current)); ro.observe(c)
    return () => { cancelAnimationFrame(id); ro.disconnect(); body?.close() }
  }, [model, shape, sex, heightCm, kg, fatPct, view, theme])
  return <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full touch-pan-y cursor-grab active:cursor-grabbing"
    onPointerDown={e => { drag.current = { x: e.clientX, from: now.current }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={e => { if (drag.current) onTurn(drag.current.from + (e.clientX - drag.current.x) * 0.012) }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} />
}
