/** One small adapter per AI provider. Add one here and name it in AI_PROVIDERS; nothing else changes. */
import { events } from './sse.ts'
import { type AIReply, type AIRequest, type Env, type Fetch, type Provider, ProviderError } from './types.ts'

async function send(fetch: Fetch, url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal) {
  try { return await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal }) }
  catch (e) { throw new ProviderError(`network: ${(e as Error).name}`, true) }
}
async function post(...a: Parameters<typeof send>) { return read(await send(...a)) }
async function read(res: Response) {
  const text = await res.text()
  let json: any = null
  try { json = JSON.parse(text) } catch { /* reported below */ }
  if (!res.ok || !json) throw new ProviderError(`${res.status}: ${String(json?.error?.message ?? 'bad response').slice(0, 200)}`, res.status === 429 || res.status >= 500 || res.ok)
  return json
}
const reply = (text: unknown, tokensIn: unknown, tokensOut: unknown): AIReply => {
  if (typeof text !== 'string' || !text.trim()) throw new ProviderError('empty reply', true)
  return { text, usage: { tokensIn: Number(tokensIn) || 0, tokensOut: Number(tokensOut) || 0 } }
}

const gemini = (fetch: Fetch, key: string, model: string): Provider => ({
  name: 'gemini', model,
  async complete(r: AIRequest, signal, onText) {
    const contents = r.messages.map((m, i) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [...(r.image && i === r.messages.length - 1 ? [{ inlineData: { mimeType: r.image.mime, data: r.image.base64 } }] : []), { text: m.text }],
    }))
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:`, body = {
      systemInstruction: { parts: [{ text: r.system }] }, contents,
      generationConfig: {
        maxOutputTokens: r.maxTokens, ...(r.schema && { responseMimeType: 'application/json', responseJsonSchema: r.schema }),
        // less thinking, faster answer. Flash-Lite already starts at the minimum; "low" is the least every other Flash accepts
        ...(!model.includes('lite') && { thinkingConfig: { thinkingLevel: 'low' } }),
      },
    }
    const words = (j: any): string => j.candidates?.[0]?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('') ?? ''
    let text = '', u: any = {}
    if (onText) {
      const res = await send(fetch, `${url}streamGenerateContent?alt=sse`, { 'x-goog-api-key': key }, body, signal)
      if (!res.ok || !res.body) await read(res)
      try { for await (const j of events(res.body!)) { u = j.usageMetadata ?? u; const more = words(j); if (more) onText(text += more) } }
      catch (e) { throw new ProviderError(`stream: ${(e as Error).name}`, true) }
    } else { const j = await post(fetch, `${url}generateContent`, { 'x-goog-api-key': key }, body, signal); text = words(j); u = j.usageMetadata ?? {} }
    return reply(text, u.promptTokenCount, (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0))
  },
})
const openai = (fetch: Fetch, key: string, model: string): Provider => ({
  name: 'openai', model,
  async complete(r, signal) {
    const messages = [{ role: 'system', content: r.system }, ...r.messages.map((m, i) => ({
      role: m.role,
      content: r.image && i === r.messages.length - 1
        ? [{ type: 'image_url', image_url: { url: `data:${r.image.mime};base64,${r.image.base64}` } }, { type: 'text', text: m.text }] : m.text,
    }))]
    const j = await post(fetch, 'https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, {
      model, messages, max_completion_tokens: r.maxTokens,
      ...(r.schema && { response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema: r.schema } } }),
    }, signal)
    return reply(j.choices?.[0]?.message?.content, j.usage?.prompt_tokens, j.usage?.completion_tokens)
  },
})
const anthropic = (fetch: Fetch, key: string, model: string): Provider => ({
  name: 'anthropic', model,
  async complete(r, signal) {
    const messages = r.messages.map((m, i) => ({
      role: m.role,
      content: r.image && i === r.messages.length - 1
        ? [{ type: 'image', source: { type: 'base64', media_type: r.image.mime, data: r.image.base64 } }, { type: 'text', text: m.text }] : m.text,
    }))
    const j = await post(fetch, 'https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, {
      model, system: r.system, messages, max_tokens: r.maxTokens,
      ...(r.schema && { output_config: { format: { type: 'json_schema', schema: r.schema } } }),
    }, signal)
    if (j.stop_reason === 'refusal') throw new ProviderError('refused', false)
    return reply(j.content?.filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''), j.usage?.input_tokens, j.usage?.output_tokens)
  },
})
const MAKE: Record<string, (f: Fetch, key: string, model: string) => Provider> = { gemini, openai, anthropic }

/** Fastest first. Google keeps these names pointing at its newest Flash models, so the server follows along without a change. */
const DEFAULT_MODEL: Record<string, string> = { gemini: 'gemini-flash-lite-latest|gemini-flash-latest' }
/**
 * GEMINI_API_KEY alone is enough: everyone who signs in then scans with Gemini and never sees a key.
 * To use others, set AI_PROVIDERS="gemini,anthropic" with a key and model for each. Order is the fallback order.
 */
export function providersFrom(env: Env, fetch: Fetch): Provider[] {
  return (env('AI_PROVIDERS')?.trim() || 'gemini').split(',').map(s => s.trim().toLowerCase()).filter(Boolean).flatMap(name => {
    const make = MAKE[name], key = env(`${name.toUpperCase()}_API_KEY`), models = env(`${name.toUpperCase()}_MODEL`) || DEFAULT_MODEL[name]
    if (!make || !key || !models) { console.error(`AI provider "${name}" skipped: unknown name, or its key or model is not set`); return [] }
    // several models may be listed; each is a separate fallback
    return models.split('|').map(m => make(fetch, key, m.trim()))
  })
}
/** For a second look, the stronger model of the same provider goes first: the person is telling us the quick one got it wrong. */
export const careful = (ps: Provider[]) => (ps[1] && ps[1].name === ps[0]!.name ? [ps[1], ps[0]!, ...ps.slice(2)] : ps)
/** AI_PRICES={"model":[usdPerMillionIn,usdPerMillionOut]}. An unpriced model is costed high, so the budget cap still holds. */
export function costUsd(env: Env, model: string, u: { tokensIn: number; tokensOut: number }) {
  let p: unknown
  try { p = JSON.parse(env('AI_PRICES') ?? '{}')[model] } catch { /* fall through */ }
  const [i, o] = Array.isArray(p) && p.length === 2 ? p.map(Number) : [10, 50]
  return (u.tokensIn * i! + u.tokensOut * o!) / 1e6
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
/** Tries each provider in order, twice when the failure looks temporary. */
export async function withFallback<T>(providers: Provider[], req: AIRequest, parse: (text: string) => T, opt: { timeoutMs: number; pauseMs: number; onText?: (soFar: string) => void } = { timeoutMs: 25000, pauseMs: 500 }) {
  const usage: { provider: string; model: string; tokensIn: number; tokensOut: number }[] = []
  let last: Error = new ProviderError('no AI provider is configured', false)
  for (const p of providers) for (let i = 0; i < 2; i++) {
    try {
      let told = ''
      const r = await p.complete(req, AbortSignal.timeout(opt.timeoutMs), opt.onText && (t => opt.onText!(told = t)))
      if (told !== r.text) opt.onText?.(r.text)
      usage.push({ provider: p.name, model: p.model, ...r.usage })
      return { value: parse(r.text), usage }
    } catch (e) {
      last = e as Error
      if (e instanceof ProviderError && !e.retryable) break
      if (i === 0) await sleep(opt.pauseMs)
    }
  }
  throw Object.assign(last, { usage })
}
