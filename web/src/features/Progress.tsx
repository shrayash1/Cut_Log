import { type FormEvent, useState } from 'react'
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { emptyProfile, goalProgress } from '../core/goals'
import { addDays, isoDate, parseDate } from '../core/dates'
import { weekReport, weightTrend } from '../core/report'
import { put } from '../data/db'
import { useEntries, useProfile, useWeights } from '../data/hooks'
import Body from './Body'
import { Calendar } from './Calendar'
import { Training } from './Day'
import Habits from './Habits'
import { History } from './History'
import { MEAL_NAME } from '../ui/Plate'
import { Button, cx, fmt, Notice, Segments, Title, toast } from '../ui/kit'

import { inUnit, toKg, weightUnit } from '../core/units'
const tick = { fill: 'var(--soft)', fontSize: 13 }, short = (d: string) => parseDate(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const tip = { contentStyle: { background: 'var(--go)', color: 'var(--on-go)', border: 0, borderRadius: 14, padding: '8px 12px' }, itemStyle: { color: 'var(--on-go)' }, labelStyle: { color: 'var(--on-go)', fontWeight: 600 } }
type Range = '30' | '90' | 'all'

export default function Progress({ onOpen }: { onOpen: (date: string) => void }) {
  const today = isoDate(), p = useProfile() ?? emptyProfile(), weights = useWeights(), entries = useEntries(addDays(today, -13), today)
  const [view, setView] = useState<'overview' | 'body' | 'habits'>('overview'), [range, setRange] = useState<Range>('90'), [w, setW] = useState(''), [on, setOn] = useState(today)
  if (!weights || !entries) return <Title>Progress</Title>
  const imp = p.tape === 'in', unit = weightUnit(imp), kg = (n: number) => `${fmt(inUnit(n, imp), 1)} ${unit}`, signed = (n: number) => (Math.abs(n) < 0.05 ? 'no change' : `${n > 0 ? 'up' : 'down'} ${kg(Math.abs(n))}`)
  const trend = weightTrend(weights).filter(x => range === 'all' || x.date > addDays(today, -Number(range))), last = weights.at(-1), start = p.startKg ?? weights[0]?.kg
  const part = goalProgress(start, p.goalKg, last?.kg), r = weekReport(entries, weights, p.targets, today), t = p.targets
  // the chart is drawn in the unit on show
  const goal = p.goalKg ? inUnit(p.goalKg, imp) : undefined, points = trend.map(x => ({ ...x, kg: inUnit(x.kg, imp), trend: inUnit(x.trend, imp) }))
  const values = points.flatMap(x => [x.kg, x.trend]).concat(goal && range === 'all' ? [goal] : []), lo = Math.floor(Math.min(...values) - 0.5), hi = Math.ceil(Math.max(...values) + 0.5)
  async function save(e: FormEvent) {
    e.preventDefault(); const n = toKg(Number(w), imp); if (!(n >= 25 && n <= 400)) return
    await put('weight', on, { date: on, kg: n }); setW(''); toast(`${kg(n)} saved`)
  }
  const diff = r.avgKcal == null ? 0 : Math.round(r.avgKcal - t.kcal)
  const change = r.avgKcal == null || !r.prevKcal ? null : Math.round((r.avgKcal / r.prevKcal - 1) * 100)
  const finding = r.avgKcal == null ? 'Log a few days to see your week here.' : Math.abs(diff) <= t.kcal * 0.05 ? 'You averaged right on your calorie target.' : `You averaged ${fmt(Math.abs(diff))} kcal ${diff < 0 ? 'under' : 'over'} your target.`
  return (
    <div>
      <Title>Progress</Title>
      <div className="mt-3 max-w-sm"><Segments label="Show" value={view} options={[['overview', 'Overview'], ['body', 'Body'], ['habits', 'Habits']]} onChange={setView} /></div>
      {view === 'body' ? <div className="mt-5"><Body /></div> : view === 'habits' ? <div className="mt-5"><Habits /></div> : <>
      <div className="mt-4 max-w-xl"><Training /></div>
      <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-14 lg:items-start">
        <section aria-labelledby="wt" >
          <h2 id="wt" className="sr-only">Weight</h2>
          {last ? <>
            {start != null && <p className="font-display tight text-[clamp(3.4rem,17vw,5.2rem)] leading-[.88] font-bold tracking-tight">{Math.abs(last.kg - start) < 0.05 ? 'Holding steady' : <>{last.kg < start ? 'Down' : 'Up'}<br />{kg(Math.abs(last.kg - start))}</>}</p>}
            <p className="mt-3 text-lg">{kg(last.kg)} on {short(last.date)}{start != null && <span className="text-soft">, from {kg(start)}</span>}</p>
            {part != null && <div className="mt-5"><div role="img" aria-label={`${Math.round(part * 100)} percent of the way to your goal`} className="h-3.5 overflow-hidden rounded-full bg-plate"><div className="h-full rounded-full bg-accent transition-[width] duration-1000" style={{ width: `${Math.max(3, part * 100)}%` }} /></div>
              <div className="mt-2 flex justify-between text-sm"><span className="text-soft">Start {kg(start!)}</span><span className="font-semibold">{part >= 1 ? 'Goal reached' : `${kg(Math.abs(last.kg - p.goalKg!))} to go`}</span><span className="text-soft">Goal {kg(p.goalKg!)}</span></div></div>}
          </> : <div className="mt-3"><Notice>Add today's weight to start your chart. Mornings, before eating, are the most consistent.</Notice></div>}
          <form onSubmit={save} className="mt-5 flex gap-2">
            <input className="field min-w-0 flex-1" type="number" inputMode="decimal" step="0.01" min={imp ? 55 : 25} max={imp ? 880 : 400} placeholder={`Weight in ${unit}`} aria-label={imp ? 'Weight in pounds' : 'Weight in kilograms'} value={w} onChange={e => setW(e.target.value)} />
            <input className="field min-w-0 flex-1" type="date" aria-label="Date weighed" max={today} value={on} onChange={e => setOn(e.target.value || today)} /><Button kind="main" type="submit" disabled={!w}>Save</Button>
          </form>
          {trend.length > 1 && <>
            <div className="mt-6"><Segments label="Time shown" value={range} onChange={setRange} options={[['30', '30 days'], ['90', '90 days'], ['all', 'All']]} /></div>
            <div className="mt-4 h-60" role="img" aria-label={`Weight chart from ${kg(trend[0]!.kg)} to ${kg(trend.at(-1)!.kg)}`}>
              <ResponsiveContainer><ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
                <defs><linearGradient id="under" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--kcal)" stopOpacity={.34} /><stop offset="1" stopColor="var(--kcal)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey="date" tickFormatter={short} tick={tick} tickLine={false} axisLine={false} minTickGap={44} /><YAxis domain={[lo, hi]} allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={50} />
                <Tooltip {...tip} labelFormatter={d => short(String(d))} formatter={(v, n) => [`${fmt(Number(v), 1)} ${unit}`, n === 'kg' ? 'Weighed' : 'Trend']} cursor={{ stroke: 'var(--line)' }} />
                {goal && goal >= lo && goal <= hi && <ReferenceLine y={goal} stroke="var(--ink)" strokeDasharray="5 5" label={{ value: 'Goal', fill: 'var(--ink)', fontSize: 13, position: 'insideBottomRight' }} />}
                <Area dataKey="trend" type="monotone" stroke="none" fill="url(#under)" baseValue={lo} tooltipType="none" activeDot={false} isAnimationActive={false} />
                <Line dataKey="kg" stroke="var(--accent)" strokeWidth={0} dot={{ r: 3.5, fill: 'var(--accent)', strokeWidth: 0, opacity: .55 }} isAnimationActive={false} /><Line dataKey="trend" type="monotone" stroke="var(--kcal)" strokeWidth={3.5} dot={false} strokeLinecap="round" isAnimationActive={false} />
              </ComposedChart></ResponsiveContainer>
            </div><p className="mt-1 text-sm text-soft">Dots are weigh-ins. The line smooths them out, so a salty dinner doesn't look like fat.</p></>}
        </section>
        <section aria-labelledby="wk" className="border-t border-line pt-6 lg:border-0 lg:pt-0">
          <h2 id="wk" className="font-sans text-base font-medium text-soft">Last 7 days</h2><p className="mt-1 max-w-sm font-display tight text-3xl leading-tight font-bold text-balance">{finding}</p>
          {change != null && <p className="mt-3 inline-block rounded-full bg-kcal/18 px-3 py-1 text-sm font-semibold text-good">{change === 0 ? 'Same as the week before' : `${Math.abs(change)}% ${change < 0 ? 'less' : 'more'} than the week before`}</p>}
          <div className="mt-5 h-52" role="img" aria-label={r.days.map(d => `${short(d.date)} ${d.logged ? fmt(d.kcal) : 'nothing logged'}`).join(', ')}>
            <ResponsiveContainer><BarChart data={r.days} margin={{ top: 18, right: 0, bottom: 0, left: 0 }}>
              <XAxis dataKey="date" tickFormatter={d => parseDate(d).toLocaleDateString(undefined, { weekday: 'short' })} tick={tick} tickLine={false} axisLine={false} interval={0} /><YAxis hide domain={[0, (m: number) => Math.max(m, t.kcal) * 1.1]} />
              <Tooltip {...tip} cursor={{ fill: 'var(--plate)' }} labelFormatter={d => short(String(d))} formatter={v => [`${fmt(Number(v))} kcal`, 'Eaten']} />
              <Bar dataKey="kcal" radius={[9, 9, 9, 9]} maxBarSize={34}>{r.days.map(d => <Cell key={d.date} fill={d.kcal > t.kcal * 1.05 ? 'var(--bad)' : 'var(--kcal)'} />)}</Bar>
              <ReferenceLine y={t.kcal} stroke="var(--ink)" strokeDasharray="5 5" />
            </BarChart></ResponsiveContainer>
          </div>
          <p className="mt-1 text-sm text-soft">The dashed line is your {fmt(t.kcal)} kcal target.</p>
          {r.meals.length > 1 && <><h3 className="mt-7 text-lg">Calories by meal</h3>
            <ul className="mt-2">{r.meals.map(m => (
              <li key={m.meal} className="grid grid-cols-[5.2rem_1fr_3.4rem] items-center gap-3 py-2"><span>{MEAL_NAME[m.meal]}</span><span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-plate"><i className="block h-full rounded-full" style={{ width: `${m.part * 100}%`, background: `var(--${m.meal})` }} /></span><span className="num text-right text-lg" aria-label={`${fmt(m.kcal)} kilocalories, ${Math.round(m.part * 100)} percent`}>{fmt(m.kcal)}</span></li>))}</ul>
            <p className="mt-1 text-sm text-soft">On an average day you logged.</p></>}
          <dl className="mt-4 divide-y divide-line">
            {([['Average calories', r.avgKcal == null ? 'None yet' : `${fmt(r.avgKcal)} kcal`, ''], ['Average protein', r.avgProtein == null ? 'None yet' : `${fmt(r.avgProtein)} g`, `target ${t.protein} g`],
              ['Protein target met', `${r.proteinDays} of ${r.loggedDays} days`, ''], ['Weight this week', r.weightChange == null ? 'Needs two weigh-ins' : signed(r.weightChange), '']] as const).map(([k, v, sub]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-3"><dt>{k}{sub && <span className="block text-sm text-soft">{sub}</span>}</dt><dd className={cx('text-right text-lg', /\d/.test(v) ? 'num' : 'text-soft')}>{v}</dd></div>))}
          </dl>
          {r.loggedDays > 0 && <p className="mt-2 text-sm text-soft">Averages use the {r.loggedDays === 1 ? 'one day' : `${r.loggedDays} days`} you logged. Today joins in once it's over, and empty days are skipped, not counted as zero.</p>}
        </section>
      </div>
      <Calendar onOpen={onOpen} />
      <History onOpen={onOpen} /></>}
    </div>
  )
}
