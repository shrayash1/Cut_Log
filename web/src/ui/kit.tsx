import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import { pushOverlay } from './overlay'
import { useDecode, useTween } from './motion'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export const fmt = (n: number, d = 0) => n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: 0 })

/** Page heading. The scrambled letters are drawn over the real ones, so nothing moves and screen readers get plain text. */
export function Title({ children, fit }: { children: string; fit?: boolean }) {
  const s = useDecode(children), on = s !== children
  return <h1 className={cx('relative', fit ? 'text-[clamp(1.6rem,8.4vw,2.4rem)] whitespace-nowrap' : 'text-[2.4rem]')}><span className={cx(on && 'opacity-0')}>{children}</span>{on && <span aria-hidden className="absolute inset-0 overflow-visible">{s}</span>}</h1>
}
/** Digits that roll like an odometer. Keyed from the right, so units stay units when the length changes. */
export function Roll({ value }: { value: string }) {
  const cs = [...value]
  return <><span className="sr-only">{value}</span><span aria-hidden>{cs.map((c, i) => { const k = cs.length - i; return /\d/.test(c)
    ? <span key={k} className="od"><span style={{ transform: `translateY(-${c}em)`, transitionDelay: `${i * 40}ms` }}>{Array.from({ length: 10 }, (_, d) => <i key={d}>{d}</i>)}</span></span>
    : <span key={k} className="inline-block align-bottom leading-none">{c}</span> })}</span></>
}
export function Count({ to }: { to: number }) { return <>{fmt(Math.round(useTween(to)))}</> }

const KIND = {
  main: 'bg-go text-on-go font-semibold', accent: 'bg-accent text-on-accent font-semibold', quiet: 'bg-tone text-ink font-medium', bare: 'text-ink font-medium', danger: 'bg-tone text-bad font-medium',
}
export function Button({ kind = 'quiet', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof KIND }) {
  return <button type="button" {...p} className={cx('inline-flex min-h-12 items-center justify-center gap-2 rounded-ctl px-5 text-center transition-transform active:scale-[.97]', KIND[kind], className)} />
}
export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('grid size-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90', className)} />
}
export function Chip({ on, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return <button type="button" aria-pressed={on} {...p} className={cx('min-h-11 rounded-full px-4 text-[15px] font-medium transition-colors', on ? 'bg-go text-on-go' : 'bg-tone text-ink', className)} />
}
export function Segments<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-ctl bg-tone p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}
          className={cx('min-h-10 min-w-0 flex-1 rounded-[11px] px-1 text-[15px] font-medium transition-colors', v === value ? 'bg-go text-on-go' : 'text-soft')}>{text}</button>
      ))}
    </div>
  )
}
/** An on/off switch. The whole 44px box is the target, the track is what you see. */
export function Switch({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className="switch grid h-12 w-14 shrink-0 place-items-center"><span><i /></span></button>
}
const two = (n: number) => String(n).padStart(2, '0')
/** The phone's own time picker, in minutes since midnight. */
export function TimeInput({ label, value, onChange }: { label: string; value: number; onChange: (min: number) => void }) {
  return <input type="time" aria-label={label} className="field num w-auto min-w-0 text-lg" value={`${two(Math.floor(value / 60) % 24)}:${two(Math.round(value) % 60)}`} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); if (h != null && m != null && !Number.isNaN(h + m)) onChange(h * 60 + m) }} />
}
export function Field({ label, hint, suffix, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; suffix?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-medium">{label}</label>
      <div className="relative">
        <input id={id} {...p} className={cx('field', suffix && 'pr-14')} />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-soft">{suffix}</span>}
      </div>
      {hint && <p className="mt-1.5 text-sm text-soft">{hint}</p>}
    </div>
  )
}
/** Grams, typed or stepped. Holds the raw text so a half-typed number isn't rewritten. */
export function Grams({ value, onChange, label, step = 10 }: { value: number; onChange: (g: number) => void; label: string; step?: number }) {
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(t => (Number(t) === value ? t : String(value))) }, [value])
  const bump = (d: number) => onChange(Math.min(5000, Math.max(1, Math.round((value + d) / step) * step || step)))
  return (
    <div className="flex items-center rounded-full bg-tone">
      <IconButton label={`Less ${label}`} onClick={() => bump(-step)}><Minus size={18} /></IconButton>
      <label className="flex items-baseline"><span className="sr-only">Grams of {label}</span>
        <input type="number" inputMode="numeric" min={1} max={5000} value={text} className="num w-12 bg-transparent text-center text-[17px] focus:outline-none"
          onChange={e => { setText(e.target.value); const n = Number(e.target.value); if (n > 0 && n <= 5000) onChange(n) }} onBlur={() => setText(String(value))} onFocus={e => e.target.select()} />
        <span className="text-sm text-soft">g</span></label>
      <IconButton label={`More ${label}`} onClick={() => bump(step)}><Plus size={18} /></IconButton>
    </div>
  )
}
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), close = useRef(onClose); close.current = onClose
  useEffect(() => {
    const d = ref.current!, off = pushOverlay(() => close.current())
    if (!d.open) d.showModal()
    return () => { off(); if (d.open) d.close() }
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose() }} onClick={e => { if (e.target === ref.current) onClose() }}>
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="min-w-0 truncate text-2xl">{title}</h2>
        <IconButton label="Close" onClick={onClose} className="-mr-1 bg-tone"><X size={20} /></IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">{children}</div>
      {footer && <div className="border-t border-line px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
    </dialog>
  )
}
export function Notice({ children, tone = 'soft' }: { children: ReactNode; tone?: 'soft' | 'bad' }) {
  return <p role={tone === 'bad' ? 'alert' : undefined} className={cx('rounded-ctl bg-tone px-4 py-3 text-[15px]', tone === 'bad' ? 'text-bad' : 'text-soft')}>{children}</p>
}
interface ToastItem { id: number; text: string; undo?: () => void; out?: boolean }
let toasts: ToastItem[] = [], n = 0
const subs = new Set<() => void>(), set = (t: ToastItem[]) => { toasts = t; subs.forEach(f => f()) }
const drop = (id: number) => { set(toasts.map(t => (t.id === id ? { ...t, out: true } : t))); setTimeout(() => set(toasts.filter(t => t.id !== id)), 300) }
/** Newest in front; up to four stay stacked behind it so each Undo stays reachable. */
export function toast(text: string, undo?: () => void) {
  const id = ++n; set([{ id, text, undo }, ...toasts].slice(0, 4))
  setTimeout(() => drop(id), undo ? 6000 : 3500)
}
export function Toasts() {
  const list = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => toasts)
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-40 flex flex-col-reverse items-center gap-2 lg:bottom-8">
      {list.map((t, i) => (
        <div key={t.id} data-behind={i > 0} data-out={t.out} className="toast pointer-events-auto flex min-h-12 max-w-md items-center gap-4 rounded-[14px] bg-go px-4 text-[15px] font-semibold text-on-go shadow-[0_8px_24px_rgb(0_0_0/.35)]">
          <span>{t.text}</span>{t.undo && <button type="button" className="min-h-11 font-extrabold text-undo" onClick={() => { t.undo!(); drop(t.id) }}>Undo</button>}
        </div>
      ))}
    </div>
  )
}
