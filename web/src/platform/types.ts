/** Everything the app needs from a device. Adding iOS means checking `native.ts` there; no screen or business code changes. */
export interface KeyValue { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void>; removeItem(k: string): Promise<void> }
export type PhotoSource = 'camera' | 'library'
export class PhotoError extends Error { constructor(public code: 'denied' | 'failed') { super(code) } }
export interface Platform {
  kind: 'web' | 'native'
  /** Opens the system camera or picker. Null means the person cancelled. */
  pickPhoto(from: PhotoSource): Promise<Blob | null>
  /** Where sign-in tokens live: the Android Keystore or iOS Keychain on phones. */
  secureStore: KeyValue
  /** Sends the person to a sign-in page; `onReturn` gets the URL they come back on. */
  auth: { redirectUrl: string; open(url: string): Promise<void>; onReturn(f: (url: string) => void): void }
  network: { online(): boolean; onChange(f: (online: boolean) => void): () => void }
  onResume(f: () => void): void
  /** Android's back button. Return false to let the app go to the background. */
  onBack(f: () => boolean): void
  ready(dark: boolean): void
  setTheme(dark: boolean): void
  saveFile(name: string, text: string): Promise<void>
  /** Not available yet on any platform. Screens must hide the feature while these are null. */
  health: { steps(date: string): Promise<number | null> } | null
  notifications: { schedule(id: string, at: Date, text: string): Promise<void> } | null
}
