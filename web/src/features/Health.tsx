/** The first Cut Log's Apple Health buttons: copy the day for an iPhone shortcut, and bring steps back. */
import { useState } from 'react'
import { ClipboardPaste, Heart, RefreshCw } from 'lucide-react'
import { dayLabel } from '../core/dates'
import { healthPayload, SYNC_REQUEST } from '../core/health'
import { parseSteps } from '../core/steps'
import type { Entry } from '../core/types'
import { patchDay } from '../data/db'
import { useDays } from '../data/hooks'
import { ARTIFACT } from '../mode'
import { Button, fmt } from '../ui/kit'

/** The clipboard, with the older way for places that block the new one. */
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* try the older way */ }
  const a = document.createElement('textarea')
  a.value = text; a.readOnly = true; a.style.cssText = 'position:fixed;opacity:0'
  document.body.append(a); a.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { /* show it to be copied by hand */ }
  a.remove()
  return ok
}
const NO_STEPS = 'No steps found. Run the Cut Log to Health shortcut first; it copies text like steps:2026-12-08=6071.'

export function Health({ date, entries }: { date: string; entries: Entry[] }) {
  const days = useDays(date, date), sent = days?.[0]?.healthSent
  const [note, setNote] = useState(''), [armed, setArmed] = useState(false), [byHand, setByHand] = useState(''), [paste, setPaste] = useState<string | null>(null)
  const p = healthPayload(date, entries)
  async function send() {
    // a second copy of the same day doubles it in Health, so ask for a second tap
    if (sent && !armed) { setArmed(true); setNote('Already copied for this day. Tap again to copy anyway.'); return }
    setArmed(false)
    if (!(await copyText(p.text))) { setByHand(p.text); setNote("Couldn't copy automatically. Press and hold the box below, tap Select All, then Copy."); return }
    setByHand('')
    await patchDay(date, { healthSent: { kcal: p.kcal, at: new Date().toISOString() } })
    setNote('Copied ✓ Now double-tap the back of your iPhone.')
  }
  async function take(text: string) {
    const found = parseSteps(text)
    for (const d of found) await patchDay(d.date, { steps: d.steps })
    if (found.length) { setPaste(null); setNote(`Steps imported: ${found.map(d => `${dayLabel(d.date)} ${fmt(d.steps!)}`).join(', ')}.`) }
    return found.length
  }
  async function importSteps() {
    let text = ''
    try { text = await navigator.clipboard.readText() } catch { /* paste it instead */ }
    if (!(await take(text))) { setPaste(''); setNote('Paste the steps your shortcut copied, then tap Import.') }
  }
  const usual = !entries.length ? '' : !sent ? 'Send to Health: tap it after your last meal, then double-tap the back of your iPhone.'
    : `Copied ${fmt(sent.kcal)} kcal for Apple Health before${sent.kcal !== p.kcal ? '. Totals changed since: delete the old entries in Health, then copy and run again.' : '. Running the Shortcut again adds a duplicate.'}`
  return (
    <section aria-labelledby="health" className="border-t border-line pt-4">
      <h2 id="health" className="text-xl">Apple Health</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button kind="accent" className="whitespace-nowrap px-2" disabled={!entries.length} onClick={() => void send()}><Heart size={18} aria-hidden />Send to Health</Button>
        <Button className="whitespace-nowrap px-2" onClick={() => void importSteps()}><ClipboardPaste size={18} aria-hidden />Import steps</Button>
      </div>
      {paste !== null && <form className="mt-2 flex gap-2" onSubmit={e => { e.preventDefault(); void take(paste).then(n => { if (!n) setNote(NO_STEPS) }) }}>
        <input className="field min-w-0 flex-1" aria-label="Steps from your shortcut" placeholder="Press and hold, then Paste" value={paste} onChange={e => setPaste(e.target.value)} /><Button type="submit" disabled={!paste}>Import</Button>
      </form>}
      {(note || usual) && <p role="status" className="mt-2 text-sm text-soft">{note || usual}</p>}
      {byHand && <textarea readOnly rows={2} aria-label="Text for Apple Health" className="field mt-2 w-full py-2 text-sm" value={byHand} onFocus={e => e.currentTarget.select()} />}
      {ARTIFACT && <a className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-ctl bg-tone px-4 text-center font-medium" target="_blank" rel="noopener" href={`https://claude.ai/new?q=${encodeURIComponent(SYNC_REQUEST)}`}
        onClick={() => { void copyText(SYNC_REQUEST); setNote('Claude opens with the request typed in (it is also copied, in case the box is empty).') }}><RefreshCw size={18} aria-hidden />Sync steps from Apple Health with Claude</a>}
    </section>
  )
}
