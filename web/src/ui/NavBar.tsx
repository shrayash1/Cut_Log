/**
 * The tab bar. A drop of liquid marks the current tab and flows to the next one, pouring through the Scan button on the way.
 * The centre button opens Scan, and its liquid becomes the camera shutter while Scan is open.
 */
import { useLayoutEffect, useRef } from 'react'
import { ChartNoAxesColumn, MessageCircle, RotateCcw, ScanLine, Soup, UserRound } from 'lucide-react'
import { cx } from './kit'
import { type Message, type Mode, runLiquid } from './liquid'
import { motion } from './motion'
import { useShutter } from './shutter'

export const TABS = [['today', 'Today', Soup], ['progress', 'Progress', ChartNoAxesColumn], ['scan', 'Scan', ScanLine], ['coach', 'Coach', MessageCircle], ['profile', 'Profile', UserRound]] as const
export type Tab = (typeof TABS)[number][0]
const SHUTTER = { aim: 'Take photo', busy: 'Cancel', again: 'New photo' }
/** A lucide icon as path data, for drawing on a canvas. */
const paths = (svg: Element) => [...svg.children].map(e => { const n = (k: string) => Number(e.getAttribute(k)), r = n('r'); return e.tagName === 'circle' ? `M${n('cx') - r} ${n('cy')}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0` : (e.getAttribute('d') ?? '') })

/** The liquid is drawn here at first, so Scan is there at once, and moves to its own thread when that one is up. */
function useLiquid(tab: number, mode: Mode) {
  const nav = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null), send = useRef<(m: Message) => void>(() => {}), go = useRef<Message>({ tab, mode, calm: true }), moved = useRef(0)
  useLayoutEffect(() => {
    const box = host.current!, css = getComputedStyle(document.documentElement), v = (k: string) => css.getPropertyValue(k).trim(), add = () => { const c = document.createElement('canvas'); c.className = 'absolute inset-0 size-full'; box.append(c); return c }
    const look: Message = { look: { hot: v('--hot'), accent: v('--accent'), on: v('--on-accent'), icons: Object.fromEntries([...nav.current!.querySelectorAll('li')].flatMap((li, i) => { const s = li.querySelector('.nav-icon'); return s ? [[i, paths(s)]] : [] })) } }
    const size = (): Message => ({ width: box.clientWidth, dpr: Math.min(3, devicePixelRatio || 1) })
    let canvas = add(), worker: Worker | undefined, timer = 0
    send.current = runLiquid(canvas); [look, size(), { ...go.current, calm: true } as Message].forEach(m => send.current(m))
    const ro = new ResizeObserver(() => send.current(size())); ro.observe(box)
    const move = () => {
      if (performance.now() - moved.current < 1500) { timer = window.setTimeout(move, 500); return }
      const old = canvas, far = (canvas = add()).transferControlToOffscreen(), w = worker!
      w.postMessage({ canvas: far, now: [look, size(), { ...go.current, calm: true }] }, [far]); send.current = m => w.postMessage(m)
      w.onmessage = () => requestAnimationFrame(() => requestAnimationFrame(() => old.remove()))
    }
    if ('transferControlToOffscreen' in canvas) timer = window.setTimeout(() => { try { worker = new Worker(new URL('./liquid.worker.ts', import.meta.url), { type: 'module' }); worker.onmessage = move } catch { /* not allowed here: it stays on this thread */ } }, 1200)
    return () => { clearTimeout(timer); ro.disconnect(); worker?.terminate(); box.replaceChildren() }
  }, [])
  useLayoutEffect(() => { go.current = { tab, mode, calm: !motion() }; moved.current = performance.now(); send.current(go.current) }, [tab, mode])
  return { nav, host, press: () => { if (motion()) send.current({ press: true }) } }
}
export function NavBar({ tab }: { tab: Tab }) {
  const shutter = useShutter(), mode = tab === 'scan' ? (shutter?.mode ?? 'aim') : 'open', word = mode === 'open' ? 'Scan' : SHUTTER[mode], { nav, host, press } = useLiquid(TABS.findIndex(t => t[0] === tab), mode)
  return (
    <nav ref={nav} aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:order-1 lg:h-dvh lg:w-60 lg:shrink-0 lg:border-r lg:border-line lg:bg-plate">
      <div aria-hidden className="absolute inset-0 backdrop-blur-xl lg:hidden" />
      <div aria-hidden className="nav-skin lg:hidden"><svg viewBox="0 0 124 31"><path d="M0 31C14 31 19 27 25 19C33 8 46 0 62 0C78 0 91 8 99 19C105 27 110 31 124 31Z" /></svg></div>
      <p className="hidden px-7 pt-9 pb-8 font-display tight text-3xl font-bold lg:block">Cut Log</p>
      <div className="relative mx-auto max-w-lg">
        <ul className="grid h-20 grid-cols-5 lg:mx-4 lg:flex lg:h-auto lg:flex-col lg:gap-1">
          {TABS.map(([id, label, Icon]) => id === 'scan' ? (
            <li key={id} className="lg:order-first lg:mb-4">
              <button type="button" onPointerDown={press} onClick={() => { if (mode === 'open') location.hash = 'scan'; else shutter?.press() }} className="relative flex size-full items-end justify-center gap-3 pb-[11px] text-sm font-semibold whitespace-nowrap lg:h-14 lg:items-center lg:rounded-full lg:bg-accent lg:pb-0 lg:text-lg lg:text-on-accent">
                <Icon size={24} strokeWidth={2.4} aria-hidden className="hidden lg:block" />
                <span key={word} className={cx('shutter-word', mode === 'open' ? 'text-soft lg:text-inherit' : 'text-accent-text lg:text-inherit')}>{word}</span>
              </button>
            </li>
          ) : (
            <li key={id}><a href={`#${id}`} aria-current={tab === id ? 'page' : undefined} className={cx('flex h-full flex-col items-center gap-2.5 pt-3.5 text-sm transition-colors duration-200 lg:h-12 lg:flex-row lg:gap-3.5 lg:rounded-full lg:px-5 lg:pt-0 lg:text-base', tab === id ? 'font-semibold text-accent-text lg:bg-ground' : 'text-soft')}><Icon size={25} className="nav-icon" />{label}</a></li>
          ))}
        </ul>
      </div>
      <div ref={host} aria-hidden data-liquid className="pointer-events-none absolute inset-x-0 top-[-46px] h-[126px] lg:hidden" />
      <span aria-hidden data-mode={mode} className="shutter-face lg:hidden"><i className="shutter-ring" /><i className="shutter-spin" /><ScanLine size={30} strokeWidth={2.4} className="shutter-scan" /><RotateCcw size={24} strokeWidth={2.6} className="shutter-again" /></span>
    </nav>
  )
}
