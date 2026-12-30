/** The AI function as deployed, with only the network, sign-in and database replaced. */
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { events, streamed } from '../supabase/functions/_shared/sse.ts'
import { ApiError, live } from '../src/services/live'

let handler: (body: any, ctx: any) => Promise<any>
const ENV: Record<string, string> = { GEMINI_API_KEY: 'k', USDA_API_KEY: 'u' }
vi.mock('../supabase/functions/_shared/http.ts', () => ({ env: (k: string) => ENV[k], Refusal: class extends Error { constructor(public code: string, public status: number) { super(code) } }, serve: (h: typeof handler) => { handler = h } }))
await import('../supabase/functions/ai/index.ts')

const log: string[] = [], usage: any[] = []
const db = { from: (t: string) => t === 'food_cache' ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }), upsert: async () => ({}) } : { update: (v: any) => ({ eq: async () => { usage.push(v); return {} } }) } }
const ctx = (stream = true) => ({ db, reserve: async (k: string) => { log.push(`reserve ${k}`); return { id: 1, remaining: 7 } }, stream: stream && ((run: any) => streamed({}, run)) })
const item = (name: string, search: string) => JSON.stringify({ name, search, grams: 100, gramsMin: 80, gramsMax: 120, method: 'boiled', confidence: 0.9, uncertain: false })
const gem = (text: string) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 } })}\n\n`
const PHOTO = '/9j/AAAA', wait = (ms: number) => new Promise(r => setTimeout(r, ms))
let parts: string[] = []
beforeEach(() => {
  log.length = usage.length = 0
  vi.stubGlobal('fetch', async (u: string, o: any) => {
    if (u.includes('googleapis')) {
      log.push(u.match(/models\/([^:]+)/)![1]!)
      const enc = new TextEncoder()
      return new Response(new ReadableStream({ async start(c) { for (const p of parts) { c.enqueue(enc.encode(gem(p))); await wait(15) } log.push('ai done'); c.close() } }))
    }
    const q = String(o?.body ?? '') + decodeURIComponent(u); log.push(`lookup ${/rice/.test(q) ? 'rice' : 'dal'}`)
    return new Response(JSON.stringify({ foods: [{ fdcId: 1, description: /rice/.test(q) ? 'Rice, white, cooked' : 'Dal', foodNutrients: [{ nutrientId: 1008, value: 130 }, { nutrientId: 1003, value: 3 }, { nutrientId: 1005, value: 28 }, { nutrientId: 1004, value: 0.3 }] }] }))
  })
})
const read = async (r: Response) => { const out: any[] = []; for await (const e of events(r.body!)) out.push(e); return out }

describe('scan', () => {
  test('names foods and weights as they are found, and leaves the numbers to the app', async () => {
    parts = [`{"dish":"Dal bhat","question":"","items":[${item('White rice', 'rice, white, cooked')},`, `${item('Dal', 'dal')}]}`]
    const out = await read(await handler({ kind: 'scan', image: PHOTO, stream: true }, ctx()))
    expect(out.slice(0, 2)).toEqual([{ found: [{ name: 'White rice', search: 'rice, white, cooked', grams: 100 }] }, { found: [{ name: 'White rice', search: 'rice, white, cooked', grams: 100 }, { name: 'Dal', search: 'dal', grams: 100 }] }])
    // the food table is inside the app, so the server does no lookups that would hold the answer back
    expect(out.at(-1)).toMatchObject({ remaining: 7, result: { dish: 'Dal bhat' } }); expect(out.at(-1)).not.toHaveProperty('matches')
    expect(log.filter(l => l.startsWith('lookup'))).toEqual([]); expect(usage[0].status).toBe('ok')
  })
  test('starts with the quick model, and a correction goes to the stronger one', async () => {
    parts = ['{"dish":"","question":"","items":[]}']
    await read(await handler({ kind: 'scan', image: PHOTO, stream: true }, ctx())); await read(await handler({ kind: 'scan', image: PHOTO, stream: true, previous: { dish: 'x' }, note: '2 cups' }, ctx()))
    expect(log.filter(l => l.startsWith('gemini'))).toEqual(['gemini-flash-lite-latest', 'gemini-flash-latest'])
  })
  test('a bad photo is refused before it costs anything', async () => { await expect(handler({ kind: 'scan', image: 'nope', stream: true }, ctx())).rejects.toMatchObject({ code: 'bad_image' }); expect(log).toEqual([]) })
  test('waking the server books nothing', async () => { expect(await handler({ kind: 'wake' }, ctx())).toEqual({}); expect(log).toEqual([]) })
})
describe('coach', () => {
  test('sends the answer as it is written', async () => { parts = ['Eat ', 'dal.']; const out = await read(await handler({ kind: 'coach', messages: [{ role: 'user', text: 'hi' }], stream: true }, ctx())); expect(out).toEqual([{ more: 'Eat ' }, { more: 'dal.' }, { result: { text: 'Eat dal.' }, remaining: 7 }]) })
})
describe('the app reading an answer', () => {
  test('passes progress on and returns the result', async () => { const got: any[] = []; expect(await live(streamed({}, async emit => { emit({ more: 'a' }); return { result: 1, remaining: 2 } }), e => got.push(e))).toEqual({ result: 1, remaining: 2 }); expect(got).toEqual([{ more: 'a' }]) })
  test('an error or a dropped answer is an error, never a half result', async () => {
    await expect(live(streamed({}, async () => { throw Object.assign(new Error(), { code: 'ai_unavailable' }) }), () => {})).rejects.toMatchObject({ code: 'ai_unavailable' })
    await expect(live(new Response('data: {"more":"half"}\n\n'), () => {})).rejects.toBeInstanceOf(ApiError)
  })
})
