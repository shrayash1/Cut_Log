import { type ReactNode, useState } from 'react'
import { ChevronRight, CloudOff } from 'lucide-react'
import { emptyProfile, suggestTargets } from '../core/goals'
import { ALLERGENS, type DayInfo, DIETS, type Profile as P, type ReminderPrefs, type Weight } from '../core/types'
import { isoDate } from '../core/dates'
import { exportAll, put } from '../data/db'
import { useProfile, useWeights } from '../data/hooks'
import { platform } from '../platform'
import { deleteAccount, finishJoin, retryJoin, signIn, signOut, syncNow, unsynced, useAccount } from '../services/account'
import { AI } from '../services/aiKey'
import { useOwnAi } from '../services/ai'
import { auth, backend, type Provider } from '../services/backend'
import { AiSheet } from './AiSheet'
import { setTheme, type Theme, useTheme } from '../ui/theme'
import { Button, Chip, fmt, Notice, Segments, Sheet, Title, toast } from '../ui/kit'
import { DEMO } from './food'
import { ARTIFACT } from '../mode'
import { STYLES } from '../core/ideas'
import { usePrefs } from '../services/reminders'
import { KitchenSheet } from './Ideas'
import { ReminderSheet } from './Reminders'
import { BodyFields, type BodyForm, GOALS, RestoreButton, saveGoals, TargetFields } from './goals'

let tap: { x: number; y: number } | undefined
const NAMES: Record<Provider, string> = { google: 'Google', apple: 'Apple' }
function Row({ title, value, onClick }: { title: string; value: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 py-2 text-left"><span className="min-w-0 flex-1"><span className="block font-medium">{title}</span><span className="block truncate text-[15px] text-soft">{value}</span></span><ChevronRight size={20} className="shrink-0 text-soft" aria-hidden /></button>
}
const reminderNames = (p: ReminderPrefs) => [p.morning.on && 'Good morning', Object.values(p.meals).some(m => m.on) && 'meals', p.water.on && 'water', p.evening.on && 'evening', p.weekly.on && 'weekly'].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()) || 'All off'
const Block = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-line pt-5"><h2 className="mb-1 text-2xl">{title}</h2>{children}</section>

export default function Profile() {
  const p = useProfile() ?? emptyProfile(), weights = useWeights() ?? [], theme = useTheme(), [open, setOpen] = useState<'targets' | 'body' | 'diet' | 'allergens' | 'kitchen' | 'reminders' | 'ai' | null>(null), notify = usePrefs(), own = useOwnAi()
  const toggle = (k: 'diets' | 'allergens', id: string) => void put('profile', 'me', { ...p, [k]: p[k].includes(id) ? p[k].filter(x => x !== id) : [...p[k], id] })
  const list = (ids: string[], names: Record<string, string>) => ids.map(i => names[i]).join(', ') || 'None set'
  return (
    <div>
      <Title>Profile</Title>
      <div className="mt-5 grid gap-8 lg:grid-cols-2 lg:items-start lg:gap-14">
        <div className="grid gap-8">
          <Block title="Goals"><div className="divide-y divide-line"><Row title="Daily targets" value={`${fmt(p.targets.kcal)} kcal, ${p.targets.protein} g protein`} onClick={() => setOpen('targets')} /><Row title="Goal and body" value={`${GOALS.find(g => g[0] === p.goal)![1]}${p.goalKg ? `, ${fmt(p.goalKg, 1)} kg` : ''}`} onClick={() => setOpen('body')} /></div></Block>
          <Block title="What you eat"><div className="divide-y divide-line"><Row title="Diet" value={list(p.diets, DIETS)} onClick={() => setOpen('diet')} /><Row title="Allergens to avoid" value={list(p.allergens, ALLERGENS)} onClick={() => setOpen('allergens')} /><Row title="Your kitchen" value={`${p.kitchen?.styles.map(s => STYLES[s]).join(', ') || 'All cooking styles'}${(p.kitchen?.people ?? 1) > 1 ? `, for ${p.kitchen!.people}` : ''}`} onClick={() => setOpen('kitchen')} /></div></Block>
          <Block title="Reminders"><Row title="Meals, water and more" value={notify ? reminderNames(notify) : ' '} onClick={() => setOpen('reminders')} /></Block>
          <Block title="Appearance"><div onPointerDown={e => { tap = { x: e.clientX, y: e.clientY } }} onKeyDown={() => { tap = undefined }}><Segments<Theme> label="Theme" value={theme} onChange={t => setTheme(t, tap)} options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'Automatic']]} /></div><p className="mt-5 mb-2 font-medium">Daily score on Today</p><Segments label="Daily score on Today" value={p.hideScore ? 'hide' : 'show'} options={[['show', 'Show'], ['hide', 'Hide']]} onChange={v => void put('profile', 'me', { ...p, hideScore: v === 'hide' })} /></Block>
        </div>
        <div className="grid gap-8">{!ARTIFACT && <AccountBlock />}
          {!ARTIFACT && <Block title="AI"><Row title="Scans and coach" value={own ? `Your ${AI[own.provider].name} key` : backend && !DEMO ? 'Cut Log AI (Gemini)' : 'Gemini, ChatGPT or Claude'} onClick={() => setOpen('ai')} /></Block>}
          {ARTIFACT ? <Block title="Your data"><p className="mb-4 text-[15px] text-soft">Your diary is saved in this artifact, private to you. Scans and the coach use Claude on your plan.</p><Button onClick={async () => { try { await navigator.clipboard.writeText(await exportAll()); toast('Backup copied. Paste it somewhere safe.') } catch { toast("The backup couldn't be copied") } }}>Copy a backup</Button></Block> : <Block title="Your data"><p className="mb-4 text-[15px] text-soft">Save a copy of your diary, or bring one in. Files from the first Cut Log work too.</p><div className="flex flex-wrap gap-3">{!DEMO && <Button onClick={async () => { try { await platform.saveFile(`cutlog-backup-${isoDate()}.json`, await exportAll()) } catch { toast("The backup couldn't be saved") } }}>Save a backup</Button>}<RestoreButton>Bring in a backup</RestoreButton></div></Block>}
          <p className="px-2 text-sm text-soft">Food data from USDA FoodData Central and Open Food Facts (Open Database License). Photo results are estimates. Cut Log gives general information, not medical advice.</p></div>
      </div>
      {(open === 'targets' || open === 'body') && <GoalSheet key={open} p={p} weights={weights} mode={open} onClose={() => setOpen(null)} />}
      {open === 'ai' && <AiSheet onClose={() => setOpen(null)} />}
      {open === 'reminders' && <ReminderSheet onClose={() => setOpen(null)} />}
      {open === 'kitchen' && <KitchenSheet onClose={() => setOpen(null)} />}
      {open === 'diet' && <Sheet title="Diet" onClose={() => setOpen(null)}><p className="mb-4 text-soft">The coach keeps suggestions within these.</p><div className="flex flex-wrap gap-2">{Object.entries(DIETS).map(([k, l]) => <Chip key={k} on={p.diets.includes(k)} onClick={() => toggle('diets', k)}>{l}</Chip>)}</div></Sheet>}
      {open === 'allergens' && <Sheet title="Allergens to avoid" onClose={() => setOpen(null)}><p className="mb-4 text-soft">You'll see a warning when a packaged food lists one of these. A photo can't show allergens, so always check with whoever made the food.</p><div className="flex flex-wrap gap-2">{Object.entries(ALLERGENS).map(([k, l]) => <Chip key={k} on={p.allergens.includes(k)} onClick={() => toggle('allergens', k)}>{l}</Chip>)}</div></Sheet>}
    </div>
  )
}
function GoalSheet({ p, weights, mode, onClose }: { p: P; weights: Weight[]; mode: 'targets' | 'body'; onClose: () => void }) {
  const [v, set] = useState<BodyForm>({ p, kg: weights.at(-1)?.kg }), s = suggestTargets(v.p, v.kg), adult = !v.p.age || v.p.age >= 18
  const save = async (x: BodyForm) => { await saveGoals(x); onClose(); toast('Goals saved') }
  if (mode === 'targets') return <Sheet title="Daily targets" onClose={onClose} footer={<Button kind="main" className="w-full" disabled={v.p.targets.kcal < 800} onClick={() => void save({ p: v.p })}>Save targets</Button>}><TargetFields t={v.p.targets} set={targets => set({ ...v, p: { ...v.p, targets } })} />{s && <Button className="mt-4 w-full" onClick={() => set({ ...v, p: { ...v.p, targets: s } })}>Use the suggested {fmt(s.kcal)} kcal</Button>}</Sheet>
  return <Sheet title="Goal and body" onClose={onClose} footer={<div className="grid gap-2"><Button kind="main" disabled={!s} onClick={() => void save({ ...v, p: { ...v.p, targets: s! } })}>{s ? `Save and use ${fmt(s.kcal)} kcal a day` : 'Fill in everything to get targets'}</Button><Button disabled={!adult} onClick={() => void save(v)}>Save, keep my current targets</Button></div>}><div className="mb-4"><Segments label="Goal" value={v.p.goal} options={GOALS} onChange={goal => set({ ...v, p: { ...v.p, goal } })} /></div><BodyFields v={v} set={set} />{!adult && <div className="mt-4"><Notice tone="bad">Calorie targets here are for adults only.</Notice></div>}</Sheet>
}
function AccountBlock() {
  const a = useAccount(), [ask, setAsk] = useState<'out' | 'delete' | null>(null), [left, setLeft] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const act = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); setAsk(null) } catch { setErr("That didn't work. Check your connection and try again.") } finally { setBusy(false) } }
  if (a.status === 'off') return <Block title="Account"><p className="flex gap-3 text-[15px] text-soft"><CloudOff size={20} className="mt-0.5 shrink-0" aria-hidden />{DEMO ? 'The finished app has Google sign-in here, to keep your diary on every device.' : 'Your diary is kept on this device only. Save a backup before you change phones.'}</p></Block>
  return (
    <Block title="Account">
      {(a.status === 'guest' || a.status === 'other-owner') && <>
        <p className="mb-4 text-[15px] text-soft">{a.status === 'other-owner' ? 'This device holds another account’s diary. Sign out below to clear it, then sign in again.' : 'You’re using Cut Log without an account. Your diary is kept on this device only. Sign in to have it on every device: everything here comes with you.'}</p>
        {a.exists ? <div className="grid gap-2"><Notice>That {NAMES[a.exists]} login already has a Cut Log diary. You can open it and add what's on this device. Nothing gets overwritten without asking.</Notice><Button kind="main" onClick={() => void signIn(a.exists!, true)}>Open it and combine</Button></div>
          : a.status === 'guest' && <div className="grid gap-2">{auth!.providers.map(x => <Button key={x} kind="main" onClick={() => void signIn(x)}>Continue with {NAMES[x]}</Button>)}</div>}
        {a.status === 'other-owner' && <Button kind="danger" onClick={async () => { setLeft(await unsynced()); setAsk('out') }}>Sign out and clear this device</Button>}
      </>}
      {a.status === 'joining' && (a.error ? <Button onClick={() => void retryJoin()}>Try again</Button> : <p className="pulse-soft text-soft">Combining your diaries</p>)}
      {a.status === 'account' && <><p className="font-medium">{a.email ?? 'Signed in'}</p><p className="mb-4 text-[15px] text-soft">{a.sync === 'busy' ? 'Saving your changes' : a.sync === 'failed' ? 'Not saved to your account yet. It retries on its own.' : a.lastSync ? `Up to date at ${new Date(a.lastSync).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Waiting for a connection'}</p><div className="flex flex-wrap gap-3"><Button onClick={() => void syncNow()} disabled={a.sync === 'busy'}>Sync now</Button><Button onClick={async () => { setLeft(await unsynced()); setAsk('out') }}>Sign out</Button><Button kind="danger" onClick={() => setAsk('delete')}>Delete account</Button></div></>}
      {a.error && <div className="mt-3"><Notice tone="bad">{a.error}</Notice></div>}
      {a.status === 'conflict' && <Conflicts />}
      {ask && <Sheet title={ask === 'out' ? 'Sign out?' : 'Delete your account?'} onClose={() => setAsk(null)} footer={<div className="flex gap-3"><Button className="flex-1" onClick={() => setAsk(null)}>Cancel</Button><Button kind="danger" className="flex-1" disabled={busy} onClick={() => void act(ask === 'out' ? signOut : deleteAccount)}>{ask === 'out' ? 'Sign out' : 'Delete for good'}</Button></div>}>
        <p>{ask === 'delete' ? 'This removes your account and every meal, weight and goal in it, on all devices. It can’t be undone. Save a backup first if you want a copy.' : left ? `${left} ${left === 1 ? 'change hasn’t' : 'changes haven’t'} reached your account yet and will be lost. Connect to the internet and sync first to keep them.` : 'Your diary is safe in your account. It will be cleared from this device.'}</p>{err && <div className="mt-3"><Notice tone="bad">{err}</Notice></div>}</Sheet>}
    </Block>
  )
}
function Conflicts() {
  const a = useAccount(), cs = a.conflicts ?? [], [phone, setPhone] = useState<Set<string>>(new Set())
  const show = (r: (typeof cs)[number]['phone']) => (r.deleted ? 'Deleted' : r.collection === 'profile' ? `${fmt((r.data as P).targets.kcal)} kcal a day` : r.collection === 'weight' ? `${fmt((r.data as Weight).kg, 1)} kg` : r.collection === 'day' ? [(r.data as DayInfo).training === 'gym' ? 'Gym' : (r.data as DayInfo).training === 'rest' ? 'Rest' : '', (r.data as DayInfo).steps != null ? `${fmt((r.data as DayInfo).steps!)} steps` : ''].filter(Boolean).join(', ') || 'Empty' : (r.data as { name: string }).name)
  const label = (c: (typeof cs)[number]) => (c.collection === 'profile' ? 'Goals' : c.collection === 'weight' ? `Weight, ${c.id}` : c.collection === 'day' ? `Training and steps, ${c.id}` : 'Meal')
  return <><p className="mb-3 text-[15px]">Your account and this device disagree on {cs.length === 1 ? 'one thing' : `${cs.length} things`}. Pick which to keep. Everything else has been combined.</p><ul className="grid gap-4">{cs.map(c => <li key={c.key}><p className="mb-1 font-medium">{label(c)}</p><Segments label={label(c)} value={phone.has(c.key) ? 'p' : 'a'} options={[['a', `Account: ${show(c.account)}`], ['p', `Device: ${show(c.phone)}`]]} onChange={v => setPhone(s => { const n = new Set(s); v === 'p' ? n.add(c.key) : n.delete(c.key); return n })} /></li>)}</ul><Button kind="main" className="mt-5 w-full" onClick={() => void finishJoin(phone)}>Keep these</Button></>
}
