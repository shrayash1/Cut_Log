/** What the centre button does while Scan is open. Scan sets it, the bar shows it. */
import { useSyncExternalStore } from 'react'
export type Shutter = { mode: 'aim' | 'busy' | 'again'; press: () => void }
let now: Shutter | null = null
const subs = new Set<() => void>()
export function setShutter(s: Shutter | null) { now = s; subs.forEach(f => f()) }
export const useShutter = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => now)
