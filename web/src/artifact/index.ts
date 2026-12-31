/** Starts Cut Log inside the artifact: its database holds the diary and Claude answers. */
import { type Backend, setBackend } from '../services/backend'
import { platform } from '../platform'
import { toast } from '../ui/kit'
import { claudeClient, type Sample } from './ai'
import { type ArtifactDb, connectStore, type Problem } from './store'

declare global { interface Window { claude?: { use?(name: string): Promise<unknown> } } }

const SAID: Record<Problem, string> = {
  save: "That change isn't saved yet. Trying again.",
  full: 'The diary storage is full, so changes are not being saved.',
  readonly: 'You can look, but only the owner can change this diary.',
  lost: 'The connection to your diary was lost. Reload the page.',
}
const use = async (name: string) => (await window.claude?.use?.(name)?.catch(() => null)) ?? null

/** Throws when the diary can't be read: an empty one must never be shown in its place. */
export async function startArtifact() {
  const [db, user, sample] = await Promise.all([use('db'), use('user'), use('sample')])
  if (!db) throw new Error('no database')
  const canWrite = (await (user as { can?(x: string): Promise<boolean | null> } | null)?.can?.('data.write').catch(() => null)) !== false
  const store = await connectStore(db as ArtifactDb, { canWrite, onProblem: p => toast(SAID[p]) })
  const off: Sample = () => Promise.reject({ code: 'not_granted' })
  setBackend({ ...claudeClient((sample as Sample | null) ?? off), searchFoods: async () => [] } as unknown as Backend)
  document.addEventListener('visibilitychange', () => { if (document.hidden) void store.flush() })
  platform.onResume(() => void store.carry())
}
