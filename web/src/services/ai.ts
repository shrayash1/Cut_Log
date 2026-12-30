/** Which AI answers: the person's own, if they connected one in Profile, otherwise Cut Log's server, which uses Gemini. */
import { useSyncExternalStore } from 'react'
import { platform } from '../platform'
import { forgetKey, loadKey, type OwnAi, saveKey } from './aiKey'
import { backend } from './backend'
import { checkKey, ownClient } from './ownAi'

let own: OwnAi | null = null, client: ReturnType<typeof ownClient> | null = null
const subs = new Set<() => void>()
function use(next: OwnAi | null) { own = next; client = next && ownClient(next); subs.forEach(f => f()) }
export const loadAi = async () => use(await loadKey(platform.secureStore).catch(() => null))
export async function connectAi(next: OwnAi) {
  const clean = { provider: next.provider, key: next.key.trim() }
  await checkKey(clean)
  await saveKey(platform.secureStore, clean)
  use(clean)
}
export async function disconnectAi() { await forgetKey(platform.secureStore); use(null) }
export const ai = () => client ?? backend
export const useOwnAi = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => own)
/** Re-renders when a key is added or removed. */
export function useAi() { useOwnAi(); return ai() }
