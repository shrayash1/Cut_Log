/** Training and steps for one day. */
import { useState } from 'react'
import { Dumbbell, Footprints } from 'lucide-react'
import { dayLabel } from '../core/dates'
import { emptyProfile } from '../core/goals'
import { MAX_STEPS, parseSteps } from '../core/steps'
import { patchDay, put } from '../data/db'
import { useDays, useProfile } from '../data/hooks'
import { Button, Count, cx, Field, fmt, Sheet, toast } from '../ui/kit'

export function TrainingRow({ date }: { date: string }) {
  const days = useDays(date, date); if (!days) return null
  const now = days[0]?.training
  return (
    <div role="group" aria-label="Training" className="flex min-h-14 items-center gap-3 px-4 py-1.5">
      <Dumbbell size={21} className="shrink-0 text-kcal" aria-hidden /><span className="flex-1 font-medium">Training</span>
      <div className="flex rounded-ctl bg-tone p-1">{([['gym', 'Gym'], ['rest', 'Rest']] as const).map(([v, label]) => (
        // tapping the chosen one again clears it, as in the first Cut Log
        <button key={v} type="button" aria-pressed={now === v} onClick={() => void patchDay(date, { training: now === v ? undefined : v })} className={cx('min-h-10 min-w-[4.6rem] rounded-[8px] px-3 text-[15px] font-semibold transition-colors', now !== v ? 'text-soft' : v === 'gym' ? 'bg-kcal text-ground' : 'bg-go text-on-go')}>{label}</button>))}</div>
    </div>
  )
}
export function StepsRow({ date }: { date: string }) {
  const days = useDays(date, date), goal = useProfile()?.stepGoal, [open, setOpen] = useState(false); if (!days) return null
  const steps = days[0]?.steps
  return <>
    <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
      <Footprints size={21} className="shrink-0 text-snack" aria-hidden />
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-1.5"><span className="font-medium">Steps</span>{steps == null ? <span className="ml-auto text-[15px] text-soft">Add</span> : <><span className="num ml-auto text-lg"><Count to={steps} /></span>{goal && <span className="text-sm text-soft">of {fmt(goal)}</span>}</>}</span>
        {steps != null && goal && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-tone"><span className="block h-full rounded-full bg-snack transition-[width] duration-700" style={{ width: `${Math.min(1, steps / goal) * 100}%` }} /></span>}</span>
    </button>
    {open && <StepsSheet date={date} steps={steps} goal={goal} onClose={() => setOpen(false)} />}
  </>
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
