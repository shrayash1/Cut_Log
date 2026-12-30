/** Motion that answers something the person did. All of it is off when the system asks for less movement. */
import { useEffect, useRef, useState } from 'react'
const calm = matchMedia('(prefers-reduced-motion: reduce)')
export const motion = () => !calm.matches

/** A number that counts to its new value. */
export function useTween(to: number, ms = 700) {
  const [v, set] = useState(to), now = useRef(to)
  useEffect(() => {
    const from = now.current; if (from === to) return
    if (!motion()) { now.current = to; set(to); return }
    const t0 = performance.now(); let id = 0
    const step = (t: number) => { const k = Math.min(1, (t - t0) / ms); now.current = k === 1 ? to : from + (to - from) * (1 - (1 - k) ** 3); set(now.current); if (k < 1) id = requestAnimationFrame(step) }
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id)
  }, [to, ms])
  return v
}
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#%&*+?'
/** Letters settle into the text from left to right. */
export function useDecode(text: string, ms = 450) {
  const [s, set] = useState(text)
  useEffect(() => {
    if (!motion()) { set(text); return }
    const t0 = performance.now(); let id = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), done = Math.floor(k * text.length)
      set(k === 1 ? text : [...text].map((c, i) => (i < done || !/[A-Za-z0-9]/.test(c) ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''))
      if (k < 1) id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id)
  }, [text, ms])
  return s
}
/** Closes an element to nothing, then runs `then`. */
export function collapse(el: HTMLElement, then: () => void) {
  if (!motion()) return then()
  el.style.height = `${el.offsetHeight}px`; el.getBoundingClientRect(); el.style.height = '0'; el.style.opacity = '0'
  setTimeout(then, 290)
}
