import type { Activity, Goal, Profile, Targets } from './types'

const FACTOR: Record<Activity, number> = { low: 1.2, light: 1.375, moderate: 1.55, high: 1.725 }
/** Daily calorie change for each goal, as a share of maintenance. */
const CHANGE: Record<Goal, number> = { lose: -0.18, maintain: 0, gain: 0.1 }
const PROTEIN: Record<Goal, number> = { lose: 1.8, maintain: 1.4, gain: 1.8 }
const FLOOR = { female: 1200, male: 1500 }
const to = (n: number, step: number) => Math.round(n / step) * step

export const DEFAULT_TARGETS: Targets = { kcal: 2000, protein: 100, carbs: 250, fat: 65, fiber: 28 }
export const emptyProfile = (): Profile => ({ goal: 'maintain', targets: { ...DEFAULT_TARGETS }, diets: [], allergens: [] })

/** Mifflin-St Jeor resting energy times activity. Null until the inputs are complete (adults only). */
export function maintenance(p: Partial<Profile>, kg?: number): number | null {
  if (!p.sex || !p.age || p.age < 18 || !p.heightCm || !p.activity || !kg) return null
  return (10 * kg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161)) * FACTOR[p.activity]
}
export function suggestTargets(p: Partial<Profile> & { goal: Goal }, kg?: number): Targets | null {
  const m = maintenance(p, kg)
  if (m == null || !kg) return null
  const kcal = to(Math.max(FLOOR[p.sex!], m * (1 + CHANGE[p.goal])), 10)
  // protein by reference weight, so a high current weight doesn't inflate it
  const ref = p.goal === 'lose' && p.goalKg ? Math.min(kg, p.goalKg) : kg
  const protein = Math.min(to(ref * PROTEIN[p.goal], 5), to(kcal * 0.35 / 4, 5))
  const fat = to((kcal * 0.28) / 9, 1)
  return { kcal, protein, fat, carbs: Math.max(0, to((kcal - protein * 4 - fat * 9) / 4, 1)), fiber: to((kcal / 1000) * 14, 1) }
}
/** 0..1 of the way from start to goal weight, or null if there is no distance to cover. */
export function goalProgress(start?: number, goal?: number, now?: number): number | null {
  if (start == null || goal == null || now == null || start === goal) return null
  return Math.min(1, Math.max(0, (start - now) / (start - goal)))
}
