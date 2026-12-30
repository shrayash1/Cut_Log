export default ({ phone, eq, until, entry, day }) => {
  const t = day(0), nav = p => p.getByRole('navigation', { name: 'Main' }), row = (collection, id, data) => ({ collection, id, data, updatedAt: 5, deleted: 0 })
  const ball = p => p.evaluate(() => { const r = document.querySelector('[data-ball]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
  const under = async (p, name) => { const r = await nav(p).getByRole('link', { name }).boundingBox(); return r.x + r.width / 2 }
  return {
    async 'the ball leaps in an arc to the tab that was tapped, and lands on it'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500)]); await p.waitForTimeout(300)
      const from = await ball(p), to = await under(p, 'Coach'); eq(Math.round(from.x - await under(p, 'Today')), 0, 'starts on Today')
      const path = p.evaluate(() => new Promise(r => { const out = [], t0 = performance.now(), f = () => { const b = document.querySelector('[data-ball]').getBoundingClientRect(); out.push([b.x + b.width / 2, b.y + b.height / 2]); performance.now() - t0 < 1100 ? requestAnimationFrame(f) : r(out) }; f() }))
      await nav(p).getByRole('link', { name: 'Coach' }).click(); const seen = await path, top = Math.min(...seen.map(x => x[1]))
      if (from.y - top < 24) throw new Error(`rose only ${Math.round(from.y - top)}px`); if (!seen.some(x => x[0] > from.x + 40 && x[0] < to - 40)) throw new Error('jumped without crossing')
      await until(async () => { const b = await ball(p); return Math.abs(b.x - to) < 1.5 && Math.abs(b.y - from.y) < 1.5 }, 'lands on Coach'); eq(await nav(p).getByRole('link', { name: 'Coach' }).getAttribute('aria-current'), 'page', 'marked as current'); eq(p.errors, [], 'errors')
    },
    async 'tapping another tab in mid-air sends the ball there without a jump back'() {
      const p = await phone([]); await nav(p).getByRole('link', { name: 'Profile' }).click(); await p.waitForTimeout(180); const mid = await ball(p); await nav(p).getByRole('link', { name: 'Progress' }).click(); await p.waitForTimeout(16)
      const next = await ball(p); if (Math.abs(next.x - mid.x) > 110) throw new Error(`teleported ${Math.round(next.x - mid.x)}px`)
      const to = await under(p, 'Progress'); await until(async () => Math.abs((await ball(p)).x - to) < 1.5, 'lands on Progress'); eq(p.errors, [], 'errors')
    },
    async 'the centre button opens Scan, then becomes the shutter'() {
      const p = await phone([]); await nav(p).getByRole('button', { name: 'Scan' }).click(); await p.getByRole('heading', { name: 'Scan your plate' }).waitFor()
      const shutter = nav(p).getByRole('button', { name: 'Take photo' }); await shutter.waitFor(); eq(await p.getByRole('button', { name: 'Take photo' }).count(), 1, 'one shutter on a phone')
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), shutter.click()]); if (!chooser) throw new Error('camera did not open')
      await nav(p).getByRole('link', { name: 'Today' }).click(); await nav(p).getByRole('button', { name: 'Scan' }).waitFor(); eq(p.errors, [], 'errors')
    },
    async 'with less motion on, the ball is simply there'() {
      const p = await phone([], { reducedMotion: 'reduce' }), to = await under(p, 'Profile'); await nav(p).getByRole('link', { name: 'Profile' }).click(); await p.waitForTimeout(60); const b = await ball(p); if (Math.abs(b.x - to) > 1.5) throw new Error('still moving'); eq(p.errors, [], 'errors')
    },
    async 'the month table has a Gym column with a dot on gym days, on small phones too'() {
      const p = await phone([entry(day(-1), 'lunch', 'Momo', 1500), row('day', day(-1), { date: day(-1), training: 'gym', steps: 12100 }), row('day', day(-2), { date: day(-2), training: 'rest' }), row('weight', day(-1), { date: day(-1), kg: 102.8 })], { viewport: { width: 360, height: 640 } })
      await p.evaluate(() => { location.hash = 'progress' }); const tb = p.getByRole('table'); await tb.getByRole('columnheader', { name: 'Gym' }).waitFor()
      const line = n => tb.getByRole('row').filter({ has: p.getByRole('button', { name: n }) }); eq(await line('Open Yesterday').getByRole('img', { name: 'Gym' }).count(), 1, 'gym day'); eq(await tb.getByRole('img', { name: 'Gym' }).count(), 1, 'only the gym day'); eq(await tb.getByRole('img', { name: 'Rest' }).count(), 1, 'rest day')
      eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll'); eq(p.errors, [], 'errors')
    },
  }
}
