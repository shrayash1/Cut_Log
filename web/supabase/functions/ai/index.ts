import { careful, costUsd, providersFrom, withFallback } from '../_shared/providers.ts'
import { BODY_SCHEMA, BODY_SYSTEM, checkImage, COACH_SYSTEM, foundSoFar, parseBody, parseScan, SCAN_SCHEMA, SCAN_SYSTEM } from '../_shared/scan.ts'
import { env, Refusal, serve } from '../_shared/http.ts'
import { lookups } from '../_shared/lookup.ts'
import type { AIRequest, ScanResult } from '../_shared/types.ts'

serve(async (body, { reserve, db, stream }) => {
  // sent while the camera opens, so the first photo doesn't also wait for the server to start
  if (body?.kind === 'wake') return {}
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
  } else if (kind === 'body') {
    // used for this one request and never stored
    const image = checkImage(body.image)
    if (!image) throw new Refusal('bad_image', 400)
    req = { system: BODY_SYSTEM, schema: BODY_SCHEMA, image, maxTokens: 2000, messages: [{ role: 'user', text: 'Give the body fat range for this photo of me.' }] }
    parse = parseBody
  } else if (kind === 'coach') {
    const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-12)
      .map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' as const : 'user' as const, text: String(m?.text ?? '').slice(0, 2000) })).filter((m: any) => m.text)
    while (messages[0]?.role === 'assistant') messages.shift()
    if (messages.at(-1)?.role !== 'user') throw new Refusal('bad_request', 400)
    req = { system: `${COACH_SYSTEM}\n\nDiary summary:\n${String(body.context ?? '').slice(0, 6000)}`, messages, maxTokens: 1500 }
    parse = t => ({ text: t.trim() })
  } else throw new Refusal('bad_request', 400)

  const all = providersFrom(env, fetch), providers = body.previous ? careful(all) : all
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
  const { match } = lookups(db, env)
  const answer = async (emit?: (e: unknown) => void) => {
    let sent = '', shown = 0
    const onText = emit && ((soFar: string) => {
      if (kind === 'scan') {
        // each food is looked up the moment it is named, while the rest is still being written
        const found = foundSoFar(soFar); found.forEach(f => void match(f.search))
        if (found.length !== shown) { shown = found.length; emit({ found: found.map(f => f.name) }) }
      } else if (kind === 'coach') { emit(soFar.startsWith(sent) ? { more: soFar.slice(sent.length) } : { text: soFar }); sent = soFar }
    })
    try {
      const { value, usage } = await withFallback(providers, req, parse, { timeoutMs: 25000, pauseMs: 500, onText })
      const [matches] = await Promise.all([kind === 'scan' ? Promise.all((value as ScanResult).items.map(i => match(i.search))) : undefined, finish('ok', usage)])
      return { result: value, matches, remaining: call.remaining }
    } catch (e) {
      await finish('error', (e as any).usage ?? [], (e as Error).message)
      throw new Refusal('ai_unavailable', 502)
    }
  }
  return body.stream === true ? stream(answer) : answer()
})
