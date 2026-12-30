import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Camera } from '@capacitor/camera'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Network } from '@capacitor/network'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { reminderId } from '../core/reminders'
import { type Notifications, type Platform, PhotoError, type ReminderAction } from './types'

const cancelled = (e: unknown) => /cancel/i.test(String((e as Error)?.message))
const CHANNELS = { meals: 'Meal reminders', water: 'Water reminders', notes: 'Good morning, evening and weekly' }
/** Android keeps these itself, so they arrive with the app closed and offline. Alarms are inexact, which needs no special permission. */
export const phoneNotifications: Notifications = {
  delivers: true,
  permission: async () => { const { display } = await LocalNotifications.checkPermissions(); return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'ask' },
  async ask() {
    if ((await LocalNotifications.requestPermissions()).display !== 'granted') return false
    for (const [id, name] of Object.entries(CHANNELS)) await LocalNotifications.createChannel({ id, name, importance: 3 })
    return true
  },
  async plan(list) {
    const { notifications } = await LocalNotifications.getPending()
    if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) })
    if (list.length) await LocalNotifications.schedule({ notifications: list.map(r => {
      const group = r.kind === 'water' ? 'water' as const : ['morning', 'evening', 'weekly'].includes(r.kind) ? 'notes' as const : 'meals' as const
      return { id: reminderId(r.key), title: r.title, body: r.body, channelId: group, isExactNotification: false, schedule: { at: new Date(r.at), allowWhileIdle: true }, extra: { reminder: r.key }, ...(group !== 'notes' && { actionTypeId: group }) }
    }) })
  },
  async clear(keys) {
    const ids = keys.map(reminderId), { notifications } = await LocalNotifications.getDeliveredNotifications(), mine = notifications.filter(n => ids.includes(n.id))
    if (mine.length) await LocalNotifications.removeDeliveredNotifications({ notifications: mine })
  },
  listen(onAction) {
    void LocalNotifications.registerActionTypes({ types: [
      { id: 'meals', actions: [{ id: 'log', title: 'Take a photo' }, { id: 'snooze', title: 'Later' }, { id: 'skip', title: 'Not today' }] },
      { id: 'water', actions: [{ id: 'log', title: 'Add a glass' }] },
    ] })
    void LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
      const key = notification.extra?.reminder; if (key) onAction(key, ['log', 'snooze', 'skip'].includes(actionId) ? actionId as ReminderAction : 'open')
    })
  },
}
export async function createNative(): Promise<Platform> {
  let online = (await Network.getStatus()).connected
  const { id } = await App.getInfo()
  const setTheme = (dark: boolean) => { void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }) }
  return {
    kind: 'native',
    async pickPhoto(from) {
      if (from === 'camera') {
        const p = await Camera.requestPermissions({ permissions: ['camera'] })
        if (p.camera === 'denied') throw new PhotoError('denied')
      }
      try {
        const size = { quality: 85, targetWidth: 1280, targetHeight: 1280, correctOrientation: true }
        const r = from === 'camera'
          ? await Camera.takePhoto({ ...size, saveToGallery: false })
          : (await Camera.chooseFromGallery({ ...size, limit: 1 })).results[0]
        return r?.webPath ? await (await fetch(r.webPath)).blob() : null
      } catch (e) { if (cancelled(e)) return null; throw new PhotoError('failed') }
    },
    secureStore: {
      getItem: k => SecureStorage.getItem(k), setItem: (k, v) => SecureStorage.setItem(k, v), removeItem: k => SecureStorage.removeItem(k),
    },
    auth: {
      redirectUrl: `${id}://auth`,
      open: url => Browser.open({ url }),
      onReturn: f => { void App.addListener('appUrlOpen', ({ url }) => { if (/^[^?#]*/.exec(url)![0].replace(/\/$/, '') === `${id}://auth`) { void Browser.close().catch(() => {}); f(url) } }) },
    },
    network: {
      online: () => online,
      onChange(f) {
        const h = Network.addListener('networkStatusChange', s => { online = s.connected; f(online) })
        return () => { void h.then(x => x.remove()) }
      },
    },
    onResume: f => { void App.addListener('resume', f) },
    onBack: f => { void App.addListener('backButton', () => { if (!f()) void App.minimizeApp() }) },
    ready(dark) { setTheme(dark); void SplashScreen.hide({ fadeOutDuration: 200 }) },
    setTheme,
    async saveFile(name, text) {
      const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
      try { await Share.share({ title: name, files: [uri], dialogTitle: 'Save your backup' }) } catch (e) { if (!cancelled(e)) throw e }
    },
    health: null, notifications: phoneNotifications,
  }
}
