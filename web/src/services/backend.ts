/** The server side as the app sees it. Null when no server is configured: the diary still works, AI and accounts are off. */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { Food, Row } from '../core/types'
import type { Remote } from '../data/sync'
import type { BodyReply } from '../../supabase/functions/_shared/scan.ts'
import type { ScanResult } from '../../supabase/functions/_shared/types.ts'
import { byBarcode, isBarcode, rank, searchOff } from '../../supabase/functions/_shared/foods.ts'
import { platform } from '../platform'
import { type ApiCode, ApiError, live } from './live'

export { ApiError }
export interface ChatMessage { role: 'user' | 'assistant'; text: string }
export interface Reply<T> { result: T; remaining: number }
export type Provider = 'google' | 'apple'
export interface Backend {
  /** `onFound` gets the foods named so far. `matches` are their database records, in the same order as the items. */
  scan(imageBase64: string, note: string, previous?: unknown, onFound?: (names: string[]) => void): Promise<Reply<ScanResult> & { matches?: (Food | null)[] }>
  /** `onText` gets the answer so far, as it is written. */
  coach(messages: ChatMessage[], context: string, onText?: (soFar: string) => void): Promise<Reply<{ text: string }>>
  /** Has the server ready before it is needed. `start` also opens a guest session; without it, only someone who already has one connects. */
  wake(start: boolean): void
  /** a rough body fat range from a photo, or why the photo can't be used */
  body(imageBase64: string): Promise<Reply<BodyReply>>
  searchFoods(q: string): Promise<Food[]>
  matchFoods(names: string[]): Promise<(Food | null)[]>
}
export interface AuthBackend {
  providers: Provider[]
  user(): Promise<User | null>
  onUser(f: (u: User | null) => void): void
  /** `link` keeps the guest's identity; otherwise it opens the existing account. */
  start(p: Provider, link: boolean): Promise<void>
  finish(url: string): Promise<'ok' | 'exists' | 'cancelled'>
  signOut(): Promise<void>
  deleteAccount(): Promise<void>
  remote: Remote
}
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined, KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

function create(url: string, key: string): Backend & { auth: AuthBackend } {
  const db: SupabaseClient = createClient(url, key, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, storage: { getItem: k => platform.secureStore.getItem(k), setItem: (k, v) => platform.secureStore.setItem(k, v), removeItem: k => platform.secureStore.removeItem(k) } },
  })
  let starting: Promise<void> | null = null
  /** Guests get an anonymous session the first time they need the server, not before. */
  const session = () => (starting ??= (async () => {
    const { data } = await db.auth.getSession()
    if (data.session) return
    const { error } = await db.auth.signInAnonymously()
    if (error) throw new ApiError(platform.network.online() ? 'sign_in' : 'offline')
  })().finally(() => { starting = null }))
  async function call<T>(fn: string, body: unknown, on?: (e: any) => void): Promise<T> {
    if (!platform.network.online()) throw new ApiError('offline')
    await session()
    const { data, error, response } = await db.functions.invoke(fn, { body: { ...(body as object), ...(on && { stream: true }) } })
    if (!error) return on && data instanceof Response ? live<T>(data, on) : (data as T)
    const j = await response?.json().catch(() => null)
    throw new ApiError((j?.error as ApiCode) ?? (platform.network.online() ? 'unavailable' : 'offline'))
  }
  const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message) }
  return {
    scan: (image, note, previous, onFound) => call('ai', { kind: 'scan', image, note, previous }, e => { if (e.found) onFound?.(e.found) }),
    coach: (messages, context, onText) => { let t = ''; return call('ai', { kind: 'coach', messages, context }, e => { t = e.text ?? t + (e.more ?? ''); onText?.(t) }) },
    wake: start => void (async () => { if (start || (await db.auth.getSession()).data.session) await call('ai', { kind: 'wake' }) })().catch(() => { /* the real request will say what is wrong */ }),
    body: image => call('ai', { kind: 'body', image }),
    searchFoods: async q => (await call<{ foods: Food[] }>('foods', { op: 'search', q })).foods,
    matchFoods: async names => (names.length ? (await call<{ matches: (Food | null)[] }>('foods', { op: 'match', names })).matches : []),
    auth: {
      providers: ((import.meta.env.VITE_AUTH_PROVIDERS as string | undefined) ?? 'google').split(',').map(s => s.trim()).filter((s): s is Provider => s === 'google' || s === 'apple'),
      user: async () => (await db.auth.getSession()).data.session?.user ?? null,
      onUser: f => { db.auth.onAuthStateChange((_e, s) => { setTimeout(() => f(s?.user ?? null), 0) }) },
      async start(provider, link) {
        const options = { redirectTo: platform.auth.redirectUrl, skipBrowserRedirect: true }
        const { data, error } = link ? await db.auth.linkIdentity({ provider, options }) : await db.auth.signInWithOAuth({ provider, options })
        fail(error)
        await platform.auth.open(data.url!)
      },
      async finish(href) {
        const u = new URL(href), p = new URLSearchParams(u.search); new URLSearchParams(u.hash.slice(1)).forEach((v, k) => p.set(k, v))
        if (p.get('error_code') === 'identity_already_exists') return 'exists'
        if (p.get('error')) return 'cancelled'
        const code = p.get('code'); if (!code) return 'cancelled'
        fail((await db.auth.exchangeCodeForSession(code)).error)
        await db.auth.refreshSession()
        return 'ok'
      },
      signOut: async () => { fail((await db.auth.signOut({ scope: 'local' })).error) },
      deleteAccount: async () => { fail((await db.rpc('delete_my_account')).error); await db.auth.signOut({ scope: 'local' }) },
      remote: {
        push: async rows => { fail((await db.rpc('push_rows', { rows })).error) },
        async pull(cursor, limit) {
          const { data, error } = await db.from('diary_rows').select('collection,id,data,updated_at,deleted,rev').gt('rev', cursor).order('rev').limit(limit)
          fail(error)
          return data!.map(r => ({ rev: Number(r.rev), row: { collection: r.collection, id: r.id, data: r.data, updatedAt: Number(r.updated_at), deleted: r.deleted ? 1 : 0 } as Row }))
        },
      },
    },
  }
}
const real = URL_ && KEY ? create(URL_, KEY) : null
export let backend: Backend | null = real
export const auth: AuthBackend | null = real?.auth ?? null
export const setBackend = (b: Backend) => { backend = b }

/** Without a server, packaged foods still come straight from Open Food Facts, which is public. */
export async function searchFoods(q: string): Promise<Food[]> {
  if (backend) return backend.searchFoods(q)
  if (!platform.network.online()) throw new ApiError('offline')
  try {
    if (isBarcode(q)) { const f = await byBarcode(fetch, q); return f ? [f] : [] }
    return rank(q, await searchOff((...a) => fetch(...a), q))
  } catch { throw new ApiError('unavailable') }
}
export function explain(e: unknown): string {
  switch ((e as ApiError)?.code) {
    case 'offline': return "You're offline. This needs a connection."
    case 'daily_limit': return "That's the limit for today. It resets at midnight UTC. You can still add food by search or by hand."
    case 'slow_down': return 'Too many requests in a row. Wait a minute, then try again.'
    case 'budget': return 'AI is paused until next month. Food search and manual logging still work.'
    case 'bad_image': case 'too_large': return "That file couldn't be read as a photo. Try another one."
    case 'not_configured': return "AI isn't set up on the server yet."
    case 'sign_in': return "Couldn't start a guest session. Try again in a moment."
    default: return 'The service is busy right now. Try again in a moment.'
  }
}
