/** Body composition from a tape measure, with the US Navy circumference equations (Hodgdon and Beckett, 1984). */
import type { Sex } from './types'
export interface Girths { neck?: number; shoulders?: number; chest?: number; waist?: number; hips?: number; arm?: number; forearm?: number; thigh?: number; calf?: number }
/** The equations land within about 3 to 4 points of a lab scan for most adults. */
const ERROR = 3.5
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
/** Published adult ranges. Each band runs up to its `to`; the last one has no upper limit. */
export const RANGES = {
  // NICE guideline NG246
  waistToHeight: { min: 0.35, max: 0.7, digits: 2, bands: [{ to: 0.4, name: 'Below range', ok: false }, { to: 0.5, name: 'Healthy', ok: true }, { to: 0.6, name: 'Raised', ok: false }, { to: Infinity, name: 'High', ok: false }] },
  // World Health Organization adult BMI classes
  bmi: { min: 15, max: 35, digits: 1, bands: [{ to: 18.5, name: 'Below range', ok: false }, { to: 25, name: 'Healthy', ok: true }, { to: 30, name: 'Above range', ok: false }, { to: Infinity, name: 'High', ok: false }] },
}
/** The band a value falls in, judged on the figure as it is shown. */
export function bandOf(range: (typeof RANGES)['bmi'], value: number) {
  const v = Number(value.toFixed(range.digits))
  return range.bands.find(b => v < b.to)!
}
export { checkPhotoEstimate } from '../../supabase/functions/_shared/scan.ts'
