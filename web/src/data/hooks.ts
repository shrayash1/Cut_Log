import { useLiveQuery } from 'dexie-react-hooks'
import { emptyProfile } from '../core/goals'
import { isoDate, addDays } from '../core/dates'
import type { Profile } from '../core/types'
import { all, between, one } from './db'
/** undefined while loading, null when the person hasn't set anything up. */
export const useProfile = (): Profile | null | undefined => useLiveQuery(async () => (await one('profile', 'me')) ?? null, [])
export const useTargets = () => (useProfile() ?? emptyProfile()).targets
export const useEntries = (from: string, to: string) => useLiveQuery(() => between('entry', from, to), [from, to])
export const useWeights = () => useLiveQuery(async () => (await all('weight')).sort((a, b) => a.date.localeCompare(b.date)), [])
export const useSavedMeals = () => useLiveQuery(async () => (await all('meal')).sort((a, b) => a.name.localeCompare(b.name)), [])
export const useRecent = () => useLiveQuery(async () => {
  const es = await between('entry', addDays(isoDate(), -45), isoDate()), seen = new Set<string>()
  return es.sort((a, b) => b.loggedAt - a.loggedAt).filter(e => { const k = e.name.toLowerCase(); return !seen.has(k) && seen.add(k) }).slice(0, 12)
}, [])
