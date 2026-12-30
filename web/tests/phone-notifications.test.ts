import { beforeEach, expect, it, vi } from 'vitest'
import type { Reminder } from '../src/core/reminders'
const os = vi.hoisted(() => ({ pending: [] as any[], showing: [] as any[], cancelled: [] as number[], removed: [] as number[], channels: [] as string[], allowed: 'prompt', tap: null as any }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {
  checkPermissions: async () => ({ display: os.allowed }), requestPermissions: async () => ({ display: os.allowed = os.allowed === 'prompt' ? 'granted' : os.allowed }),
  createChannel: async (c: any) => { os.channels.push(c.id) }, getPending: async () => ({ notifications: os.pending }), getDeliveredNotifications: async () => ({ notifications: os.showing }),
  cancel: async (o: any) => { const ids = o.notifications.map((n: any) => n.id); os.cancelled.push(...ids); os.pending = os.pending.filter(n => !ids.includes(n.id)) },
  schedule: async (o: any) => { os.pending.push(...o.notifications) }, removeDeliveredNotifications: async (o: any) => { os.removed.push(...o.notifications.map((n: any) => n.id)) },
  registerActionTypes: async () => {}, addListener: async (_: string, f: any) => { os.tap = f } } }))
import { phoneNotifications as phone } from '../src/platform/native'
const r = (kind: any, at: number): Reminder => ({ key: `2026-12-30|${kind}`, date: '2026-12-30', kind, at, title: kind, body: 'b' })
beforeEach(() => { os.pending = []; os.showing = []; os.cancelled = []; os.removed = []; os.channels = []; os.allowed = 'prompt' })

it('planning again replaces the old plan, so nothing arrives twice', async () => {
  await phone.plan([r('lunch', 1000), r('water', 2000)]); const first = os.pending.map(n => n.id); await phone.plan([r('lunch', 1500)])
  expect(os.cancelled).toEqual(first); expect(os.pending.map(n => [n.extra.reminder, n.schedule.at.getTime()])).toEqual([['2026-12-30|lunch', 1500]])
})
it('never asks Android for exact alarms, and files each kind under its own channel', async () => {
  await phone.plan([r('lunch', 1), r('water', 2), r('morning', 3)])
  expect(os.pending.every(n => n.isExactNotification === false && n.schedule.allowWhileIdle)).toBe(true); expect(os.pending.map(n => [n.channelId, n.actionTypeId])).toEqual([['meals', 'meals'], ['water', 'water'], ['notes', undefined]])
})
it('says whether it may ask, and makes no channels when refused', async () => {
  expect(await phone.permission()).toBe('ask'); expect(await phone.ask()).toBe(true); expect(await phone.permission()).toBe('granted'); expect(os.channels).toEqual(['meals', 'water', 'notes'])
  os.allowed = 'denied'; os.channels = []; expect(await phone.ask()).toBe(false); expect(os.channels).toEqual([]); expect(await phone.permission()).toBe('denied')
})
it('takes a logged meal off the screen and leaves the others', async () => {
  await phone.plan([r('lunch', 1), r('water', 2)]); os.showing = os.pending; await phone.clear(['2026-12-30|lunch']); expect(os.removed).toEqual([os.pending[0].id])
})
it('passes on which button was pressed; a plain tap opens the app', () => {
  const got: string[][] = []; phone.listen((k, a) => got.push([k, a]), () => {})
  for (const actionId of ['log', 'snooze', 'skip', 'tap']) os.tap({ actionId, notification: { extra: { reminder: 'x|lunch' } } })
  expect(got.map(g => g[1])).toEqual(['log', 'snooze', 'skip', 'open'])
})
