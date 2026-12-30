export default ({ phone, rowsIn, eq, until, entry, day }) => {
  const t = day(0), row = (collection, id, data) => ({ collection, id, data, updatedAt: 5, deleted: 0 }), sheet = p => p.getByRole('dialog', { name: 'Reminders' })
  const progress = async (p, view) => { await p.evaluate(() => { location.hash = 'progress' }); await p.getByRole('heading', { name: 'Progress' }).waitFor(); if (view) await p.getByText(view, { exact: true }).click() }
  const at = hm => new Date(`${t}T${hm}:00`), prefs = more => row('notify', 'me', { meals: Object.fromEntries([['breakfast', 510], ['lunch', 780], ['snack', 1000], ['dinner', 1185]].map(([m, x]) => [m, { on: m === 'lunch', weekday: x, weekend: x, days: 'all' }])), morning: { on: false, at: 450 }, evening: { on: false, at: 1245 }, water: { on: false, every: 120 }, weekly: { on: false, day: 0, at: 1080 }, quiet: { from: 1320, to: 420 }, perDay: 8, snooze: 30, learn: true, window: 28, ...more })
  /** Notifications that are written down instead of shown. */
  const pretend = state => `window.asked = 0; window.shown = []; let state = '${state}'
    Object.defineProperty(Notification, 'permission', { get: () => state }); Notification.requestPermission = async () => { asked++; return state = state === 'default' ? 'granted' : state }
    const real = window.Notification; window.Notification = new Proxy(real, { construct: (_, [title, o]) => { shown.push({ title, tag: o.tag }); return { close() {} } } })
    ServiceWorkerRegistration.prototype.showNotification = async (title, o) => { shown.push({ title, tag: o.tag, actions: (o.actions ?? []).map(a => a.action) }) }`
  const shown = p => p.evaluate(() => shown.map(x => x.tag)), press = (p, reminder, action) => p.evaluate(d => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: d })) }, { reminder, action })
  return {
    async 'gym or rest can be logged at the top of Progress, for today and for a missed day'() {
      const p = await phone([]); await progress(p); const box = p.getByRole('region', { name: 'Gym or rest' }), training = async d => (await rowsIn(p, 'day')).find(x => x.date === d)?.training ?? null
      const r = await box.getByRole('button', { name: 'Gym' }).boundingBox(); if (r.y > 450) throw new Error(`too far down: ${r.y}`); if (r.height < 48) throw new Error('too small')
      await box.getByRole('button', { name: 'Gym' }).click(); await until(async () => await training(t) === 'gym', 'gym saved for today'); eq(await box.getByRole('button', { name: 'Gym' }).getAttribute('aria-pressed'), 'true', 'shown as chosen')
      await box.getByRole('radio', { name: /^Yesterday/ }).click(); await box.getByRole('button', { name: 'Rest' }).click(); await until(async () => await training(day(-1)) === 'rest', 'rest saved for yesterday'); eq(await training(t), 'gym', 'today untouched')
      await box.getByRole('button', { name: 'Rest' }).click(); await until(async () => await training(day(-1)) === null, 'second tap clears it'); await box.getByText('1 gym day in 7').waitFor()
      await p.evaluate(() => { location.hash = 'today' }); await p.getByRole('heading', { name: 'Today' }).waitFor(); eq(await p.getByRole('button', { name: 'Gym', exact: true }).getAttribute('aria-pressed'), 'true', 'Today agrees'); eq(p.errors, [], 'errors')
    },
    async 'the calendar shows gym days, reads out a tapped day and opens it'() {
      const p = await phone([row('day', t, { date: t, training: 'gym' }), row('day', day(-7), { date: day(-7), training: 'gym' }), row('day', day(-8), { date: day(-8), training: 'rest' }), entry(day(-7), 'lunch', 'Momo', 700)], { viewport: { width: 360, height: 700 } }); await progress(p)
      const cal = p.getByRole('region', { name: 'Your last 17 weeks' }); await cal.getByText('2 gym days.').waitFor(); const g = cal.getByRole('slider', { name: 'Day' }); await g.focus(); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await cal.getByText(/: .*points, gym$/).waitFor()
      if (!/gym/.test(await g.getAttribute('aria-valuetext'))) throw new Error(await g.getAttribute('aria-valuetext')); await cal.getByText('Daily score').click(); if (!/points/.test(await g.getAttribute('aria-valuetext'))) throw new Error('no score')
      await g.scrollIntoViewIfNeeded(); const r = await g.boundingBox(); await p.touchscreen.tap(r.x + 9, r.y + 30); if (!/nothing logged/.test(await g.getAttribute('aria-valuetext'))) throw new Error('tap did not pick the first day')
      eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll'); for (let i = 0; i < 17; i++) await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); await cal.getByText('points, gym').waitFor(); await cal.getByRole('button', { name: 'Open day' }).click(); await p.getByText('Momo').first().waitFor(); eq(p.errors, [], 'errors')
    },
    async 'habits shows the usual time after a week, and it can be corrected'() {
      const p = await phone([...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => entry(day(-i), 'breakfast', 'Oats', 300, 500 + (i % 3) * 4 - 4)), entry(day(-1), 'dinner', 'Dal', 500, 1200), entry(day(-2), 'dinner', 'Dal', 500, 1200)]); await progress(p, 'Habits')
      await p.getByRole('radio', { name: 'Breakfast' }).click(); await p.getByText('You usually log breakfast around 8:20 AM').waitFor(); await p.getByRole('radio', { name: 'Dinner' }).click(); await p.getByText('2 of 7 days so far').waitFor()
      await p.getByRole('radio', { name: 'Breakfast' }).click(); await p.getByRole('button', { name: 'Correct this time' }).click(); const d = p.getByRole('dialog'); await d.getByLabel('Weekdays, usual time').fill('07:10'); await d.getByLabel('Weekends, usual time').fill('07:10'); await d.getByRole('button', { name: 'Save' }).click()
      await p.getByText('You said you have breakfast around 7:10 AM').waitFor(); eq((await rowsIn(p, 'habits'))[0].set.breakfast, { weekday: 430, weekend: 430 }, 'saved'); eq(p.errors, [], 'errors')
    },
    async 'permission is asked only when the first reminder is switched on'() {
      const p = await phone([], { init: pretend('default') }); await p.evaluate(() => { location.hash = 'profile' }); await p.getByRole('button', { name: /Meals, water and more/ }).click(); const s = sheet(p); await s.waitFor(); await p.waitForTimeout(300)
      eq(await p.evaluate(() => asked), 0, 'nothing asked by looking'); eq(await s.getByRole('switch', { checked: true }).count(), 1, 'only Follow my routine is on'); eq((await rowsIn(p, 'notify')).length, 0, 'nothing saved yet')
      await s.getByRole('switch', { name: 'Lunch' }).click(); await until(() => p.evaluate(() => asked === 1), 'asked once'); await s.getByRole('switch', { name: 'Water' }).click(); await p.waitForTimeout(300); eq(await p.evaluate(() => asked), 1, 'not asked again')
      await s.getByText('reminders arrive only while Cut Log is open').waitFor(); eq((await rowsIn(p, 'notify'))[0].meals.lunch.on, true, 'saved'); eq(p.errors, [], 'errors')
    },
    async 'blocked notifications are explained instead of failing quietly'() {
      const p = await phone([prefs()], { init: pretend('denied'), at: at('12:50') }); await p.evaluate(() => { location.hash = 'profile' }); await p.getByRole('button', { name: /Meals, water and more/ }).click(); await sheet(p).getByText('Notifications are blocked for Cut Log').waitFor()
      await p.clock.runFor(30 * 60e3); eq(await shown(p), [], 'nothing shown'); eq(p.errors, [], 'errors')
    },
    async 'a lunch reminder comes on time, waits when told Later, and stops once lunch is logged'() {
      const p = await phone([prefs()], { init: pretend('granted'), at: at('12:50') }); await p.clock.runFor(5000); await p.waitForTimeout(300); eq(await shown(p), [], 'not early')
      await p.clock.runFor(11 * 60e3); await until(async () => (await shown(p)).length === 1, 'lunch reminder'); eq(await shown(p), [`${t}|lunch`], 'the right one'); await p.clock.runFor(5000); await p.waitForTimeout(200)
      await press(p, `${t}|lunch`, 'snooze'); await p.getByText(/reminded at 1:3\d PM/).waitFor(); await p.clock.runFor(2000); await p.waitForTimeout(300); await p.clock.runFor(31 * 60e3); await until(async () => (await shown(p)).length === 2, 'again after the snooze')
      eq((await rowsIn(p, 'nudge')).filter(x => x.outcome === 'snoozed').length, 1, 'the answer is remembered'); await p.clock.runFor(4 * 3600e3); await p.waitForTimeout(200); eq((await shown(p)).length, 2, 'no nagging'); eq(p.errors, [], 'errors')
    },
    async 'no reminder for a meal that is already logged, or in quiet hours'() {
      const p = await phone([prefs(), entry(t, 'lunch', 'Momo', 600, 745)], { init: pretend('granted'), at: at('12:50') }); await p.clock.runFor(5000); await p.waitForTimeout(300); await p.clock.runFor(3600e3); await p.waitForTimeout(200); eq(await shown(p), [], 'lunch is logged')
      const q = await phone([prefs({ quiet: { from: 720, to: 840 } })], { init: pretend('granted'), at: at('12:50') }); await q.clock.runFor(5000); await q.waitForTimeout(300); await q.clock.runFor(20 * 60e3); await q.waitForTimeout(200); eq(await shown(q), [], 'quiet hours'); eq([...p.errors, ...q.errors], [], 'errors')
    },
    async 'Add a glass on a water reminder logs the water, with undo'() {
      const p = await phone([prefs({ water: { on: true, every: 60 } })], { init: pretend('granted'), at: at('15:00') }); await p.clock.runFor(4000); await press(p, `${t}|water`, 'log'); await p.getByText('250 ml of water added').waitFor(); eq((await rowsIn(p, 'water')).map(x => x.ml), [250], 'one glass')
      await p.getByRole('button', { name: 'Undo' }).click(); await until(async () => (await rowsIn(p, 'water')).length === 0, 'undone'); eq(p.errors, [], 'errors')
    },
  }
}
