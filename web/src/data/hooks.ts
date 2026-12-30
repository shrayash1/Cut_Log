import { useLiveQuery } from 'dexie-react-hooks'
import { emptyProfile } from '../core/goals'
import { isoDate, addDays } from '../core/dates'
import type { Profile } from '../core/types'
import { defaultWater } from '../core/water'
import { all, between, one } from './db'
export const useWater = (from: string, to: string) => useLiveQuery(() => between('water', from, to), [from, to])
export const useWaterGoal = () => useLiveQuery(async () => (await one('watergoal', 'me')) ?? defaultWater(), [])
export const useDays = (from: string, to: string) => useLiveQuery(() => between('day', from, to), [from, to])
export const useBody = () => useLiveQuery(async () => (await all('body')).sort((a, b) => a.date.localeCompare(b.date)), [])
/** undefined while loading, null when the person hasn't set anything up. */
export const useProfile = (): Profile | null | undefined => useLiveQuery(async () => (await one('profile', 'me')) ?? null, [])
export const useTargets = () => (useProfile() ?? emptyProfile()).targets
export const useEntries = (from: string, to: string) => useLiveQuery(() => between('entry', from, to), [from, to])
/** Older days, read only once the day on screen is up, so a long diary doesn't slow down opening the app. */
export const usePast = (from: string, to: string, ready: boolean) => useLiveQuery(async () => (ready ? between('entry', from, to) : undefined), [from, to, ready])
export const useWeights = () => useLiveQuery(async () => (await all('weight')).sort((a, b) => a.date.localeCompare(b.date)), [])
export const useSavedMeals = () => useLiveQuery(async () => (await all('meal')).sort((a, b) => a.name.localeCompare(b.name)), [])
export const useRecent = () => useLiveQuery(async () => {
  const es = await between('entry', addDays(isoDate(), -45), isoDate()), seen = new Set<string>()
  return es.sort((a, b) => b.loggedAt - a.loggedAt).filter(e => { const k = e.name.toLowerCase(); return !seen.has(k) && seen.add(k) }).slice(0, 12)
}, [])
