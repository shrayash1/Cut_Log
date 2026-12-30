import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Flame, Plus } from 'lucide-react'
import { MEALS, type Entry, type Meal } from '../core/types'
import { addDays, dayLabel, isoDate, parseDate } from '../core/dates'
import { sumEntries } from '../core/nutrition'
import { streak } from '../core/report'
import { type Doc, put, remove, uid } from '../data/db'
import { useEntries, useTargets } from '../data/hooks'
import { cx, fmt, IconButton, toast } from '../ui/kit'
import { DateDot, DayPlate, MacroKey, MEAL_NAME, MiniPlate } from '../ui/Plate'
import { Macros } from './food'
import { AddSheet, EntrySheet } from './entry'

function WeekStrip({ date, onPick, entries, target }: { date: string; onPick: (d: string) => void; entries: Entry[]; target: number }) {
  const today = isoDate(), monday = addDays(date, -((parseDate(date).getDay() + 6) % 7))
  return (
    <div className="flex justify-between" role="group" aria-label="Pick a day">
      {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map(d => {
        const k = sumEntries(entries.filter(e => e.date === d)).kcal, dt = parseDate(d)
        return (
          <button key={d} type="button" disabled={d > today} aria-pressed={d === date} aria-label={`${dt.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmt(k)} kilocalories`} onClick={() => onPick(d)} className="flex min-w-11 flex-col items-center gap-1 pb-2">
            <span className={cx('text-sm', d === date ? 'font-semibold' : 'text-soft')}>{dt.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            <DateDot n={dt.getDate()} part={k / target} on={d === date} dot={d === today} />
          </button>
        )
      })}
    </div>
  )
}
export default function Today({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const today = isoDate(), t = useTargets(), near = useEntries(addDays(date, -7), addDays(date, 6)), long = useEntries(addDays(today, -120), today)
  const [adding, setAdding] = useState<Meal | null>(null), [open, setOpen] = useState<Doc<'entry'> | null>(null), [seg, setSeg] = useState<Meal | null>(null)
  const day = (near ?? []).filter(e => e.date === date).sort((a, b) => a.loggedAt - b.loggedAt), sum = sumEntries(day), before = (near ?? []).filter(e => e.date === addDays(date, -1))
  const run = streak(new Set((long ?? []).map(e => e.date)), today), go = (d: string) => { if (d <= today) { setDate(d); setSeg(null) } }
  async function copyYesterday() {
    const ids: string[] = []
    for (const { id: _id, ...e } of before) { const id = uid(); ids.push(id); await put('entry', id, { ...e, date, loggedAt: Date.now() + ids.length }) }
    toast(`${ids.length} ${ids.length === 1 ? 'food' : 'foods'} copied`, () => { ids.forEach(i => void remove('entry', i)) })
  }
  return (
    <div>
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-[2.1rem]">{dayLabel(date)}</h1>
        <div className="flex items-center">
          {run > 1 && <span className="mr-1 inline-flex items-center gap-1 rounded-full bg-plate py-1.5 pr-3 pl-2 text-[15px] font-semibold" title="Days in a row with food logged"><Flame size={18} className="text-coral" fill="currentColor" aria-hidden />{run}<span className="sr-only"> days in a row</span></span>}
          <IconButton label="Previous day" onClick={() => go(addDays(date, -1))}><ChevronLeft /></IconButton>
          <IconButton label="Next day" disabled={date >= today} onClick={() => go(addDays(date, 1))}><ChevronRight /></IconButton>
          <label className="relative grid size-11 place-items-center rounded-full focus-within:outline-2"><CalendarDays size={21} aria-hidden /><span className="sr-only">Go to a date</span>
            <input type="date" max={today} value={date} onChange={e => e.target.value && go(e.target.value)} onClick={e => { try { e.currentTarget.showPicker() } catch { /* the field still works */ } }} className="absolute inset-0 cursor-pointer opacity-0" /></label>
        </div>
      </header>
      <div className="mt-3"><WeekStrip date={date} onPick={go} entries={near ?? []} target={t.kcal} /></div>
      <div className="lg:mt-4 lg:grid lg:grid-cols-[25rem_1fr] lg:items-start lg:gap-14">
        <section aria-label="Calories and macros" className="mt-5 lg:sticky lg:top-8">
          <div className="-mx-3"><DayPlate key={date} entries={day} targets={t} selected={seg} onSelect={setSeg} /></div>
          <div className="mt-8"><MacroKey now={sum} targets={t} /></div>
          {sum.unknown > 0 && <p className="mt-4 text-center text-sm text-soft">{sum.unknown} {sum.unknown === 1 ? 'food has' : 'foods have'} no nutrition yet, so the real total is higher.</p>}
        </section>
        <div className="mt-8 lg:mt-5">
          {near && !day.length && before.length > 0 && <button type="button" onClick={() => void copyYesterday()} className="flex mb-4 min-h-14 w-full items-center justify-between gap-3 rounded-full bg-coral px-6 text-left font-semibold text-[#241b35]">Copy the day before<span className="num">{fmt(sumEntries(before).kcal)} kcal</span></button>}
          {MEALS.map(m => {
            const es = day.filter(e => e.meal === m), k = sumEntries(es).kcal
            return (
              <section key={m} aria-label={MEAL_NAME[m]} className={cx('border-t border-line py-3 transition-opacity', seg && seg !== m && 'opacity-40')}>
                <div className="flex min-h-12 items-center gap-3">
                  <i className="size-3 rounded-full" style={{ background: `var(--${m})` }} aria-hidden /><h2 className="flex-1 text-xl">{MEAL_NAME[m]}</h2>
                  {k > 0 && <span className="num text-lg">{fmt(k)}<span className="ml-1 font-sans text-sm font-medium text-soft">kcal</span></span>}
                  <IconButton label={`Add to ${MEAL_NAME[m].toLowerCase()}`} onClick={() => setAdding(m)} className="-mr-2 bg-tone"><Plus size={20} /></IconButton>
                </div>
                {es.map(e => {
                  const n = sumEntries([e])
                  return (
                    <button key={e.id} type="button" onClick={() => setOpen(e)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-ctl p-2 text-left hover:bg-tone">
                      <MiniPlate n={n} photo={e.photo} />
                      <span className="min-w-0 flex-1"><span className="line-clamp-2 leading-snug font-medium">{e.name}</span><Macros n={n} className="mt-0.5" /></span><span className="num text-[17px]">{fmt(n.kcal)}</span>
                    </button>
                  )
                })}
              </section>
            )
          })}
        </div>
      </div>
      {adding && <AddSheet date={date} meal={adding} onClose={() => setAdding(null)} />}
      {open && <EntrySheet key={open.id} entry={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
