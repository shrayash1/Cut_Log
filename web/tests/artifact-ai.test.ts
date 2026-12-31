import { describe, expect, test } from 'vitest'
import { claudeClient, type Sample } from '../src/artifact/ai'

const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD'
const reply = JSON.stringify({ dish: 'Eggs', question: '', items: [{ name: 'Boiled egg', search: 'egg, whole, boiled', grams: 100, gramsMin: 80, gramsMax: 120, confidence: 0.9, uncertain: false }] })
type Call = { input: any; opts: any }
/** Stands in for the artifact's `sample`: records each call and writes the reply in two halves. */
function fake(text = reply, fail?: string) {
  const calls: Call[] = []
  const sample = (async (input: any, opts: any) => {
    calls.push({ input, opts })
    if (fail) throw { code: fail, message: fail }
    opts.onText?.({ text: text.slice(0, text.length - 40), delta: '' }); opts.onText?.({ text, delta: '' })
    return { text, truncated: false }
  }) as unknown as Sample
  return { sample, calls }
}

describe('Claude in the artifact', () => {
  test('reads a plate, naming foods while the answer is still being written', async () => {
    const f = fake(), seen: string[] = []
    const { result } = await claudeClient(f.sample).scan(JPEG, '', undefined, found => seen.push(found.map(x => x.name).join()))
    expect(result.items[0]).toMatchObject({ name: 'Boiled egg', grams: 100 })
    expect(seen).toEqual(['Boiled egg'])
    const { input, opts } = f.calls[0]!
    expect(opts).toMatchObject({ modelTier: 'quick', cache: false })
    expect(opts.images).toBeInstanceOf(Blob)
    expect(opts.images.type).toBe('image/jpeg')
    expect(input).toContain('You never state calories')
    expect(input).toContain('"items"')
  })
  test('takes a second, closer look when the person adds detail', async () => {
    const f = fake()
    await claudeClient(f.sample).scan(JPEG, 'the rice was two cups', { items: [] })
    expect(f.calls[0]!.opts.modelTier).toBe('default')
    expect(f.calls[0]!.input).toContain('the rice was two cups')
  })
  test('finds the answer even with words around it', async () => {
    const { result } = await claudeClient(fake(`Here it is:\n\`\`\`json\n${reply}\n\`\`\``).sample).scan(JPEG, '')
    expect(result.dish).toBe('Eggs')
  })
  test('coaches from the diary, with the question last', async () => {
    const f = fake('Have curd.'), got: string[] = []
    const { result } = await claudeClient(f.sample).coach([{ role: 'user', text: 'more protein?' }], 'Protein today: 40 g', t => got.push(t))
    expect(result.text).toBe('Have curd.')
    expect(got.at(-1)).toBe('Have curd.')
    const turns = f.calls[0]!.input as { role: string; content: string }[]
    expect(turns[0]!.content).toContain('Protein today: 40 g')
    expect(turns.at(-1)).toEqual({ role: 'user', content: 'more protein?' })
  })
  test('estimates a food that was typed in', async () => {
    const f = fake(JSON.stringify({ name: 'Chicken momo, 10 pieces', grams: 300, kcal: 500.4, protein: 26, carbs: 56, fat: 18, fiber: 3 }))
    expect(await claudeClient(f.sample).estimate('10 chicken momo')).toEqual({ name: 'Chicken momo, 10 pieces', grams: 300, kcal: 500, protein: 26, carbs: 56, fat: 18, fiber: 3 })
    expect(f.calls[0]!.input).toContain('10 chicken momo')
  })
  test('rejects a reply that is not an estimate', async () => {
    await expect(claudeClient(fake('I cannot say').sample).estimate('x')).rejects.toMatchObject({ code: 'unavailable' })
  })
  test.each([['not_granted', 'claude_off'], ['sampling_disabled', 'claude_off'], ['images_unavailable', 'claude_off'], ['rate_limited', 'claude_limit'], ['refused', 'refused'], ['image_rejected', 'bad_image'], ['upstream_error', 'unavailable']])('says what %s means', async (code, ours) => {
    await expect(claudeClient(fake('', code).sample).scan(JPEG, '')).rejects.toMatchObject({ code: ours })
  })
  test('refuses a file that is not a photo before asking', async () => {
    const f = fake()
    await expect(claudeClient(f.sample).scan('aGVsbG8=', '')).rejects.toMatchObject({ code: 'bad_image' })
    expect(f.calls).toHaveLength(0)
  })
})
