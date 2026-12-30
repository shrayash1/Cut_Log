/** Choosing which AI reads photos and answers: Cut Log's (Gemini), or the person's own key for Gemini, ChatGPT or Claude. */
import { type FormEvent, useState } from 'react'
import { AI, type AiName } from '../services/aiKey'
import { connectAi, disconnectAi, useOwnAi } from '../services/ai'
import { backend, explain } from '../services/backend'
import { Button, Field, Notice, Segments, Sheet, toast } from '../ui/kit'
import { DEMO } from './food'

export function AiSheet({ onClose }: { onClose: () => void }) {
  const own = useOwnAi(), [pick, setPick] = useState<AiName>(own?.provider ?? 'gemini'), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const ai = AI[pick]
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!key.trim() || busy || DEMO) return
    setBusy(true); setError('')
    try { await connectAi({ provider: pick, key }); toast(`${ai.name} connected`); onClose() }
    catch (err) { setError(explain(err).replace(' Check it under Profile.', ' Copy it again and paste the whole key.')) }
    finally { setBusy(false) }
  }
  return (
    <Sheet title="AI for scans and coach" onClose={onClose}>
      <p className="mb-4 text-[15px] text-soft">{own ? `Using your ${AI[own.provider].name} key.` : backend && !DEMO ? 'Using Cut Log AI, which is Gemini. Add your own key only if you want to.' : 'Add your own key to scan photos and chat with the coach.'}</p>
      <Segments<AiName> label="AI company" value={pick} onChange={p => { setPick(p); setError('') }} options={[['gemini', 'Gemini'], ['openai', 'ChatGPT'], ['anthropic', 'Claude']]} />
      <form onSubmit={save} className="mt-4 grid gap-3">
        <Field label={`Your ${ai.name} key`} type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} />
        <p className="text-[15px]"><a className="font-semibold underline underline-offset-4" href={ai.getKey} target="_blank" rel="noreferrer">Get a {ai.name} key</a></p>
        <p className="text-sm text-soft">{ai.note}</p>
        <p className="text-sm text-soft">The key stays on this device. It isn't synced or put in backups.</p>
        {DEMO && <Notice>This preview can't connect. It works in the web app and the Android app.</Notice>}
        {error && <Notice tone="bad">{error}</Notice>}
        <Button kind="main" type="submit" disabled={!key.trim() || busy || DEMO}>{busy ? 'Checking the key' : 'Check and save'}</Button>
      </form>
      {own && <Button kind="danger" className="mt-3 w-full" onClick={() => void disconnectAi().then(() => toast('Key removed'))}>Remove my {AI[own.provider].name} key</Button>}
    </Sheet>
  )
}
/** Where a screen needs AI and none is connected. */
export function ConnectAi({ children }: { children: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-ctl bg-tone px-4 py-3 text-[15px] text-soft">
      <p>{children}</p>
      <Button kind="main" className="mt-3" onClick={() => setOpen(true)}>Connect AI</Button>
      {open && <AiSheet onClose={() => setOpen(false)} />}
    </div>
  )
}
