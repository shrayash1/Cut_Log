/** USDA lookups through the shared cache. */
import { GOOD_MATCH, matchScore, rank, searchUsda } from './foods.ts'
import type { Env } from './types.ts'
import type { admin } from './http.ts'
import type { Food } from '../../../src/core/types.ts'

export function lookups(db: ReturnType<typeof admin>, env: Env) {
  const key = env('USDA_API_KEY')
  const cached = async (k: string, load: () => Promise<Food[]>): Promise<Food[]> => {
    const { data } = await db.from('food_cache').select('value,created_at').eq('key', k).maybeSingle()
    if (data && Date.now() - Date.parse(data.created_at) < 30 * 864e5) return data.value
    const value = await load()
    if (value.length) await db.from('food_cache').upsert({ key: k, value, created_at: new Date().toISOString() })
    return value
  }
  const usda = (q: string, branded = false) => (key ? cached(`usda:${branded ? 'b' : 'g'}:${q}`, () => searchUsda(fetch, key, q, branded)) : Promise.resolve([]))
  const running = new Map<string, Promise<Food | null>>()
  /** null means "no good match": the app then asks the user instead of guessing. Asking twice looks once. */
  const match = (name: string): Promise<Food | null> => {
    const n = name.trim().toLowerCase().slice(0, 80), was = running.get(n); if (was) return was
    const p = usda(n).then(fs => { const best = rank(n, fs)[0]; return best && matchScore(n, best.name) >= GOOD_MATCH ? best : null }).catch(() => null)
    running.set(n, p); return p
  }
  return { cached, usda, match }
}
