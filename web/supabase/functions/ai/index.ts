import { costUsd, providersFrom, withFallback } from '../_shared/providers.ts'
import { checkImage, COACH_SYSTEM, parseScan, SCAN_SCHEMA, SCAN_SYSTEM } from '../_shared/scan.ts'
import { env, Refusal, serve } from '../_shared/http.ts'
import type { AIRequest } from '../_shared/types.ts'

serve(async (body, { reserve, db }) => {
  let req: AIRequest, parse: (t: string) => unknown
  const kind = body?.kind
  if (kind === 'scan') {
    const image = checkImage(body.image)
    if (!image) throw new Refusal('bad_image', 400)
    const note = String(body.note ?? '').slice(0, 500), previous = body.previous ? JSON.stringify(body.previous).slice(0, 4000) : ''
    req = {
      system: SCAN_SYSTEM, schema: SCAN_SCHEMA, image, maxTokens: 4000,
      messages: [{ role: 'user', text: ['Identify the food in this photo.', previous && `Your previous answer: ${previous}`, note && `The person adds: ${note}`].filter(Boolean).join('\n') }],
    }
    parse = parseScan
  } else if (kind === 'coach') {
    const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-12)
      .map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' as const : 'user' as const, text: String(m?.text ?? '').slice(0, 2000) })).filter((m: any) => m.text)
    while (messages[0]?.role === 'assistant') messages.shift()
    if (messages.at(-1)?.role !== 'user') throw new Refusal('bad_request', 400)
    req = { system: `${COACH_SYSTEM}\n\nDiary summary:\n${String(body.context ?? '').slice(0, 6000)}`, messages, maxTokens: 1500 }
    parse = t => ({ text: t.trim() })
  } else throw new Refusal('bad_request', 400)

  const providers = providersFrom(env, fetch)
  if (!providers.length) throw new Refusal('not_configured', 503)
  const call = await reserve(kind)
  const finish = async (status: 'ok' | 'error', used: { provider: string; model: string; tokensIn: number; tokensOut: number }[], error?: string) => {
    const last = used.at(-1)
    const { error: e } = await db.from('api_calls').update({
      status, error: error?.slice(0, 200), provider: last?.provider, model: last?.model,
      tokens_in: used.reduce((n, u) => n + u.tokensIn, 0), tokens_out: used.reduce((n, u) => n + u.tokensOut, 0),
      cost_usd: used.reduce((n, u) => n + costUsd(env, u.model, u), 0),
    }).eq('id', call.id)
    if (e) console.error('usage not recorded:', e.message)
  }
  try {
    const { value, usage } = await withFallback(providers, req, parse)
    await finish('ok', usage)
    return { result: value, remaining: call.remaining }
  } catch (e) {
    await finish('error', (e as any).usage ?? [], (e as Error).message)
    throw new Refusal('ai_unavailable', 502)
  }
})
