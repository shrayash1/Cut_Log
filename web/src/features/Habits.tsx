/** When you usually eat, worked out from the diary on this device, and what the reminders make of it. */
import { useState } from 'react'
import { isoDate, lastDays } from '../core/dates'
import { degrees, turnTo } from '../core/dial'
import { type Habits as H, isWeekend, type Sample, steadiest } from '../core/habits'
import { mealTime } from '../core/reminders'
import type { HabitFix, Meal } from '../core/types'
import { waterAverage } from '../core/water'
import { one, put } from '../data/db'
import { useEntries, useWater } from '../data/hooks'
import { clock, fixHabit, forgetHabits, useHabits } from '../services/reminders'
import { Button, fmt, Segments, Sheet, TimeInput, toast } from '../ui/kit'
import { MEAL_NAME } from '../ui/Plate'
import { ReminderSheet } from './Reminders'

const ORDER: Meal[] = ['breakfast', 'lunch', 'snack', 'dinner'], R = 300, RING = 44
const word = (m: Meal) => (m === 'snack' ? 'snacks' : m), hours = Array.from({ length: 24 }, (_, i) => new Date(2000, 0, 1, i).toLocaleTimeString(undefined, { hour: 'numeric' }))
const spot = (min: number, r: number) => { const a = (degrees(min) - 90) * Math.PI / 180; return [R + Math.cos(a) * r, R + Math.sin(a) * r] as const }
const band = (from: number, to: number, r: number) => { const [x, y] = spot(from, r), [u, v] = spot(to, r); return `M${x} ${y}A${r} ${r} 0 0 1 ${u} ${v}` }

function Dial({ meal, at, spread, samples, bell, known }: { meal: Meal; at: number; spread: number; samples: Sample[]; bell: number | null; known: boolean }) {
  const [turn, setTurn] = useState(() => turnTo(0, at)), next = turnTo(turn, at); if (Math.abs(next - turn) > 0.01) setTurn(next)
  const r = R - RING / 2 - 1, wide = Math.max(12, spread)
  return (
    <div className="dial" role="img" aria-label={known ? `${MEAL_NAME[meal]}, usually ${clock(at)}` : `${MEAL_NAME[meal]}, no usual time yet`}>
      <div style={{ transform: `rotate(${turn}deg)` }}><svg viewBox="0 0 600 600" width="600" height="600">
        <circle cx={R} cy={R} r={r} fill="none" stroke="var(--plate)" strokeWidth={RING} />
        {known && <path d={band(at - wide, at + wide, r)} fill="none" stroke={`var(--${meal})`} strokeWidth={RING - 12} strokeLinecap="round" opacity={.38} />}
        {samples.map((s, i) => { const [x, y] = spot(s.min, r + ((i * 7) % 5 - 2) * 5.5); return <circle key={s.date} cx={x} cy={y} r={4} fill={`var(--${meal})`} /> })}
        {bell != null && (() => { const [x, y] = spot(bell, R - RING - 4), [u, v] = spot(bell, R - 1); return <path d={`M${x} ${y}L${u} ${v}`} stroke="var(--accent)" strokeWidth={4} strokeLinecap="round" /> })()}
        {Array.from({ length: 96 }, (_, i) => { const hour = i % 4 === 0, [x, y] = spot(i * 15, R - RING - 8), [u, v] = spot(i * 15, R - RING - (hour ? 18 : 13)); return <path key={i} d={`M${x} ${y}L${u} ${v}`} stroke="var(--soft)" strokeWidth={hour ? 2 : 1.2} opacity={hour ? .9 : .45} /> })}
        {hours.map((h, i) => <text key={i} x={R} y={R - (R - RING - 34)} transform={`rotate(${i * 15} ${R} ${R})`}>{h}</text>)}
      </svg></div>
      <div className="absolute inset-x-0 bottom-0 grid place-items-center gap-1 text-center"><p className="num text-6xl leading-none font-extrabold tracking-tight">{known ? clock(at) : '?'}</p></div>
    </div>
  )
}
/** The learned time, or the person's own correction, for one side of the week. */
function usual(h: H, fixes: HabitFix['set'], meal: Meal, weekend: boolean) {
  const side = weekend ? 'weekend' as const : 'weekday' as const, fix = fixes[meal]?.[side], x = h[meal][side]
  return fix != null ? { at: fix, spread: 0, fixed: true } : x?.ready ? { at: Math.round(x.at / 5) * 5, spread: x.spread, fixed: false } : null
}
export default function Habits() {
  const x = useHabits(), today = isoDate(), week = lastDays(today, 7), entries = useEntries(week[0]!, today), water = useWater(lastDays(today, 28)[0]!, today)
  const [picked, pick] = useState<Meal | null>(null), [weekend, setWeekend] = useState(() => isWeekend(today)), [open, setOpen] = useState<'fix' | 'reminders' | null>(null)
  if (!x || !entries || !water) return null
  const best = steadiest(x.habits), meal = picked ?? best ?? 'breakfast', apart = usual(x.habits, x.fixes, meal, false)?.at !== usual(x.habits, x.fixes, meal, true)?.at, side = apart && weekend, u = usual(x.habits, x.fixes, meal, side)
  const pref = x.prefs.meals[meal], bell = mealTime(meal, side, x.prefs, x.habits, x.fixes, x.events).at, mine = x.samples.filter(s => s.meal === meal), seen = Math.min(7, mine.length), moved = x.habits[meal].moved, days = week.filter(d => entries.some(e => e.date === d)).length, avg = waterAverage(water)
  return (
    <div className="max-w-xl">
      <Dial meal={meal} at={u?.at ?? pref[side ? 'weekend' : 'weekday']} spread={u?.spread ?? 0} known={!!u} samples={mine.filter(s => !apart || isWeekend(s.date) === side)} bell={pref.on ? bell : null} />
      <div className="mt-5"><Segments label="Meal" value={meal} options={ORDER.map(m => [m, MEAL_NAME[m]] as const)} onChange={pick} /></div>
      {apart && <div className="mt-2"><Segments label="Days" value={weekend ? 'end' : 'day'} options={[['day', 'Weekdays'], ['end', 'Weekends']]} onChange={v => setWeekend(v === 'end')} /></div>}
      <p className="mt-5 text-lg leading-snug">{u ? <>{u.fixed ? `You said you have ${word(meal)} around ${clock(u.at)}` : `You usually log ${word(meal)} around ${clock(u.at)}`}{apart ? (side ? ' on weekends' : ' on weekdays') : ''}. {pref.on ? `Your reminder comes at ${clock(bell)}.` : ''}</> : mine.length < 7 ? `${seen} of 7 days so far. After a week of logging ${word(meal)} on the day, your usual time shows up here.` : `Your ${word(meal)} times vary a lot, so Cut Log won't guess. Reminders stay at the time you chose.`}</p>
      {moved != null && !u?.fixed && <p className="mt-2 text-soft">That's about {Math.round(Math.abs(moved) / 5) * 5} minutes {moved > 0 ? 'later' : 'earlier'} than before.</p>}
      <p className="mt-2 text-sm text-soft">Each dot is a day you logged it.{pref.on ? ' The orange line is your reminder.' : ''} This is worked out on your device, without AI.</p>
      <div className="mt-5 flex flex-wrap gap-2"><Button kind="main" onClick={() => setOpen('reminders')}>Reminders</Button><Button onClick={() => setOpen('fix')}>{u ? 'Correct this time' : 'Set it myself'}</Button></div>
      <dl className="mt-8 divide-y divide-line border-t border-line">{([['Most regular meal', best ? MEAL_NAME[best] : 'Not clear yet'], ['Days logged in the last 7', `${days} of 7`], ['Average water a day', avg == null ? 'Nothing logged' : `${fmt(avg)} ml`]] as const).map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 py-3"><dt>{k}</dt><dd className={/\d/.test(v) ? 'num text-lg' : 'text-soft'}>{v}</dd></div>)}</dl>
      {open === 'reminders' && <ReminderSheet onClose={() => setOpen(null)} />}
      {open === 'fix' && <Fix meal={meal} start={{ weekday: usual(x.habits, x.fixes, meal, false)?.at ?? pref.weekday, weekend: usual(x.habits, x.fixes, meal, true)?.at ?? pref.weekend }} fixed={!!x.fixes[meal]} onClose={() => setOpen(null)} />}
    </div>
  )
}
function Fix({ meal, start, fixed, onClose }: { meal: Meal; start: { weekday: number; weekend: number }; fixed: boolean; onClose: () => void }) {
  const [v, set] = useState(start)
  return (
    <Sheet title={`When you have ${word(meal)}`} onClose={onClose} footer={<Button kind="main" className="w-full" onClick={async () => { await fixHabit(meal, v); onClose(); toast('Saved') }}>Save</Button>}>
      <div className="grid gap-3">{([['weekday', 'Weekdays'], ['weekend', 'Weekends']] as const).map(([k, l]) => <div key={k} className="flex items-center justify-between gap-4"><span className="font-medium">{l}</span><TimeInput label={`${l}, usual time`} value={v[k]} onChange={t => set({ ...v, [k]: t })} /></div>)}</div>
      <p className="mt-4 text-[15px] text-soft">Reminders come about 15 minutes after the time you set here.</p>
      <div className="mt-6 grid gap-2">{fixed && <Button onClick={async () => { await fixHabit(meal); onClose() }}>Go back to what my diary shows</Button>}
        <Button kind="danger" onClick={async () => { const old = await one('habits', 'me'); await forgetHabits(); onClose(); toast('Learned times cleared. Your diary is untouched.', () => { void put('habits', 'me', old ?? { set: {} }) }) }}>Forget every learned time and start over</Button></div>
    </Sheet>
  )
}
