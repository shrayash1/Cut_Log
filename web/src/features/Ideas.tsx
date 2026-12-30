/** Home-cooked meals that fit what is left today, in the cooking styles of the house. */
import { useState } from 'react'
import { Minus, Plus, SlidersHorizontal } from 'lucide-react'
import { isoDate } from '../core/dates'
import { emptyProfile } from '../core/goals'
import { DIETS, type Entry, type Item, type Meal, type Style } from '../core/types'
import { forHousehold, type Idea, ideas, mealBudget, STYLES } from '../core/ideas'
import { sumEntries, sumItems } from '../core/nutrition'
import { put } from '../data/db'
import { useEntries, useProfile } from '../data/hooks'
import { Button, Chip, fmt, IconButton, Sheet } from '../ui/kit'
import { MiniPlate } from '../ui/Plate'
import { Macros } from './food'

const MEAL_WORD: Record<Meal, string> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'a snack' }
export function IdeaList({ date, meal, onPick }: { date: string; meal: Meal; onPick: (i: Idea) => void }) {
  const p = useProfile() ?? emptyProfile(), day = useEntries(date, date), [kitchen, setKitchen] = useState(false), [more, setMore] = useState(false)
  if (!day) return null
  const s = sumEntries(day as Entry[]), left = { kcal: p.targets.kcal - s.kcal, protein: p.targets.protein - s.protein }, want = mealBudget(meal, left, new Set(day.map(e => e.meal))), list = ideas(p, meal, want, more ? 40 : 6)
  const set = p.kitchen?.styles.length ? p.kitchen.styles.map(x => STYLES[x]).join(', ') : 'All styles'
  return (
    <div>
      <div className="flex items-center gap-3"><p className="min-w-0 flex-1 text-[15px] text-soft">Around {fmt(want.kcal)} kcal {date === isoDate() ? 'suits' : 'suited'} {MEAL_WORD[meal]}{left.kcal > 0 && ', leaving room for the rest of the day'}.</p>
        <button type="button" onClick={() => setKitchen(true)} className="inline-flex min-h-11 max-w-[45%] items-center gap-2 rounded-full bg-tone px-4 text-[15px] font-medium"><SlidersHorizontal size={17} className="shrink-0" aria-hidden /><span className="truncate">{set}</span></button></div>
      <ul className="-mx-2 mt-2">{list.map(i => <li key={i.dish.id}><button type="button" onClick={() => onPick(i)} className="flex w-full items-center gap-3 rounded-ctl px-2 py-2.5 text-left hover:bg-tone"><MiniPlate n={sumItems(i.items)} size={46} /><span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{i.dish.name}</span><span className="text-sm text-soft">{STYLES[i.dish.style]}, {fmt(i.protein)} g protein</span></span><span className="num text-lg">{fmt(i.kcal)}</span></button></li>)}</ul>
      {!list.length && <p className="py-4 text-soft">Nothing here fits your diet and allergens yet. Try more cooking styles.</p>}
      {!more && list.length === 6 && <Button className="mt-1 w-full" onClick={() => setMore(true)}>Show more ideas</Button>}
      <p className="mt-3 text-sm text-soft">Calories are estimates for typical home recipes. Your kitchen's oil and portions will differ.</p>
      {kitchen && <KitchenSheet onClose={() => setKitchen(false)} />}
    </div>
  )
}
export function IdeaSheet({ idea, action, onBack, onAdd }: { idea: Idea; action: string; onBack: () => void; onAdd: (name: string, items: Item[]) => void }) {
  const p = useProfile() ?? emptyProfile(), [chosen, setPeople] = useState<number>(), people = chosen ?? p.kitchen?.people ?? 1, n = sumItems(idea.items)
  return (
    <Sheet title={idea.dish.name} onClose={onBack} footer={<div className="flex gap-3"><Button onClick={onBack}>Back</Button><Button kind="main" className="flex-1" onClick={() => onAdd(idea.dish.name, idea.items)}>{action}</Button></div>}>
      <div className="flex items-center gap-4"><MiniPlate n={n} size={76} /><div><p className="num text-4xl leading-none">{fmt(n.kcal)}<span className="ml-1.5 text-base font-medium text-soft">kcal</span></p><Macros n={n} className="mt-2" /></div></div>
      <p className="mt-4">{idea.dish.note}</p>
      <h3 className="mt-6 text-lg">Your plate</h3><ul className="divide-y divide-line">{idea.items.map(i => <li key={i.id} className="flex justify-between gap-3 py-2.5"><span>{i.name}</span><span className="num">{fmt(i.grams!)} g</span></li>)}</ul>
      <div className="mt-6 flex items-center justify-between"><h3 className="text-lg">To cook for {people === 1 ? 'one' : people}</h3><div className="flex items-center rounded-full bg-tone"><IconButton label="Fewer people" disabled={people <= 1} onClick={() => setPeople(people - 1)}><Minus size={18} /></IconButton><span className="num w-6 text-center text-lg" aria-live="polite">{people}</span><IconButton label="More people" disabled={people >= 12} onClick={() => setPeople(people + 1)}><Plus size={18} /></IconButton></div></div>
      <ul className="divide-y divide-line">{forHousehold(idea.dish, people, idea.items).map(x => <li key={x.name} className="flex justify-between gap-3 py-2.5"><span>{x.name}</span><span className="num">{x.grams >= 1000 ? `${fmt(x.grams / 1000, 1)} kg` : `${fmt(x.grams)} g`}</span></li>)}</ul>
      <p className="mt-4 text-sm text-soft">Amounts and nutrition are estimates for a typical home recipe. You can change every portion after adding it.</p>
    </Sheet>
  )
}
export function KitchenSheet({ onClose }: { onClose: () => void }) {
  const p = useProfile() ?? emptyProfile(), k = p.kitchen ?? { styles: [], people: 1 }, save = (x: Partial<typeof k>) => void put('profile', 'me', { ...p, kitchen: { ...k, ...x } })
  return (
    <Sheet title="Your kitchen" onClose={onClose}>
      <h3 className="text-lg">Cooking styles</h3><p className="mb-3 text-[15px] text-soft">Meal ideas come from these. Choose none to see them all.</p>
      <div className="flex flex-wrap gap-2">{(Object.keys(STYLES) as Style[]).map(s => <Chip key={s} on={k.styles.includes(s)} onClick={() => save({ styles: k.styles.includes(s) ? k.styles.filter(x => x !== s) : [...k.styles, s] })}>{STYLES[s]}</Chip>)}</div>
      <h3 className="mt-7 text-lg">People you cook for</h3><p className="mb-3 text-[15px] text-soft">Sets the amounts to cook. Your own plate stays sized to your targets.</p>
      <div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 8].map(n => <Chip key={n} on={k.people === n} onClick={() => save({ people: n })} className="min-w-12">{n}</Chip>)}</div>
      <h3 className="mt-7 text-lg">Diet</h3><div className="mt-3 flex flex-wrap gap-2">{Object.entries(DIETS).map(([id, l]) => <Chip key={id} on={p.diets.includes(id)} onClick={() => void put('profile', 'me', { ...p, diets: p.diets.includes(id) ? p.diets.filter(x => x !== id) : [...p.diets, id] })}>{l}</Chip>)}</div>
    </Sheet>
  )
}
