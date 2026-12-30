import { useState } from 'react'
import { Droplet, Plus, Trash2, X } from 'lucide-react'
import { dayLabel, isoDate, lastDays, parseDate } from '../core/dates'
import { minutes } from '../core/habits'
import { waterAverage, waterDay } from '../core/water'
import type { WaterGoal } from '../core/types'
import { type Doc, put, remove, uid } from '../data/db'
import { useWater, useWaterGoal } from '../data/hooks'
import { Button, Chip, Count, Field, fmt, IconButton, Notice, Sheet, toast } from '../ui/kit'

export async function drink(date: string, ml: number) {
  const id = uid(), now = new Date()
  await put('water', id, { date, ml, at: minutes(now), loggedAt: now.getTime() })
  toast(`${fmt(ml)} ml of water added`, () => { void remove('water', id) })
}
/** One line on Today: how much so far, and a button for the usual glass. */
export function WaterRow({ date }: { date: string }) {
  const goal = useWaterGoal(), all = useWater(date, date), [open, setOpen] = useState(false)
  if (!goal || !all) return null
  const { ml, part } = waterDay(all, date, goal.ml), size = goal.sizes[0]?.ml ?? 250
  return (
    <section aria-label="Water" className="panel flex items-center gap-2 py-2 pr-2 pl-4">
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
        <Droplet size={22} className="shrink-0 text-water" fill="currentColor" aria-hidden />
        <span className="min-w-0 flex-1"><span className="flex items-baseline gap-1.5"><span className="font-medium">Water</span><span className="num ml-auto text-lg"><Count to={ml} /></span><span className="text-sm text-soft">{goal.ml ? `of ${fmt(goal.ml)} ml` : 'ml'}</span></span>
          {part != null && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-tone"><span className="block h-full rounded-full bg-water transition-[width] duration-700" style={{ width: `${Math.min(1, part) * 100}%` }} /></span>}</span>
      </button>
      <button type="button" onClick={() => void drink(date, size)} aria-label={`Add ${fmt(size)} ml of water`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-tone pr-4 pl-3 text-[15px] font-semibold transition-transform active:scale-95"><Plus size={17} strokeWidth={2.6} aria-hidden />{fmt(size)} ml</button>
      {open && <WaterSheet date={date} onClose={() => setOpen(false)} />}
    </section>
  )
}
export function WaterSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const goal = useWaterGoal(), week = lastDays(isoDate(), 7), all = useWater([week[0]!, date].sort()[0]!, isoDate()), [amount, setAmount] = useState(''), [tab, setTab] = useState<'log' | 'setup'>('log')
  if (!goal || !all) return null
  const today = all.filter(w => w.date === date).sort((a, b) => b.loggedAt - a.loggedAt), { ml } = waterDay(all, date, goal.ml), days = week.map(d => ({ d, ml: waterDay(all, d).ml })), top = Math.max(goal.ml ?? 0, ...days.map(d => d.ml), 1), avg = waterAverage(all.filter(w => w.date >= week[0]!))
  const custom = Math.round(Number(amount)), ok = custom >= 10 && custom <= 5000
  if (tab === 'setup') return <WaterSetup goal={goal} onClose={() => setTab('log')} />
  return (
    <Sheet title={`Water, ${dayLabel(date).toLowerCase()}`} onClose={onClose} footer={<Button className="w-full" onClick={() => setTab('setup')}>Goal and glass sizes</Button>}>
      <p className="num text-5xl leading-none"><Count to={ml} /><span className="ml-1.5 text-base font-medium text-soft" style={{ fontStretch: '100%' }}>{goal.ml ? `of ${fmt(goal.ml)} ml` : 'ml'}</span></p>
      <div className="mt-5 flex flex-wrap gap-2">{goal.sizes.map((s, i) => <Button key={i} onClick={() => void drink(date, s.ml)}><Droplet size={17} className="text-water" fill="currentColor" aria-hidden />{s.name}, {fmt(s.ml)} ml</Button>)}</div>
      <form className="mt-4 flex items-end gap-2" onSubmit={e => { e.preventDefault(); if (ok) { void drink(date, custom); setAmount('') } }}><Field label="Another amount" suffix="ml" className="flex-1" type="number" inputMode="numeric" min={10} max={5000} value={amount} onChange={e => setAmount(e.target.value)} /><Button kind="main" type="submit" disabled={!ok}>Add</Button></form>
      <h3 className="mt-7 text-lg">Last 7 days</h3>
      <p className="text-[15px] text-soft">{avg == null ? 'Nothing logged yet.' : `${fmt(avg)} ml on days you logged.`}</p>
      <ul className="mt-3 flex h-28 items-end gap-2">{days.map(({ d, ml }) => <li key={d} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" aria-label={`${dayLabel(d)}, ${ml ? `${fmt(ml)} ml` : 'nothing logged'}`}><span className="flex min-h-0 w-full flex-1 items-end justify-center"><span className="w-full max-w-8 rounded-[7px] bg-water" style={{ height: `${(ml / top) * 100}%`, minHeight: ml ? 6 : 2, opacity: ml ? 1 : .3 }} /></span><span aria-hidden className="text-sm text-soft">{parseDate(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></li>)}</ul>
      {today.length > 0 && <><h3 className="mt-6 text-lg">Drinks</h3><ul className="divide-y divide-line">{today.map((w: Doc<'water'>) => <li key={w.id} className="flex items-center"><span className="flex-1">{fmt(w.ml)} ml</span><span className="text-[15px] text-soft">{new Date(2000, 0, 1, 0, w.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span><IconButton label={`Delete ${fmt(w.ml)} ml`} onClick={() => void remove('water', w.id)}><Trash2 size={18} /></IconButton></li>)}</ul></>}
    </Sheet>
  )
}
function WaterSetup({ goal, onClose }: { goal: WaterGoal; onClose: () => void }) {
  const [v, set] = useState(goal), bad = v.ml != null && (v.ml < 250 || v.ml > 8000)
  const size = (i: number, x: Partial<(typeof v.sizes)[number]>) => set({ ...v, sizes: v.sizes.map((s, j) => (i === j ? { ...s, ...x } : s)) })
  return (
    <Sheet title="Goal and glass sizes" onClose={onClose} footer={<Button kind="main" className="w-full" disabled={bad || !v.sizes.length || v.sizes.some(s => !s.name.trim() || !(s.ml >= 10 && s.ml <= 5000))} onClick={async () => { await put('watergoal', 'me', v); onClose() }}>Save</Button>}>
      <Field label="Daily goal, if you want one" suffix="ml" type="number" inputMode="numeric" min={250} max={8000} value={v.ml ?? ''} onChange={e => set({ ...v, ml: e.target.value ? Math.round(Number(e.target.value)) : undefined })} />
      <div className="mt-3 flex flex-wrap gap-2"><Chip on={v.ml == null} onClick={() => set({ ...v, ml: undefined })}>No goal</Chip>{[1500, 2000, 2500].map(g => <Chip key={g} on={v.ml === g} onClick={() => set({ ...v, ml: g })}>{fmt(g)} ml</Chip>)}</div>
      <p className="mt-3 mb-6 text-sm text-soft">There's no single right amount. It depends on your body, the weather, how active you are and what you eat. If a doctor has told you how much to drink, use that.</p>
      <h3 className="text-lg">Glasses and bottles</h3><p className="mb-3 text-[15px] text-soft">The first one is the button on Today.</p>
      <ul className="grid gap-2">{v.sizes.map((s, i) => <li key={i} className="flex gap-2"><input className="field min-w-0 flex-[2]" aria-label={`Name of size ${i + 1}`} maxLength={20} value={s.name} onChange={e => size(i, { name: e.target.value })} /><input className="field min-w-0 flex-1" aria-label={`Millilitres in ${s.name || `size ${i + 1}`}`} type="number" inputMode="numeric" value={s.ml || ''} onChange={e => size(i, { ml: Math.round(Number(e.target.value)) })} /><IconButton label={`Remove ${s.name}`} className="h-12" disabled={v.sizes.length === 1} onClick={() => set({ ...v, sizes: v.sizes.filter((_, j) => j !== i) })}><X size={18} /></IconButton></li>)}</ul>
      {v.sizes.length < 6 && <Button className="mt-3" onClick={() => set({ ...v, sizes: [...v.sizes, { name: 'Cup', ml: 200 }] })}><Plus size={18} />Add a size</Button>}
      {bad && <div className="mt-3"><Notice tone="bad">Set a goal between 250 and 8,000 ml.</Notice></div>}
    </Sheet>
  )
}
