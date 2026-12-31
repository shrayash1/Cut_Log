/** Everything is stored in kg and cm. Imperial only changes what is shown and typed. */
export const LB = 0.45359237, INCH = 2.54
export const weightUnit = (imperial: boolean) => (imperial ? 'lb' : 'kg')
/** A stored weight as the number to show. */
export const inUnit = (kg: number, imperial: boolean) => (imperial ? kg / LB : kg)
/** A typed weight back to kg, to the nearest 10 g. */
export const toKg = (n: number, imperial: boolean) => Math.round((imperial ? n * LB : n) * 100) / 100
export function feetInches(cm: number) {
  const all = Math.round(cm / INCH)
  return { ft: Math.floor(all / 12), inch: all % 12 }
}
export const fromFeetInches = (ft: number, inch: number) => Math.round((ft * 12 + inch) * INCH * 10) / 10
