/** Sign-in check, limits and CORS, shared by both functions. Runs on Deno (Supabase Edge Functions). */
import { createClient } from '@supabase/supabase-js'
import { streamed } from './sse.ts'
import type { Env } from './types.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void }
export const env: Env = k => Deno.env.get(k)
const need = (k: string) => { const v = env(k); if (!v) throw new Error(`${k} is not set`); return v }
export const admin = () => createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const int = (k: string, or: number) => { const n = Number(env(k) || NaN); return Number.isFinite(n) ? n : or }

const LIMITS = {
  scan: { minute: 5, guest: () => int('SCANS_PER_DAY_GUEST', 5), user: () => int('SCANS_PER_DAY', 25) },
  coach: { minute: 8, guest: () => int('COACH_PER_DAY_GUEST', 10), user: () => int('COACH_PER_DAY', 50) },
  body: { minute: 3, guest: () => int('BODY_PER_DAY_GUEST', 1), user: () => int('BODY_PER_DAY', 3) },
  food: { minute: 30, guest: () => 300, user: () => 600 },
}
export type Kind = keyof typeof LIMITS
export class Refusal extends Error { constructor(public code: string, public status: number) { super(code) } }

export function serve(handler: (body: any, ctx: { reserve: (k: Kind) => Promise<{ id: number; remaining: number }>; db: ReturnType<typeof admin>; stream: (run: (emit: (e: unknown) => void) => Promise<unknown>) => Response }) => Promise<unknown>) {
  const origins = (env('ALLOWED_ORIGINS') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  Deno.serve(async req => {
    const origin = req.headers.get('origin') ?? ''
    const headers: Record<string, string> = {
      'content-type': 'application/json', vary: 'origin', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
      ...(origins.includes(origin) && { 'access-control-allow-origin': origin }),
    }
    const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (req.method !== 'POST') return send(405, { error: 'method' })
    try {
      if (Number(req.headers.get('content-length') ?? 0) > 3_500_000) throw new Refusal('too_large', 413)
      const db = admin()
      const { data } = await db.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''))
      const user = data.user
      if (!user) throw new Refusal('sign_in', 401)
      const reserve = async (kind: Kind) => {
        const l = LIMITS[kind], perDay = user.is_anonymous ? l.guest() : l.user()
        const { data: rows, error } = await db.rpc('reserve_call', {
          p_user: user.id, p_ip: await ipHash(req), p_kind: kind, p_per_minute: l.minute, p_per_day: perDay,
          p_ip_per_day: Math.max(perDay, l.user()) * 4, p_budget_usd: int('AI_MONTHLY_BUDGET_USD', 10),
        })
        if (error) throw error
        const r = rows[0]
        if (r.refused) throw new Refusal(r.refused, r.refused === 'budget' ? 503 : 429)
        return { id: r.call_id, remaining: r.remaining }
      }
      const out = await handler(await req.json(), { reserve, db, stream: run => streamed(headers, run) })
      return out instanceof Response ? out : send(200, out)
    } catch (e) {
      if (e instanceof Refusal) return send(e.status, { error: e.code })
      // never log request bodies: they hold photos and diary data
      console.error('request failed:', (e as Error)?.message)
      return send(502, { error: 'unavailable' })
    }
  })
}
/** A daily, salted hash: enough to limit abuse, useless for tracking anyone. */
async function ipHash(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(); if (!ip) return null
  const text = `${need('SUPABASE_SERVICE_ROLE_KEY')}|${new Date().toISOString().slice(0, 10)}|${ip}`
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('')
}
