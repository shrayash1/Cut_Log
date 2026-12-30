import { careful, costUsd, providersFrom, withFallback } from '../_shared/providers.ts'
import { bodyRequest, checkImage, coachRequest, foundSoFar, parseBody, parseScan, scanRequest } from '../_shared/scan.ts'
import { env, Refusal, serve } from '../_shared/http.ts'
import type { AIRequest } from '../_shared/types.ts'

serve(async (body, { reserve, db, stream }) => {
  // sent while the camera opens, so the first photo doesn't also wait for the server to start
  if (body?.kind === 'wake') return {}
  let req: AIRequest, parse: (t: string) => unknown
  const kind = body?.kind
  if (kind === 'scan' || kind === 'body') {
    const image = checkImage(body.image)
    if (!image) throw new Refusal('bad_image', 400)
    req = kind === 'scan' ? scanRequest(image, String(body.note ?? ''), body.previous) : bodyRequest(image)
    parse = kind === 'scan' ? parseScan : parseBody
  } else if (kind === 'coach') {
    const coach = coachRequest(body.messages, body.context)
    if (!coach) throw new Refusal('bad_request', 400)
    req = coach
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
  const answer = async (emit?: (e: unknown) => void) => {
    let sent = '', shown = ''
    const onText = emit && ((soFar: string) => {
      if (kind === 'scan') {
        // the app has its own food table, so each food can show with its calories as soon as it is named
        const found = foundSoFar(soFar), now = JSON.stringify(found)
        if (found.length && now !== shown) { shown = now; emit({ found }) }
      } else if (kind === 'coach') { emit(soFar.startsWith(sent) ? { more: soFar.slice(sent.length) } : { text: soFar }); sent = soFar }
    })
    try {
      const { value, usage } = await withFallback(providers, req, parse, { timeoutMs: 25000, pauseMs: 500, onText })
      await finish('ok', usage)
      return { result: value, remaining: call.remaining }
    } catch (e) {
      await finish('error', (e as any).usage ?? [], (e as Error).message)
      throw new Refusal('ai_unavailable', 502)
    }
  }
  return body.stream === true ? stream(answer) : answer()
})
