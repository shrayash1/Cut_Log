// Renders every app icon from one drawing. Run again only when the logo changes.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const arc = (r, w, from, len, c) => `<circle r="${r}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" pathLength="100" stroke-dasharray="${len} 100" transform="rotate(${-90 + from * 3.6})"/>`
const plate = `<circle r="100" fill="#1c1c1e"/><circle r="80" fill="none" stroke="#2f2f33" stroke-width="22"/>${arc(80, 22, 4, 21, '#a5e8dc')}${arc(80, 22, 33, 26, '#46c4af')}${arc(80, 22, 67, 12, '#1c8d7c')}${arc(55, 5, 0, 70, '#f2a93b')}${arc(44, 5, 0, 48, '#64a8ff')}${arc(33, 5, 0, 60, '#ff7d8e')}`
const svg = (scale, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-128 -128 256 256">${bg}<g transform="scale(${scale})">${plate}</g></svg>`
const full = '<rect x="-128" y="-128" width="256" height="256" fill="#000000"/>', round = '<rect x="-128" y="-128" width="256" height="256" rx="58" fill="#000000"/>'
writeFileSync('public/icon.svg', svg(0.92, round))
const b = await chromium.launch(), p = await b.newPage()
const png = async (path, size, s) => { await p.setViewportSize({ width: size, height: size }); await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${s}`); await p.screenshot({ path, omitBackground: true }) }
await png('public/icon-192.png', 192, svg(0.92, round)); await png('public/icon-512.png', 512, svg(0.92, round)); await png('public/icon-maskable.png', 512, svg(0.72, full))
const res = 'android/app/src/main/res'
if (process.argv.includes('--android')) for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  mkdirSync(`${res}/mipmap-${d}`, { recursive: true })
  await png(`${res}/mipmap-${d}/ic_launcher.png`, 48 * k, svg(0.92, round)); await png(`${res}/mipmap-${d}/ic_launcher_round.png`, 48 * k, svg(1.1, '<circle r="128" fill="#000000"/>'))
  // adaptive icons are 108dp with the middle 66dp always visible
  await png(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, svg(0.66, ''))
}
await b.close()
