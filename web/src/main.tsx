import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { initPlatform, platform } from './platform'
import { startAccount } from './services/account'
import { importOldPhoneData } from './services/upgrade'
import { isDark, startTheme } from './ui/theme'

await initPlatform()
startTheme()
if (import.meta.env.MODE === 'demo') await (await import('./demo')).startDemo()
await importOldPhoneData().catch(e => console.error('old diary not imported', e))
void startAccount()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
platform.ready(isDark())
