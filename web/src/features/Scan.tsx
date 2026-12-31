import { useEffect, useRef, useState } from 'react'
import { Images, Plus, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import type { Food, Meal } from '../core/types'
import { isoDate, mealForHour } from '../core/dates'
import { sumItems } from '../core/nutrition'
import { uid } from '../data/db'
import { useProfile } from '../data/hooks'
import { platform, PhotoError, type PhotoSource } from '../platform'
import { signIn, useAccount } from '../services/account'
import { ai, useAi } from '../services/ai'
import { type ApiError, auth, explain } from '../services/backend'
import { foodTable } from '../services/foodTable'
import { thumbnail } from '../services/photo'
import { type Draft, type DraftItem, scanPhoto, type Seen, toItems } from '../services/scan'
import { Button, cx, fmt, Grams, IconButton, Notice, Sheet, Title } from '../ui/kit'
import { MiniPlate } from '../ui/Plate'
import { setShutter } from '../ui/shutter'
import { ARTIFACT } from '../mode'
import { AllergenWarning, DEMO, FoodSearch, kcalOf, Macros, sourceName } from './food'
import { log, MealPicker } from './entry'
import { AiSheet, ConnectAi } from './AiSheet'

type Phase = { at: 'aim' } | { at: 'working'; found: Seen[] } | { at: 'review'; draft: Draft } | { at: 'failed'; text: string; limit?: boolean }
const Corners = () => <>{['top-0 left-0 border-t-4 border-l-4 rounded-tl-3xl', 'top-0 right-0 border-t-4 border-r-4 rounded-tr-3xl', 'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-3xl', 'bottom-0 right-0 border-b-4 border-r-4 rounded-br-3xl'].map(c => <i key={c} aria-hidden className={cx('absolute size-11 border-white', c)} />)}</>

/** The camera is already open on this screen, so one tap takes the photo. If it can't open, the shutter uses the phone's camera app. */
const CAMERA = 'cutlog.camera'
/** In the artifact the camera may only be asked for from a tap; once it has worked, it opens by itself. */
const remember = (yes?: boolean) => { try { if (yes === undefined) return localStorage.getItem(CAMERA) === '1'; if (yes) localStorage.setItem(CAMERA, '1'); else localStorage.removeItem(CAMERA) } catch { /* storage blocked */ } return false }
function useLiveCamera(active: boolean) {
  const video = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false), [want, setWant] = useState(() => !ARTIFACT || remember()), [blocked, setBlocked] = useState(false)
  const can = !DEMO && !!navigator.mediaDevices?.getUserMedia
  useEffect(() => {
    if (!can || !want || !active) return
    let stream: MediaStream | undefined, gone = false
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }).then(s => {
      if (gone) { s.getTracks().forEach(t => t.stop()); return }
      stream = s
      // ready only once there is a picture to take
      const v = video.current; if (v) { v.onloadeddata = () => { setOn(true); if (ARTIFACT) remember(true) }; v.srcObject = s; void v.play().catch(() => {}) }
    }).catch(() => { setWant(false); if (ARTIFACT) { remember(false); setBlocked(true) } })
    return () => { gone = true; stream?.getTracks().forEach(t => t.stop()); setOn(false) }
  }, [can, want, active])
  const grab = () => new Promise<Blob | null>(r => { const v = video.current!, c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0); c.toBlob(r, 'image/jpeg', 0.9) })
  return { video, on, can, blocked, start: () => setWant(true), grab }
}
export default function Scan({ date, done }: { date: string; done: () => void }) {
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null), [phase, setPhase] = useState<Phase>({ at: 'aim' }), run = useRef(0)
  const aiNow = useAi(), [connect, setConnect] = useState(false)
  // no permission prompt for a camera that has nothing to read its photos yet
  const cam = useLiveCamera(phase.at === 'aim' && !photo && !!aiNow)
  // the food table and the server are made ready while the person is still aiming
  useEffect(() => { ai()?.wake(false); void foodTable().catch(() => {}) }, [])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])
  function reset() { run.current++; setPhoto(null); setPhase({ at: 'aim' }) }
  async function look(blob: Blob, note = '', previous?: Draft) {
    const me = ++run.current
    setPhase({ at: 'working', found: [] })
    try {
      const draft = await scanPhoto(blob, note, previous, found => { if (run.current === me) setPhase({ at: 'working', found }) })
      if (run.current !== me) return
      setPhase(draft.items.length ? { at: 'review', draft } : { at: 'failed', text: "I can't see any food in this photo. Try one from above, with the whole plate in view." })
    } catch (e) { if (run.current === me) setPhase({ at: 'failed', text: explain(e), limit: (e as ApiError)?.code === 'daily_limit' }) }
  }
  function use(blob: Blob | null) { if (!blob) return; setPhoto({ blob, url: URL.createObjectURL(blob) }); void look(blob) }
  async function pick(from: PhotoSource) {
    ai()?.wake(true)
    try { use(await platform.pickPhoto(from)) } catch (e) { setPhase({ at: 'failed', text: e instanceof PhotoError && e.code === 'denied' ? 'Camera access is off. Turn it on in your phone settings under Apps, Cut Log, Permissions, or choose a photo instead.' : "The photo couldn't be opened. Try again." }) }
  }
  const shoot = () => !aiNow ? setConnect(true) : void (cam.on ? cam.grab().then(use) : DEMO ? import('../demo').then(m => m.samplePhoto()).then(use) : pick('camera'))
  // on phones the shutter is the centre button of the bar
  const mode = phase.at === 'working' ? 'busy' : photo ? 'again' : 'aim', since = useRef(0), press = useRef(shoot)
  press.current = () => { if (mode === 'aim') return shoot(); if (mode === 'again' || performance.now() - since.current > 600) reset() } // a double tap on the shutter must not cancel
  useEffect(() => { since.current = performance.now(); setShutter({ mode, press: () => press.current() }) }, [mode])
  useEffect(() => () => setShutter(null), [])
  const guest = useAccount().status === 'guest', working = phase.at === 'working'
  return (
    <div className="mx-auto max-w-xl">
      <Title>Scan your plate</Title>
      <div className="relative mt-4 aspect-[4/5] max-h-[62dvh] w-full overflow-hidden rounded-[34px] bg-plate text-white">
        {photo ? <img src={photo.url} alt="Your meal" className="size-full object-cover" /> : <video ref={cam.video} muted playsInline className={cx('size-full object-cover', !cam.on && 'hidden')} />}
        <div className="pointer-events-none absolute inset-7"><Corners />{working && <i aria-hidden className="sweep absolute inset-x-2 h-1 rounded-full bg-accent" />}</div>
        {!photo && !cam.on && (
          <div className="absolute inset-0 grid place-content-center gap-1 px-14 text-center"><p className="font-display tight text-2xl font-bold text-balance">Whole plate, from above</p><p className="text-white/80">A fork or spoon in the frame helps judge the size.</p>
            {cam.blocked && <p role="status" className="mt-3 text-sm text-white/80">No live view here (the Claude app doesn't allow it). Tap the orange button to use your camera.</p>}
            {cam.can && !cam.blocked && <button type="button" onClick={cam.start} className="mx-auto mt-4 min-h-11 rounded-full bg-white/15 px-5 font-semibold">Turn on camera</button>}</div>
        )}
        {working && <Found found={phase.found} />}
      </div>
      <div className="mt-5 min-h-24">
        {phase.at === 'failed' && <div className="mb-4"><Notice tone="bad">{phase.text}</Notice>{phase.limit && guest && <div className="mt-3 grid gap-2"><p className="text-[15px] text-soft">Signed-in accounts get more scans each day.</p>{auth!.providers.includes('google') && <Button kind="main" onClick={() => void signIn('google')}>Continue with Google</Button>}</div>}</div>}
        {photo ? <div className="flex justify-center gap-3">{phase.at === 'failed' && <Button kind="main" onClick={() => void look(photo.blob)}>Try again</Button>}<Button kind="quiet" className="hidden lg:inline-flex" onClick={reset}><RotateCcw size={18} />New photo</Button></div> : (
          <div className="flex items-center justify-center gap-6">
            {!DEMO && <Button onClick={() => void pick('library')}><Images size={19} />Choose from photos</Button>}
            <button type="button" aria-label="Take photo" onClick={shoot} className="hidden size-20 rounded-full bg-accent ring-4 ring-accent/40 ring-offset-4 ring-offset-ground transition-transform active:scale-90 lg:block" />
          </div>
        )}
        {DEMO && phase.at === 'aim' && <p className="mt-6 text-center text-[15px] text-soft">This preview scans a sample plate. Your own photos work once the AI server is set up.</p>}
        {!aiNow && phase.at === 'aim' && <div className="mt-5"><ConnectAi>To scan photos, add your own Gemini, ChatGPT or Claude key. Search and adding by hand work without one.</ConnectAi></div>}
      </div>
      {connect && <AiSheet onClose={() => setConnect(false)} />}
      {phase.at === 'review' && photo && <Review key={run.current} draft={phase.draft} photo={photo.blob} url={photo.url} date={date} onClose={reset} onRescan={(note, d) => void look(photo.blob, note, d)} onSaved={() => { reset(); done() }} />}
    </div>
  )
}
/** Foods appear one by one while the answer is still arriving, with their calories and a running total. */
function Found({ found }: { found: Seen[] }) {
  const total = found.reduce((n, f) => n + (f.kcal ?? 0), 0)
  return (
    <div aria-live="polite" className="absolute inset-x-6 bottom-9 flex flex-col items-center gap-1.5">
      {!found.length && <p className="text-lg font-semibold [text-shadow:0_1px_8px_#000]">Finding the foods</p>}
      <div className="flex flex-wrap justify-center gap-1.5">{found.map((f, i) => <span key={i} className="found rounded-full bg-black/70 px-3.5 py-1.5 font-semibold">{f.name}{f.kcal != null && <span className="num ml-2 text-accent">{fmt(f.kcal)}</span>}</span>)}</div>
      {total > 0 && <p className="rounded-full bg-black/80 px-5 py-2"><span className="num text-2xl">{fmt(total)}</span> kcal so far</p>}
    </div>
  )
}
function Review({ draft, photo, url, date, onClose, onRescan, onSaved }: { draft: Draft; photo: Blob; url: string; date: string; onClose: () => void; onRescan: (note: string, d: Draft) => void; onSaved: () => void }) {
  const [name, setName] = useState(draft.dish || 'Meal'), [items, setItems] = useState(draft.items), [meal, setMeal] = useState<Meal>(date === isoDate() ? mealForHour() : 'lunch')
  const [choose, setChoose] = useState<string | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const avoid = useProfile()?.allergens ?? [], used = toItems(items), t = sumItems(used)
  const patch = (id: string, p: Partial<DraftItem>) => setItems(xs => xs.map(i => (i.id === id ? { ...i, ...p } : i)))
  function picked(f: Food) {
    if (choose === 'new') setItems(xs => [...xs, { id: uid(), name: f.name, grams: Math.round(f.servingG ?? 100), food: f, include: true }])
    else patch(choose!, { food: f, include: true })
    setChoose(null)
  }
  async function save() { setBusy(true); await log({ date, meal, name: name.trim() || 'Meal', items: used, photo: await thumbnail(photo).catch(() => undefined), origin: 'scan' }); onSaved() }
  if (choose) return <Sheet key="choose" title={choose === 'new' ? 'Add a food' : 'Choose the food'} onClose={() => setChoose(null)}><FoodSearch initial={items.find(i => i.id === choose)?.name} onPick={picked} /></Sheet>
  return (
    <Sheet key="review" title="Check your plate" onClose={onClose} footer={<Button kind="accent" className="w-full text-lg" disabled={!used.length || busy} onClick={() => void save()}>Add {fmt(t.kcal)} kcal to {meal === 'snack' ? 'snacks' : meal}</Button>}>
      <div className="flex items-center gap-4"><img src={url} alt="" className="size-20 shrink-0 rounded-full object-cover ring-4 ring-ground" />
        <div className="min-w-0 flex-1"><input aria-label="Meal name" value={name} maxLength={80} onChange={e => setName(e.target.value)} className="w-full border-b-2 border-transparent bg-transparent font-display tight text-xl font-bold focus:border-ink focus:outline-none" /><Macros n={t} className="mt-1" /></div></div>
      <div className="mt-4"><MealPicker value={meal} onChange={setMeal} /></div>
      <div className="mt-3 empty:hidden"><AllergenWarning items={used} avoid={avoid} /></div>
      <ul className="mt-3 divide-y divide-line">
        {items.map(i => {
          const k = kcalOf(i), check = i.seen && (i.seen.uncertain || i.seen.confidence < 0.6)
          return (
            <li key={i.id} className={cx('py-3.5', !i.include && 'opacity-45')}>
              <div className="flex items-start gap-3">
                <MiniPlate n={i.food?.per100 ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 }} size={42} />
                <div className="min-w-0 flex-1"><p className="leading-snug font-semibold">{i.name}</p>
                  <button type="button" onClick={() => setChoose(i.id)} className="-my-1 py-1 text-left text-sm text-soft underline decoration-line decoration-2 underline-offset-4">{i.food ? `${i.food.name}, ${sourceName(i)}` : 'No match found. Choose the food'}</button></div>
                <span className="num text-lg">{k == null ? '?' : fmt(k)}</span>
              </div>
              <div className="mt-2 flex items-center gap-2 pl-[3.4rem]">
                <Grams value={i.grams!} label={i.name} onChange={grams => patch(i.id, { grams })} />
                {i.seen && i.seen.gramsMax > i.seen.gramsMin && <span className="min-w-0 flex-1 text-sm leading-tight text-soft">likely {i.seen.gramsMin} to {i.seen.gramsMax} g</span>}
                <IconButton label={i.include ? `Leave out ${i.name}` : `Put back ${i.name}`} className="ml-auto" onClick={() => patch(i.id, { include: !i.include })}>{i.include ? <Trash2 size={18} /> : <RotateCcw size={18} />}</IconButton>
              </div>
              {check && i.include && <p className="mt-1.5 flex items-center gap-1.5 pl-[3.4rem] text-sm font-medium"><TriangleAlert size={16} className="shrink-0 text-carbs" aria-hidden />{i.seen!.uncertain ? 'Guessed, not clearly visible. Is this right?' : 'Not sure about this one. Check it.'}</p>}
            </li>
          )
        })}
      </ul>
      <Button className="mt-2 w-full" onClick={() => setChoose('new')}><Plus size={18} />Add something missing</Button>
      <form className="mt-6" onSubmit={e => { e.preventDefault(); if (note.trim()) onRescan(note.trim(), { ...draft, dish: name, items }) }}>
        <label htmlFor="scan-note" className="mb-1.5 block font-medium">{draft.question || 'Anything the photo doesn’t show?'}</label>
        <div className="flex gap-2"><input id="scan-note" className="field" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="2 cups of rice, no butter" /><Button type="submit" disabled={!note.trim()}>Rescan</Button></div>
      </form>
      <p className="mt-5 text-sm text-soft">Weights are estimated from the photo. Nutrition comes from the food database shown under each item.{used.some(i => !i.food && !i.manual) && ' Items marked ? count as nothing until you choose a food.'}</p>
    </Sheet>
  )
}
