import { useState } from 'react'
import { dayLabel } from '../core/dates'
import { emptyProfile } from '../core/goals'
import { MAX_STEPS, parseSteps } from '../core/steps'
import { patchDay, put } from '../data/db'
import { useDays, useProfile } from '../data/hooks'
import { TileBar, WaterTile } from './Water'
import { Button, Count, cx, Field, fmt, Sheet, toast } from '../ui/kit'

/** Water, training and steps in one line. Each opens its own sheet, so Today stays short. */
export function DayTiles({ date }: { date: string }) {
  const days = useDays(date, date), goal = useProfile()?.stepGoal, [open, setOpen] = useState(false); if (!days) return null
  const { training: now, steps } = days[0] ?? {}
  return (
    <div className="grid grid-cols-3 gap-2">
      <WaterTile date={date} />
      <div role="group" aria-label="Training" className="panel grid grid-cols-2 gap-1 p-1">{([['gym', 'Gym'], ['rest', 'Rest']] as const).map(([v, label]) => (
        // tapping the chosen one again clears it, as in the first Cut Log
        <button key={v} type="button" aria-pressed={now === v} onClick={() => void patchDay(date, { training: now === v ? undefined : v })} className={cx('min-h-14 rounded-[12px] text-[15px] font-semibold transition-colors', now !== v ? 'text-soft' : v === 'gym' ? 'bg-kcal text-ground' : 'bg-go text-on-go')}>{label}</button>))}</div>
      <button type="button" onClick={() => setOpen(true)} className="panel relative min-h-16 overflow-hidden px-3 py-2 text-left">
        <span className="block text-sm leading-tight text-soft">Steps</span><span className="num block text-xl leading-tight">{steps == null ? <span className="text-base text-accent-text">Add</span> : <Count to={steps} />}</span>
        {steps != null && goal && <TileBar part={steps / goal} color="var(--snack)" />}
      </button>
      {open && <StepsSheet date={date} steps={steps} goal={goal} onClose={() => setOpen(false)} />}
    </div>
  )
}
function StepsSheet({ date, steps, goal, onClose }: { date: string; steps?: number; goal?: number; onClose: () => void }) {
  const p = useProfile() ?? emptyProfile(), [n, setN] = useState(steps?.toString() ?? ''), [g, setG] = useState(goal?.toString() ?? ''), [paste, setPaste] = useState('')
  const count = Math.round(Number(n)), aim = Math.round(Number(g)), bad = (n !== '' && !(count >= 0 && count <= MAX_STEPS)) || (g !== '' && !(aim >= 500 && aim <= 100000)), found = parseSteps(paste)
  async function save() {
    if (n !== (steps?.toString() ?? '')) await patchDay(date, { steps: n === '' ? undefined : count })
    if (g !== (goal?.toString() ?? '')) await put('profile', 'me', { ...p, stepGoal: g === '' ? undefined : aim })
    for (const d of found) await patchDay(d.date, { steps: d.steps })
    onClose(); toast(found.length ? `Steps saved for ${found.length} ${found.length === 1 ? 'day' : 'days'}` : 'Steps saved')
  }
  return (
    <Sheet title={`Steps, ${dayLabel(date).toLowerCase()}`} onClose={onClose} footer={<Button kind="main" className="w-full" disabled={bad || (!!paste && !found.length)} onClick={() => void save()}>Save</Button>}>
      <div className="grid gap-4"><Field label="Steps" type="number" inputMode="numeric" min={0} max={MAX_STEPS} value={n} onChange={e => setN(e.target.value)} /><Field label="Daily goal, if you want one" type="number" inputMode="numeric" min={500} max={100000} value={g} onChange={e => setG(e.target.value)} />
        <Field label="Or paste from your iPhone shortcut" placeholder="steps:2026-12-08=6071" value={paste} onChange={e => setPaste(e.target.value)} hint={paste ? (found.length ? `${found.length} ${found.length === 1 ? 'day' : 'days'} found. The newest is ${fmt(found.at(-1)!.steps!)} steps.` : 'No steps found in that text.') : 'The Cut Log shortcut copies this after it runs.'} /></div>
    </Sheet>
  )
}
