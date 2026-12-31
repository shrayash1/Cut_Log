import { startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { MEALS, type Entry, type Meal } from '../core/types'
import { addDays, dayLabel, isoDate, parseDate } from '../core/dates'
import { minutes } from '../core/habits'
import { sumEntries } from '../core/nutrition'
import { streak } from '../core/report'
import { type Doc, put, remove, uid } from '../data/db'
import { useEntries, usePast, useTargets } from '../data/hooks'
import { Count, cx, fmt, IconButton, Sheet, Title, toast } from '../ui/kit'
import { DateDot, DayPlate, MEAL_NAME, NutrientRow } from '../ui/Plate'
import { DayTiles } from './Day'
import { Health } from './Health'
import { ARTIFACT } from '../mode'
import { platform } from '../platform'
import { AddSheet, EntrySheet, log } from './entry'
import { NutritionTable } from './food'
import { MealRow } from './MealRow'
import { QuickPanel } from './Quick'
import { ScoreRow } from './Score'

function WeekStrip({ date, onPick, entries, target }: { date: string; onPick: (d: string) => void; entries: Entry[]; target: number }) {
  const today = isoDate(), monday = addDays(date, -((parseDate(date).getDay() + 6) % 7))
  return (
    <div className="flex justify-between" role="group" aria-label="Pick a day">
      {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map(d => {
        const k = sumEntries(entries.filter(e => e.date === d)).kcal, dt = parseDate(d)
        return (
          <button key={d} type="button" disabled={d > today} aria-pressed={d === date} aria-label={`${dt.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmt(k)} kilocalories`} onClick={() => onPick(d)} className="flex min-w-0 flex-1 flex-col items-center gap-1 pb-2">
            <span className={cx('text-sm', d === date ? 'font-semibold' : 'text-soft')}>{dt.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            <DateDot n={dt.getDate()} part={k / target} on={d === date} dot={d === today} />
          </button>
        )
      })}
    </div>
  )
}
/** Sizes the plate so it and the nutrients under it end above the tab bar, whatever the phone and whatever is shown above them. */
function useFit() {
  const box = useRef<HTMLElement>(null), [px, setPx] = useState<number>()
  useLayoutEffect(() => {
    const fit = () => {
      const s = box.current, nav = document.querySelector('nav'); if (!s || !nav) return
      if (matchMedia('(min-width: 64rem)').matches) return setPx(undefined)
      const plate = s.firstElementChild as HTMLElement, rest = s.offsetHeight - plate.offsetHeight, top = s.getBoundingClientRect().top + scrollY
      // the scan button stands 34px above the bar
      setPx(Math.round(Math.min(416, s.offsetWidth + 24, Math.max(210, nav.getBoundingClientRect().top - 34 - top - rest))))
    }
    fit(); const ro = new ResizeObserver(fit); ro.observe(document.getElementById('main')!); addEventListener('resize', fit); void document.fonts.ready.then(fit)
    return () => { ro.disconnect(); removeEventListener('resize', fit) }
  }, [])
  return { box, px }
}
/** On the first open, the plate and nutrients are drawn before what sits below the fold. */
let opened = false
function useBelow() {
  const [on, set] = useState(opened)
  useEffect(() => { if (opened) return; const t = setTimeout(() => { opened = true; startTransition(() => set(true)) }, 30); return () => clearTimeout(t) }, [])
  return on
}
export default function Today({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const today = isoDate(), t = useTargets(), near = useEntries(addDays(date, -7), addDays(date, 6)), long = usePast(addDays(today, -120), today, !!near)
  const [adding, setAdding] = useState<Meal | null>(null), [open, setOpen] = useState<Doc<'entry'> | null>(null), [seg, setSeg] = useState<Meal | null>(null), [over, setOver] = useState<Meal | null>(null), list = useRef<HTMLDivElement>(null), [all, setAll] = useState(false), { box, px } = useFit(), below = useBelow()
  const day = (near ?? []).filter(e => e.date === date).sort((a, b) => a.loggedAt - b.loggedAt), sum = sumEntries(day), before = (near ?? []).filter(e => e.date === addDays(date, -1))
  const run = streak(new Set((long ?? []).map(e => e.date)), today), go = (d: string) => { if (d <= today) { setDate(d); setSeg(null) } }
  async function copyYesterday() {
    const ids: string[] = []
    for (const { id: _id, ...e } of before) { const id = uid(); ids.push(id); const now = new Date(); await put('entry', id, { ...e, date, loggedAt: now.getTime() + ids.length, at: minutes(now) }) }
    toast(`${ids.length} ${ids.length === 1 ? 'food' : 'foods'} copied`, () => { ids.forEach(i => void remove('entry', i)) })
  }
  const again = (e: Entry, meal = e.meal, to = today) => void log({ date: to, meal, name: e.name, items: e.items, photo: e.photo, origin: 'saved' })
  function del({ id, ...e }: Doc<'entry'>) { void remove('entry', id); toast(`${e.name} deleted`, () => { void put('entry', id, e) }) }
  /** The meal under a height on screen, while a food is being moved. */
  const mealAt = (y: number) => [...list.current!.querySelectorAll<HTMLElement>('[data-meal]')].find(s => { const r = s.getBoundingClientRect(); return y >= r.top && y < r.bottom })?.dataset.meal as Meal | undefined
  function move({ id, ...e }: Doc<'entry'>, to?: Meal) { if (!to || to === e.meal) return; void put('entry', id, { ...e, meal: to }); toast(`${e.name} moved to ${MEAL_NAME[to].toLowerCase()}`, () => { void put('entry', id, e) }) }
  const lastDinner = before.filter(e => e.meal === 'dinner')[0]
  return (
    <div>
      <header className="flex items-center justify-between gap-2">
        <Title fit>{dayLabel(date)}</Title>
        <div className="flex items-center">
          <IconButton label="Previous day" onClick={() => go(addDays(date, -1))}><ChevronLeft /></IconButton>
          <IconButton label="Next day" disabled={date >= today} onClick={() => go(addDays(date, 1))}><ChevronRight /></IconButton>
          <label className="relative grid size-11 place-items-center rounded-full focus-within:outline-2"><CalendarDays size={21} aria-hidden /><span className="sr-only">Go to a date</span>
            <input type="date" max={today} value={date} onChange={e => e.target.value && go(e.target.value)} onClick={e => { try { e.currentTarget.showPicker() } catch { /* the field still works */ } }} className="absolute inset-0 cursor-pointer opacity-0" /></label>
        </div>
      </header>
      <div className="mt-3"><WeekStrip date={date} onPick={go} entries={near ?? []} target={t.kcal} /></div>
      <div className="lg:mt-4 lg:grid lg:grid-cols-[25rem_1fr] lg:items-start lg:gap-14">
        <section ref={box} aria-label="Calories and nutrients" className="mt-3 lg:sticky lg:top-8 lg:mt-5">
          <div className="-mx-3 lg:mx-0" style={{ width: px, marginInline: px && 'auto', translate: px && px > (box.current?.offsetWidth ?? 0) ? '-12px' : undefined }}><DayPlate key={date} entries={day} targets={t} selected={seg} onSelect={setSeg} /></div>
          <div className="mt-4 lg:mt-8"><NutrientRow now={sum} targets={t} onOpen={() => setAll(true)} /></div>
          {sum.unknown > 0 && <p className="mt-4 text-center text-sm text-soft">{sum.unknown} {sum.unknown === 1 ? 'food has' : 'foods have'} no nutrition yet, so the real total is higher.</p>}
        </section>
        {below && <div className="mt-7 lg:mt-5">
          {/* on the artifact these sit right under the ring, as on the first Cut Log */}
          {ARTIFACT && <div className="mb-5"><Health key={date} date={date} entries={day} /></div>}
          <div className="mb-5 grid grid-cols-1 gap-3">{near && <ScoreRow date={date} entries={day} run={run} />}<QuickPanel date={date} entries={long ?? []} /><DayTiles date={date} /></div>
          {near && !day.length && before.length > 0 && <button type="button" onClick={() => void copyYesterday()} className="mb-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-full border border-dashed border-soft/50 px-5 text-left font-semibold">Copy the day before<span className="num text-lg">{fmt(sumEntries(before).kcal)} kcal</span></button>}
          <div ref={list}>{MEALS.map(m => {
            const es = day.filter(e => e.meal === m), k = sumEntries(es).kcal
            return (
              <section key={m} data-meal={m} aria-label={MEAL_NAME[m]} className={cx('border-t border-line py-3 transition-opacity', seg && seg !== m && 'opacity-40', over === m && 'drop')}>
                <div className="flex min-h-12 items-center gap-3">
                  <i className="size-3 rounded-full" style={{ background: `var(--${m})` }} aria-hidden /><h2 className="flex-1 text-xl">{MEAL_NAME[m]}</h2>
                  {k > 0 && <span className="num text-xl"><Count to={k} /><span className="ml-1 text-sm font-medium text-soft">kcal</span></span>}
                  <IconButton label={`Add to ${MEAL_NAME[m].toLowerCase()}`} onClick={() => setAdding(m)} className="-mr-2 bg-tone"><Plus size={20} /></IconButton>
                </div>
                {es.map(e => <MealRow key={e.id} entry={e} onOpen={() => setOpen(e)} onDelete={() => del(e)} onAgain={() => again(e)} onOver={y => { const to = y == null ? null : mealAt(y) ?? null; setOver(to === e.meal ? null : to) }} onDrop={y => move(e, mealAt(y))} />)}
                {m === 'lunch' && !es.length && day.length > 0 && lastDinner && <button type="button" onClick={() => again(lastDinner, 'lunch', date)} className="flex min-h-11 w-full items-center gap-2 text-left text-[15px] text-soft"><span className="min-w-0 truncate">Last night's {lastDinner.name.toLowerCase()} again?</span><span className="shrink-0 font-semibold text-accent-text">Add</span></button>}
              </section>
            )
          })}</div>
          {platform.kind === 'web' && !ARTIFACT && <Health key={date} date={date} entries={day} />}
        </div>}
      </div>
      {all && <Sheet title={`Nutrients, ${dayLabel(date).toLowerCase()}`} onClose={() => setAll(false)}>{day.length ? <NutritionTable items={day.flatMap(e => e.items)} /> : <p className="text-soft">Nothing logged yet.</p>}</Sheet>}
      {adding && <AddSheet date={date} meal={adding} onClose={() => setAdding(null)} />}
      {open && <EntrySheet key={open.id} entry={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
