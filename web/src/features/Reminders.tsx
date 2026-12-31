/** Which reminders to get, and when. Everything starts switched off. */
import { type ReactNode, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { dayLabel, isoDate } from '../core/dates'
import { isWeekend, minutes } from '../core/habits'
import { mealTime } from '../core/reminders'
import type { Meal, ReminderPrefs } from '../core/types'
import { platform } from '../platform'
import { anyOn, clock, savePrefs, useComing, useHabits, usePermission } from '../services/reminders'
import { Button, cx, Notice, Segments, Sheet, Switch, TimeInput } from '../ui/kit'
import { MEAL_NAME } from '../ui/Plate'
import { DEMO } from './food'
import { ARTIFACT } from '../mode'

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => [String(i), new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'long' })] as const)
function Row({ name, note, on, onChange, children }: { name: string; note: string; on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="py-1">
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 text-left"><span className="min-w-0"><span className="block font-medium">{name}</span><span className="block text-[15px] text-soft">{note}</span></span><ChevronDown size={18} aria-hidden className={cx('shrink-0 text-soft transition-transform', open && 'rotate-180')} /></button>
        <Switch label={name} on={on} onChange={onChange} />
      </div>
      {open && <div className="grid gap-3 pt-1 pb-4">{children}</div>}
    </li>
  )
}
const Line = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex items-center justify-between gap-4"><span>{label}</span>{children}</div>

export function ReminderSheet({ onClose }: { onClose: () => void }) {
  const x = useHabits(), coming = useComing(), perm = usePermission(); if (!x || !coming) return <Sheet title="Reminders" onClose={onClose}><span /></Sheet>
  const p = x.prefs, weekend = isWeekend(isoDate()), on = anyOn(p), next = coming[0]
  const save = (q: ReminderPrefs) => { void savePrefs(q); if (perm.state === 'ask' && anyOn(q) && !on) void perm.ask() } // asked once, right after the first switch goes on
  const meal = (m: Meal) => {
    const v = p.meals[m], t = mealTime(m, weekend, p, x.habits, x.fixes, x.events), set = (d: Partial<typeof v>) => save({ ...p, meals: { ...p.meals, [m]: { ...v, ...d } } }), learned = t.at !== v[weekend ? 'weekend' : 'weekday']
    return (
      <Row key={m} name={MEAL_NAME[m]} note={`${clock(t.at)}${learned ? ', from your routine' : ''}${v.days === 'all' ? '' : v.days === 'weekdays' ? ', weekdays' : ', weekends'}`} on={v.on} onChange={on => set({ on })}>
        <Segments label={`${MEAL_NAME[m]} on`} value={v.days} options={[['all', 'Every day'], ['weekdays', 'Weekdays'], ['weekends', 'Weekends']]} onChange={days => set({ days })} />
        {v.days !== 'weekends' && <Line label="Weekdays"><TimeInput label={`${MEAL_NAME[m]}, weekdays`} value={v.weekday} onChange={weekday => set({ weekday })} /></Line>}
        {v.days !== 'weekdays' && <Line label="Weekends"><TimeInput label={`${MEAL_NAME[m]}, weekends`} value={v.weekend} onChange={weekend => set({ weekend })} /></Line>}
        {learned && <p className="text-sm text-soft">Your diary has moved this reminder. To use only the time above, turn off "Follow my routine".</p>}
      </Row>)
  }
  return (
    <Sheet title="Reminders" onClose={onClose}>
      {ARTIFACT ? <Notice>Reminders can't arrive inside Claude. The website and Android app can send them.</Notice>
        : DEMO ? <Notice>This preview can't send reminders. In the app, the first switch you turn on asks your phone for permission.</Notice>
        : perm.state === 'none' ? <Notice>This browser can't show reminders. On an iPhone, add Cut Log to your Home Screen first.</Notice>
        : on && perm.state === 'denied' ? <Notice tone="bad">Notifications are blocked for Cut Log, so nothing will arrive. Allow them in your {platform.kind === 'native' ? "phone's" : "browser's"} settings.</Notice>
        : on && perm.state === 'ask' ? <div className="grid gap-2"><Notice>Reminders need your permission before they can arrive.</Notice><Button kind="accent" onClick={() => void perm.ask()}>Allow notifications</Button></div>
        : platform.kind === 'web' && <Notice>In a browser, reminders arrive only while Cut Log is open. The Android app can send them any time.</Notice>}
      {next && <div className="mt-4 rounded-panel bg-tone p-4" aria-label="Next reminder" role="group"><p className="flex items-center gap-2 text-sm text-soft"><img src="icon-192.png" alt="" width={18} height={18} className="rounded-[5px]" onError={e => { e.currentTarget.hidden = true }} />Next, {dayLabel(next.date) === 'Today' ? 'today' : dayLabel(next.date)} at {clock(minutes(new Date(next.at)))}</p><p className="mt-1.5 font-semibold">{next.title}</p><p className="text-[15px]">{next.body}</p></div>}
      <ul className="mt-2 divide-y divide-line">
        <Row name="Good morning" note={clock(p.morning.at)} on={p.morning.on} onChange={on => save({ ...p, morning: { ...p.morning, on } })}><Line label="Time"><TimeInput label="Good morning time" value={p.morning.at} onChange={at => save({ ...p, morning: { ...p.morning, at } })} /></Line></Row>
        {(['breakfast', 'lunch', 'snack', 'dinner'] as const).map(meal)}
        <Row name="Water" note={`Every ${p.water.every / 60 === 1 ? 'hour' : `${p.water.every / 60} hours`}, less if you're on track`} on={p.water.on} onChange={on => save({ ...p, water: { ...p.water, on } })}><Segments label="Water, every" value={String(p.water.every)} options={[['60', '1 hour'], ['120', '2 hours'], ['180', '3 hours']]} onChange={v => save({ ...p, water: { ...p.water, every: Number(v) } })} /></Row>
        <Row name="Evening check-in" note={`${clock(p.evening.at)}, with your score`} on={p.evening.on} onChange={on => save({ ...p, evening: { ...p.evening, on } })}><Line label="Time"><TimeInput label="Evening check-in time" value={p.evening.at} onChange={at => save({ ...p, evening: { ...p.evening, at } })} /></Line></Row>
        <Row name="Weekly summary" note={`${WEEKDAYS[p.weekly.day]![1]}, ${clock(p.weekly.at)}`} on={p.weekly.on} onChange={on => save({ ...p, weekly: { ...p.weekly, on } })}>
          <Line label="Day"><select className="field w-auto" aria-label="Weekly summary day" value={p.weekly.day} onChange={e => save({ ...p, weekly: { ...p.weekly, day: Number(e.target.value) } })}>{WEEKDAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Line>
          <Line label="Time"><TimeInput label="Weekly summary time" value={p.weekly.at} onChange={at => save({ ...p, weekly: { ...p.weekly, at } })} /></Line></Row>
      </ul>
      <h3 className="mt-7 text-xl">Quiet hours</h3><p className="mb-3 text-[15px] text-soft">No meal or water reminders between these times.</p>
      <div className="grid gap-3"><Line label="From"><TimeInput label="Quiet from" value={p.quiet.from} onChange={from => save({ ...p, quiet: { ...p.quiet, from } })} /></Line><Line label="Until"><TimeInput label="Quiet until" value={p.quiet.to} onChange={to => save({ ...p, quiet: { ...p.quiet, to } })} /></Line></div>
      <h3 className="mt-7 text-xl">Follow my routine</h3>
      <div className="flex items-center gap-3"><p className="flex-1 text-[15px] text-soft">Moves meal reminders to when you really eat, after a week or two. Worked out on this device, without AI.</p><Switch label="Follow my routine" on={p.learn} onChange={learn => save({ ...p, learn })} /></div>
      {p.learn && <div className="mt-3"><Segments label="Learn from the last" value={String(p.window)} options={[['14', '2 weeks'], ['28', '4 weeks'], ['56', '8 weeks']]} onChange={v => save({ ...p, window: Number(v) })} /></div>}
      <h3 className="mt-7 mb-2 text-lg">When you tap Later, wait</h3><Segments label="When you tap Later, wait" value={String(p.snooze)} options={[['10', '10 min'], ['15', '15 min'], ['30', '30 min'], ['60', '1 hour']]} onChange={v => save({ ...p, snooze: Number(v) })} />
      <h3 className="mt-6 mb-2 text-lg">At most each day</h3><Segments label="At most each day" value={String(p.perDay)} options={[['3', '3'], ['5', '5'], ['8', '8'], ['12', '12']]} onChange={v => save({ ...p, perDay: Number(v) })} />
      <p className="mt-6 text-sm text-soft">Log a meal and its reminder goes away. Ignore one a few times and it comes less often.</p>
    </Sheet>
  )
}
