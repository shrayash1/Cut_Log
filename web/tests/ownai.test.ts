import { describe, expect, test, vi } from 'vitest'
import { checkKey, ownClient } from '../src/services/ownAi.ts'
import { forgetKey, loadKey, saveKey } from '../src/services/aiKey.ts'

const chunks = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { const e = new TextEncoder(); parts.forEach(p => c.enqueue(e.encode(p))); c.close() } })
const gem = (text: string) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`
const item = JSON.stringify({ name: 'White rice', search: 'rice, white, cooked', grams: 180, gramsMin: 150, gramsMax: 220, confidence: 0.9, uncertain: false })
const ok = () => new Response(chunks(gem(`{"dish":"Rice","question":"","items":[${item}`), gem(']}')))
const client = (f: any, provider: 'gemini' | 'openai' | 'anthropic' = 'gemini', online = true) => ownClient({ provider, key: 'secret-key' }, f, () => online)

describe('scanning with your own key', () => {
  test('goes straight from the phone to Gemini, naming foods as they arrive', async () => {
    const f = vi.fn(async (_u: any, _o: any) => ok()), seen: any[] = []
    const r = await client(f).scan('/9j/AAAA', 'no oil', undefined, x => seen.push(x))
    const [url, opts] = f.mock.calls[0]!, body = JSON.parse(opts.body)
    expect(url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\/.*flash-lite.*streamGenerateContent/); expect(url).not.toContain('secret-key'); expect(opts.headers['x-goog-api-key']).toBe('secret-key')
    expect(body.contents[0].parts[0].inlineData.data).toBe('/9j/AAAA'); expect(body.contents[0].parts[1].text).toContain('The person adds: no oil')
    expect(body.generationConfig.responseJsonSchema.properties.items.items.required).not.toContain('method')
    expect(seen.at(-1)).toEqual([{ name: 'White rice', search: 'rice, white, cooked', grams: 180 }])
    expect(r.result.items[0]).toMatchObject({ name: 'White rice', grams: 180 })
  })
  test.each([
    [400, 'API key not valid. Please pass a valid API key.', 'bad_key'],
    [401, 'Incorrect API key provided', 'bad_key'],
    [429, 'Quota exceeded', 'quota'],
    [503, 'The model is overloaded', 'unavailable'],
  ])('%i says what is wrong', async (status, message, code) => {
    await expect(client(async () => new Response(JSON.stringify({ error: { message } }), { status })).scan('/9j/AAAA', '')).rejects.toMatchObject({ code })
  }, 10000)
  test('no connection says so', async () => { await expect(client(async () => { throw new TypeError('failed') }, 'gemini', false).scan('/9j/AAAA', '')).rejects.toMatchObject({ code: 'offline' }) })
  test('Claude is told it is being called from an app, not a server', async () => {
    const f = vi.fn(async (_u: any, _o: any) => new Response(chunks(`data: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Eat dal.' } })}\n\n`)))
    const soFar: string[] = []
    const r = await client(f, 'anthropic').coach([{ role: 'user', text: 'Dinner?' }], 'Eaten: 900 kcal', t => soFar.push(t))
    expect(soFar).toEqual(['Eat dal.'])
    expect(r.result.text).toBe('Eat dal.'); expect(f.mock.calls[0]![1].headers['anthropic-dangerous-direct-browser-access']).toBe('true')
    expect(JSON.parse(f.mock.calls[0]![1].body).system).toContain('Eaten: 900 kcal')
  })
})
describe('the key on the device', () => {
  const store = () => { const m = new Map<string, string>(); return { m, getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v), removeItem: async (k: string) => void m.delete(k) } }
  test('is kept, read back and removed', async () => {
    const s = store()
    expect(await loadKey(s)).toBeNull()
    await saveKey(s, { provider: 'openai', key: '  sk-abc  ' }); expect(await loadKey(s)).toEqual({ provider: 'openai', key: 'sk-abc' })
    await forgetKey(s); expect(await loadKey(s)).toBeNull(); expect(s.m.size).toBe(0)
  })
  test('anything unreadable counts as no key', async () => {
    const s = store()
    for (const junk of ['not json', '{"provider":"other","key":"x"}', '{"provider":"gemini","key":""}']) { await s.setItem('cutlog.ai', junk); expect(await loadKey(s)).toBeNull() }
  })
})
describe('checking a pasted key', () => {
  test.each([
    ['gemini', 'generativelanguage.googleapis.com/v1beta/models', 'x-goog-api-key', 'k1'],
    ['openai', 'api.openai.com/v1/models', 'authorization', 'Bearer k1'],
    ['anthropic', 'api.anthropic.com/v1/models', 'x-api-key', 'k1'],
  ] as const)('%s: asks for the list of models, which costs nothing', async (provider, where, header, value) => {
    const f = vi.fn(async (_u: any, _o: any) => new Response('{"data":[]}'))
    await checkKey({ provider, key: 'k1' }, f as any, () => true)
    expect(f.mock.calls[0]![0]).toContain(where); expect(f.mock.calls[0]![1].headers[header]).toBe(value); expect(f.mock.calls[0]![1].method).toBeUndefined()
  })
  test('says what went wrong', async () => {
    const own = { provider: 'gemini' as const, key: 'k' }, answer = (status: number) => async () => new Response('{"error":{"message":"API key not valid"}}', { status })
    await expect(checkKey(own, answer(400), () => true)).rejects.toMatchObject({ code: 'bad_key' })
    await expect(checkKey(own, answer(403), () => true)).rejects.toMatchObject({ code: 'bad_key' })
    await expect(checkKey(own, answer(500), () => true)).rejects.toMatchObject({ code: 'unavailable' })
    await expect(checkKey(own, async () => { throw new TypeError('x') }, () => false)).rejects.toMatchObject({ code: 'offline' })
  })
})
