import { byBarcode, GOOD_MATCH, isBarcode, matchScore, rank, searchOff, searchUsda } from '../_shared/foods.ts'
import { env, Refusal, serve } from '../_shared/http.ts'
import type { Food } from '../../../src/core/types.ts'

serve(async (body, { reserve, db }) => {
  // Open Food Facts asks apps to identify themselves; set OFF_USER_AGENT to "Name/1.0 (contact)".
  const ua = { 'user-agent': env('OFF_USER_AGENT') ?? 'CutLog/2.0' }
  const key = env('USDA_API_KEY')
  const cached = async (k: string, load: () => Promise<Food[]>): Promise<Food[]> => {
    const { data } = await db.from('food_cache').select('value,created_at').eq('key', k).maybeSingle()
    if (data && Date.now() - Date.parse(data.created_at) < 30 * 864e5) return data.value
    const value = await load()
    if (value.length) await db.from('food_cache').upsert({ key: k, value, created_at: new Date().toISOString() })
    return value
  }
  const usda = (q: string, branded = false) => (key ? cached(`usda:${branded ? 'b' : 'g'}:${q}`, () => searchUsda(fetch, key, q, branded)) : Promise.resolve([]))
  await reserve('food')

  if (body?.op === 'search') {
    const q = String(body.q ?? '').trim().toLowerCase().slice(0, 80)
    if (q.length < 2) throw new Refusal('bad_request', 400)
    if (isBarcode(q)) return { foods: await cached(`off:${q}`, async () => { const f = await byBarcode(fetch, q, ua); return f ? [f] : [] }) }
    const got = await Promise.allSettled([usda(q), usda(q, true), cached(`offs:${q}`, () => searchOff(fetch, q, ua))])
    if (got.every(g => g.status === 'rejected')) throw new Refusal('unavailable', 502)
    const [generic, branded, off] = got.map(g => (g.status === 'fulfilled' ? g.value : [])) as [Food[], Food[], Food[]]
    return { foods: [...rank(q, generic).slice(0, 12), ...rank(q, [...branded, ...off]).slice(0, 18)] }
  }
  if (body?.op === 'match') {
    const names: string[] = (Array.isArray(body.names) ? body.names : []).slice(0, 20).map((n: unknown) => String(n).trim().toLowerCase().slice(0, 80))
    // null means "no good match": the app then asks the user instead of guessing
    return { matches: await Promise.all(names.map(async n => {
      const best = rank(n, await usda(n).catch(() => []))[0]
      return best && matchScore(n, best.name) >= GOOD_MATCH ? best : null
    })) }
  }
  throw new Refusal('bad_request', 400)
})
