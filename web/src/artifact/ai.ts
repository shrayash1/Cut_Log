/**
 * Scans, coach and estimates inside the artifact, where Claude is built in and no key is needed. The artifact's page
 * can't reach any other AI: its network is closed.
 */
import { BODY_SCHEMA, bodyRequest, checkImage, coachRequest, foundSoFar, parseBody, parseScan, SCAN_SCHEMA, scanRequest } from '../../supabase/functions/_shared/scan.ts'
import type { AIRequest } from '../../supabase/functions/_shared/types.ts'
import type { Nutrients } from '../core/types'
import type { Backend } from '../services/backend'
import { type ApiCode, ApiError } from '../services/live'

export type Sample = (input: string | { role: 'user' | 'assistant'; content: string }[], opts?: {
  images?: Blob; onText?: (u: { text: string }) => void; modelTier?: 'quick' | 'default' | 'complex'; cache?: boolean
}) => Promise<{ text: string; truncated?: boolean }>
export type Estimate = Nutrients & { name: string; grams: number }

const OFF = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable', 'session_expired'])
const code = (c: string): ApiCode => (OFF.has(c) ? 'claude_off' : c === 'rate_limited' ? 'claude_limit' : c === 'refused' ? 'refused' : c === 'image_rejected' ? 'bad_image' : 'unavailable')
/** The JSON in a reply that may have words or a code fence around it. */
const json = (t: string) => t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)

const ESTIMATE = `Estimate the nutrition of this food for a food diary. If no amount is given, assume one normal serving and say it in the name.
Reply with only one JSON object and no other text:
{"name": string (short, with the amount), "grams": number (weight of that amount), "kcal": number, "protein": number (grams), "carbs": number (grams), "fat": number (grams), "fiber": number (grams)}
The food, as typed by the person: `

export function claudeClient(sample: Sample): Pick<Backend, 'scan' | 'coach' | 'body' | 'wake'> & { estimate(text: string): Promise<Estimate> } {
  async function ask<T>(input: Parameters<Sample>[0], parse: (t: string) => T, opts: Parameters<Sample>[1]) {
    try { return { result: parse((await sample(input, { cache: false, ...opts })).text), remaining: -1 } }
    catch (e) { throw new ApiError(code(String((e as { code?: string })?.code ?? ''))) }
  }
  const prompt = (r: AIRequest, schema: object) => `${r.system}\n\n${r.messages[0]!.text}\n\nReply with only one JSON object matching this schema, its keys in this order, and no other text:\n${JSON.stringify(schema)}`
  function picture(base64: string) {
    const image = checkImage(base64)
    if (!image) throw new ApiError('bad_image')
    return { image, blob: new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: image.mime }) }
  }
  return {
    async scan(base64, note, previous, onFound) {
      const { image, blob } = picture(base64)
      let shown = ''
      return ask(prompt(scanRequest(image, note, previous), SCAN_SCHEMA), t => parseScan(json(t)), {
        // the quickest model first; a closer look once the person has said more
        images: blob, modelTier: previous || note ? 'default' : 'quick',
        onText: ({ text }) => {
          const found = foundSoFar(text), now = JSON.stringify(found)
          if (found.length && now !== shown) { shown = now; onFound?.(found) }
        },
      })
    },
    async coach(messages, context, onText) {
      const req = coachRequest(messages, context)
      if (!req) throw new ApiError('bad_request')
      // there is no system prompt here: the instructions lead as a turn of their own
      const turns = [{ role: 'user' as const, content: req.system }, ...req.messages.map(m => ({ role: m.role, content: m.text }))]
      return ask(turns, t => ({ text: t.trim() }), { modelTier: 'quick', onText: onText && (u => onText(u.text)) })
    },
    async body(base64) {
      const { image, blob } = picture(base64)
      return ask(prompt(bodyRequest(image), BODY_SCHEMA), t => parseBody(json(t)), { images: blob })
    },
    async estimate(text) {
      return (await ask(ESTIMATE + JSON.stringify(text.slice(0, 200)), t => {
        const j = JSON.parse(json(t)), n = (v: unknown) => (typeof v === 'number' && v >= 0 && v < 10000 ? Math.round(v * 10) / 10 : NaN)
        const out: Estimate = { name: String(j.name ?? text).slice(0, 80), grams: Math.round(n(j.grams)), kcal: Math.round(n(j.kcal)), protein: n(j.protein), carbs: n(j.carbs), fat: n(j.fat) }
        if (!(out.grams > 0) || [out.kcal, out.protein, out.carbs, out.fat].some(Number.isNaN)) throw new Error('not an estimate')
        if (!Number.isNaN(n(j.fiber))) out.fiber = n(j.fiber)
        return out
      }, { modelTier: 'quick' })).result
    },
    wake() {},
  }
}
