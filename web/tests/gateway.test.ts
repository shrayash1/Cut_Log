import { describe, expect, test, vi } from 'vitest'
import { costUsd, providersFrom, withFallback } from '../supabase/functions/_shared/providers.ts'
import { checkImage, parseScan } from '../supabase/functions/_shared/scan.ts'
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
