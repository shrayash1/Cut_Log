export default ({ phone, rowsIn, eq, until, entry, day }) => {
  const t = day(0), row = (collection, id, data) => ({ collection, id, data, updatedAt: 5, deleted: 0 })
  const me = extra => row('profile', 'me', { goal: 'lose', sex: 'male', age: 30, heightCm: 180, activity: 'light', targets: { kcal: 2000, protein: 120, carbs: 200, fat: 60, fiber: 28 }, diets: [], allergens: [], ...extra })
  const go = (p, tab) => p.evaluate(h => { location.hash = h }, tab)
  return {
    async 'the daily score shows what moves it, and can be hidden'() {
      const p = await phone([entry(t, 'lunch', 'Momo', 500), row('watergoal', 'me', { ml: 2000, sizes: [{ name: 'Glass', ml: 250 }] })]), score = p.getByRole('button', { name: /^Daily score/ })
      await score.click(); for (const x of ['Calories', 'Protein', 'Water', 'Meals logged']) await p.locator('dialog').getByText(x).first().waitFor(); await p.locator('dialog').getByRole('button', { name: 'Close' }).click()
      await go(p, 'profile'); await p.getByRole('group', { name: 'Daily score on Today' }).or(p.getByRole('radiogroup', { name: 'Daily score on Today' })).getByText('Hide').click(); await until(async () => (await rowsIn(p, 'profile'))[0].hideScore === true, 'saved')
      await go(p, 'today'); await p.getByRole('heading', { name: 'Quick add' }).waitFor(); eq(await score.count(), 0, 'hidden'); eq(p.errors, [], 'errors')
    },
    async 'no score before the first meal, instead of a zero'() { const p = await phone([]); await p.getByRole('heading', { name: 'Quick add' }).waitFor(); await p.waitForTimeout(300); eq(await p.getByRole('button', { name: /^Daily score/ }).count(), 0, 'score'); eq(p.errors, [], 'errors') },
    async 'meal ideas follow the kitchen, scale to the household and log one plate'() {
      const p = await phone([me({ kitchen: { styles: ['nepali'], people: 4 } })]); await p.getByRole('button', { name: 'Add to lunch' }).click(); await p.getByRole('tab', { name: 'Ideas' }).click()
      const d = p.locator('dialog[open]').last(), list = d.getByRole('listitem'); await list.first().waitFor(); for (const x of await list.allInnerTexts()) if (!/Nepali/.test(x)) throw new Error(`not Nepali: ${x}`)
      const name = (await list.first().innerText()).split('\n')[0]; await list.first().getByRole('button').click(); await p.getByText('To cook for 4').waitFor(); await p.getByRole('button', { name: 'More people' }).click(); await p.getByText('To cook for 5').waitFor(); await p.getByRole('button', { name: 'Add to lunch' }).last().click()
      await until(async () => (await rowsIn(p, 'entry')).some(e => e.name === name && e.meal === 'lunch' && e.items.length), 'logged'); eq(p.errors, [], 'errors')
    },
    async 'measurements give an estimate with its range, and unusual ones are questioned'() {
      const p = await phone([me({}), row('weight', t, { date: t, kg: 80 })]); await go(p, 'progress'); await p.getByText('Body', { exact: true }).click(); await p.getByRole('button', { name: 'Measure', exact: true }).click()
      await p.getByLabel('Waist').fill('850'); await p.getByText(/Check waist/).waitFor(); await p.getByLabel('Waist').fill('85'); await p.getByLabel('Neck').fill('38'); await p.getByRole('button', { name: /^Save, about \d+% body fat/ }).click()
      await p.getByText(/^About \d+% body fat/).waitFor(); await p.getByText(/^Most likely between/).waitFor(); eq((await rowsIn(p, 'body'))[0].girths, { waist: 85, neck: 38 }, 'saved'); eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll'); eq(p.errors, [], 'errors')
    },
    async 'under 18 gets no body estimate'() { const p = await phone([me({ age: 16 })]); await go(p, 'progress'); await p.getByText('Body', { exact: true }).click(); await p.getByText(/for adults/).waitFor(); eq(await p.getByRole('button', { name: 'Measure', exact: true }).count(), 0, 'measure button'); eq(p.errors, [], 'errors') },
  }
}
