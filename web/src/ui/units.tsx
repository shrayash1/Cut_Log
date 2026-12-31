import { useState } from 'react'
import { feetInches, fromFeetInches, inUnit, toKg, weightUnit } from '../core/units'
import { Field, Segments } from './kit'

export function UnitSwitch({ imperial, onChange }: { imperial: boolean; onChange: (tape: 'cm' | 'in') => void }) {
  return <Segments<'cm' | 'in'> label="Units" value={imperial ? 'in' : 'cm'} options={[['cm', 'Metric (kg, cm)'], ['in', 'Imperial (lb, ft, in)']]} onChange={onChange} />
}
/** Keeps what is being typed as it is, and hands back kg. */
export function WeightField({ label, kg, imperial, onKg }: { label: string; kg?: number; imperial: boolean; onKg: (kg?: number) => void }) {
  const show = () => (kg == null ? '' : String(Math.round(inUnit(kg, imperial) * 100) / 100)), [text, setText] = useState(show), [was, setWas] = useState(imperial)
  if (was !== imperial) { setWas(imperial); setText(show()) }
  return <Field label={label} suffix={weightUnit(imperial)} type="number" inputMode="decimal" step="any" min={imperial ? 55 : 25} max={imperial ? 880 : 400} value={text} onChange={e => { setText(e.target.value); onKg(e.target.value === '' ? undefined : toKg(Number(e.target.value), imperial)) }} />
}
export function HeightField({ cm, imperial, onCm }: { cm?: number; imperial: boolean; onCm: (cm?: number) => void }) {
  const start = () => (cm ? feetInches(cm) : { ft: '', inch: '' }), [v, set] = useState<{ ft: number | string; inch: number | string }>(start), [was, setWas] = useState(imperial)
  if (was !== imperial) { setWas(imperial); set(start()) }
  if (!imperial) return <Field label="Height" suffix="cm" type="number" inputMode="decimal" step="any" min={100} max={250} value={cm ?? ''} onChange={e => onCm(e.target.value === '' ? undefined : Number(e.target.value))} />
  const put = (next: typeof v) => { set(next); onCm(next.ft === '' ? undefined : fromFeetInches(Number(next.ft), Number(next.inch) || 0)) }
  const n = { type: 'number', inputMode: 'numeric' as const, step: 1 }
  return <div className="grid grid-cols-2 gap-2"><Field label="Height" suffix="ft" {...n} min={3} max={8} value={v.ft} onChange={e => put({ ...v, ft: e.target.value })} /><Field label="Inches" suffix="in" {...n} min={0} max={11} value={v.inch} onChange={e => put({ ...v, inch: e.target.value })} /></div>
}
