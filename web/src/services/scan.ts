/** Photo to editable list: the AI names foods and weights, then the food database supplies the numbers. */
import type { Food, Item } from '../core/types'
import { uid } from '../data/db'
import type { Detected } from '../../supabase/functions/_shared/types.ts'
import { backend, ApiError } from './backend'
import { forAI } from './photo'

export interface DraftItem extends Item { seen?: Detected; include: boolean }
export interface Draft { dish: string; question: string; items: DraftItem[]; remaining: number }

export async function scanPhoto(photo: Blob, note = '', previous?: Draft, onStage?: (s: 'looking' | 'matching') => void): Promise<Draft> {
  if (!backend) throw new ApiError('not_configured')
  let image: string
  try { image = await forAI(photo) } catch { throw new ApiError('bad_image') }
  onStage?.('looking')
  const before = previous && { dish: previous.dish, items: previous.items.filter(i => i.include).map(i => ({ name: i.name, grams: i.grams })) }
  const { result, remaining } = await backend.scan(image, note, before)
  onStage?.('matching')
  // losing the lookup should not lose the scan: items then ask the person to choose a food
  const matches: (Food | null)[] = await backend.matchFoods(result.items.map(i => i.search)).catch(() => [])
  return {
    dish: result.dish, question: result.question, remaining,
    items: result.items.map((seen, i) => ({ id: uid(), name: seen.name, grams: seen.grams, food: matches[i] ?? undefined, seen, include: true })),
  }
}
export const toItems = (d: DraftItem[]): Item[] => d.filter(i => i.include).map(({ id, name, grams, food, manual }) => ({ id, name, grams, food, manual }))
