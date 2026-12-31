import { useState } from 'react'
import { emptyProfile, suggestTargets } from '../core/goals'
import type { Activity, Goal, Profile, Sex, Targets } from '../core/types'
import { isoDate } from '../core/dates'
import { importRows, one, put } from '../data/db'
import { parseLegacy } from '../core/legacy'
import { COLLECTIONS, type Row } from '../core/types'
import { HeightField, UnitSwitch, WeightField } from '../ui/units'
import { Button, cx, Field, fmt, Notice, Segments, toast } from '../ui/kit'

export const GOALS = [['lose', 'Lose fat'], ['maintain', 'Maintain'], ['gain', 'Build muscle']] as const
const ACTIVITY: [Activity, string, string][] = [['low', 'Mostly sitting', 'Desk work, little exercise'], ['light', 'Lightly active', 'Some walking or 1 to 3 workouts a week'], ['moderate', 'Active', '3 to 5 workouts a week'], ['high', 'Very active', 'Hard training most days or a physical job']]
const T: [keyof Targets, string, string, number][] = [['kcal', 'Calories', 'kcal', 6000], ['protein', 'Protein', 'g', 400], ['carbs', 'Carbs', 'g', 900], ['fat', 'Fat', 'g', 400], ['fiber', 'Fiber', 'g', 100]]
const num = (s: string) => (s === '' ? undefined : Number(s))

export interface BodyForm { p: Profile; kg?: number }
export function BodyFields({ v, set }: { v: BodyForm; set: (v: BodyForm) => void }) {
  const up = (x: Partial<Profile>) => set({ ...v, p: { ...v.p, ...x } }), n = { type: 'number', inputMode: 'decimal' as const, step: 'any' }
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="col-span-2"><p className="mb-1.5 text-[15px] font-medium">Sex, for the energy formula</p><Segments<Sex | ''> label="Sex" value={v.p.sex ?? ''} options={[['female', 'Female'], ['male', 'Male']]} onChange={s => up({ sex: s as Sex })} /></div>
      <div className="col-span-2"><UnitSwitch imperial={v.p.tape === 'in'} onChange={tape => up({ tape })} /></div>
      <Field label="Age" suffix="years" {...n} min={18} max={100} value={v.p.age ?? ''} onChange={e => up({ age: num(e.target.value) })} /><HeightField cm={v.p.heightCm} imperial={v.p.tape === 'in'} onCm={heightCm => up({ heightCm })} />
      <WeightField label="Weight now" kg={v.kg} imperial={v.p.tape === 'in'} onKg={kg => set({ ...v, kg })} />
      {v.p.goal !== 'maintain' ? <WeightField label="Goal weight" kg={v.p.goalKg} imperial={v.p.tape === 'in'} onKg={goalKg => up({ goalKg })} /> : <span />}
      <fieldset className="col-span-2"><legend className="mb-1.5 text-[15px] font-medium">A normal week</legend><div className="grid gap-2">{ACTIVITY.map(([a, l, d]) => (
        <label key={a} className={cx('flex min-h-14 cursor-pointer items-center gap-3 rounded-ctl border-[1.5px] bg-tone px-4 py-2 has-focus-visible:outline-2', v.p.activity === a ? 'border-ink' : 'border-transparent')}><input type="radio" name="activity" className="size-5 accent-[var(--ink)]" checked={v.p.activity === a} onChange={() => up({ activity: a })} /><span><span className="block font-medium">{l}</span><span className="block text-sm text-soft">{d}</span></span></label>))}</div></fieldset>
    </div>
  )
}
export function TargetFields({ t, set }: { t: Targets; set: (t: Targets) => void }) {
  const from = t.protein * 4 + t.carbs * 4 + t.fat * 9, off = Math.abs(from - t.kcal) > t.kcal * 0.08
  return <><div className="grid grid-cols-2 gap-4">{T.map(([k, l, u, max]) => <Field key={k} label={l} suffix={u} type="number" inputMode="numeric" min={0} max={max} className={k === 'kcal' ? 'col-span-2' : ''} value={t[k] || ''} onChange={e => set({ ...t, [k]: Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />)}</div>
    {off && <div className="mt-3"><Notice>These macros add up to {fmt(from)} kcal, not {fmt(t.kcal)}.</Notice></div>}
    {t.kcal > 0 && t.kcal < 1200 && <div className="mt-3"><Notice tone="bad">Under 1,200 kcal a day is too low for most adults without medical advice.</Notice></div>}</>
}
export async function saveGoals({ p, kg }: BodyForm) {
  const today = isoDate(), first = !(await one('profile', 'me'))?.startKg
  await put('profile', 'me', { ...p, startKg: first ? kg : p.startKg })
  if (kg && kg >= 25 && (await one('weight', today))?.kg !== kg) await put('weight', today, { date: today, kg })
}
export async function restore(file: File) {
  const j = JSON.parse(await file.text())
  const rows: Row[] = j?.app === 'cutlog' && Array.isArray(j.rows) ? j.rows.filter((r: any) => COLLECTIONS.includes(r?.collection) && typeof r.id === 'string' && r.data && typeof r.data === 'object').map((r: any) => ({ collection: r.collection, id: r.id, data: r.data, updatedAt: Number(r.updatedAt) || 1, deleted: 0 })) : parseLegacy(j)
  return importRows(rows)
}
export function RestoreButton({ children, className, onDone }: { children: string; className?: string; onDone?: () => void }) {
  const [err, setErr] = useState('')
  return <><label className={cx('inline-flex min-h-12 cursor-pointer items-center justify-center rounded-ctl bg-tone px-5 font-medium has-focus-visible:outline-2', className)}>{children}<input type="file" accept="application/json,.json" className="sr-only" onChange={async e => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
    try { const n = await restore(f); setErr(''); toast(n ? `${fmt(n)} meals brought in` : 'Everything in that file was already here'); onDone?.() } catch { setErr("That file isn't a Cut Log backup.") }
  }} /></label>{err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}</>
}
export function Onboarding() {
  const [step, setStep] = useState(0), [v, setV] = useState<BodyForm>({ p: emptyProfile() }), s = suggestTargets(v.p, v.kg), minor = v.p.age != null && v.p.age < 18
  const wrong = v.p.goalKg && v.kg && ((v.p.goal === 'lose' && v.p.goalKg >= v.kg) || (v.p.goal === 'gain' && v.p.goalKg <= v.kg))
  const next = () => { if (step === 1 && s) setV({ ...v, p: { ...v.p, targets: s } }); setStep(step + 1) }
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex gap-2" role="img" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map(i => <i key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-sunk')} />)}</div>
      {step === 0 && <><h1 className="mt-10 text-5xl">What are you here to do?</h1><div className="mt-8 grid gap-3">{GOALS.map(([g, l]) => <button key={g} type="button" onClick={() => { setV({ ...v, p: { ...v.p, goal: g as Goal } }); setStep(1) }} className="min-h-20 rounded-panel bg-plate px-6 text-left font-display tight text-2xl font-bold transition-transform active:scale-[.98]">{l}</button>)}</div>
        <div className="mt-auto pt-10 text-center"><p className="text-soft">Used Cut Log before?</p><RestoreButton className="mt-2">Bring in a backup file</RestoreButton></div></>}
      {step === 1 && <><h1 className="mt-8 text-4xl">A little about you</h1><p className="mt-2 mb-6 text-soft">This sets your daily targets. It stays on this device unless you sign in.</p><div className="panel p-5"><BodyFields v={v} set={setV} /></div>
        {minor && <div className="mt-4"><Notice tone="bad">Calorie targets here are for adults. If you're under 18, talk to a parent and a doctor about food goals.</Notice></div>}{wrong && <div className="mt-4"><Notice tone="bad">Your goal weight should be {v.p.goal === 'lose' ? 'below' : 'above'} your weight now.</Notice></div>}
        <div className="mt-6 flex gap-3"><Button onClick={() => setStep(0)}>Back</Button><Button kind="main" className="flex-1" disabled={!s || !!wrong} onClick={next}>See my targets</Button></div><Button kind="bare" className="mt-1 text-soft" disabled={minor} onClick={() => setStep(2)}>Skip and set them myself</Button></>}
      {step === 2 && <><h1 className="mt-8 text-4xl">Your daily targets</h1><p className="mt-2 mb-6 text-soft">{s ? 'A starting point from a standard formula (Mifflin-St Jeor). Adjust anything, now or later.' : 'Set what you want to aim for. You can change these any time.'}</p><div className="panel p-5"><TargetFields t={v.p.targets} set={targets => setV({ ...v, p: { ...v.p, targets } })} /></div><div className="mt-6 flex gap-3"><Button onClick={() => setStep(1)}>Back</Button><Button kind="accent" className="flex-1 text-lg" disabled={v.p.targets.kcal < 800} onClick={() => void saveGoals(v)}>Start my diary</Button></div></>}
    </main>
  )
}
