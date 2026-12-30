import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { ChartNoAxesColumn, MessageCircle, ScanLine, Soup, UserRound, WifiOff } from 'lucide-react'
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
import { cx, Toasts } from './ui/kit'
import { closeTop } from './ui/overlay'
import { UpdatePrompt } from './ui/UpdatePrompt'

const Progress = lazy(() => import('./features/Progress'))
const TABS = [['today', 'Today', Soup], ['progress', 'Progress', ChartNoAxesColumn], ['scan', 'Scan', ScanLine], ['coach', 'Coach', MessageCircle], ['profile', 'Profile', UserRound]] as const
type Tab = (typeof TABS)[number][0]
const fromHash = (): Tab => TABS.find(t => t[0] === location.hash.slice(1))?.[0] ?? 'today'

export default function App() {
  const [tab, setTab] = useState<Tab>(fromHash), [date, setDate] = useState(isoDate), [online, setOnline] = useState(platform.network.online()), profile = useProfile(), account = useAccount()
  useEffect(() => {
    const f = () => { setTab(fromHash()); scrollTo(0, 0) }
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
          {tab === 'today' && <Today date={date} setDate={setDate} />}{tab === 'scan' && <Scan date={date} done={() => { location.hash = 'today' }} />}{tab === 'progress' && <Progress onOpen={d => { setDate(d); location.hash = 'today' }} />}{tab === 'coach' && <Coach />}{tab === 'profile' && <Profile />}
        </Suspense>
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-[rgb(var(--bar)/.88)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:border-t-0 lg:border-r lg:bg-plate lg:sticky lg:top-0 lg:order-1 lg:h-dvh lg:w-60 lg:shrink-0">
        <p className="hidden px-7 pt-9 pb-8 font-display tight text-3xl font-bold lg:block">Cut Log</p>
        <ul className="mx-auto grid h-20 max-w-lg grid-cols-5 lg:mx-4 lg:flex lg:h-auto lg:flex-col lg:gap-1">
          {TABS.map(([id, label, Icon]) => id === 'scan' ? (
            <li key={id} className="lg:order-first lg:mb-4"><a href="#scan" aria-current={tab === id ? 'page' : undefined} className="group flex h-full flex-col items-center justify-end gap-1 pb-3 text-sm font-semibold lg:h-14 lg:flex-row lg:justify-center lg:gap-3 lg:rounded-full lg:bg-accent lg:pb-0 lg:text-lg lg:text-on-accent"><span className={cx('-mt-9 grid size-[4.25rem] place-items-center rounded-full bg-accent text-on-accent ring-[6px] ring-ground transition-transform group-active:scale-90 lg:mt-0 lg:size-auto lg:bg-transparent lg:ring-0')}><Icon size={30} strokeWidth={2.4} className="lg:size-6" /></span><span className={cx(tab === id ? 'text-accent-text lg:text-inherit' : 'text-soft lg:text-inherit')}>{label}</span></a></li>
          ) : (
            <li key={id}><a href={`#${id}`} aria-current={tab === id ? 'page' : undefined} className={cx('flex h-full flex-col items-center justify-end gap-1 pb-3 text-sm lg:h-12 lg:flex-row lg:justify-start lg:gap-3.5 lg:rounded-full lg:px-5 lg:pb-0 lg:text-base', tab === id ? 'font-semibold text-accent-text lg:bg-ground' : 'text-soft')}><Icon size={25} strokeWidth={tab === id ? 2.6 : 2} />{label}</a></li>
          ))}
        </ul>
      </nav>
      <Toasts /><UpdatePrompt />
    </div>
  )
}
