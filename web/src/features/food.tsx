/** Finding a food and setting its weight. Shared by Add, Edit and Scan. */
import { type FormEvent, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { Food, Item, Nutrients } from '../core/types'
import { ALLERGENS, MICROS } from '../core/types'
import { itemNutrients, scale, sumItems } from '../core/nutrition'
import { backend, explain, searchFoods } from '../services/backend'
import { Button, Chip, cx, Field, fmt, Grams, Notice } from '../ui/kit'
import { MiniPlate } from '../ui/Plate'
import { DEMO } from '../mode'

export { DEMO }
export function sourceName(i: Item) {
  if (!i.food) return i.manual ? 'Entered by hand' : 'No nutrition yet'
  if (i.food.id.startsWith('estimate-')) return "Claude's estimate"
  return i.food.source === 'usda' ? 'USDA' : i.food.source === 'off' ? 'Open Food Facts' : DEMO ? 'Example value' : 'Your food'
}
export function Macros({ n, className }: { n: Nutrients; className?: string }) {
  return (
    <span className={cx('flex flex-wrap gap-x-2.5 text-[13.5px] text-soft', className)}>
      {([['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']] as const).map(([k, l]) => (
        <span key={k} className="inline-flex items-center gap-1"><i className="size-2 rounded-full" style={{ background: `var(--${k})` }} aria-hidden />{l} {fmt(n[k])} g</span>
      ))}
    </span>
  )
}
export function FoodSearch({ onPick, initial = '' }: { onPick: (f: Food) => void; initial?: string }) {
  const [q, setQ] = useState(initial), [state, setState] = useState<{ foods?: Food[]; busy?: boolean; error?: string; q?: string }>({}), asked = useRef(0)
  async function go(e: FormEvent) {
    e.preventDefault()
    const text = q.trim(); if (text.length < 2) return
    const me = ++asked.current, still = () => asked.current === me
    setState({ busy: true })
    // foods on the device show at once, packaged products join them when they arrive
    try { const foods = await searchFoods(text, early => { if (still()) setState({ foods: early, q: text, busy: true }) }); if (still()) setState({ foods, q: text }) } catch (err) { if (still()) setState({ error: explain(err) }) }
  }
  /** for a dish no table lists, where the artifact's Claude can judge it */
  async function ask() {
    const me = ++asked.current
    setState({ busy: true })
    try {
      const { name, grams, ...n } = await backend!.estimate!(q.trim())
      if (asked.current === me) { setState({}); onPick({ source: 'custom', id: `estimate-${Date.now()}`, name, per100: scale(n, 100 / grams), servingG: grams }) }
    } catch (err) { if (asked.current === me) setState({ error: explain(err) }) }
  }
  return (
    <div>
      <form onSubmit={go} role="search" className="flex gap-2">
        <input className="field" type="search" enterKeyHint="search" aria-label="Food name or barcode number" placeholder="Food name or barcode number" value={q} onChange={e => setQ(e.target.value)} />
        <Button kind="main" type="submit" aria-label="Search" disabled={state.busy || q.trim().length < 2} className="px-4"><Search size={20} /></Button>
      </form>
      <div className="mt-3" aria-live="polite">
        {state.busy && <p className={cx('pulse-soft text-center text-soft', state.foods ? 'pb-3 text-sm' : 'py-6')}>{state.foods ? 'Looking for packaged products' : 'Searching food databases'}</p>}
        {state.error && <Notice tone="bad">{state.error}</Notice>}
        {state.foods?.length === 0 && <Notice>Nothing found for “{state.q}”. Try a simpler name, like “rice cooked”, or type the numbers in yourself.</Notice>}
        {state.foods && !state.busy && backend?.estimate && <Button className="mb-2 w-full" onClick={() => void ask()}>Ask Claude to estimate “{state.q}”</Button>}
        {!!state.foods?.length && (
          <ul className="-mx-2">
            {state.foods.map(f => (
              <li key={f.source + f.id}>
                <button type="button" onClick={() => onPick(f)} className="flex w-full items-center gap-3 rounded-ctl px-2 py-2.5 text-left hover:bg-tone">
                  <MiniPlate n={f.per100} size={40} />
                  <span className="min-w-0 flex-1"><span className="line-clamp-2 leading-snug font-medium">{f.name}</span><span className="block truncate text-sm text-soft">{[f.brand, sourceName({ id: '', name: '', food: f })].filter(Boolean).join(', ')}</span></span>
                  <span className="text-right"><span className="num block">{fmt(f.per100.kcal)}</span><span className="text-xs text-soft">per 100 g</span></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
export const startGrams = (f: Food) => Math.round(f.servingG ?? 100)
export function PortionEditor({ food, grams, onChange }: { food: Food; grams: number; onChange: (g: number) => void }) {
  const n = scale(food.per100, grams / 100), serving = food.servingG && Math.round(food.servingG)
  return (
    <div>
      <div className="flex items-center gap-4"><MiniPlate n={n} size={76} />
        <div><p className="num text-4xl leading-none">{fmt(n.kcal)}<span className="ml-1.5 font-sans text-base font-medium text-soft">kcal</span></p><Macros n={n} className="mt-2" /></div></div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Grams value={grams} onChange={onChange} label={food.name} />
        {serving && <Chip on={grams === serving} onClick={() => onChange(serving)}>{food.servingLabel ? `1 serving, ${food.servingLabel}` : `1 serving, ${serving} g`}</Chip>}
        {[50, 100, 200].filter(g => g !== serving).map(g => <Chip key={g} on={grams === g} onClick={() => onChange(g)}>{g} g</Chip>)}
      </div>
    </div>
  )
}
const NUM = { inputMode: 'decimal' as const, type: 'number', min: 0, step: 'any' }
export function ManualForm({ onAdd, submit }: { onAdd: (name: string, n: Nutrients) => void; submit: string }) {
  const [v, set] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '', fiber: '' })
  const f = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value }) })
  const n = (s: string) => Math.max(0, Number(s) || 0)
  return (
    <form className="grid grid-cols-2 gap-4" onSubmit={e => { e.preventDefault(); onAdd(v.name.trim(), { kcal: n(v.kcal), protein: n(v.protein), carbs: n(v.carbs), fat: n(v.fat), ...(v.fiber && { fiber: n(v.fiber) }) }) }}>
      <Field label="Food" className="col-span-2" placeholder="Dal bhat, one plate" required maxLength={80} {...f('name')} />
      <Field label="Calories" className="col-span-2" suffix="kcal" required {...NUM} max={5000} {...f('kcal')} />
      <Field label="Protein" suffix="g" {...NUM} {...f('protein')} /><Field label="Carbs" suffix="g" {...NUM} {...f('carbs')} />
      <Field label="Fat" suffix="g" {...NUM} {...f('fat')} /><Field label="Fiber, if known" suffix="g" {...NUM} {...f('fiber')} />
      <Button kind="main" type="submit" className="col-span-2" disabled={!v.name.trim() || v.kcal === ''}>{submit}</Button>
    </form>
  )
}
/** Everything known about a set of items, and a plain statement of what isn't. */
export function NutritionTable({ items }: { items: Item[] }) {
  const t = sumItems(items), least = (k: string) => (t.partial.has(k) ? 'at least ' : '')
  const rows: [string, string][] = [
    ['Calories', `${fmt(t.kcal)} kcal`], ['Protein', `${fmt(t.protein, 1)} g`], ['Carbs', `${fmt(t.carbs, 1)} g`], ['Fat', `${fmt(t.fat, 1)} g`],
    ...([['fiber', 'Fiber', 'g'], ['sugar', 'Sugar', 'g'], ['sodium', 'Sodium', 'mg']] as const).map(([k, l, u]): [string, string] => [l, t[k] == null ? 'Not listed' : `${least(k)}${fmt(t[k]!, u === 'g' ? 1 : 0)} ${u}`]),
    ...Object.entries(t.micros ?? {}).filter(([k]) => MICROS[k]).map(([k, v]): [string, string] => [MICROS[k]!.label, `${least(k)}${fmt(v, 1)} ${MICROS[k]!.unit}`]),
  ]
  return <dl className="divide-y divide-line">{rows.map(([k, v]) => <div key={k} className="flex justify-between py-2"><dt>{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}</dl>
}
export function AllergenWarning({ items, avoid }: { items: Item[]; avoid: string[] }) {
  if (!avoid.length || !items.length) return null
  const hit = new Set(items.flatMap(i => i.food?.allergens ?? []).filter(a => avoid.includes(a)))
  if (hit.size) return <Notice tone="bad">Contains {[...hit].map(a => ALLERGENS[a]!.toLowerCase()).join(', ')}, which you avoid.</Notice>
  if (items.some(i => !i.food?.allergens)) return <Notice>Allergens aren't listed for everything here. Check the label or ask whoever cooked it.</Notice>
  return null
}
export const kcalOf = (i: Item) => itemNutrients(i)?.kcal
