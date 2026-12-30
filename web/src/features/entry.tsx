import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { MEALS, type Entry, type Food, type Item, type Meal, type Nutrients } from '../core/types'
import { isoDate, dayLabel } from '../core/dates'
import { sumEntries } from '../core/nutrition'
import { minutes } from '../core/habits'
import { type Doc, put, remove, uid } from '../data/db'
import { useProfile, useRecent, useSavedMeals } from '../data/hooks'
import type { Idea } from '../core/ideas'
import { IdeaList, IdeaSheet } from './Ideas'
import { Button, cx, fmt, Grams, IconButton, Notice, Segments, Sheet, toast } from '../ui/kit'
import { MEAL_NAME, MiniPlate } from '../ui/Plate'
import { AllergenWarning, FoodSearch, kcalOf, ManualForm, NutritionTable, PortionEditor, sourceName, startGrams } from './food'

const MEAL_OPTIONS = MEALS.map(m => [m, m === 'snack' ? 'Snack' : MEAL_NAME[m]] as const)
export const MealPicker = ({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) => <Segments label="Meal" value={value} options={MEAL_OPTIONS} onChange={onChange} />

type NewEntry = Omit<Entry, 'loggedAt' | 'at'>
/** Logs one or more foods as one action, with one Undo. */
export async function logAll(list: NewEntry[]) {
  const ids: string[] = [], now = new Date()
  for (const e of list) { const id = uid(); ids.push(id); await put('entry', id, { ...e, loggedAt: now.getTime() + ids.length, at: minutes(now) }) }
  const e = list[0]!, when = e.date === isoDate() ? "today's " : '', day = when ? '' : `, ${dayLabel(e.date).toLowerCase()}`
  toast(`${list.length > 1 ? `${list.length} foods` : e.name} added to ${when}${MEAL_NAME[e.meal].toLowerCase()}${day}`, () => { ids.forEach(id => void remove('entry', id)) })
}
export const log = (e: NewEntry) => logAll([e])
type Tab = 'search' | 'ideas' | 'saved' | 'manual'
/** With `pin`, what is chosen becomes a quick add instead of being logged. */
export function AddSheet({ date, meal: first, pin, onClose }: { date: string; meal: Meal; pin?: boolean; onClose: () => void }) {
  const [meal, setMeal] = useState(first), [tab, setTab] = useState<Tab>('search'), [food, setFood] = useState<Food | null>(null), [grams, setGrams] = useState(100), [idea, setIdea] = useState<Idea | null>(null)
  const saved = useSavedMeals(), recent = useRecent(), avoid = useProfileAvoid()
  const add = async (name: string, items: Item[], origin: Entry['origin'], photo?: string) => {
    if (pin) { await put('meal', uid(), { name, items, photo, quick: true }); toast(`${name} is now a quick add`) } else await log({ date, meal, name, items, origin, photo })
    onClose()
  }
  const action = pin ? 'Save as quick add' : `Add to ${MEAL_NAME[meal].toLowerCase()}`
  const again = (x: { id: string; name: string; items: Item[]; photo?: string }, origin: Entry['origin'], forget?: () => void) => (
    <li key={x.id} className="flex items-center"><button type="button" onClick={() => void add(x.name, x.items, origin, x.photo)} className="flex min-w-0 flex-1 items-center gap-3 rounded-ctl px-2 py-2.5 text-left hover:bg-tone">
      <MiniPlate n={sumEntries([x as unknown as Entry])} photo={x.photo} size={44} /><span className="line-clamp-2 min-w-0 flex-1 font-medium">{x.name}</span><span className="num">{fmt(sumEntries([x as unknown as Entry]).kcal)}</span></button>{forget && <IconButton label={`Delete ${x.name} from saved meals`} onClick={forget}><Trash2 size={18} /></IconButton>}</li>
  )
  if (idea) return <IdeaSheet key="idea" idea={idea} action={action} onBack={() => setIdea(null)} onAdd={(name, items) => void add(name, items, 'saved')} />
  if (food) return (
    <Sheet title={food.name} onClose={onClose} footer={
      <div className="flex gap-3"><Button onClick={() => setFood(null)}>Back</Button><Button kind="main" className="flex-1" onClick={() => void add(food.name, [{ id: uid(), name: food.name, grams, food }], 'search')}>{action}</Button></div>}>
      <PortionEditor food={food} grams={grams} onChange={setGrams} />
      {!pin && <div className="mt-6"><MealPicker value={meal} onChange={setMeal} /></div>}
      <div className="mt-4"><AllergenWarning items={[{ id: '', name: food.name, food }]} avoid={avoid} /></div>
      <h3 className="mt-6 mb-1 text-lg">Nutrition for {fmt(grams)} g</h3>
      <NutritionTable items={[{ id: '', name: '', grams, food }]} />
      <p className="mt-3 text-sm text-soft">Source: {sourceName({ id: '', name: '', food })}{food.source !== 'custom' && `, record ${food.id}`}</p>
    </Sheet>
  )
  return (
    <Sheet title={pin ? 'New quick add' : `Add food, ${dayLabel(date).toLowerCase()}`} onClose={onClose}>
      {!pin && <MealPicker value={meal} onChange={setMeal} />}
      <div className="my-4 flex gap-5 border-b border-line" role="tablist">
        {([['search', 'Search'], ['ideas', 'Ideas'], ['saved', 'Saved'], ['manual', 'Type it in']] as const).map(([t, l]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('-mb-px min-h-11 border-b-[3px] font-medium', tab === t ? 'border-accent' : 'border-transparent text-soft')}>{l}</button>
        ))}
      </div>
      {tab === 'search' && <>
        <FoodSearch onPick={f => { setFood(f); setGrams(startGrams(f)) }} />
        {!!recent?.length && <><h3 className="mt-6 mb-1 text-lg">Eaten recently</h3><ul className="-mx-2">{recent.map(r => again(r, 'saved'))}</ul></>}
      </>}
      {tab === 'ideas' && <IdeaList date={date} meal={meal} onPick={setIdea} />}
      {tab === 'saved' && (saved?.length ? <ul className="-mx-2">{saved.map(r => again(r, 'saved', () => void remove('meal', r.id)))}</ul> : <Notice>Open any meal in your diary and choose “Quick add” to keep it here.</Notice>)}
      {tab === 'manual' && <ManualForm submit={action} onAdd={(name, manual: Nutrients) => void add(name, [{ id: uid(), name, manual }], 'manual')} />}
    </Sheet>
  )
}
function useProfileAvoid() { return useProfile()?.allergens ?? [] }

export function EntrySheet({ entry, onClose }: { entry: Doc<'entry'>; onClose: () => void }) {
  const { id, ...start } = entry
  const [e, setE] = useState<Entry>(start), [swap, setSwap] = useState<string | null>(null)
  const avoid = useProfileAvoid(), t = sumEntries([e]), dirty = JSON.stringify(e) !== JSON.stringify(start)
  const item = (iid: string, p: Partial<Item>) => setE({ ...e, items: e.items.map(i => (i.id === iid ? { ...i, ...p } : i)) })
  async function del() { await remove('entry', id); onClose(); toast(`${start.name} deleted`, () => { void put('entry', id, start) }) }
  if (swap) return (
    <Sheet title="Choose the food" onClose={() => setSwap(null)}>
      <FoodSearch initial={e.items.find(i => i.id === swap)?.name} onPick={f => { const i = e.items.find(x => x.id === swap)!; item(swap, { food: f, manual: undefined, grams: i.grams ?? startGrams(f), name: f.name }); setSwap(null) }} />
    </Sheet>
  )
  return (
    <Sheet title={e.name} onClose={onClose} footer={dirty
      ? <Button kind="main" className="w-full" disabled={!e.items.length || !e.name.trim()} onClick={async () => { await put('entry', id, e); onClose(); toast('Changes saved') }}>Save changes</Button>
      : <div className="flex gap-3"><Button kind="danger" aria-label="Delete" title="Delete" className="px-4" onClick={() => void del()}><Trash2 size={20} /></Button><Button className="flex-1 px-3" onClick={() => { void log({ date: isoDate(), meal: e.meal, name: e.name, items: e.items, photo: e.photo, origin: 'saved' }); onClose() }}>Log again</Button><Button className="flex-1 px-3" onClick={async () => { await put('meal', uid(), { name: e.name, items: e.items, photo: e.photo, quick: true }); toast(`${e.name} is now a quick add`); onClose() }}>Quick add</Button></div>}>
      <div className="flex items-center gap-4">
        {e.photo ? <img src={e.photo} alt="" className="size-20 rounded-full object-cover" /> : <MiniPlate n={t} size={80} />}
        <div className="min-w-0"><p className="num text-4xl leading-none">{fmt(t.kcal)}<span className="ml-1.5 font-sans text-base font-medium text-soft">kcal</span></p><p className="mt-1.5 text-soft">{dayLabel(e.date)}{e.date === isoDate() && start.origin !== 'import' && `, ${new Date(e.loggedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}</p></div>
      </div>
      <div className="mt-5"><MealPicker value={e.meal} onChange={meal => setE({ ...e, meal })} /></div>
      <div className="mt-4 empty:hidden"><AllergenWarning items={e.items} avoid={avoid} /></div>
      <ul className="mt-4 divide-y divide-line">
        {e.items.map(i => (
          <li key={i.id} className="flex items-center gap-1.5 py-3">
            <div className="min-w-0 flex-1"><p className="leading-snug font-medium">{i.name}</p><p className="text-sm text-soft">{kcalOf(i) != null && `${fmt(kcalOf(i)!)} kcal, `}{sourceName(i)}</p></div>
            {i.food && i.grams != null ? <Grams value={i.grams} label={i.name} onChange={grams => item(i.id, { grams })} /> : <button type="button" className="min-h-11 font-semibold underline decoration-accent decoration-2 underline-offset-4" onClick={() => setSwap(i.id)}>Match to a food</button>}
            {e.items.length > 1 && <IconButton label={`Remove ${i.name}`} onClick={() => setE({ ...e, items: e.items.filter(x => x.id !== i.id) })}><Trash2 size={18} /></IconButton>}
          </li>
        ))}
      </ul>
      <h3 className="mt-5 mb-1 text-lg">Nutrition</h3><NutritionTable items={e.items} />
    </Sheet>
  )
}
