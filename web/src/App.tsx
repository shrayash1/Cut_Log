import { lazy, Suspense, useDeferredValue, useEffect, useLayoutEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { isoDate } from './core/dates'
import { useProfile } from './data/hooks'
import { platform } from './platform'
import { useAccount } from './services/account'
import { Onboarding } from './features/goals'
import { DEMO } from './features/food'
import Today from './features/Today'
import Scan from './features/Scan'
import Coach from './features/Coach'
import Profile from './features/Profile'
import { Toasts } from './ui/kit'
import { NavBar, type Tab, TABS } from './ui/NavBar'
import { closeTop } from './ui/overlay'
import { UpdatePrompt } from './ui/UpdatePrompt'

const Progress = lazy(() => import('./features/Progress'))
const fromHash = (): Tab => TABS.find(t => t[0] === location.hash.slice(1))?.[0] ?? 'today'

export default function App() {
  const [tab, setTab] = useState<Tab>(fromHash), [date, setDate] = useState(isoDate), [online, setOnline] = useState(platform.network.online()), profile = useProfile(), account = useAccount()
  // the bar answers a tap at once; the page behind it follows
  const page = useDeferredValue(tab)
  useLayoutEffect(() => { scrollTo(0, 0) }, [page])
  useEffect(() => {
    const f = () => setTab(fromHash())
    addEventListener('hashchange', f)
    const off = platform.network.onChange(setOnline)
    platform.onBack(() => { if (closeTop()) return true; if (fromHash() !== 'today') { location.hash = 'today'; return true } return false })
    // an app left open overnight should wake up on the new day
    let day = isoDate(); platform.onResume(() => { const d = isoDate(); if (d !== day) { day = d; setDate(d) } })
    return () => { removeEventListener('hashchange', f); off() }
  }, [])
  const ready = profile !== undefined
  // the empty plate from index.html stays until there is something to put in its place
  useLayoutEffect(() => { if (ready) document.getElementById('boot')?.remove() }, [ready])
  if (!ready) return null
  // signing in from another device must be possible before any setup
  if (profile === null && account.status !== 'joining' && account.status !== 'conflict') return <><Onboarding /><Toasts /></>
  return (
    <div className="lg:flex">
      <a href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only z-50 rounded-full bg-go px-5 py-3 text-on-go focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(8rem+env(safe-area-inset-bottom))] outline-none lg:order-2 lg:px-12 lg:pt-8 lg:pb-12">
        {DEMO && <p className="mb-4 rounded-full bg-plate px-4 py-2 text-center text-sm">Example data. Resets when you reload.</p>}
        {!online && <p role="status" className="mb-4 flex items-center justify-center gap-2 rounded-full bg-plate px-4 py-2 text-sm font-medium"><WifiOff size={16} aria-hidden />Offline. Your diary still works and saves here.</p>}
        {account.status === 'conflict' && tab !== 'profile' && <a href="#profile" className="mb-4 block rounded-full bg-accent px-4 py-2.5 text-center font-semibold text-on-accent">Choose what to keep to finish signing in</a>}
        <Suspense fallback={<p className="pulse-soft py-20 text-center text-soft">Drawing your charts</p>}>
          {page === 'today' && <Today date={date} setDate={setDate} />}{page === 'scan' && <Scan date={date} done={() => { location.hash = 'today' }} />}{page === 'progress' && <Progress onOpen={d => { setDate(d); location.hash = 'today' }} />}{page === 'coach' && <Coach />}{page === 'profile' && <Profile />}
        </Suspense>
      </main>
      <NavBar tab={tab} />
      <Toasts /><UpdatePrompt />
    </div>
  )
}
