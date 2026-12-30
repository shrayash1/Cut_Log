/** One meal in the diary. Swipe left deletes, right logs it again, press and hold lifts it to another meal. The sheet it opens has the same actions as buttons. */
import { useEffect, useRef } from 'react'
import { sumEntries } from '../core/nutrition'
import type { Doc } from '../data/db'
import { fmt } from '../ui/kit'
import { MiniPlate } from '../ui/Plate'
import { collapse } from '../ui/motion'
import { Macros } from './food'

const HOLD = 420, FAR = 90
interface Props { entry: Doc<'entry'>; onOpen: () => void; onDelete: () => void; onAgain: () => void; onOver: (y: number | null) => void; onDrop: (y: number) => void }
export function MealRow({ entry: e, onOpen, onDelete, onAgain, onOver, onDrop }: Props) {
  const wrap = useRef<HTMLDivElement>(null), s = useRef({ x: 0, y: 0, top: 0, dx: 0, py: 0, id: -1, mode: '' as '' | 'swipe' | 'lift' | 'off', hold: 0, frame: 0, moved: false }), n = sumEntries([e])
  const card = () => wrap.current!.querySelector('button')!
  const mode = (m: '' | 'swipe' | 'lift' | 'off') => { s.current.mode = m; if (m === 'swipe' || m === 'lift') wrap.current!.dataset.drag = m; else delete wrap.current!.dataset.drag }
  function follow() {
    const c = s.current; if (c.mode !== 'lift') return
    const edge = c.py < 90 ? -9 : c.py > innerHeight - 130 ? 9 : 0; if (edge) scrollBy(0, edge)
    card().style.transform = `translateY(${c.py - c.y + scrollY - c.top}px) scale(1.03)`; onOver(c.py); c.frame = requestAnimationFrame(follow)
  }
  function reset() { const c = s.current; clearTimeout(c.hold); cancelAnimationFrame(c.frame); if (c.mode === 'lift') onOver(null); mode(''); c.id = -1; card().style.transform = '' }
  useEffect(() => {
    // once lifted, the finger moves the row and not the page
    const el = wrap.current!, stop = (ev: TouchEvent) => { if (s.current.mode === 'lift') ev.preventDefault() }
    el.addEventListener('touchmove', stop, { passive: false }); return () => { el.removeEventListener('touchmove', stop); clearTimeout(s.current.hold); cancelAnimationFrame(s.current.frame) }
  }, [])
  return (
    <div ref={wrap} className="mrow -mx-2" onContextMenu={ev => { if (s.current.id !== -1) ev.preventDefault() }}
      onPointerDown={ev => {
        if (ev.button !== 0 || s.current.id !== -1) return
        const c = s.current; Object.assign(c, { x: ev.clientX, y: ev.clientY, py: ev.clientY, top: scrollY, dx: 0, id: ev.pointerId, moved: false }); mode('')
        c.hold = window.setTimeout(() => { c.moved = true; mode('lift'); try { wrap.current!.setPointerCapture(c.id); navigator.vibrate?.(10) } catch { /* no haptics here */ } follow() }, HOLD)
      }}
      onPointerMove={ev => {
        const c = s.current; if (ev.pointerId !== c.id) return
        const dx = ev.clientX - c.x, dy = ev.clientY - c.y; c.py = ev.clientY
        if (!c.mode && Math.hypot(dx, dy) > 10) { clearTimeout(c.hold); const side = Math.abs(dx) > Math.abs(dy) * 1.2; mode(side ? 'swipe' : 'off'); if (side) { c.moved = true; try { wrap.current!.setPointerCapture(c.id) } catch { /* pointer already gone */ } } }
        if (c.mode === 'swipe') { c.dx = Math.max(-150, Math.min(150, dx)); card().style.transform = `translateX(${c.dx}px)` }
      }}
      onPointerUp={ev => {
        const c = s.current; if (ev.pointerId !== c.id) return
        const was = c.mode, dx = c.dx; reset()
        if (was === 'swipe' && dx < -FAR) collapse(wrap.current!, onDelete); else if (was === 'swipe' && dx > FAR) onAgain(); else if (was === 'lift') onDrop(ev.clientY)
      }}
      onPointerCancel={ev => { if (ev.pointerId === s.current.id) reset() }}
      onClickCapture={ev => { if (s.current.moved) { ev.preventDefault(); ev.stopPropagation(); s.current.moved = false } }}>
      <p aria-hidden><span>Log again</span><span>Delete</span></p>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-ctl p-2 text-left">
        <MiniPlate n={n} photo={e.photo} />
        <span className="min-w-0 flex-1"><span className="line-clamp-2 leading-snug font-medium">{e.name}</span><Macros n={n} className="mt-0.5" /></span><span className="num text-xl">{fmt(n.kcal)}</span>
      </button>
    </div>
  )
}
