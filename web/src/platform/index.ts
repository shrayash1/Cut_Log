import { Capacitor } from '@capacitor/core'
import type { Platform } from './types'
import { web } from './web'
export * from './types'
export let platform: Platform = web
export async function initPlatform() {
  if (Capacitor.isNativePlatform()) platform = await (await import('./native')).createNative()
}
