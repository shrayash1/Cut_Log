/** Shrinks a photo on the device. Redrawing also strips location and camera details from the file. */
async function draw(src: Blob, max: number, square: boolean) {
  const b = await createImageBitmap(src, { imageOrientation: 'from-image' })
  const side = Math.min(b.width, b.height)
  const [sx, sy, sw, sh] = square ? [(b.width - side) / 2, (b.height - side) / 2, side, side] : [0, 0, b.width, b.height]
  const k = Math.min(1, max / Math.max(sw, sh)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k))
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(b, sx, sy, sw, sh, 0, 0, c.width, c.height)
  b.close()
  return c
}
/** The AI looks at about this many pixels whatever it is sent, so more would only take longer to upload. */
export async function forAI(photo: Blob) { return (await draw(photo, 1024, false)).toDataURL('image/jpeg', 0.75).split(',')[1]! }
export async function thumbnail(photo: Blob) { return (await draw(photo, 160, true)).toDataURL('image/jpeg', 0.72) }
