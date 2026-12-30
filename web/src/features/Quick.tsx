/** One-tap logging: the foods you pinned and the ones you eat often. */
import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { isoDate, mealForHour } from '../core/dates'
import { sumItems } from '../core/nutrition'
import { type QuickFood, quickFoods } from '../core/quick'
import type { Entry, Item } from '../core/types'
import { emptyProfile } from '../core/goals'
import { one, put } from '../data/db'
import { useProfile, useSavedMeals } from '../data/hooks'
import { cx, fmt } from '../ui/kit'
import { AddSheet, logAll } from './entry'

const SHOWN = 5
const Facts = ({ items, className }: { items: Item[]; className?: string }) => { const n = sumItems(items); return <span className={cx('shrink-0 text-[13px]', className)}>{fmt(n.protein)} g · {fmt(n.kcal)}</span> }

export function QuickPanel({ date, entries }: { date: string; entries: Entry[] }) {
  const saved = useSavedMeals(), profile = useProfile(), [edit, setEdit] = useState(false), [all, setAll] = useState(false), [adding, setAdding] = useState(false)
  if (!saved || profile === undefined) return null
  const list = quickFoods(entries, saved, profile?.quickHidden ?? [], isoDate()), usual = list.filter(q => q.usual), rest = edit ? list : list.filter(q => !q.usual), shown = edit || all ? rest : rest.slice(0, SHOWN)
  const add = (qs: QuickFood[]) => void logAll(qs.map(q => ({ date, meal: mealForHour(), name: q.name, items: q.items, photo: q.photo, origin: 'saved' as const })))
  const pinned = async (q: QuickFood, change: { quick?: boolean; usual?: boolean }) => { const m = q.pinned && (await one('meal', q.pinned)); if (m) await put('meal', q.pinned!, { ...m, ...change }) }
  const drop = async (q: QuickFood) => { if (q.pinned) await pinned(q, { quick: false, usual: false }); const p = (await one('profile', 'me')) ?? emptyProfile(); await put('profile', 'me', { ...p, quickHidden: [...new Set([...(p.quickHidden ?? []), q.key])] }) }
  const mark = async (q: QuickFood) => { if (q.pinned) await pinned(q, { usual: !q.usual }); else await put('meal', crypto.randomUUID(), { name: q.name, items: q.items, photo: q.photo, quick: true, usual: true }) }
  return (
    <section aria-labelledby="quick" className="panel p-4">
      <div className="flex min-h-10 items-center justify-between"><h2 id="quick" className="text-xl">Quick add</h2>{(edit || list.length > 0) && <button type="button" onClick={() => setEdit(!edit)} aria-pressed={edit} className="-mr-1 min-h-11 px-3 font-semibold text-accent-text">{edit ? 'Done' : 'Edit'}</button>}</div>
      {edit && <p className="mb-3 text-sm text-soft">Tap a food to make it part of your usual, which logs together in one tap. The cross takes it off this list.</p>}
      {!list.length && <p className="mb-1 text-[15px] text-soft">Foods you eat on three or more days show up here for one-tap logging.</p>}
      <div className="mt-1 flex flex-wrap gap-2">
        {!edit && usual.length > 0 && <button type="button" onClick={() => add(usual)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-full bg-accent px-4 text-left font-semibold text-on-accent transition-transform active:scale-[.97]"><span className="truncate">Usual: {usual.map(q => q.name).join(' + ')}</span><Facts items={usual.flatMap(q => q.items)} /></button>}
        {shown.map(q => edit ? (
          <span key={q.key} className={cx('inline-flex max-w-full items-center rounded-full bg-tone', q.usual && 'ring-2 ring-accent ring-inset')}>
            <button type="button" aria-pressed={!!q.usual} onClick={() => void mark(q)} className="min-h-11 truncate pl-4 text-[15px] font-medium">{q.name}</button><button type="button" aria-label={`Remove ${q.name} from quick add`} onClick={() => void drop(q)} className="grid size-11 shrink-0 place-items-center text-bad"><X size={17} strokeWidth={2.6} /></button>
          </span>
        ) : <button key={q.key} type="button" onClick={() => add([q])} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-tone px-3.5 text-[15px] font-medium transition-transform active:scale-[.96]"><span className="truncate">{q.name}</span><Facts items={q.items} className="text-soft" /></button>)}
        {!edit && rest.length > SHOWN && <button type="button" onClick={() => setAll(!all)} className="min-h-11 rounded-full border border-dashed border-soft/50 px-4 text-[15px] font-medium text-soft">{all ? 'Show less' : `+${rest.length - SHOWN} more`}</button>}
      </div>
      <button type="button" onClick={() => setAdding(true)} className="mt-1 -mb-1 inline-flex min-h-11 items-center gap-1.5 font-semibold text-accent-text"><Plus size={18} strokeWidth={2.6} aria-hidden />{edit ? 'New quick add' : 'Add something else'}</button>
      {adding && <AddSheet date={date} meal={mealForHour()} pin={edit} onClose={() => setAdding(false)} />}
    </section>
  )
}
