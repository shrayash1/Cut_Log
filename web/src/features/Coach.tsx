import { type FormEvent, useEffect, useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { coachContext } from '../core/coach'
import { addDays, isoDate } from '../core/dates'
import { emptyProfile } from '../core/goals'
import { sumEntries } from '../core/nutrition'
import { getMeta, setMeta } from '../data/db'
import { useDays, useEntries, useProfile, useWeights } from '../data/hooks'
import { ai, useAi } from '../services/ai'
import { type ChatMessage, explain } from '../services/backend'
import { ConnectAi } from './AiSheet'
import { cx, fmt, Notice, Title } from '../ui/kit'

export default function Coach() {
  const today = isoDate(), p = useProfile() ?? emptyProfile(), entries = useEntries(addDays(today, -13), today) ?? [], weights = useWeights() ?? [], days = useDays(addDays(today, -6), today) ?? []
  const [chat, setChat] = useState<ChatMessage[]>([]), [text, setText] = useState(''), [busy, setBusy] = useState(false), [soFar, setSoFar] = useState(''), [error, setError] = useState(''), end = useRef<HTMLDivElement>(null)
  const use = useAi()
  useEffect(() => ai()?.wake(false), [])
  useEffect(() => { void getMeta<ChatMessage[]>('chat').then(c => c && setChat(c)) }, [])
  useEffect(() => { if (chat.length) end.current?.scrollIntoView({ block: 'end' }) }, [chat, busy, soFar, error])
  const s = sumEntries(entries.filter(e => e.date === today)), protein = Math.round(p.targets.protein - s.protein), kcal = Math.round(p.targets.kcal - s.kcal)
  const ideas = [kcal > 150 ? `What can I eat with ${fmt(kcal)} kcal left?` : 'How do I stay full tonight?', protein > 10 ? `Easy ways to get ${protein} g more protein` : 'Was today balanced?', 'How was my week?']
  async function ask(q: string) {
    if (!use || busy || !q.trim()) return
    const next = [...chat, { role: 'user' as const, text: q.trim() }]
    setChat(next); setText(''); setBusy(true); setSoFar(''); setError('')
    try { const all = [...next, { role: 'assistant' as const, text: (await use.coach(next, coachContext(p, entries, weights, today, days), setSoFar)).result.text }]; setChat(all); void setMeta('chat', all.slice(-40)) }
    catch (e) { setError(explain(e)); setChat(chat); setText(q) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-2xl flex-col lg:min-h-[calc(100dvh-5rem)]">
      <header className="flex items-center justify-between"><Title>Coach</Title>{chat.length > 0 && <button type="button" className="min-h-11 px-2 text-soft" onClick={() => { setChat([]); void setMeta('chat', []) }}>Clear chat</button>}</header>
      <div className="mt-4 flex flex-1 flex-col gap-3" aria-live="polite">
        {!chat.length && <div className="my-auto py-8"><p className="max-w-md font-display tight text-3xl leading-tight font-bold text-balance">{entries.length ? `You have ${fmt(Math.max(0, kcal))} kcal and ${Math.max(0, protein)} g of protein left today.` : 'Log a meal and I can work from your real numbers.'}</p><p className="mt-3 max-w-md text-soft">I can see your goals, weight and the last two weeks of your diary. I give general guidance, not medical advice.</p></div>}
        {chat.map((m, i) => <p key={i} className={cx('max-w-[85%] whitespace-pre-wrap px-4 py-3', m.role === 'user' ? 'self-end rounded-[22px] rounded-br-md bg-go text-on-go' : 'self-start rounded-[22px] rounded-bl-md bg-plate')}><span className="sr-only">{m.role === 'user' ? 'You: ' : 'Coach: '}</span>{m.text}</p>)}
        {busy && soFar && <p aria-live="off" className="max-w-[85%] self-start rounded-[22px] rounded-bl-md bg-plate px-4 py-3 whitespace-pre-wrap"><span className="sr-only">Coach: </span>{soFar}</p>}
        {busy && !soFar && <p className="pulse-soft self-start rounded-[22px] rounded-bl-md bg-plate px-4 py-3 text-soft">Looking at your diary</p>}
        {error && <Notice tone="bad">{error}</Notice>}<div ref={end} className="scroll-mb-48" />
      </div>
      <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] mt-4 bg-ground pt-2 pb-3 lg:bottom-0 lg:pb-6">
        {use ? <>
          {!busy && chat.length === 0 && <div className="mb-3 flex flex-col items-start gap-2">{ideas.map(q => <button key={q} type="button" onClick={() => void ask(q)} className="min-h-11 rounded-full bg-plate px-4 text-left font-medium">{q}</button>)}</div>}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(text) }} className="flex items-center gap-2 rounded-full bg-plate p-1.5 pl-5 focus-within:ring-2 focus-within:ring-ink"><input value={text} maxLength={1000} onChange={e => setText(e.target.value)} aria-label="Message the coach" placeholder="Ask about food or your progress" className="min-w-0 flex-1 bg-transparent focus:outline-none" /><button type="submit" aria-label="Send" disabled={busy || !text.trim()} className="grid size-11 place-items-center rounded-full bg-accent text-on-accent"><ArrowUp /></button></form>
        </> : <ConnectAi>The coach needs an AI key. Your diary and weekly report work without one.</ConnectAi>}
      </div>
    </div>
  )
}
