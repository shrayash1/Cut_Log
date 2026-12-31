/** Measurements and an estimated body composition, shown on a figure shaped by them. */
import { useState } from 'react'
import { Camera, Images, Ruler, Trash2 } from 'lucide-react'
import { bandOf, RANGES, bodyFat, bodyStats, type Girths, round1 } from '../core/body'
import { dayLabel, isoDate } from '../core/dates'
import { emptyProfile } from '../core/goals'
import type { Body as BodyRow, Profile } from '../core/types'
import { type Doc, one, put, remove } from '../data/db'
import { useBody, useProfile, useWeights } from '../data/hooks'
import { platform, type PhotoSource } from '../platform'
import { useAi } from '../services/ai'
import { ApiError, explain } from '../services/backend'
import { ConnectAi } from './AiSheet'
import { forAI } from '../services/photo'
import { BodyFigure, LABELS, type Spot } from '../ui/BodyFigure'
import { INCH, inUnit, weightUnit } from '../core/units'
import { UnitSwitch } from '../ui/units'
import { Button, Chip, cx, Field, fmt, IconButton, Notice, Segments, Sheet, toast } from '../ui/kit'
import { useTheme } from '../ui/theme'
import { DEMO } from './food'

const NAMES: Record<Spot, [name: string, how: string]> = {
  waist: ['Waist', 'At your navel, tape level, after breathing out'], neck: ['Neck', 'Just below the Adam’s apple, sloping slightly down at the front'], hips: ['Hips', 'Around the widest part'], shoulders: ['Shoulders', 'Around both shoulders at the widest point, arms down'], chest: ['Chest', 'Around the fullest part, arms down'],
  arm: ['Upper arm', 'Halfway between shoulder and elbow, relaxed'], forearm: ['Forearm', 'At the widest point'], thigh: ['Thigh', 'Just below the crease of the hip'], calf: ['Calf', 'At the widest point'],
}
const ORDER = Object.keys(NAMES) as Spot[]
type Unit = 'cm' | 'in'
const show = (cm: number, u: Unit) => fmt(u === 'cm' ? cm : cm / INCH, 1)
const latest = (rows: Doc<'body'>[], k: Spot, before?: string) => rows.filter(r => r.girths[k] && (!before || r.date < before)).at(-1)
const FACING = [['front', 'Front'], ['side', 'Side'], ['back', 'Back']] as const, ANGLE = { front: 0, side: -Math.PI / 2, back: Math.PI }

/** One measure against its published range, with a marker for where you are. */
function Range({ name, value, range, note }: { name: string; value: number; range: (typeof RANGES)['bmi']; note: string }) {
  const at = (v: number) => (100 * (Math.max(range.min, Math.min(range.max, v)) - range.min)) / (range.max - range.min), band = bandOf(range, value)
  return (
    <div className="mt-4 rounded-ctl bg-tone p-4">
      <div className="flex items-baseline justify-between gap-3"><h3 className="text-[15px]">{name}</h3><span className={cx('text-sm font-semibold', band.ok ? 'text-kcal' : 'text-accent-text')}>{band.name}</span></div>
      <p className="num mt-1 text-3xl">{fmt(value, range.digits)}</p>
      <div className="relative mt-6 flex h-2 gap-1" aria-hidden="true">
        {range.bands.map((b, i) => <span key={b.to} className={cx('rounded-full', b.ok ? 'bg-kcal' : 'bg-sunk')} style={{ flexGrow: at(b.to) - at(range.bands[i - 1]?.to ?? range.min), flexBasis: 0 }} />)}
        <span className="absolute -top-1 h-4 w-[3px] -translate-x-1/2 rounded-full bg-ink" style={{ left: `${at(value)}%` }}><span className="absolute bottom-full left-1/2 -translate-x-1/2 pb-0.5 text-xs">You</span></span>
      </div>
      <p className="mt-3 text-sm text-soft">{note}</p>
    </div>
  )
}

export default function Body() {
  const p = useProfile() ?? emptyProfile(), rows = useBody(), weights = useWeights() ?? [], theme = useTheme(), unit: Unit = p.tape ?? 'cm'
  const [view, setView] = useState(0), [adding, setAdding] = useState(false), [photo, setPhoto] = useState(false), [pick, setPick] = useState<Spot | 'fat'>('fat')
  if (!rows) return null
  const adult = (p.age ?? 0) >= 18, now: Girths = Object.fromEntries(ORDER.flatMap(k => { const r = latest(rows, k); return r ? [[k, r.girths[k]]] : [] })), any = Object.keys(now).length > 0
  const fats = rows.map(r => ({ date: r.date, est: bodyFat(p.sex, p.heightCm, { ...now, ...r.girths, waist: r.girths.waist, neck: r.girths.neck ?? latest(rows, 'neck', r.date)?.girths.neck, hips: r.girths.hips ?? latest(rows, 'hips', r.date)?.girths.hips }) })).filter(x => x.est)
  const fat = fats.at(-1), first = fats[0], kg = weights.at(-1)?.kg, s = bodyStats({ kg, heightCm: p.heightCm, fatPct: fat?.est!.pct, waist: now.waist }), shot = rows.filter(r => r.photo).at(-1)
  const facing = FACING.find(([k]) => Math.abs(Math.atan2(Math.sin(view - ANGLE[k]), Math.cos(view - ANGLE[k]))) < 0.3)?.[0] ?? ('' as never)
  const series = pick === 'fat' ? fats.map(f => ({ date: f.date, v: f.est!.pct })) : rows.filter(r => r.girths[pick]).map(r => ({ date: r.date, v: unit === 'cm' ? r.girths[pick]! : r.girths[pick]! / INCH }))
  const bmi = kg && p.heightCm ? kg / (p.heightCm / 100) ** 2 : null
  const change = fat && first && first !== fat ? `${Math.abs(fat.est!.pct - first.est!.pct) < 0.3 ? 'No real change' : `${fat.est!.pct < first.est!.pct ? 'Down' : 'Up'} ${fmt(Math.abs(fat.est!.pct - first.est!.pct), 1)} points`} since ${dayLabel(first.date)}` : ''
  // the big number over the figure: body fat once measured, BMI until then
  const hero = fat ? { name: 'body fat', about: true, value: fmt(fat.est!.pct), unit: '%', left: `Most likely between ${fmt(fat.est!.low)} and ${fmt(fat.est!.high)}%`, right: change } : bmi ? { name: 'BMI', about: false, value: fmt(bmi, 1), unit: '', left: bandOf(RANGES.bmi, bmi).name, right: '' } : null
  if (!adult) return <Notice>Body composition is for adults. Add your age, height and sex under Goal and body in your profile to use it.</Notice>
  return (
    <div className="lg:grid lg:grid-cols-[1fr_24rem] lg:items-start lg:gap-14">
      <section aria-label="Your measurements">
        <div className="mb-3"><UnitSwitch imperial={unit === 'in'} onChange={tape => void put('profile', 'me', { ...p, tape })} /></div>
        {/* dark glass panel, whatever the theme: the figure is drawn to glow against it */}
        <div className="mx-auto max-w-md overflow-hidden rounded-[2rem] text-white" style={{ background: 'radial-gradient(120% 70% at 50% 35%, #12324a 0%, #081522 55%, #050b12 100%)' }}>
        {hero && <div className="px-5 pt-5">
          <p className="text-lg text-white/70">Your {hero.name} is{hero.about ? ' about' : ''}</p>
          <p className="num tight bg-gradient-to-b from-white to-white/45 bg-clip-text text-center text-[7.5rem] leading-none text-transparent">{hero.value}{hero.unit && <span className="text-5xl">{hero.unit}</span>}</p>
          <div className="flex items-start justify-between gap-3 text-sm text-white/70"><span>{hero.left}</span><span className="text-right">{hero.right}</span></div>
        </div>}
        <div className={cx('relative h-[32rem]', hero && '-mt-12')}>
          <BodyFigure girths={now} sex={p.sex ?? 'male'} heightCm={p.heightCm} kg={kg} fatPct={fat?.est!.pct} view={view} onTurn={setView} theme={theme} label={any ? `Figure shaped by your measurements: ${ORDER.filter(k => now[k]).map(k => `${NAMES[k][0]} ${show(now[k]!, unit)} ${unit}`).join(', ')}` : 'A figure with typical proportions'} />
          {LABELS.filter(l => now[l.spot]).map(l => { const last = latest(rows, l.spot)!, before = latest(rows, l.spot, last.date), d = before ? round1(last.girths[l.spot]! - before.girths[l.spot]!) : 0; return (
            <button key={l.spot} type="button" onClick={() => setPick(l.spot)} style={{ top: `calc(${l.row * 100}% - .4rem)` }} className={cx('absolute flex min-h-14 w-24 flex-col justify-center rounded-2xl border border-white/10 bg-white/10 px-3 py-1.5 backdrop-blur-md', l.side === 'l' ? 'left-2 items-start text-left' : 'right-2 items-end text-right')}>
              <span className="num text-xl leading-none">{show(now[l.spot]!, unit)}</span><span className="mt-1 text-[12px] leading-tight text-white/65">{NAMES[l.spot][0]}{Math.abs(d) >= 0.1 && <span className="block tabular-nums">{d > 0 ? '+' : '−'}{show(Math.abs(d), unit)}</span>}</span></button>) })}
        </div>
        </div>
        <div className="mx-auto mt-2 max-w-60"><Segments label="View" value={facing} options={FACING} onChange={f => setView(ANGLE[f])} /></div>
      </section>
      <section aria-label="Body composition" className="mt-8 lg:mt-0">
        {fat ? <>
          <h2 className="text-3xl">About {fmt(fat.est!.pct)}% body fat</h2>
          <p className="mt-2 text-soft">Tape estimates can be a few points off, but the change over time is reliable if you measure the same way.</p>
          <dl className="mt-5 grid grid-cols-2 gap-3 border-y border-line py-4">{([['Fat', s.fatKg != null ? `${fmt(inUnit(s.fatKg, unit === 'in'), 1)} ${weightUnit(unit === 'in')}` : '–'], ['Everything else', s.leanKg != null ? `${fmt(inUnit(s.leanKg, unit === 'in'), 1)} ${weightUnit(unit === 'in')}` : '–']] as const).map(([k, v]) => <div key={k}><dd className="num text-2xl">{v}</dd><dt className="text-[13px] leading-tight text-soft">{k}</dt></div>)}</dl>
        </> : <><h2 className="text-3xl">{any ? 'Almost there' : 'See your shape change'}</h2><p className="mt-2 text-soft">{!p.sex || !p.heightCm ? 'Add your height and sex under Goal and body in your profile. The formula needs both.' : `Measure your waist and neck${p.sex === 'female' ? ' and hips' : ''} to get a body fat estimate. Everything else is optional.`}</p></>}
        {s.waistToHeight != null && <Range name="Waist to height" value={s.waistToHeight} range={RANGES.waistToHeight} note="Healthy is 0.4 to 0.49: your waist under half your height (NICE)." />}
        {bmi ? <Range name="BMI" value={bmi} range={RANGES.bmi} note="WHO adult range is 18.5 to 24.9. For South Asian people, health risk tends to rise from 23. BMI can't tell muscle from fat." /> : null}
        <div className="mt-5 flex gap-2"><Button kind="accent" className="flex-1" onClick={() => setAdding(true)}><Ruler size={19} />Measure</Button><Button className="flex-1" onClick={() => setPhoto(true)}><Camera size={19} />From a photo</Button></div>
        {shot && <div className="mt-4 flex items-center gap-2 rounded-ctl bg-tone pl-4"><p className="flex-1 py-3 text-[15px]">Photo guess, {dayLabel(shot.date).toLowerCase()}: <b className="font-semibold">{fmt(shot.photo!.low)} to {fmt(shot.photo!.high)}%</b><span className="block text-sm text-soft">Rough, and kept apart from your tape results.</span></p><IconButton label="Delete the photo guess" onClick={async () => { const { id, photo: _p, ...r } = shot; if (Object.keys(r.girths).length) await put('body', id, r); else await remove('body', id) }}><Trash2 size={18} /></IconButton></div>}
        {series.length > 1 && <><h2 className="mt-8 text-xl">Over time</h2><div className="mt-3 flex flex-wrap gap-2">{fats.length > 1 && <Chip on={pick === 'fat'} onClick={() => setPick('fat')}>Body fat</Chip>}{ORDER.filter(k => rows.filter(r => r.girths[k]).length > 1).map(k => <Chip key={k} on={pick === k} onClick={() => setPick(k)}>{NAMES[k][0]}</Chip>)}</div><Trend points={series} unit={pick === 'fat' ? '%' : unit} /></>}
      </section>
      {adding && <Measure p={p} rows={rows} now={now} unit={unit} onClose={() => setAdding(false)} />}
      {photo && <FromPhoto onClose={() => setPhoto(false)} />}
    </div>
  )
}
function Trend({ points, unit }: { points: { date: string; v: number }[]; unit: string }) {
  const lo = Math.min(...points.map(p => p.v)), hi = Math.max(...points.map(p => p.v)), t0 = Date.parse(points[0]!.date), t1 = Date.parse(points.at(-1)!.date), W = 340, H = 110, x = (d: string) => 8 + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - 16), y = (v: number) => 14 + (1 - (v - lo) / Math.max(0.5, hi - lo)) * (H - 28), a = points[0]!, b = points.at(-1)!
  return <figure className="mt-4"><svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`From ${fmt(a.v, 1)} ${unit} to ${fmt(b.v, 1)} ${unit}`}><polyline points={points.map(p => `${x(p.date)},${y(p.v)}`).join(' ')} fill="none" stroke="var(--kcal)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />{points.map(p => <circle key={p.date} cx={x(p.date)} cy={y(p.v)} r="4" fill="var(--ground)" stroke="var(--kcal)" strokeWidth="2.5" />)}</svg><figcaption className="flex justify-between text-sm text-soft"><span>{dayLabel(a.date)}, <b className="text-ink">{fmt(a.v, 1)} {unit}</b></span><span>{dayLabel(b.date)}, <b className="text-ink">{fmt(b.v, 1)} {unit}</b></span></figcaption></figure>
}
function Measure({ p, rows, now, unit, onClose }: { p: Profile; rows: Doc<'body'>[]; now: Girths; unit: Unit; onClose: () => void }) {
  const [date, setDate] = useState(isoDate()), [u, setU] = useState(unit), same = rows.find(r => r.id === date), start = Object.fromEntries(ORDER.map(k => [k, same?.girths[k] ? show(same.girths[k]!, unit).replace(',', '.') : ''])) as Record<Spot, string>, [v, set] = useState(start)
  const key: Spot[] = p.sex === 'female' ? ['waist', 'neck', 'hips'] : ['waist', 'neck'], cm = (k: Spot) => { const n = Number(v[k]); return n > 0 ? round1(u === 'cm' ? n : n * INCH) : undefined }, bad = ORDER.filter(k => { const n = cm(k); return n != null && (n < 10 || n > 250) }), girths: Girths = Object.fromEntries(ORDER.flatMap(k => (cm(k) ? [[k, cm(k)]] : []))), est = bodyFat(p.sex, p.heightCm, girths)
  const field = (k: Spot) => <Field key={k} label={NAMES[k][0]} hint={NAMES[k][1]} suffix={u} type="number" inputMode="decimal" step="0.1" min={0} value={v[k]} placeholder={now[k] ? show(now[k]!, u) : ''} onChange={e => set({ ...v, [k]: e.target.value })} />
  async function save() { const old = await one('body', date); await put('body', date, { date, girths, ...(old?.photo && { photo: old.photo }) }); if (u !== unit) await put('profile', 'me', { ...p, tape: u }); onClose(); toast('Measurements saved') }
  return (
    <Sheet title="Measure" onClose={onClose} footer={<Button kind="main" className="w-full" disabled={!Object.keys(girths).length || !!bad.length} onClick={() => void save()}>{est ? `Save, about ${fmt(est.pct)}% body fat` : 'Save'}</Button>}>
      <p className="mb-4 text-[15px] text-soft">Snug but not tight, on bare skin or thin clothing. Same time of day each time.</p>
      <div className="mb-5 grid grid-cols-2 gap-3"><Segments<Unit> label="Units" value={u} options={[['cm', 'cm'], ['in', 'inches']]} onChange={n => { if (n === u) return; set(Object.fromEntries(ORDER.map(k => [k, v[k] && String(round1(n === 'in' ? Number(v[k]) / INCH : Number(v[k]) * INCH))])) as Record<Spot, string>); setU(n) }} /><input type="date" className="field" aria-label="Date measured" max={isoDate()} value={date} onChange={e => setDate(e.target.value || isoDate())} /></div>
      <div className="grid gap-4">{key.map(field)}</div><h3 className="mt-7 mb-3 text-lg">Optional, for the figure</h3><div className="grid gap-4">{ORDER.filter(k => !key.includes(k)).map(field)}</div>
      {bad.length > 0 && <div className="mt-4"><Notice tone="bad">Check {bad.map(k => NAMES[k][0].toLowerCase()).join(' and ')}. That number doesn't look right in {u === 'cm' ? 'centimetres' : 'inches'}.</Notice></div>}
    </Sheet>
  )
}
const WHY: Record<string, string> = { no_person: "I can't see a person in this photo.", several_people: 'There is more than one person in this photo. Use one with only you.', unclear: 'Your shape is hard to see here. Try better light, with your whole torso in view.', clothing: 'Loose clothes hide too much. Try something fitted.', maybe_minor: 'This estimate is only for adults.', not_appropriate: "I can't use this photo. Wear sports clothes or swimwear." }
function FromPhoto({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; got?: { low: number; high: number } }>({}), ai = useAi()
  async function go(from: PhotoSource) {
    try {
      const b = DEMO ? new Blob() : await platform.pickPhoto(from); if (!b) return
      setState({ busy: true }); const { result } = await ai!.body(DEMO ? '' : await forAI(b).catch(() => { throw new ApiError('bad_image') }))
      setState('low' in result ? { got: result } : { error: WHY[result.reason] ?? WHY.unclear })
    } catch (e) { setState({ error: explain(e) }) }
  }
  async function save() { const date = isoDate(), old: BodyRow = (await one('body', date)) ?? { date, girths: {} }; await put('body', date, { ...old, photo: state.got }); onClose(); toast('Saved with your measurements') }
  return (
    <Sheet title="Estimate from a photo" onClose={onClose} footer={state.got ? <div className="flex gap-3"><Button onClick={() => setState({})}>Try another</Button><Button kind="main" className="flex-1" onClick={() => void save()}>Save this range</Button></div> : ai ? <div className="flex gap-3">{!DEMO && <Button disabled={state.busy} onClick={() => void go('library')}><Images size={19} />Choose</Button>}<Button kind="main" className="flex-1" disabled={state.busy} onClick={() => void go('camera')}>{state.busy ? 'Looking' : DEMO ? 'Show an example result' : 'Take a photo'}</Button></div> : undefined}>
      {state.got ? <><p className="font-display tight text-5xl font-bold">{fmt(state.got.low)} to {fmt(state.got.high)}%</p><p className="mt-3 text-soft">A photo can only give a rough range. Light, angle and clothes all shift it. For tracking change, use the tape.</p></> : <>
        <p>A photo gives a rough body fat range. A tape measure does better, so use this when you don't have one.</p>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] text-soft"><li>Only you in the photo, facing the camera, head to knees</li><li>Fitted sports clothes and even light</li><li>Adults only</li></ul>
        <div className="mt-5"><Notice>The photo goes to our AI provider once to get the range. Cut Log doesn't save it anywhere, not even on this phone. Crop out your face if you like.</Notice></div>
        {!ai && <div className="mt-3"><ConnectAi>Photo estimates need an AI key.</ConnectAi></div>}</>}
      {state.error && <div className="mt-4"><Notice tone="bad">{state.error}</Notice></div>}
    </Sheet>
  )
}
