/** Body composition from a tape measure, with the US Navy circumference equations (Hodgdon and Beckett, 1984). */
import type { Sex } from './types'
export interface Girths { neck?: number; shoulders?: number; chest?: number; waist?: number; hips?: number; arm?: number; forearm?: number; thigh?: number; calf?: number }
/** The equations land within about 3 to 4 points of a lab scan for most adults. */
const ERROR = 3.5, PHOTO = 4
export const round1 = (n: number) => Math.round(n * 10) / 10
export interface FatEstimate { pct: number; low: number; high: number }

export function bodyFat(sex: Sex | undefined, heightCm: number | undefined, g: Girths): FatEstimate | null {
  const { waist, neck, hips } = g
  if (!sex || !heightCm || !waist || !neck || (sex === 'female' && !hips)) return null
  const belly = sex === 'male' ? waist - neck : waist + hips! - neck
  if (belly <= 5) return null
  const density = sex === 'male' ? 1.0324 - 0.19077 * Math.log10(belly) + 0.15456 * Math.log10(heightCm) : 1.29579 - 0.35004 * Math.log10(belly) + 0.221 * Math.log10(heightCm)
  const pct = 495 / density - 450
  return pct >= 3 && pct <= 60 ? { pct: round1(pct), low: round1(Math.max(2, pct - ERROR)), high: round1(pct + ERROR) } : null
}
export function bodyStats({ kg, heightCm, fatPct, waist }: { kg?: number; heightCm?: number; fatPct?: number; waist?: number }) {
  const fatKg = kg && fatPct ? round1((kg * fatPct) / 100) : null
  return { fatKg, leanKg: fatKg != null ? round1(kg! - fatKg) : null, waistToHeight: waist && heightCm ? waist / heightCm : null }
}
/** The model's guess is untrusted: keep it only when plausible, and never show it narrower than a photo can support. */
export function checkPhotoEstimate(x: unknown): { low: number; high: number } | null {
  const v = x as { usable?: unknown; low?: unknown; high?: unknown } | null, low = v?.low, high = v?.high
  if (v?.usable !== true || typeof low !== 'number' || typeof high !== 'number' || low < 3 || high > 65 || high < low) return null
  const mid = (low + high) / 2, half = Math.max((high - low) / 2, PHOTO)
  return { low: round1(Math.max(3, mid - half)), high: round1(mid + half) }
}
