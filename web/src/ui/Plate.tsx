import { useEffect, useState } from 'react'
import type { Entry, Meal, Nutrients, Targets } from '../core/types'
import { MEALS } from '../core/types'
import { sumEntries, type Total } from '../core/nutrition'
import { Count, fmt, Roll } from './kit'

const NUTRIENTS = ['protein', 'carbs', 'fat', 'fiber'] as const, NAME = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat', fiber: 'Fiber' }
export const MEAL_NAME: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }

/** Draws from empty on first paint, so the fill eases in. */
function useDrawn() { const [on, set] = useState(false); useEffect(() => { const r = requestAnimationFrame(() => set(true)); return () => cancelAnimationFrame(r) }, []); return on }

function Arc({ r, width, from, size, color, dim, drawn, gap = 0 }: { r: number; width: number; from: number; size: number; color: string; dim?: boolean; drawn: boolean; gap?: number }) {
  // round caps stick out by half the stroke; pull both ends in by that much
  const cap = (width / 2 / (2 * Math.PI * r)) * 100 + gap / 2, len = Math.max(0.01, size - cap * 2)
  return <circle className="arc" r={r} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" pathLength={100}
    strokeDasharray={`${drawn ? len : 0.01} 100`} style={{ transform: `rotate(${-90 + (drawn ? from + Math.min(cap, size / 2) : 0) * 3.6}deg)`, opacity: size <= 0 ? 0 : dim ? 0.28 : 1 }} />
}
/**
 * The day as a plate. Meals are pieces of the rim, sized by their calories; tap one to see that meal.
 * Protein, carbs, fat and fiber are the thin painted lines inside the rim, each closing as its target is met.
 */
export function DayPlate({ entries, targets, selected, onSelect }: { entries: Entry[]; targets: Targets; selected: Meal | null; onSelect: (m: Meal | null) => void }) {
  const drawn = useDrawn(), target = targets.kcal
  const by = Object.fromEntries(MEALS.map(m => [m, sumEntries(entries.filter(e => e.meal === m))])) as unknown as Record<Meal, Nutrients>
  const total = MEALS.reduce((s, m) => s + by[m].kcal, 0), whole = Math.max(target, total, 1), left = Math.round(target - total)
  let at = 0
  const arcs = MEALS.map(m => { const size = (by[m].kcal / whole) * 100, from = at; at += size; return { m, from, size } })
  const show = selected && by[selected].kcal > 0 ? selected : null, macros = show ? by[show] : sumEntries(entries)
  return (
    <div className="@container relative mx-auto aspect-square w-full max-w-[26rem]">
      <svg viewBox="-150 -150 300 300" className="size-full overflow-visible" role="group" aria-label={`${fmt(total)} of ${fmt(target)} kilocalories eaten`}>
        <circle r="149" fill="var(--plate)" style={{ filter: 'drop-shadow(0 16px 20px rgb(var(--shade) / .17))' }} />
        <circle r="129" fill="none" stroke="var(--sunk)" strokeWidth="24" />
        {arcs.map(a => <Arc key={a.m} r={129} width={24} from={a.from} size={a.size} color={`var(--${a.m})`} dim={!!show && show !== a.m} drawn={drawn} gap={0.5} />)}
        {NUTRIENTS.map((k, i) => { const r = 108 - i * 7.5; return <g key={k}><circle r={r} fill="none" stroke="var(--sunk)" strokeWidth="3.6" /><Arc r={r} width={3.6} from={0} size={Math.min(1, (macros[k] ?? 0) / Math.max(1, targets[k])) * 100} color={`var(--${k})`} drawn={drawn} /></g> })}
        {total > target && <line y1="-145" y2="-113" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" transform={`rotate(${(target / whole) * 360})`} />}
        {arcs.filter(a => a.size > 0).map(a => (
          <circle key={a.m} r="131" fill="none" stroke="transparent" strokeWidth="36" pathLength={100} strokeDasharray={`${a.size} 100`} transform={`rotate(${-90 + a.from * 3.6})`} pointerEvents="stroke"
            role="button" tabIndex={0} aria-pressed={show === a.m} aria-label={`${MEAL_NAME[a.m]}, ${fmt(by[a.m].kcal)} kilocalories`} className="cursor-pointer outline-none focus-visible:stroke-[rgb(var(--shade)/.2)]"
            onClick={() => onSelect(show === a.m ? null : a.m)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(show === a.m ? null : a.m) } }} />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
        <span className="num text-[21cqw] leading-none font-extrabold tracking-tight"><Roll value={fmt(show ? by[show].kcal : Math.abs(left))} /></span>
        <span className="mt-1 text-[max(14px,4.6cqw)] leading-tight font-medium">{show ? `kcal, ${MEAL_NAME[show].toLowerCase()}` : left < 0 ? 'kcal over' : 'kcal left'}</span>
        <span className="text-[max(13px,4cqw)] leading-snug text-soft tabular-nums">{fmt(total)} of {fmt(target)}</span>
      </div>
    </div>
  )
}
/** The four lines on the plate in numbers: eaten, target, and what is left. Always on the first screen, under the plate. */
export function NutrientRow({ now, targets, onOpen }: { now: Total; targets: Targets; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`${NUTRIENTS.map(k => `${NAME[k]} ${fmt(now[k] ?? 0)} of ${targets[k]} grams`).join(', ')}. Show all nutrients`} className="grid w-full grid-cols-4 gap-3 text-left">
      {NUTRIENTS.map(k => { const v = now[k] ?? 0, left = Math.round(targets[k] - v), floor = k === 'protein' || k === 'fiber'; return (
        <span key={k} aria-hidden className="min-w-0"><span className="block text-[15px] leading-tight text-soft">{NAME[k]}</span>
          <span className="num mt-0.5 flex items-baseline whitespace-nowrap"><span className="text-[1.7rem] leading-none font-extrabold"><Count to={v} />{k === 'fiber' && v > 0 && now.partial.has(k) && '+'}</span><span className="ml-0.5 text-[13px] font-medium text-soft">/{targets[k]}g</span></span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunk"><span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.min(1, v / Math.max(1, targets[k])) * 100}%`, background: `var(--${k})` }} /></span>
          <span className="mt-1 block text-[13px] leading-tight whitespace-nowrap">{left > 0 ? `${left} g ${floor ? 'to go' : 'left'}` : floor ? 'Reached' : left ? `${-left} g over` : 'At target'}</span></span>) })}
    </button>
  )
}
/** Stands in for a meal photo: a small plate whose rim shows where the calories come from. */
export function MiniPlate({ n, photo, size = 52 }: { n: Nutrients; photo?: string; size?: number }) {
  const p = n.protein * 4, c = n.carbs * 4, f = n.fat * 9, t = p + c + f || 1
  let at = 0
  const parts = [[p, 'var(--protein)'], [c, 'var(--carbs)'], [f, 'var(--fat)']] as const
  return (
    <svg viewBox="-26 -26 52 52" width={size} height={size} className="shrink-0" aria-hidden>
      <circle r="26" fill="var(--tone)" />
      {parts.map(([v, color], i) => { const s = (v / t) * 100, el = <circle key={i} r="22" fill="none" stroke={color} strokeWidth="5" pathLength={100} strokeDasharray={`${Math.max(0, s - 3)} 100`} transform={`rotate(${-90 + (at + 1.5) * 3.6})`} opacity={s > 3 ? 1 : 0} />; at += s; return el })}
      {photo ? <><clipPath id="mini"><circle r="17" /></clipPath><image href={photo} x="-17" y="-17" width="34" height="34" clipPath="url(#mini)" preserveAspectRatio="xMidYMid slice" /></> : <circle r="13" fill="var(--plate)" />}
    </svg>
  )
}
/** A date on a tiny plate, filled by how much of that day's target was eaten. */
export function DateDot({ n, part, on, dot }: { n: number; part: number; on: boolean; dot?: boolean }) {
  return (
    <span className="relative grid size-10 place-items-center">
      <svg viewBox="-20 -20 40 40" className="absolute inset-0" aria-hidden>
        <circle r="19.5" fill={on ? 'var(--go)' : 'var(--plate)'} /><circle r="17" fill="none" stroke="var(--kcal)" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray={`${Math.min(1, part) * 100} 100`} transform="rotate(-90)" opacity={part > 0.02 ? 1 : 0} />
      </svg>
      <span className={`num relative text-[15px] ${on ? 'text-on-go' : ''}`}>{n}</span>{dot && !on && <span className="absolute -bottom-1.5 size-1 rounded-full bg-ink" />}
    </span>
  )
}
