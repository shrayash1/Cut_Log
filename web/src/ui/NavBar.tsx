/**
 * The tab bar. A glass ball carries the current tab's icon and leaps to the next one; the bar swells up to catch it.
 * The centre button opens Scan, and becomes the camera shutter while Scan is open.
 * Everything that moves is a transform or opacity, so it stays smooth while the next page is being drawn.
 */
import { useLayoutEffect, useRef } from 'react'
import { ChartNoAxesColumn, MessageCircle, RotateCcw, ScanLine, Soup, UserRound } from 'lucide-react'
import { cx } from './kit'
import { motion } from './motion'
import { useShutter } from './shutter'

export const TABS = [['today', 'Today', Soup], ['progress', 'Progress', ChartNoAxesColumn], ['scan', 'Scan', ScanLine], ['coach', 'Coach', MessageCircle], ['profile', 'Profile', UserRound]] as const
export type Tab = (typeof TABS)[number][0]
const SCAN = 2, SHUTTER = { aim: 'Take photo', busy: 'Cancel', again: 'New photo' }
const col = (i: number) => `translateX(${i * 100}%)`

/** One leap: crouch, fly over whatever is between, squash on landing. A leap cut short continues from where the ball is. */
function useLeap(i: number) {
  const x = useRef<HTMLDivElement>(null), y = useRef<HTMLDivElement>(null), s = useRef<HTMLDivElement>(null), last = useRef(i)
  useLayoutEffect(() => {
    const from = last.current, els = [x.current!, y.current!, s.current!] as const; last.current = i
    if (from === i) return
    const flying = els[0].getAnimations().length > 0, [x0, y0] = flying ? els.map(e => getComputedStyle(e).transform) : [col(from), 'none']
    els.forEach(e => e.getAnimations().forEach(a => a.cancel()))
    if (!motion() || !els[0].offsetParent) return
    const steps = Math.abs(i - from), duration = 430 + 40 * steps, up = `translateY(${-(46 + 8 * steps)}px)`, rise = 'cubic-bezier(.2,.7,.4,1)', fall = 'cubic-bezier(.6,0,.85,.4)'
    els[0].animate([{ transform: x0! }, { transform: col(i) }], { duration, easing: 'cubic-bezier(.4,.1,.45,1)' })
    els[1].animate([{ transform: flying ? y0! : 'translateY(0)' }, { transform: flying ? y0! : 'translateY(5px)', offset: 0.1, easing: rise }, { transform: up, offset: 0.48, easing: fall }, { transform: 'translateY(6px)', offset: 0.84 }, { transform: 'translateY(0)' }], { duration })
    els[2].animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16,.82)', offset: 0.1 }, { transform: 'scale(.88,1.14)', offset: 0.26 }, { transform: 'scale(1)', offset: 0.48 }, { transform: 'scale(.9,1.12)', offset: 0.74 }, { transform: 'scale(1.2,.8)', offset: 0.86 }, { transform: i === SCAN ? 'scale(1.4)' : 'scale(1)' }], { duration })
    els[2].animate(i === SCAN ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }] : [{ opacity: from === SCAN && !flying ? 0 : 1 }, { opacity: 1, offset: 0.14 }, { opacity: 1 }], { duration })
  }, [i])
  return { x, y, s }
}
export function NavBar({ tab }: { tab: Tab }) {
  const i = TABS.findIndex(t => t[0] === tab), { x, y, s } = useLeap(i), shutter = useShutter(), mode = tab === 'scan' ? (shutter?.mode ?? 'aim') : 'open', word = mode === 'open' ? 'Scan' : SHUTTER[mode]
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:order-1 lg:h-dvh lg:w-60 lg:shrink-0 lg:border-r lg:border-line lg:bg-plate">
      <div aria-hidden className="absolute inset-0 backdrop-blur-xl lg:hidden" />
      <div aria-hidden className="nav-skin lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map(([id], n) => n === SCAN ? <svg key={id} viewBox="0 0 124 31" className="hump w-[124px]" data-on><path d="M0 31C14 31 19 27 25 19C33 8 46 0 62 0C78 0 91 8 99 19C105 27 110 31 124 31Z" /></svg>
            : <svg key={id} viewBox="0 0 92 15" className="hump w-[92px]" data-on={n === i || undefined}><path d="M0 15C12 15 16 12.5 21 8.5C27 3 35 0 46 0C57 0 65 3 71 8.5C76 12.5 80 15 92 15Z" /></svg>)}
        </div>
      </div>
      <p className="hidden px-7 pt-9 pb-8 font-display tight text-3xl font-bold lg:block">Cut Log</p>
      <div className="relative mx-auto max-w-lg">
        <ul className="grid h-20 grid-cols-5 lg:mx-4 lg:flex lg:h-auto lg:flex-col lg:gap-1">
          {TABS.map(([id, label, Icon]) => id === 'scan' ? (
            <li key={id} className="lg:order-first lg:mb-4">
              <button type="button" data-mode={mode} onClick={() => { if (mode === 'open') location.hash = 'scan'; else shutter?.press() }} className="shutter relative flex size-full items-end justify-center gap-3 pb-3 text-sm font-semibold whitespace-nowrap lg:h-14 lg:items-center lg:rounded-full lg:bg-accent lg:pb-0 lg:text-lg lg:text-on-accent">
                <span aria-hidden className="shutter-face lg:hidden"><i className="shutter-ring" /><i className="shutter-spin" /><i className="shutter-disc" /><ScanLine size={30} strokeWidth={2.4} className="shutter-scan" /><RotateCcw size={24} strokeWidth={2.6} className="shutter-again" /></span>
                <Icon size={24} strokeWidth={2.4} aria-hidden className="hidden lg:block" />
                <span key={word} className={cx('shutter-word', mode === 'open' ? 'text-soft lg:text-inherit' : 'text-accent-text lg:text-inherit')}>{word}</span>
              </button>
            </li>
          ) : (
            <li key={id}><a href={`#${id}`} aria-current={tab === id ? 'page' : undefined} className={cx('flex h-full flex-col items-center justify-end gap-1 pb-3 text-sm transition-colors duration-200 lg:h-12 lg:flex-row lg:justify-start lg:gap-3.5 lg:rounded-full lg:px-5 lg:pb-0 lg:text-base', tab === id ? 'font-semibold text-accent-text lg:bg-ground' : 'text-soft')}><Icon size={25} strokeWidth={tab === id ? 2.6 : 2} className="nav-icon" />{label}</a></li>
          ))}
        </ul>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 lg:hidden">
          <div ref={x} className="w-1/5" style={{ transform: col(i) }}><div ref={y} data-ball className="mx-auto -mt-2 size-[46px]"><div ref={s} className="ball" style={i === SCAN ? { opacity: 0, transform: 'scale(1.4)' } : undefined}>
            {TABS.map(([id, , Icon]) => id !== 'scan' && <Icon key={id} size={25} strokeWidth={2.5} data-on={id === tab || undefined} />)}
          </div></div></div>
        </div>
      </div>
    </nav>
  )
}
