export default ({ phone, eq, until, entry, day }) => {
  const t = day(0), nav = p => p.getByRole('navigation', { name: 'Main' }), row = (collection, id, data) => ({ collection, id, data, updatedAt: 5, deleted: 0 })
  // where there is liquid, read off the bar's canvas along a line through the tab icons
  const LIQUID = `(() => { const c = [...document.querySelectorAll('[data-liquid] canvas')].at(-1), w = c.clientWidth, t = window.__t ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true }), k = c.width / w; t.canvas.width = w; t.canvas.height = 1; t.drawImage(c, 0, 72 * k, c.width, 1, 0, 0, w, 1); const a = t.getImageData(0, 0, w, 1).data, runs = []; for (let x = 0; x < w; x++) if (a[x * 4 + 3] > 128) runs.at(-1)?.[1] === x ? runs.at(-1)[1]++ : runs.push([x, x + 1]); return runs })()`
  const liquid = p => p.evaluate(LIQUID), film = (p, ms) => p.evaluate(`new Promise(r => { const out = [], t0 = performance.now(), f = () => { out.push(${LIQUID}); performance.now() - t0 < ${ms} ? requestAnimationFrame(f) : r(out) }; f() })`)
  const drop = (runs, x) => runs.find(r => r[0] <= x && r[1] >= x), centred = (runs, x) => { const d = drop(runs, x); return !!d && Math.abs((d[0] + d[1]) / 2 - x) < 1.6 && Math.abs(d[1] - d[0] - 44) < 4 }
  const under = async (p, name) => { const r = await nav(p).getByRole('link', { name }).boundingBox(); return r.x + r.width / 2 }
  return {
    async 'the liquid flows through Scan to the tab that was tapped, and gathers on it'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500)]), from = await under(p, 'Today'), to = await under(p, 'Coach'), mid = p.viewportSize().width / 2; await until(async () => centred(await liquid(p), from), 'starts on Today')
      const seen = film(p, 1200); await nav(p).getByRole('link', { name: 'Coach' }).click(); const f = await seen
      if (!f.some(r => r.some(d => d[0] < mid - 45 && d[1] > mid + 20))) throw new Error('did not flow into Scan'); if (!f.some(r => r.some(d => d[0] < mid - 10 && d[1] > mid + 48))) throw new Error('did not flow out of Scan')
      await until(async () => { const r = await liquid(p); return centred(r, to) && !drop(r, from) }, 'gathers on Coach'); eq(await nav(p).getByRole('link', { name: 'Coach' }).getAttribute('aria-current'), 'page', 'marked as current'); eq(p.errors, [], 'errors')
    },
    async 'tapping another tab on the way turns the liquid round without a jump'() {
      const p = await phone([]), end = r => Math.max(...r.map(d => d[1])); await p.waitForTimeout(300); await nav(p).getByRole('link', { name: 'Profile' }).click(); await p.waitForTimeout(160); const seen = film(p, 700); await nav(p).getByRole('link', { name: 'Progress' }).click(); const f = await seen
      for (let i = 1; i < f.length; i++) if (Math.abs(end(f[i]) - end(f[i - 1])) > 110) throw new Error(`jumped from ${end(f[i - 1])} to ${end(f[i])}`)
      const to = await under(p, 'Progress'); await until(async () => centred(await liquid(p), to), 'gathers on Progress'); eq(p.errors, [], 'errors')
    },
    async 'the liquid moves to its own thread and looks the same there'() {
      const p = await phone([]), to = await under(p, 'Coach'); await until(() => Promise.resolve(p.workers().length === 1), 'a worker starts'); await until(() => p.evaluate(() => { const c = document.querySelectorAll('[data-liquid] canvas'); if (c.length !== 1) return false; try { c[0].transferControlToOffscreen(); return false } catch (e) { return /more than one/i.test(e.message) } }), 'the worker draws the only canvas'); await until(async () => centred(await liquid(p), await under(p, 'Today')), 'still on Today')
      await nav(p).getByRole('link', { name: 'Coach' }).click(); await until(async () => centred(await liquid(p), to), 'gathers on Coach'); eq(p.errors, [], 'errors')
    },
    async 'the centre button opens Scan, then becomes the shutter'() {
      const p = await phone([], { init: () => localStorage.setItem('cutlog.ai', '{"provider":"gemini","key":"test"}') }); await nav(p).getByRole('button', { name: 'Scan' }).click(); await p.getByRole('heading', { name: 'Scan your plate' }).waitFor()
      const shutter = nav(p).getByRole('button', { name: 'Take photo' }); await shutter.waitFor(); eq(await p.getByRole('button', { name: 'Take photo' }).count(), 1, 'one shutter on a phone')
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), shutter.click()]); if (!chooser) throw new Error('camera did not open')
      await nav(p).getByRole('link', { name: 'Today' }).click(); await nav(p).getByRole('button', { name: 'Scan' }).waitFor(); eq(p.errors, [], 'errors')
    },
    async 'with less motion on, the liquid is simply there'() {
      const p = await phone([], { reducedMotion: 'reduce' }), to = await under(p, 'Profile'); await nav(p).getByRole('link', { name: 'Profile' }).click(); await p.waitForTimeout(90); if (!centred(await liquid(p), to)) throw new Error('still moving'); eq(p.errors, [], 'errors')
    },
    async 'no page is wider than the phone, down to 320 px'() {
      await Promise.all([320, 360].map(async width => { const long = 'Dal bhat with chicken curry and pickle', p = await phone([entry(t, 'lunch', long, 1240), entry(day(-1), 'dinner', long, 1500), entry(day(-2), 'dinner', long, 1500), row('water', 'w', { date: t, ml: 12250, at: 600, loggedAt: 1 }), row('day', day(-1), { date: day(-1), training: 'gym', steps: 12100 }), row('weight', day(-1), { date: day(-1), kg: 102.8 })], { viewport: { width, height: 640 } })
        for (const id of ['today', 'progress', 'scan', 'coach', 'profile']) { await p.evaluate(h => { location.hash = h }, id); await p.waitForTimeout(500); const over = await p.evaluate(w => document.documentElement.scrollWidth - w, width); if (over > 0) throw new Error(`${id} is ${over}px too wide at ${width}`) } eq(p.errors, [], 'errors') }))
    },
    async 'the month table has a Gym column with a dot on gym days, on small phones too'() {
      const p = await phone([entry(day(-1), 'lunch', 'Momo', 1500), row('day', day(-1), { date: day(-1), training: 'gym', steps: 12100 }), row('day', day(-2), { date: day(-2), training: 'rest' }), row('weight', day(-1), { date: day(-1), kg: 102.8 })], { viewport: { width: 360, height: 640 } })
      await p.evaluate(() => { location.hash = 'progress' }); const tb = p.getByRole('table'); await tb.getByRole('columnheader', { name: 'Gym' }).waitFor()
      const line = n => tb.getByRole('row').filter({ has: p.getByRole('button', { name: n }) }); eq(await line('Open Yesterday').getByRole('img', { name: 'Gym' }).count(), 1, 'gym day'); eq(await tb.getByRole('img', { name: 'Gym' }).count(), 1, 'only the gym day'); eq(await tb.getByRole('img', { name: 'Rest' }).count(), 1, 'rest day')
      eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll'); eq(p.errors, [], 'errors')
    },
  }
}
