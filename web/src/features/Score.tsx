import { useState } from 'react'
import { Flame } from 'lucide-react'
import { addDays, dayLabel, isoDate, lastDays, parseDate } from '../core/dates'
import { type DayScore, dayScore, type PartId } from '../core/score'
import { waterDay } from '../core/water'
import type { Entry } from '../core/types'
import { useEntries, useProfile, useTargets, useWater, useWaterGoal } from '../data/hooks'
import { Count, fmt, Sheet } from '../ui/kit'

const WORD: Record<string, string> = { Great: 'Great day', Good: 'Good day', 'Building up': 'Building up', 'Just started': 'Just started' }
const PART: Record<PartId, [name: string, color: string, how: string]> = {
  calories: ['Calories', 'var(--kcal)', 'Full points from 90 to 105% of your target. Eating far too little loses points, the same as far too much.'], protein: ['Protein', 'var(--protein)', 'Builds up until you reach your target.'], water: ['Water', 'var(--water)', 'Counts because you set a water goal.'],
  fiber: ['Fiber', 'var(--fiber)', 'Counts when your foods list it.'], meals: ['Meals logged', 'var(--ink)', 'Breakfast, lunch and dinner.'],
}

/** One line on Today: the score, the next step, and the streak. The rest is a tap away. */
export function ScoreRow({ date, entries, run }: { date: string; entries: Entry[]; run: number }) {
  const t = useTargets(), water = useWater(date, date), goal = useWaterGoal(), hide = useProfile()?.hideScore, [open, setOpen] = useState(false)
  if (!water || !goal || hide) return null
  const s = dayScore(entries, t, { ml: waterDay(water, date).ml, goal: goal.ml }), today = date === isoDate()
  const flame = run > 1 && <span className="inline-flex shrink-0 items-center gap-1 text-[15px] font-semibold" title="Days in a row with food logged"><Flame size={18} className="text-accent-text" fill="currentColor" aria-hidden />{run}<span className="sr-only"> days in a row</span></span>
  if (!s) return today && run > 0 ? <p className="flex min-h-11 items-center gap-3 px-1 text-[15px] text-soft"><span className="flex-1">Your first meal keeps the streak going.</span>{flame}</p> : null
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`Daily score ${s.total} of 100, ${s.word}. ${s.tip ?? ''}`} className="panel flex w-full items-center gap-3.5 px-4 py-2.5 text-left">
      <span className="num text-[2.1rem] leading-none font-extrabold"><Count to={s.total} /></span>
      <span className="min-w-0 flex-1 leading-snug"><span className="block font-semibold">{date === isoDate() ? WORD[s.word] ?? s.word : s.word}</span><span className="line-clamp-2 text-sm text-soft">{(today && s.tip) || 'Daily score out of 100'}</span></span>{flame}
    </button>
    {open && <ScoreSheet date={date} s={s} onClose={() => setOpen(false)} />}
  </>
}
function ScoreSheet({ date, s, onClose }: { date: string; s: DayScore; onClose: () => void }) {
  const today = isoDate(), days = lastDays(today, 14), t = useTargets(), entries = useEntries(days[0]!, today) ?? [], water = useWater(days[0]!, today) ?? [], goal = useWaterGoal()
  const past = days.map(d => ({ d, s: dayScore(entries.filter(e => e.date === d), t, { ml: waterDay(water, d).ml, goal: goal?.ml })?.total ?? null })), done = past.filter(p => p.s != null && p.d < today), avg = done.length ? Math.round(done.reduce((n, p) => n + p.s!, 0) / done.length) : null, best = Math.max(...done.map(p => p.s!), 0), week = done.filter(p => p.d >= addDays(today, -7) && p.s! >= 70).length
  return (
    <Sheet title={`Score, ${dayLabel(date).toLowerCase()}`} onClose={onClose}>
      <p className="flex items-baseline gap-3"><span className="num text-7xl leading-none font-extrabold">{s.total}</span><span className="text-xl font-semibold">{s.word}</span></p>{s.tip && date === today && <p className="mt-2 text-soft">{s.tip}</p>}
      <ul className="mt-5 divide-y divide-line">{s.parts.map(p => <li key={p.id} className="py-3"><div className="flex items-baseline justify-between"><span className="font-medium">{PART[p.id][0]}</span><span className="num text-lg">{p.points}<span className="text-soft"> of {p.max}</span></span></div><span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-tone"><span className="block h-full rounded-full" style={{ width: `${(p.points / p.max) * 100}%`, background: PART[p.id][1] }} /></span><p className="mt-1.5 text-sm text-soft">{PART[p.id][2]}</p></li>)}</ul>
      <h3 className="mt-6 text-lg">Last two weeks</h3><p className="text-[15px] text-soft">{avg == null ? 'Your finished days will show up here.' : `${fmt(avg)} on average, best ${best}. ${week ? `${week} ${week === 1 ? 'day' : 'days'} at 70 or more in the last week.` : ''}`}</p>
      <ul className="mt-3 flex h-28 items-end gap-1.5">{past.map(p => <li key={p.d} aria-label={`${dayLabel(p.d)}, ${p.s ?? 'nothing logged'}`} className="flex h-full flex-1 flex-col items-center gap-1"><span className="flex min-h-0 w-full flex-1 items-end"><span className="w-full rounded-[5px]" style={{ height: `${p.s ?? 0}%`, minHeight: 3, background: (p.s ?? 0) >= 70 ? 'var(--accent)' : 'var(--soft)', opacity: p.s == null ? .25 : (p.s >= 70 ? 1 : .5) }} /></span><span aria-hidden className="text-xs text-soft">{parseDate(p.d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></li>)}</ul>
      <p className="mt-4 text-sm text-soft">A score is a nudge, not a grade. You can hide it in your profile.</p>
    </Sheet>
  )
}
