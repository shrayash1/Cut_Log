/** Photo to editable list: the AI names foods and weights, then the food table on the device supplies the numbers. */
import type { Item } from '../core/types'
import { uid } from '../data/db'
import type { Detected } from '../../supabase/functions/_shared/types.ts'
import { find, preview } from '../core/foodMatch'
import { ai } from './ai'
import { ApiError } from './backend'
import { foodTable } from './foodTable'
import { forAI } from './photo'

export interface DraftItem extends Item { seen?: Detected; include: boolean }
export interface Draft { dish: string; question: string; items: DraftItem[] }
export type Seen = ReturnType<typeof preview>

export async function scanPhoto(photo: Blob, note = '', previous?: Draft, onFound?: (found: Seen[]) => void): Promise<Draft> {
  const use = ai()
  if (!use) throw new ApiError('not_configured')
  // losing the table should not lose the scan: items then ask the person to choose a food
  const table = foodTable().catch(() => null)
  let image: string
  try { image = await forAI(photo) } catch { throw new ApiError('bad_image') }
  const before = previous && { dish: previous.dish, items: previous.items.filter(i => i.include).map(i => ({ name: i.name, grams: i.grams })) }
  const { result } = await use.scan(image, note, before, found => void table.then(t => onFound?.(t ? found.map(f => preview(t, f)) : found)))
  const t = await table
  return {
    dish: result.dish, question: result.question,
    items: result.items.map(seen => ({ id: uid(), name: seen.name, grams: seen.grams, food: (t && find(t, seen)) || undefined, seen, include: true })),
  }
}
export const toItems = (d: DraftItem[]): Item[] => d.filter(i => i.include).map(({ id, name, grams, food, manual }) => ({ id, name, grams, food, manual }))
