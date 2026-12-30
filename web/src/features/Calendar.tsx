/** Seventeen weeks at a glance: gym days, or how each day scored. */
import { type KeyboardEvent, type PointerEvent, useState } from 'react'
import { level, months, weeksUpTo } from '../core/calendar'
import { dayLabel, isoDate, parseDate } from '../core/dates'
import { dayScore } from '../core/score'
import type { Entry } from '../core/types'
import { useDays, useEntries, useTargets, useWater, useWaterGoal } from '../data/hooks'
import { Button, Segments } from '../ui/kit'

const WEEKS = 17, STEP = 21, CELL = 18, TOP = 20
export function Calendar({ onOpen }: { onOpen: (date: string) => void }) {
  const today = isoDate(), weeks = weeksUpTo(today, WEEKS), from = weeks[0]![0]!, entries = useEntries(from, today), days = useDays(from, today), water = useWater(from, today), goal = useWaterGoal(), t = useTargets(), [pick, setPick] = useState<'gym' | 'score' | null>(null), [at, setAt] = useState<string | null>(null)
  if (!entries || !days || !water || !goal) return null
  const eaten = new Map<string, Entry[]>(), drunk = new Map<string, number>(), trained = new Map(days.map(d => [d.date, d.training]))
  for (const e of entries) eaten.set(e.date, [...(eaten.get(e.date) ?? []), e])
  for (const w of water) drunk.set(w.date, (drunk.get(w.date) ?? 0) + w.ml)
  const score = (d: string) => dayScore(eaten.get(d) ?? [], t, { ml: drunk.get(d) ?? 0, goal: goal.ml })?.total ?? null
  const view = pick ?? (days.some(d => d.training) ? 'gym' : 'score'), all = weeks.flat().filter(d => d != null), gyms = all.filter(d => trained.get(d) === 'gym').length, logged = all.filter(d => eaten.has(d)).length
  const say = (d: string) => { const s = score(d), g = trained.get(d); return `${dayLabel(d)}: ${[s == null ? 'nothing logged' : `${s} points`, g].filter(Boolean).join(', ')}` }
  const find = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), k = (WEEKS * STEP - 3) / r.width, d = weeks[Math.floor(((e.clientX - r.left) * k) / STEP)]?.[Math.floor(((e.clientY - r.top) * k - TOP) / STEP)]; if (d) setAt(d) }
  const move = (e: KeyboardEvent) => { const by = ({ ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key]; if (!by) return; e.preventDefault(); const i = at ? all.indexOf(at) : all.length - 1; setAt(all[Math.min(all.length - 1, Math.max(0, i + (at ? by : 0)))]!) }
  return (
    <section aria-labelledby="cal" className="mt-10 border-t border-line pt-6">
      <h2 id="cal" className="text-2xl">Your last {WEEKS} weeks</h2>
      <p className="mt-1 mb-4 text-[15px] text-soft">{view === 'gym' ? `${gyms} gym ${gyms === 1 ? 'day' : 'days'}.` : `${logged} ${logged === 1 ? 'day' : 'days'} with food logged.`} Tap a day to see it.</p>
      <div className="max-w-xl">
        <Segments label="Calendar shows" value={view} options={[['gym', 'Gym days'], ['score', 'Daily score']]} onChange={setPick} />
        <svg viewBox={`0 0 ${WEEKS * STEP - 3} ${TOP + 7 * STEP - 3}`} className="mt-4 block w-full touch-pan-y rounded-lg" role="slider" tabIndex={0} aria-label="Day" aria-valuemin={0} aria-valuemax={all.length - 1} aria-valuenow={at ? all.indexOf(at) : all.length - 1} aria-valuetext={say(at ?? today)} onPointerDown={find} onPointerMove={e => { if (e.pointerType === 'mouse') find(e) }} onKeyDown={move}>
          {months(weeks).map(m => <text key={m.date} x={m.week * STEP} y={11} fontSize={11.5} fill="var(--soft)">{parseDate(m.date).toLocaleDateString(undefined, { month: 'short' })}</text>)}
          {weeks.map((w, x) => w.map((d, y) => {
            if (!d) return null
            const g = trained.get(d), l = view === 'score' ? level(score(d)) : 0, px = x * STEP, py = TOP + y * STEP
            return <g key={d}>
              {view === 'gym' && g === 'rest' ? <rect x={px + 1} y={py + 1} width={CELL - 2} height={CELL - 2} rx={4.5} fill="none" stroke="var(--soft)" strokeOpacity={.55} strokeWidth={1.6} /> : <rect x={px} y={py} width={CELL} height={CELL} rx={5} fill={view === 'gym' ? (g === 'gym' ? 'var(--kcal)' : 'var(--plate)') : l ? `var(--s${l})` : 'var(--plate)'} />}
              {d === at && <rect x={px - 1} y={py - 1} width={CELL + 2} height={CELL + 2} rx={6} fill="none" stroke="var(--ink)" strokeWidth={2} />}
            </g>
          }))}
        </svg>
        <p className="mt-3 flex items-center gap-1.5 text-sm text-soft" aria-hidden>{view === 'gym' ? <><i className="size-3.5 rounded-[4px] bg-kcal" />Gym<i className="ml-3 size-3.5 rounded-[4px] border-[1.5px] border-soft/60" />Rest</> : <>Lower{[1, 2, 3, 4].map(n => <i key={n} className="size-3.5 rounded-[4px]" style={{ background: `var(--s${n})` }} />)}Higher</>}</p>
        {at && <div className="mt-2 flex min-h-12 items-center justify-between gap-3"><p aria-live="polite">{say(at)}</p><Button onClick={() => onOpen(at)}>Open day</Button></div>}
      </div>
    </section>
  )
}
