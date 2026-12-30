import { byBarcode, isBarcode, rank, searchOff } from '../_shared/foods.ts'
import { lookups } from '../_shared/lookup.ts'
import { env, Refusal, serve } from '../_shared/http.ts'
import type { Food } from '../../../src/core/types.ts'

serve(async (body, { reserve, db }) => {
  // Open Food Facts asks apps to identify themselves; set OFF_USER_AGENT to "Name/1.0 (contact)".
  const ua = { 'user-agent': env('OFF_USER_AGENT') ?? 'CutLog/2.0' }
  const { cached, usda, match } = lookups(db, env)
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
    const names: string[] = (Array.isArray(body.names) ? body.names : []).slice(0, 20).map(String)
    return { matches: await Promise.all(names.map(match)) }
  }
  throw new Refusal('bad_request', 400)
})
