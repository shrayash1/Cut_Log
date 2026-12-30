import { useSyncExternalStore } from 'react'
import { platform } from '../platform'
export type Theme = 'system' | 'light' | 'dark'
const dark = matchMedia('(prefers-color-scheme: dark)'), subs = new Set<() => void>()
let pref: Theme = 'system'
try { const t = localStorage.getItem('theme'); if (t === 'light' || t === 'dark') pref = t } catch { /* storage blocked: follow the system */ }
export const isDark = () => (pref === 'system' ? dark.matches : pref === 'dark')
function apply() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#1d152c' : '#e9edf4')
  platform.setTheme(isDark()); subs.forEach(f => f())
}
export function startTheme() {
  // the page showing the preview tells it which theme to use
  const host = document.documentElement.dataset.theme
  if (import.meta.env.MODE === 'demo' && pref === 'system' && (host === 'light' || host === 'dark')) pref = host
  apply(); dark.addEventListener('change', apply)
}
export function setTheme(t: Theme) { pref = t; try { localStorage.setItem('theme', t) } catch { /* applies for this visit */ } apply() }
export const useTheme = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => pref)
