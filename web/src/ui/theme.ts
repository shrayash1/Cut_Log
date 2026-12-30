import { useSyncExternalStore } from 'react'
import { platform } from '../platform'
import { motion } from './motion'
export type Theme = 'system' | 'light' | 'dark'
const dark = matchMedia('(prefers-color-scheme: dark)'), subs = new Set<() => void>()
let pref: Theme = 'dark'
try { const t = localStorage.getItem('theme'); if (t === 'light' || t === 'dark' || t === 'system') pref = t } catch { /* storage blocked: keep the dark default */ }
export const isDark = () => (pref === 'system' ? dark.matches : pref === 'dark')
function apply() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#000000' : '#eef1f4')
  platform.setTheme(isDark()); subs.forEach(f => f())
}
export function startTheme() {
  apply(); dark.addEventListener('change', apply)
}
/** Switches theme; from a tap, the new one spreads out from that point. */
export function setTheme(t: Theme, from?: { x: number; y: number }) {
  const was = isDark(); pref = t
  try { localStorage.setItem('theme', t) } catch { /* applies for this visit */ }
  if (!from || was === isDark() || !motion() || !document.startViewTransition) return apply()
  const { x, y } = from, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(apply).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 700, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { /* interrupted: the theme is already applied */ })
}
export const useTheme = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => pref)
