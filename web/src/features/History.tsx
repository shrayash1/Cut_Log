/** Every day of the last month in one table, like the first Cut Log's History tab. */
import { inUnit } from '../core/units'
import { Fragment } from 'react'
import { addDays, dayLabel, isoDate, parseDate } from '../core/dates'
import { history } from '../core/report'
import { useDays, useEntries, useTargets, useWeights, useProfile } from '../data/hooks'
import { cx, fmt } from '../ui/kit'

const SPAN = 30, short = (n: number) => (n >= 1000 ? `${fmt(n / 1000, 1)}k` : fmt(n)), or = (n: number | null, f: (n: number) => string = fmt) => (n == null ? '–' : f(n))
const month = (d: string) => parseDate(d).toLocaleDateString(undefined, { month: 'long' }), dayName = (d: string) => { const x = dayLabel(d); return x === 'Today' ? x : `${parseDate(d).toLocaleDateString(undefined, { weekday: 'short' })} ${parseDate(d).getDate()}` }
export function History({ onOpen }: { onOpen: (date: string) => void }) {
  const today = isoDate(), from = addDays(today, 1 - SPAN), entries = useEntries(from, today), days = useDays(from, today), weights = useWeights(), t = useTargets()
  const imp = useProfile()?.tape === 'in'
  if (!entries || !days || !weights) return null
  const h = history(entries, weights, days, t, today, SPAN), a = h.average
  const cells = (d: { kg: number | null; kcal: number | null; carbs: number | null; fat: number | null; fiber: number | null; steps: number | null; protein: number | null; training?: 'gym' | 'rest' | null }, hit = false) => <>
    <td>{or(d.kg, n => inUnit(n, imp).toFixed(1))}</td><td><span className={cx(hit && 'rounded-full bg-kcal/18 px-1.5 py-0.5 font-bold text-good')}>{or(d.protein)}</span></td><td>{or(d.kcal, n => String(Math.round(n)))}</td><td>{d.carbs == null ? '–' : `${fmt(d.carbs)}/${fmt(d.fat!)}`}</td><td>{or(d.fiber)}</td><td>{or(d.steps, short)}</td><td>{d.training && <i role="img" aria-label={d.training === 'gym' ? 'Gym' : 'Rest'} className={cx('inline-block size-2.5 rounded-full align-middle', d.training === 'gym' ? 'bg-kcal' : 'border-2 border-soft/60')} />}</td></>
  return (
    <section aria-labelledby="hist" className="mt-10 border-t border-line pt-6">
      <h2 id="hist" className="text-2xl">Last {SPAN} days</h2>
      <p className="mt-1 text-[15px] text-soft">{h.logged} {h.logged === 1 ? 'day' : 'days'} logged, {h.proteinDays} at your protein target, {h.gymDays} at the gym.</p>
      <table className="hist mt-4 w-full">
        <thead><tr><th scope="col">Day</th><th scope="col">Weight</th><th scope="col">Protein</th><th scope="col">kcal</th><th scope="col"><abbr title="Carbs and fat">C/F</abbr></th><th scope="col">Fiber</th><th scope="col">Steps</th><th scope="col">Gym</th></tr></thead>
        <tbody>
          {h.logged > 0 && <tr className="font-bold"><th scope="row">Average</th>{cells(a)}</tr>}
          {h.days.map((d, i) => (
            <Fragment key={d.date}>
              {i > 0 && month(d.date) !== month(h.days[i - 1]!.date) && <tr><th scope="colgroup" colSpan={8} className="pt-4 text-soft">{month(d.date)}</th></tr>}
              <tr className={cx('cursor-pointer hover:bg-plate', !d.logged && d.kg == null && d.steps == null && !d.training && 'text-soft')} onClick={() => onOpen(d.date)}>
                <th scope="row"><button type="button" aria-label={`Open ${dayLabel(d.date)}`} className="flex min-h-11 items-center gap-1.5 whitespace-nowrap">{dayName(d.date)}</button></th>{cells(d, d.proteinHit)}
              </tr>
            </Fragment>))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-soft">Green protein means you reached your target. A solid dot is a gym day, a ring is a rest day. Tap a day to open it. Averages leave out empty days and today.</p>
    </section>
  )
}
