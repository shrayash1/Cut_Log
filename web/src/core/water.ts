import type { Water, WaterGoal } from './types'
export const defaultWater = (): WaterGoal => ({ sizes: [{ name: 'Glass', ml: 250 }, { name: 'Mug', ml: 350 }, { name: 'Bottle', ml: 500 }] })
export function waterDay(all: Water[], date: string, goal?: number) {
  const ml = all.filter(w => w.date === date).reduce((s, w) => s + w.ml, 0)
  return { ml, part: goal ? ml / goal : null }
}
/** Average over days with something logged; an empty day is unknown, not zero. */
export function waterAverage(all: Water[]) {
  const days = new Map<string, number>(); for (const w of all) days.set(w.date, (days.get(w.date) ?? 0) + w.ml)
  return days.size ? Math.round([...days.values()].reduce((a, b) => a + b, 0) / days.size) : null
}
