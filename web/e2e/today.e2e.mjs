export default ({ phone, rowsIn, finger, mid, eq, until, entry, day }) => {
  const t = day(0), n = async (p, c = 'entry') => (await rowsIn(p, c)).length, row = (p, name) => p.locator('.mrow', { hasText: name })
  return {
    async 'one tap on a quick add logs it, and Undo takes it back'() {
      const p = await phone([1, 2, 3].map(i => entry(day(-i), 'lunch', 'Dal bhat', 600))), chip = p.getByRole('button', { name: /^Dal bhat/ })
      await chip.click(); await until(async () => (await n(p)) === 4, 'the food is logged')
      const e = (await rowsIn(p, 'entry')).find(x => x.date === t); eq([e.name, typeof e.at], ['Dal bhat', 'number'], 'entry')
      await p.getByRole('button', { name: 'Undo' }).click(); await until(async () => (await n(p)) === 3, 'undo'); eq(p.errors, [], 'errors')
    },
    async 'quick adds can be created, removed and joined into a usual'() {
      const p = await phone([1, 2, 3].map(i => entry(day(-i), 'lunch', 'Dal bhat', 600)))
      await p.getByRole('button', { name: 'Edit' }).click(); await p.getByRole('button', { name: 'New quick add' }).click(); await p.getByRole('tab', { name: 'Type it in' }).click()
      await p.getByLabel('Food', { exact: true }).fill('Whey'); await p.getByLabel('Calories', { exact: true }).fill('120'); await p.getByRole('button', { name: 'Save as quick add' }).click()
      await p.getByRole('button', { name: 'Whey', exact: true }).click(); await p.getByRole('button', { name: 'Dal bhat', exact: true }).click(); await p.getByRole('button', { name: 'Done' }).click()
      await p.getByRole('button', { name: /^Usual: / }).click(); await until(async () => (await rowsIn(p, 'entry')).filter(e => e.date === t).length === 2, 'the usual logs both')
      await p.getByRole('button', { name: 'Edit' }).click(); await p.getByRole('button', { name: 'Remove Dal bhat from quick add' }).click(); await p.getByRole('button', { name: 'Remove Whey from quick add' }).click(); await p.getByRole('button', { name: 'Done' }).click()
      await until(async () => (await p.locator('section[aria-labelledby=quick] .rounded-full').count()) === 0, 'both are gone'); eq(await n(p, 'meal'), 2, 'saved meals are kept'); eq(p.errors, [], 'errors')
    },
    async 'swiping left deletes with undo, and a small swipe does nothing'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500)]), go = await finger(p); await row(p, 'Momo').scrollIntoViewIfNeeded(); const [x, y] = await mid(row(p, 'Momo'))
      await go([x, y], [x - 50, y]); await p.waitForTimeout(400); eq(await n(p), 1, 'small swipe'); eq(await p.locator('dialog').count(), 0, 'a swipe is not a tap')
      await go([x + 60, y], [x - 80, y]); await until(async () => (await n(p)) === 0, 'deleted'); await p.getByRole('button', { name: 'Undo' }).click(); await until(async () => (await n(p)) === 1, 'undo')
    },
    async 'swiping right logs it again'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500)]), go = await finger(p); await row(p, 'Momo').scrollIntoViewIfNeeded(); const [x, y] = await mid(row(p, 'Momo'))
      await go([x - 60, y], [x + 80, y]); await until(async () => (await n(p)) === 2, 'a second one'); eq([...new Set((await rowsIn(p, 'entry')).map(e => e.meal))], ['lunch'], 'same meal')
    },
    async 'holding a food lifts it to another meal, and scrolling does not'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500)]), go = await finger(p); await p.locator('[data-meal=dinner]').scrollIntoViewIfNeeded(); await p.waitForTimeout(200)
      const from = await mid(row(p, 'Momo')), to = await mid(p.locator('[data-meal=dinner]')); await go(from, [from[0], from[1] + 60]); await p.waitForTimeout(300); eq((await rowsIn(p, 'entry'))[0].meal, 'lunch', 'a quick drag only scrolls')
      await p.locator('[data-meal=dinner]').scrollIntoViewIfNeeded(); await p.waitForTimeout(300)
      await go(await mid(row(p, 'Momo')), await mid(p.locator('[data-meal=dinner]')), 550); await until(async () => (await rowsIn(p, 'entry'))[0].meal === 'dinner', 'moved to dinner'); eq(to.length, 2, 'target'); eq(p.errors, [], 'errors')
    },
    async 'water: one tap, custom amount, goal, history and undo'() {
      const p = await phone(), sum = async () => (await rowsIn(p, 'water')).reduce((s, w) => s + w.ml, 0)
      await p.getByRole('button', { name: 'Add 250 ml of water' }).click(); await until(async () => (await sum()) === 250, 'one tap'); await p.getByRole('button', { name: 'Undo' }).click(); await until(async () => (await sum()) === 0, 'undo')
      await p.getByRole('button', { name: /^Water/ }).click(); await p.getByRole('button', { name: /Bottle/ }).click(); await p.getByLabel('Another amount').fill('330'); await p.getByRole('button', { name: 'Add', exact: true }).click(); await until(async () => (await sum()) === 830, 'bottle and custom')
      await p.getByRole('button', { name: 'Goal and glass sizes' }).click(); eq(await p.getByRole('button', { name: 'No goal' }).getAttribute('aria-pressed'), 'true', 'no goal is assumed'); await p.getByRole('button', { name: '2,000 ml' }).click(); await p.getByRole('button', { name: 'Save' }).click()
      await p.getByText('of 2,000 ml').first().waitFor(); await p.getByRole('button', { name: 'Delete 330 ml' }).click(); await until(async () => (await sum()) === 500, 'one drink deleted'); eq(p.errors, [], 'errors')
    },
    async 'dark is the default, and the chosen theme stays after a reload'() {
      const p = await phone(), theme = () => p.evaluate(() => document.documentElement.dataset.theme); eq(await theme(), 'dark', 'default')
      await p.goto(p.url().split('#')[0] + '#profile'); await p.getByRole('radio', { name: 'Light' }).click(); await until(async () => (await theme()) === 'light', 'light'); await p.waitForTimeout(900); await p.reload(); await p.getByRole('heading', { name: 'Profile' }).waitFor(); eq(await theme(), 'light', 'after reload'); eq(p.errors, [], 'errors')
    },
  }
}
