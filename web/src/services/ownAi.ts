/** Scans and chats with the person's own key, straight from their device to the AI company. Nothing passes through our server. */
import { careful, providerFor, withFallback } from '../../supabase/functions/_shared/providers.ts'
import { bodyRequest, checkImage, coachRequest, foundSoFar, parseBody, parseScan, scanRequest } from '../../supabase/functions/_shared/scan.ts'
import type { AIRequest, Fetch } from '../../supabase/functions/_shared/types.ts'
import type { Backend } from './backend.ts'
import type { OwnAi } from './aiKey.ts'
import { ApiError } from './live.ts'

export function ownClient(own: OwnAi, fetch: Fetch = (...a) => globalThis.fetch(...a), online = () => navigator.onLine): Pick<Backend, 'scan' | 'coach' | 'body' | 'wake'> {
  // the header Anthropic requires before it accepts a call made from a web page or app
  const providers = providerFor(own.provider, own.key, fetch, { 'anthropic-dangerous-direct-browser-access': 'true' })
  async function ask<T>(req: AIRequest, parse: (t: string) => T, onText?: (soFar: string) => void, again = false) {
    try { return { result: (await withFallback(again ? careful(providers) : providers, req, parse, { timeoutMs: 25000, pauseMs: 500, onText })).value, remaining: -1 } }
    catch (e) {
      const m = (e as Error).message
      throw new ApiError(!online() ? 'offline' : /^(401|403)\b|^400\b.*api.?key/i.test(m) ? 'bad_key' : /^429\b/.test(m) ? 'quota' : 'unavailable')
    }
  }
  const picture = (base64: string) => { const image = checkImage(base64); if (!image) throw new ApiError('bad_image'); return image }
  return {
    async scan(image, note, previous, onFound) {
      let shown = ''
      return ask(scanRequest(picture(image), note, previous), parseScan, soFar => {
        const found = foundSoFar(soFar), now = JSON.stringify(found)
        if (found.length && now !== shown) { shown = now; onFound?.(found) }
      }, !!previous)
    },
    async coach(messages, context, onText) {
      const req = coachRequest(messages, context)
      if (!req) throw new ApiError('bad_request')
      return ask(req, t => ({ text: t.trim() }), onText)
    },
    async body(image) { return ask(bodyRequest(picture(image)), parseBody) },
    wake() {},
  }
}
/** Is this key good? Listing the models proves it without spending anything. */
export async function checkKey(own: OwnAi, fetch: Fetch = (...a) => globalThis.fetch(...a), online = () => navigator.onLine) {
  const [url, headers]: [string, Record<string, string>] = {
    gemini: ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': own.key }],
    openai: ['https://api.openai.com/v1/models', { authorization: `Bearer ${own.key}` }],
    anthropic: ['https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': own.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }],
  }[own.provider] as [string, Record<string, string>]
  let res: Response
  try { res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) }) } catch { throw new ApiError(online() ? 'unavailable' : 'offline') }
  if (!res.ok) throw new ApiError([400, 401, 403].includes(res.status) ? 'bad_key' : res.status === 429 ? 'quota' : 'unavailable')
}
