export default ({ phone, rowsIn, eq, until, entry, day }) => {
  const t = day(0), row = (collection, id, data) => ({ collection, id, data, updatedAt: 1, deleted: 0 })
  return {
    async 'every nutrient is above the tab bar without scrolling, on small and large phones'() {
      for (const [width, height, date] of [[393, 742, 0], [390, 844, -2], [360, 640, 0], [430, 932, -1]]) {
        const p = await phone([entry(t, 'lunch', 'Momo', 500), entry(day(-1), 'dinner', 'Dal bhat', 700), entry(day(-2), 'dinner', 'Dal bhat', 700)], { viewport: { width, height } })
        for (let i = 0; i > date; i--) await p.getByRole('button', { name: 'Previous day' }).click()
        await p.waitForTimeout(1200)
        const m = await p.evaluate(() => { const r = e => e.getBoundingClientRect(), n = r([...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label')?.startsWith('Protein '))), h = r(document.querySelector('h1')), f = r(document.querySelector('nav')); return { gap: Math.round(f.top - n.bottom), plate: Math.round(r(document.querySelector('svg[role=group]')).width), title: Math.round(h.height), scroll: scrollY, over: document.documentElement.scrollWidth - innerWidth } })
        if (m.gap < 0 || m.title > 50 || m.over > 0 || m.scroll) throw new Error(`${width}x${height}: ${JSON.stringify(m)}`)
        for (const x of ['Protein', 'Carbs', 'Fat', 'Fiber']) await p.getByText(x, { exact: true }).first().waitFor()
        eq(p.errors, [], 'errors'); await p.context().close()
      }
    },
    async 'tapping the nutrients opens the full list'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500)]); await p.getByRole('button', { name: /Show all nutrients/ }).click(); await p.locator('dialog').getByText('Protein').waitFor(); eq(p.errors, [], 'errors')
    },
    async 'gym or rest saves in one tap, clears on a second, and keeps the steps'() {
      const p = await phone([row('day', t, { date: t, steps: 4000 })]), gym = p.getByRole('button', { name: 'Gym', exact: true }), d = async () => (await rowsIn(p, 'day')).find(x => x.date === t)
      await gym.click(); await until(async () => (await d()).training === 'gym', 'gym'); eq((await d()).steps, 4000, 'steps kept'); eq(await gym.getAttribute('aria-pressed'), 'true', 'shown as chosen')
      await p.getByRole('button', { name: 'Rest', exact: true }).click(); await until(async () => (await d()).training === 'rest', 'rest'); await p.getByRole('button', { name: 'Rest', exact: true }).click(); await until(async () => !(await d()).training, 'cleared'); eq((await d()).steps, 4000, 'steps still kept')
      await p.getByRole('button', { name: /^Steps/ }).click(); await p.getByLabel('Steps', { exact: true }).fill('6500'); await p.getByLabel(/^Or paste/).fill(`steps:${day(-1)}=7,071`); await p.getByRole('button', { name: 'Save' }).click()
      await until(async () => (await d()).steps === 6500 && (await rowsIn(p, 'day')).some(x => x.date === day(-1) && x.steps === 7071), 'typed and pasted steps'); eq(p.errors, [], 'errors')
    },
    async 'Progress lists all 30 days, and tapping one opens it'() {
      const p = await phone([entry(day(-1), 'lunch', 'Momo', 500), entry(day(-29), 'lunch', 'Dal bhat', 640), row('day', day(-1), { date: day(-1), training: 'gym', steps: 7100 }), row('weight', day(-1), { date: day(-1), kg: 72.8 })])
      await p.goto(p.url().split('#')[0] + '#progress'); const t30 = p.getByRole('table'); await t30.waitFor(); eq(await t30.getByRole('button', { name: /^Open / }).count(), 30, 'days')
      const y = await t30.getByRole('row').filter({ has: p.getByRole('button', { name: 'Open Yesterday' }) }).innerText(); for (const x of ['72.8', '500', '7.1k']) if (!y.includes(x)) throw new Error(`${x} missing from "${y}"`)
      eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll'); await t30.getByRole('button', { name: /^Open / }).last().click(); await p.getByText('Dal bhat').first().waitFor(); eq(p.errors, [], 'errors')
    },
    async 'a backup brings back everything, not only food'() {
      const p = await phone([row('water', 'w', { date: t, ml: 300, at: 600, loggedAt: 1 }), row('body', t, { date: t, girths: { waist: 84 } }), row('watergoal', 'me', { ml: 1800, sizes: [{ name: 'Glass', ml: 250 }] })])
      eq([(await rowsIn(p, 'water')).length, (await rowsIn(p, 'body')).length, (await rowsIn(p, 'watergoal')).length], [1, 1, 1], 'rows')
    },
  }
}
