import { describe, expect, test, vi } from 'vitest'
import { careful, costUsd, providersFrom, withFallback } from '../supabase/functions/_shared/providers.ts'
import { events, streamed } from '../supabase/functions/_shared/sse.ts'
import { checkImage, foundSoFar, parseBody, parseScan } from '../supabase/functions/_shared/scan.ts'
import { fromFdc, fromOff, GOOD_MATCH, matchScore } from '../supabase/functions/_shared/foods.ts'

const env = (o: Record<string, string>) => (k: string) => o[k]
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const gem = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } })
const req = { system: 's', messages: [{ role: 'user' as const, text: 'hi' }], maxTokens: 10 }, fast = { timeoutMs: 1000, pauseMs: 0 }

describe('AI gateway', () => {
  test('moves to the next provider when the first stays busy', async () => {
    const f = vi.fn(async (u: any) => (String(u).includes('googleapis') ? json(503, { error: { message: 'high demand' } }) : json(200, { content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 3, output_tokens: 2 } })))
    const ps = providersFrom(env({ AI_PROVIDERS: 'gemini,anthropic', GEMINI_API_KEY: 'k', GEMINI_MODEL: 'g', ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'c' }), f as any)
    const r = await withFallback(ps, req, t => t, fast); expect(r.value).toBe('ok'); expect(r.usage.at(-1)!.provider).toBe('anthropic'); expect(f).toHaveBeenCalledTimes(3)
  })
  test('does not retry a rejected key', async () => {
    const f = vi.fn(async () => json(401, { error: { message: 'bad key' } }))
    await expect(withFallback(providersFrom(env({ AI_PROVIDERS: 'openai', OPENAI_API_KEY: 'k', OPENAI_MODEL: 'm' }), f as any), req, t => t, fast)).rejects.toThrow('401'); expect(f).toHaveBeenCalledTimes(1)
  })
  test('still counts tokens spent on a reply it could not use', async () => {
    const ps = providersFrom(env({ AI_PROVIDERS: 'gemini', GEMINI_API_KEY: 'k', GEMINI_MODEL: 'g' }), (async () => gem('not json')) as any)
    await withFallback(ps, req, parseScan, fast).then(() => { throw new Error('should fail') }, e => expect(e.usage).toHaveLength(2))
  })
  test('costs an unpriced model high, so the budget still holds', () => { expect(costUsd(env({}), 'x', { tokensIn: 1e6, tokensOut: 0 })).toBe(10); expect(costUsd(env({ AI_PRICES: '{"x":[1,2]}' }), 'x', { tokensIn: 1e6, tokensOut: 1e6 })).toBe(3) })
})
describe('scan replies', () => {
  test('clamps nonsense and drops unknown fields', () => {
    const r = parseScan('```json\n{"dish":"D","question":"","items":[{"name":"Rice","grams":-5,"confidence":9,"method":"magic","kcal":999},{"grams":5}]}\n```')
    expect(r.items).toHaveLength(1); expect(r.items[0]).toMatchObject({ grams: 1, confidence: 1, method: 'unknown', search: 'Rice' }); expect(r.items[0]).not.toHaveProperty('kcal')
  })
  test('accepts only real image types', () => { expect(checkImage('/9j/AAAA')?.mime).toBe('image/jpeg'); expect(checkImage('PHN2Zz4=')).toBeNull(); expect(checkImage('/9j/' + 'A'.repeat(3e6))).toBeNull() })
})
describe('food sources', () => {
  test('reads USDA values and leaves missing ones out', () => {
    const f = fromFdc({ fdcId: 1, description: 'RICE, WHITE', foodNutrients: [{ nutrientId: 1008, value: 130 }, { nutrientId: 1003, value: 2.7 }, { nutrientId: 1005, value: 28 }, { nutrientId: 1004, value: 0.3 }] })!
    expect(f).toMatchObject({ source: 'usda', name: 'Rice, white', per100: { kcal: 130 } }); expect(f.per100).not.toHaveProperty('fiber')
  })
  test('drops a USDA record without energy instead of guessing', () => expect(fromFdc({ fdcId: 1, description: 'X', foodNutrients: [] })).toBeNull())
  test('converts Open Food Facts units and rejects impossible labels', () => {
    const p = { code: '1', product_name: 'Bar', nutriments: { energy_100g: 1674, proteins_100g: 10, carbohydrates_100g: 50, fat_100g: 10, sodium_100g: 0.4 }, allergens_tags: ['en:milk'], ingredients_text: 'milk' }
    expect(fromOff(p)).toMatchObject({ allergens: ['milk'], per100: { sodium: 400 } }); expect(fromOff(p)!.per100.kcal).toBeCloseTo(400, 0)
    expect(fromOff({ ...p, nutriments: { ...p.nutriments, fat_100g: 90 } })).toBeNull()
  })
  test('says nothing about allergens when the product says nothing', () => expect(fromOff({ code: '1', product_name: 'B', allergens_tags: [], nutriments: { 'energy-kcal_100g': 1, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } })).not.toHaveProperty('allergens'))
  test('matches the food, not its flavouring', () => { expect(matchScore('chicken curry', 'Chicken curry')).toBeGreaterThan(GOOD_MATCH); expect(matchScore('chicken curry', 'Spices, curry powder')).toBeLessThan(GOOD_MATCH) })
})
describe('Gemini by default', () => {
  test('one Gemini key is all the server needs, and the fastest model answers first', () => expect(providersFrom(env({ GEMINI_API_KEY: 'k' }), fetch).map(p => `${p.name} ${p.model}`)).toEqual(['gemini gemini-flash-lite-latest', 'gemini gemini-flash-latest']))
  test('an empty setting counts as not set', () => expect(providersFrom(env({ AI_PROVIDERS: '', GEMINI_MODEL: '', GEMINI_API_KEY: 'k' }), fetch)).toHaveLength(2))
  test('the setting still wins', () => expect(providersFrom(env({ AI_PROVIDERS: 'openai', OPENAI_API_KEY: 'k', OPENAI_MODEL: 'm', GEMINI_API_KEY: 'k' }), fetch).map(p => p.name)).toEqual(['openai']))
})
describe('body photo replies', () => {
  test('keeps a sane range', () => expect(parseBody('{"usable":true,"low":20,"high":27,"reason":"ok"}')).toEqual({ low: 19.5, high: 27.5 }))
  test('passes on only known reasons', () => { expect(parseBody('{"usable":false,"low":0,"high":0,"reason":"maybe_minor"}')).toEqual({ reason: 'maybe_minor' }); expect(parseBody('{"usable":false,"low":0,"high":0,"reason":"you look awful"}')).toEqual({ reason: 'unclear' }) })
  test('an impossible number is never shown', () => expect(parseBody('{"usable":true,"low":80,"high":90,"reason":"ok"}')).toEqual({ reason: 'unclear' }))
})

const chunks = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { const e = new TextEncoder(); parts.forEach(p => c.enqueue(e.encode(p))); c.close() } })
const gemLine = (text: string, extra = {}) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }], ...extra })}\n\n`
describe('fast replies', () => {
  test('thinks as little as each model allows', async () => {
    const seen: any[] = [], f = vi.fn(async (_u: any, o: any) => { seen.push(JSON.parse(o.body).generationConfig.thinkingConfig); return gem('ok') })
    for (const p of providersFrom(env({ GEMINI_API_KEY: 'k' }), f as any)) await p.complete(req, AbortSignal.timeout(1000))
    // Flash-Lite already defaults to the minimum, and not every Flash accepts "minimal"
    expect(seen).toEqual([undefined, { thinkingLevel: 'low' }])
  })
  test('reads events split anywhere, even inside a letter', async () => {
    const bytes = new TextEncoder().encode('data: {"t":"दाल"}\r\n\r\n: keep-alive\n\ndata: {"t":"b"}\n\ndata: [DONE]\n\n'), out: any[] = []
    for await (const e of events(new ReadableStream({ start(c) { for (const b of bytes) c.enqueue(new Uint8Array([b])); c.close() } }))) out.push(e)
    expect(out).toEqual([{ t: 'दाल' }, { t: 'b' }])
  })
  test('passes text on as Gemini writes it, and counts the tokens', async () => {
    const f = vi.fn(async (_u: any) => new Response(chunks(gemLine('Eat '), gemLine('dal.', { usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 4 } })))), got: string[] = []
    const r = await withFallback(providersFrom(env({ GEMINI_API_KEY: 'k' }), f as any), req, t => t, { ...fast, onText: t => got.push(t) })
    expect(String(f.mock.calls[0]![0])).toMatch(/streamGenerateContent\?alt=sse/); expect(got).toEqual(['Eat ', 'Eat dal.']); expect(r.value).toBe('Eat dal.'); expect(r.usage[0]).toMatchObject({ tokensIn: 9, tokensOut: 4 })
  })
  test('a provider that cannot stream still delivers its text', async () => {
    const got: string[] = [], f = async () => json(200, { content: [{ type: 'text', text: 'ok' }], usage: {} })
    await withFallback(providersFrom(env({ AI_PROVIDERS: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'c' }), f as any), req, t => t, { ...fast, onText: t => got.push(t) }); expect(got).toEqual(['ok'])
  })
  test('looking again after a correction uses the stronger model', () => { const ps = providersFrom(env({ GEMINI_API_KEY: 'k' }), fetch); expect(careful(ps).map(p => p.model)).toEqual(['gemini-flash-latest', 'gemini-flash-lite-latest']); expect(careful(ps.slice(0, 1))).toHaveLength(1) })
  test('finds foods in a half-written reply', () => {
    expect(foundSoFar('{"dish":"Dal bhat","items":[{"name":"White rice","search":"rice, white, cooked","grams":180},{"name":"Da')).toEqual([{ name: 'White rice', search: 'rice, white, cooked' }])
    expect(foundSoFar('{"dish":"D","items":[{"search":"egg, \\"boiled\\"","name":"Egg","gr')).toEqual([{ name: 'Egg', search: 'egg, "boiled"' }]); expect(foundSoFar('')).toEqual([])
  })
})
describe('streamed answers to the app', () => {
  const lines = async (r: Response) => { const out: any[] = []; for await (const e of events(r.body!)) out.push(e); return out }
  test('sends progress, then the result', async () => expect(await lines(streamed({}, async emit => { emit({ text: 'a' }); return { result: 1 } }))).toEqual([{ text: 'a' }, { result: 1 }]))
  test('a failure after the start is still reported, without details', async () => expect(await lines(streamed({}, async () => { throw new Error('key abc') }))).toEqual([{ error: 'unavailable' }]))
})
