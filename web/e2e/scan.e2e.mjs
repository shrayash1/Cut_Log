/** Scanning with your own key, start to finish. Google's replies are stood in for; everything in the app is real. */
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const KEY = 'test-key-123', HOST = 'https://generativelanguage.googleapis.com/**'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4MS0AK2IYWhIAHz5rgeChJEMAAAAASUVORK5CYII=', 'base64')
const item = (name, search, grams) => ({ name, search, grams, gramsMin: grams - 20, gramsMax: grams + 20, confidence: 0.9, uncertain: false })
const PLATE = JSON.stringify({ dish: 'Dal bhat', question: '', items: [item('White rice', 'rice, white, cooked', 180), item('Yellow dal', 'dal, lentil, cooked', 200)] })

export default ({ phone, rowsIn, eq, until }) => {
  async function google(p, { good = true } = {}) {
    const seen = []
    await p.route(HOST, route => {
      const q = route.request(), url = q.url(), headers = { 'access-control-allow-origin': '*' }
      seen.push({ url, key: q.headers()['x-goog-api-key'], body: q.postData() })
      if (url.includes(':streamGenerateContent')) return route.fulfill({ headers: { ...headers, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: PLATE }] } }] })}\n\n` })
      return good ? route.fulfill({ headers, json: { models: [] } }) : route.fulfill({ status: 400, headers, json: { error: { message: 'API key not valid' } } })
    })
    return seen
  }
  async function connect(p) {
    await p.evaluate(() => { location.hash = 'profile' })
    await p.getByRole('button', { name: /Scans and coach/ }).click()
    await p.getByLabel('Your Gemini key').fill(`  ${KEY} `)
    await p.getByRole('button', { name: 'Check and save' }).click()
  }
  async function checkAndSave(p) {
    const sheet = p.getByRole('dialog', { name: 'Check your plate' })
    await sheet.getByText('Rice, white, cooked, no added fat, USDA').waitFor()
    await sheet.getByText('Dal, USDA').waitFor()
    // 180 g of rice at 129 kcal and 200 g of dal at 145 kcal, per 100 g
    await sheet.getByRole('button', { name: /Add 522 kcal/ }).click()
    await until(async () => (await rowsIn(p, 'entry')).length === 1, 'the meal saved')
    eq((await rowsIn(p, 'entry'))[0].items.map(i => i.food.source), ['usda', 'usda'], 'numbers come from the food table')
  }
  return {
    'own key: connect, scan a photo, save it with USDA numbers, and the key stays out of the diary': async () => {
      const p = await phone(), seen = await google(p)
      await connect(p)
      await p.getByText('Gemini connected').waitFor()
      await p.getByText('Your Gemini key', { exact: true }).waitFor()
      await p.evaluate(() => { location.hash = 'scan' })
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose from photos' }).click()])
      await chooser.setFiles({ name: 'plate.png', mimeType: 'image/png', buffer: PNG })
      await checkAndSave(p)
      const scan = seen.find(s => s.url.includes(':stream'))
      eq([scan.key, scan.url.includes(KEY), scan.body.includes(KEY)], [KEY, false, false], 'the key travels only in its header')
      const diary = await p.evaluate(() => new Promise(ok => { const r = indexedDB.open('cutlog2'); r.onsuccess = () => { const names = [...r.result.objectStoreNames], t = r.result.transaction(names), all = []; names.forEach(n => { t.objectStore(n).getAll().onsuccess = e => all.push(...e.target.result) }); t.oncomplete = () => ok(JSON.stringify(all)) } }))
      eq(diary.includes(KEY), false, 'the key is in the diary database')
      eq(p.errors, [], 'errors')
    },
    'with no AI connected, the shutter offers to connect one instead of taking a photo it cannot read': async () => {
      const p = await phone()
      await p.evaluate(() => { location.hash = 'scan' })
      await p.getByRole('heading', { name: 'Scan your plate' }).waitFor()
      await p.getByRole('button', { name: 'Take photo' }).click()
      await p.getByRole('dialog', { name: 'AI for scans and coach' }).getByLabel('Your Gemini key').waitFor()
      eq(p.errors, [], 'errors')
    },
    'a wrong key says so and is not kept': async () => {
      const p = await phone()
      await google(p, { good: false })
      await connect(p)
      await p.getByText("wasn't accepted").waitFor()
      eq(await p.evaluate(() => localStorage.getItem('cutlog.ai')), null, 'stored key')
    },
    'live camera: one tap on the shutter takes and reads the photo': async () => {
      const cam = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
      try {
        const p = await phone([], { browser: cam })
        await google(p)
        await connect(p)
        await p.getByText('Gemini connected').waitFor()
        await p.evaluate(() => { location.hash = 'scan' })
        await p.waitForFunction(() => document.querySelector('video')?.videoWidth > 0)
        await p.getByRole('button', { name: 'Take photo' }).click()
        await checkAndSave(p)
        eq(p.errors, [], 'errors')
      } finally { await cam.close() }
    },
  }
}
