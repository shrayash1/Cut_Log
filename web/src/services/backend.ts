/** The server side as the app sees it. Null when no server is configured: the diary still works, AI and accounts are off. */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { Food, Nutrients, Row } from '../core/types'
import type { Remote } from '../data/sync'
import type { BodyReply, Found } from '../../supabase/functions/_shared/scan.ts'
import type { ScanResult } from '../../supabase/functions/_shared/types.ts'
import { byBarcode, isBarcode, rank, searchOff } from '../../supabase/functions/_shared/foods.ts'
import { platform } from '../platform'
import { type ApiCode, ApiError, live } from './live'
import { search } from '../core/foodMatch'
import { foodTable } from './foodTable'

export { ApiError }
export interface ChatMessage { role: 'user' | 'assistant'; text: string }
export interface Reply<T> { result: T; remaining: number }
export type Provider = 'google' | 'apple'
export interface Backend {
  /** `onFound` gets the foods named so far, with their weights as they arrive. */
  scan(imageBase64: string, note: string, previous?: unknown, onFound?: (found: Found[]) => void): Promise<Reply<ScanResult>>
  /** `onText` gets the answer so far, as it is written. */
  coach(messages: ChatMessage[], context: string, onText?: (soFar: string) => void): Promise<Reply<{ text: string }>>
  /** Has the server ready before it is needed. `start` also opens a guest session; without it, only someone who already has one connects. */
  wake(start: boolean): void
  /** a rough body fat range from a photo, or why the photo can't be used */
  body(imageBase64: string): Promise<Reply<BodyReply>>
  /** packaged products and barcodes; everyday foods are in the table that ships with the app */
  searchFoods(q: string): Promise<Food[]>
  /** the nutrition of a food described in words; only the artifact's Claude offers it */
  estimate?(text: string): Promise<Nutrients & { name: string; grams: number }>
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

/** Everyday foods come from the table on the device, at once and offline. Packaged products need Open Food Facts and a connection. */
export async function searchFoods(q: string, soFar?: (foods: Food[]) => void): Promise<Food[]> {
  const local = isBarcode(q) ? [] : search(await foodTable(), q)
  if (local.length) soFar?.(local)
  if (!platform.network.online()) { if (local.length) return local; throw new ApiError('offline') }
  try {
    let more: Food[]
    if (backend) more = (await backend.searchFoods(q)).filter(f => !local.length || f.source !== 'usda')
    else if (isBarcode(q)) { const f = await byBarcode(fetch, q); more = f ? [f] : [] }
    else more = rank(q, await searchOff((...a) => fetch(...a), q))
    return [...local, ...more]
  } catch { if (local.length) return local; throw new ApiError('unavailable') }
}
export function explain(e: unknown): string {
  switch ((e as ApiError)?.code) {
    case 'offline': return "You're offline. This needs a connection."
    case 'daily_limit': return "That's the limit for today. It resets at midnight UTC. You can still add food by search or by hand."
    case 'slow_down': return 'Too many requests in a row. Wait a minute, then try again.'
    case 'budget': return 'AI is paused until next month. Food search and manual logging still work.'
    case 'bad_image': case 'too_large': return "That file couldn't be read as a photo. Try another one."
    case 'not_configured': return 'No AI is connected yet. Add your own key under Profile.'
    case 'bad_key': return "That AI key wasn't accepted. Check it under Profile."
    case 'quota': return 'Your AI key has reached its limit for now. Wait a minute, or check your plan with that company.'
    case 'claude_off': return "Claude isn't available to this page right now. You can still add food by search or by hand."
    case 'claude_limit': return 'Your Claude usage limit is reached for now. Try again later.'
    case 'refused': return "Claude didn't answer that one. Try another photo or other words."
    case 'sign_in': return "Couldn't start a guest session. Try again in a moment."
    default: return 'The service is busy right now. Try again in a moment.'
  }
}
