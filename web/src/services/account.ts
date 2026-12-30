/** Guest, signed in, and the step between. Guests' diaries stay on the phone; an account turns sync on. */
import { refresh } from './reminders'
import { useSyncExternalStore } from 'react'
import type { User } from '@supabase/supabase-js'
import { type Conflict, planMerge } from '../core/merge'
import type { Row } from '../core/types'
import { db, getMeta, onLocalChange, setMeta, toLocal, wipe } from '../data/db'
import { pullAll, sync } from '../data/sync'
import { platform } from '../platform'
import { auth, type Provider } from './backend'

export interface AccountState {
  status: 'off' | 'guest' | 'joining' | 'conflict' | 'account' | 'other-owner'
  email?: string
  /** set after linking failed because that login already has a diary */
  exists?: Provider
  conflicts?: Conflict[]
  sync: 'idle' | 'busy' | 'failed'
  lastSync?: number
  error?: string
}
let state: AccountState = { status: auth ? 'guest' : 'off', sync: 'idle' }
const subs = new Set<() => void>()
const set = (p: Partial<AccountState>) => { state = { ...state, ...p }; subs.forEach(f => f()) }
export const useAccount = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => state)

const real = (u: User | null): u is User => !!u && !u.is_anonymous
export async function syncNow() {
  if (!auth || state.status !== 'account' || !platform.network.online()) return
  set({ sync: 'busy' })
  try { await sync(auth.remote); set({ sync: 'idle', lastSync: Date.now(), error: undefined }) } catch { set({ sync: 'failed' }) }
}
async function applyMerge(rows: Row[], push: Row[], cursor: number, uid: string) {
  const dirty = new Set(push.map(r => `${r.collection}/${r.id}`))
  await db.transaction('rw', db.rows, db.meta, async () => {
    // keep anything logged while the merge was being prepared
    const known = new Set(rows.map(r => `${r.collection}/${r.id}`))
    await db.rows.bulkPut(rows.map(r => toLocal(r, dirty.has(`${r.collection}/${r.id}`) ? 1 : 0)))
    await db.rows.filter(r => !known.has(`${r.collection}/${r.id}`) && !!r.deleted).delete()
    await setMeta('cursor', cursor); await setMeta('owner', uid)
  })
}
let pending: { rows: Row[]; push: Row[]; cursor: number; uid: string } | null = null
let joining = false
async function onUser(u: User | null) {
  if (!auth || joining) return
  if (!real(u)) { set({ status: 'guest', email: undefined }); return }
  const owner = await getMeta<string>('owner')
  if (owner === u.id) { set({ status: 'account', email: u.email }); return syncNow() }
  if (owner) { set({ status: 'other-owner', email: u.email }); return }
  joining = true
  set({ status: 'joining', email: u.email, exists: undefined, error: undefined })
  try {
    const remote = await pullAll(auth.remote)
    const phone = (await db.rows.toArray()).map(({ dirty: _d, date: _x, ...r }) => r as Row)
    const plan = planMerge(phone, remote.rows)
    pending = { rows: plan.rows, push: plan.push, cursor: remote.cursor, uid: u.id }
    if (plan.conflicts.length) set({ status: 'conflict', conflicts: plan.conflicts })
    else await finishJoin(new Set())
  } catch { set({ status: 'joining', error: "Couldn't reach your account. Your diary is safe on this phone." }) } finally { joining = false }
}
/** `usePhone` holds the keys of conflicts where the phone's copy should replace the account's. */
export async function finishJoin(usePhone: Set<string>) {
  if (!pending) return
  const { rows, push, cursor, uid } = pending, chosen = (state.conflicts ?? []).filter(c => usePhone.has(c.key))
  const now = Date.now(), wins = new Map(chosen.map(c => [c.key, { ...c.phone, updatedAt: Math.max(now, c.account.updatedAt + 1) }]))
  await applyMerge(rows.map(r => wins.get(`${r.collection}/${r.id}`) ?? r), [...push, ...wins.values()], cursor, uid)
  pending = null
  set({ status: 'account', conflicts: undefined })
  await syncNow()
}
export async function retryJoin() { if (auth) await onUser(await auth.user()) }
export async function signIn(p: Provider, existing = false) {
  if (!auth) return
  set({ error: undefined, exists: undefined })
  try {
    const u = await auth.user()
    await setMeta('provider', p)
    await auth.start(p, !!u?.is_anonymous && !existing)
  } catch { set({ error: "Sign-in couldn't start. Check your connection and try again." }) }
}
async function onReturn(url: string) {
  if (!auth) return
  try {
    const r = await auth.finish(url)
    if (r === 'exists') set({ exists: (await getMeta<Provider>('provider')) ?? 'google' })
    else if (r === 'cancelled') set({ error: "Sign-in didn't finish. Nothing changed." })
  } catch { set({ error: "Sign-in didn't finish. Nothing changed." }) }
}
export const unsynced = () => db.rows.where('dirty').equals(1).count()
/** Clears this phone, so the next person can't read the diary. Call `unsynced()` first and warn. */
export async function signOut() { await auth?.signOut(); await wipe(); void refresh(); set({ status: 'guest', email: undefined, lastSync: undefined, conflicts: undefined }) }
export async function deleteAccount() { await auth?.deleteAccount(); await wipe(); void refresh(); set({ status: 'guest', email: undefined, lastSync: undefined }) }

export async function startAccount() {
  if (!auth) return
  auth.onUser(u => { void onUser(u) })
  platform.auth.onReturn(u => { void onReturn(u) })
  const q = new URLSearchParams(location.search)
  if (platform.kind === 'web' && (q.has('code') || q.has('error') || location.hash.includes('error_code='))) {
    const href = location.href
    history.replaceState(null, '', location.pathname)
    await onReturn(href)
  }
  let t = 0
  onLocalChange(() => { clearTimeout(t); t = window.setTimeout(() => { void syncNow() }, 1500); void navigator.serviceWorker?.ready.then(r => (r as any).sync?.register('diary')).catch(() => {}) })
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'sync-diary') void syncNow() })
  platform.network.onChange(on => { if (on) void syncNow() })
  platform.onResume(() => { void syncNow() })
  setInterval(() => { if (!document.hidden) void syncNow() }, 5 * 60e3)
}
