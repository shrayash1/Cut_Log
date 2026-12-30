import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Camera } from '@capacitor/camera'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Network } from '@capacitor/network'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { type Platform, PhotoError } from './types'

const cancelled = (e: unknown) => /cancel/i.test(String((e as Error)?.message))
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
      onReturn: f => { void App.addListener('appUrlOpen', ({ url }) => { if (url.startsWith(`${id}://auth`)) { void Browser.close().catch(() => {}); f(url) } }) },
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
    health: null, notifications: null,
  }
}
