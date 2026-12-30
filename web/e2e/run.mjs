// End-to-end checks in a real browser, against the production build. Usage: npm run build && npm run test:e2e
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright'), PORT = process.env.PORT ?? 4199, URL_ = `http://localhost:${PORT}/`
const server = spawn('npx', ['vite', 'preview', '--port', PORT, '--strictPort'], { stdio: 'ignore', detached: true })
const stop = () => { try { process.kill(-server.pid) } catch { /* already gone */ } }
process.on('exit', stop)
for (let i = 0; i < 60; i++) { try { await fetch(URL_); break } catch { await new Promise(r => setTimeout(r, 200)) } }

const pad = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
export const entry = (date, meal, name, kcal, min = 780) => ({ collection: 'entry', id: `${date}-${meal}-${name}`, updatedAt: 1, deleted: 0, data: { date, meal, name, at: min, origin: 'manual', loggedAt: new Date(`${date}T00:00`).getTime() + min * 6e4, items: [{ id: 'a', name, manual: { kcal, protein: 20, carbs: 10, fat: 5 } }] } })
const profile = { collection: 'profile', id: 'me', updatedAt: 1, deleted: 0, data: { goal: 'lose', targets: { kcal: 2000, protein: 120, carbs: 200, fat: 60, fiber: 28 }, diets: [], allergens: [] } }
const b = await chromium.launch(), results = []

/** A new phone with a restored backup, the way a person would do it. */
export async function phone(rows = [], opt = {}) {
  const { browser = b, init, at, ...context } = opt
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...context }), p = await c.newPage()
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => m.type() === 'error' && p.errors.push(m.text())); p.setDefaultTimeout(6000)
  if (init) await p.addInitScript(init)
  if (at) await p.clock.install({ time: at })
  await p.goto(URL_)
  await p.setInputFiles('input[type=file]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'cutlog', version: 2, rows: rows.some(r => r.collection === 'profile') ? rows : [profile, ...rows] })) })
  await p.getByRole('heading', { name: 'Today' }).waitFor()
  return p
}
export const rowsIn = (p, collection) => p.evaluate(c => new Promise((ok, no) => { const r = indexedDB.open('cutlog2'); r.onerror = no; r.onsuccess = () => { const q = r.result.transaction('rows').objectStore('rows').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.filter(x => x.collection === c && !x.deleted).map(x => ({ id: x.id, ...x.data }))) } } }), collection)
/** A finger, through the browser's own touch input. */
export async function finger(p) {
  const cdp = await p.context().newCDPSession(p), send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  return async (from, to, holdMs = 0) => { await send('touchStart', ...from); if (holdMs) await p.waitForTimeout(holdMs); for (let i = 1; i <= 8; i++) { await send('touchMove', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await p.waitForTimeout(16) } await send('touchEnd') }
}
export const mid = async l => { const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
export const eq = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${what}: expected ${y}, got ${x}`) }
export const until = async (f, what) => { for (let i = 0; i < 50; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 80)) } throw new Error(`never happened: ${what}`) }

const files = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.e2e.mjs') && (!process.argv[2] || f.includes(process.argv[2])))
const tests = (await Promise.all(files.map(async f => Object.entries((await import(`./${f}`)).default({ phone, rowsIn, finger, mid, eq, until, entry, day, browser: b, url: URL_ }))))).flat()
const queue = [...tests]
await Promise.all(Array.from({ length: 4 }, async () => { for (let t; (t = queue.shift());) { try { let off; await Promise.race([t[1](), new Promise((_, no) => { off = setTimeout(no, 40000, new Error('took longer than 40 s')) })]).finally(() => clearTimeout(off)); results.push([true, t[0]]) } catch (e) { results.push([false, t[0], e.message.split('\n').slice(0, 4).join(' ')]) } } }))
await b.close(); stop()
for (const [ok, name, why] of results) console.log(ok ? 'ok  ' : 'FAIL', name, why ? `\n     ${why}` : '')
const bad = results.filter(r => !r[0]).length; console.log(`${results.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
