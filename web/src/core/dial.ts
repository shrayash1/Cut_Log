/** A full turn of the dial is one day. Midnight sits on top at 0 degrees. */
export const degrees = (min: number) => min / 4
/** The rotation that brings `min` to the top, going the short way round from where the dial is now. */
export function turnTo(now: number, min: number) {
  const d = (((-degrees(min) - now) % 360) + 540) % 360 - 180
  return now + d
}
