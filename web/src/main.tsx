import { Component, type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { initPlatform, platform } from './platform'
import { loadAi } from './services/ai'
import { startAccount } from './services/account'
import { startReminders } from './services/reminders'
import { importOldPhoneData } from './services/upgrade'
import { isDark, startTheme } from './ui/theme'
import { ARTIFACT } from './mode'

/** If a screen fails, say so and offer a way back instead of showing nothing. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() {
    if (!this.state.broken) return this.props.children
    return <main role="alert" className="mx-auto grid min-h-dvh max-w-sm place-content-center gap-3 px-6 text-center"><h1 className="text-4xl">This screen stopped working</h1><p className="text-soft">Your diary is safe on this device.</p><button type="button" className="mt-3 min-h-12 rounded-ctl bg-go px-5 font-semibold text-on-go" onClick={() => { location.hash = 'today'; location.reload() }}>Go back to Today</button></main>
  }
}

await initPlatform()
startTheme()
await loadAi()
if (import.meta.env.MODE === 'demo') await (await import('./demo')).startDemo()
const root = createRoot(document.getElementById('root')!)
if (ARTIFACT) await (await import('./artifact')).startArtifact().catch(e => {
  console.error(e)
  document.getElementById('boot')?.remove()
  root.render(<main role="alert" className="mx-auto grid min-h-dvh max-w-sm place-content-center gap-3 px-6 text-center"><h1 className="text-3xl">Your diary didn't load</h1><p className="text-soft">Nothing was changed. Check your connection, then reload the page.</p></main>)
  throw e
})
else await importOldPhoneData().catch(e => console.error('old diary not imported', e))
void startAccount()
root.render(<StrictMode><Safe><App /></Safe></StrictMode>)
platform.ready(isDark())
startReminders()
