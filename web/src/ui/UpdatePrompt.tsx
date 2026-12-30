import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from './kit'
/** A new version waits until the person agrees, so it can't reload the page mid-entry. */
export function UpdatePrompt() {
  const { needRefresh: [ready, setReady], updateServiceWorker } = useRegisterSW({ onRegisteredSW: (_u, r) => { if (r) setInterval(() => { if (navigator.onLine) void r.update() }, 3600e3) } })
  if (!ready) return null
  return <div role="status" className="toast fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center gap-3 rounded-panel bg-go p-3 pl-5 text-on-go lg:bottom-8"><span className="flex-1">A new version is ready.</span><button type="button" className="min-h-11 px-2" onClick={() => setReady(false)}>Later</button><Button kind="accent" onClick={() => void updateServiceWorker(true)}>Update</Button></div>
}
