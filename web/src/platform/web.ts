import { type Platform, type PhotoSource } from './types'

function pickFile(from: PhotoSource) {
  return new Promise<Blob | null>(done => {
    const i = document.createElement('input')
    i.type = 'file'; i.accept = 'image/*'
    if (from === 'camera') i.capture = 'environment'
    i.onchange = () => done(i.files?.[0] ?? null)
    i.oncancel = () => done(null)
    i.click()
  })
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
  health: null, notifications: null,
}
