import type { Reminder } from '../core/reminders'
import { ARTIFACT } from '../mode'
import { type Notifications, type Platform, type PhotoSource, type ReminderAction } from './types'

function pickFile(from: PhotoSource) {
  return new Promise<Blob | null>(done => {
    const i = document.createElement('input')
    i.type = 'file'; i.accept = 'image/*'
    if (from === 'camera') i.setAttribute('capture', 'environment')
    // on the page while it is used: some phones ignore `capture` on a detached input and open the photo library instead
    i.hidden = true; i.dataset.pick = from
    document.querySelector('input[data-pick]')?.remove()
    document.body.append(i)
    const end = (f: File | null) => { i.remove(); done(f) }
    i.onchange = () => end(i.files?.[0] ?? null)
    i.oncancel = () => end(null)
    i.click()
  })
}
/**
 * Browsers can't hold a reminder for later on their own, so these appear while Cut Log is open in a tab or as an installed app.
 * Anything due while the computer slept is skipped instead of arriving hours late.
 */
function browserNotifications(): Notifications | null {
  if (!('Notification' in window)) return null
  let timers: number[] = [], shown = (_key: string) => {}, act = (_key: string, _a: ReminderAction) => {}
  const worker = async () => navigator.serviceWorker?.getRegistration().catch(() => undefined)
  async function show(r: Reminder) {
    if (Notification.permission !== 'granted' || Date.now() - r.at > 10 * 60e3) return
    const o = { body: r.body, tag: r.key, icon: 'icon-192.png', data: { reminder: r.key } }, w = await worker()
    if (w) await w.showNotification(r.title, { ...o, actions: r.kind === 'water' ? [{ action: 'log', title: 'Add a glass' }] : ['morning', 'evening', 'weekly'].includes(r.kind) ? [] : [{ action: 'log', title: 'Take a photo' }, { action: 'snooze', title: 'Later' }] } as NotificationOptions)
    else new Notification(r.title, o).onclick = () => { window.focus(); act(r.key, 'open') }
    shown(r.key)
  }
  return {
    delivers: false,
    permission: async () => (Notification.permission === 'default' ? 'ask' : Notification.permission),
    ask: async () => (await Notification.requestPermission()) === 'granted',
    async plan(list) { timers.forEach(clearTimeout); timers = list.filter(r => r.at - Date.now() < 48 * 3600e3).map(r => window.setTimeout(() => { void show(r).catch(() => {}) }, Math.max(0, r.at - Date.now()))) },
    async clear(keys) { const w = await worker(); for (const n of (await w?.getNotifications()) ?? []) if (keys.includes(n.tag)) n.close() },
    listen(onAction, onShown) {
      act = onAction; shown = onShown
      navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.reminder) onAction(e.data.reminder, e.data.action) })
      // opened from a reminder while Cut Log was closed
      const q = new URLSearchParams(location.search), key = q.get('reminder')
      if (key) { history.replaceState(null, '', location.pathname + location.hash); onAction(key, (q.get('action') as ReminderAction) ?? 'open') }
    },
  }
}
export const web: Platform = {
  kind: 'web',
  pickPhoto: pickFile,
  secureStore: {
    getItem: async k => localStorage.getItem(k), setItem: async (k, v) => localStorage.setItem(k, v), removeItem: async k => localStorage.removeItem(k),
  },
  auth: { redirectUrl: location.origin + location.pathname, open: async url => { location.assign(url) }, onReturn: () => {} },
  network: {
    online: () => navigator.onLine,
    onChange(f) {
      const on = () => f(true), off = () => f(false)
      addEventListener('online', on); addEventListener('offline', off)
      return () => { removeEventListener('online', on); removeEventListener('offline', off) }
    },
  },
  onResume: f => document.addEventListener('visibilitychange', () => { if (!document.hidden) f() }),
  onBack: () => {},
  ready: () => {},
  setTheme: () => {},
  async saveFile(name, text) {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    a.href = url; a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  },
  health: null, notifications: ARTIFACT ? null : browserNotifications(),
}
