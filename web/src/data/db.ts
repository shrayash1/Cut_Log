import Dexie, { type Table } from 'dexie'
import type { Collection, DataOf, DayInfo, Row } from '../core/types'
import { idb } from './idb'

export type LocalRow = Row & { dirty: 0 | 1; date?: string }
class LocalDB extends Dexie {
  rows!: Table<LocalRow, [string, string]>
  meta!: Table<{ key: string; value: unknown }, string>
  constructor() {
    super('cutlog2', idb)
    this.version(1).stores({ rows: '[collection+id],collection,[collection+date],dirty', meta: 'key' })
  }
}
export const db = new LocalDB()
export const uid = () => crypto.randomUUID()
const listeners = new Set<() => void>()
/** Called after a local edit, so sync can run soon after. */
export const onLocalChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

export const toLocal = (r: Row, dirty: 0 | 1): LocalRow => ({ ...r, dirty, date: (r.data as { date?: string }).date })

export async function put<C extends Collection>(collection: C, id: string, data: DataOf[C]) {
  const old = await db.rows.get([collection, id])
  // never step backwards if the clock does
  await db.rows.put(toLocal({ collection, id, data, updatedAt: Math.max(Date.now(), (old?.updatedAt ?? 0) + 1), deleted: 0 } as Row, 1))
  listeners.forEach(f => f())
}
/** Changes some fields of a day (steps, training) and leaves the others alone. */
export async function patchDay(date: string, p: Partial<DayInfo>) {
  await db.transaction('rw', db.rows, async () => { await put('day', date, { ...(await one('day', date)), date, ...p }) })
}
export async function remove(collection: Collection, id: string) {
  const r = await db.rows.get([collection, id])
  if (!r) return
  await db.rows.put({ ...r, deleted: 1, dirty: 1, updatedAt: Math.max(Date.now(), r.updatedAt + 1) })
  listeners.forEach(f => f())
}
export type Doc<C extends Collection> = DataOf[C] & { id: string }
const live = <C extends Collection>(rs: LocalRow[]) => rs.filter(r => !r.deleted).map(r => ({ ...(r.data as DataOf[C]), id: r.id }))
export const all = async <C extends Collection>(c: C): Promise<Doc<C>[]> => live<C>(await db.rows.where('collection').equals(c).toArray())
export const between = async <C extends 'entry' | 'weight' | 'day' | 'water' | 'nudge'>(c: C, from: string, to: string): Promise<Doc<C>[]> =>
  live<C>(await db.rows.where('[collection+date]').between([c, from], [c, to], true, true).toArray())
export const one = async <C extends Collection>(c: C, id: string) => {
  const r = await db.rows.get([c, id]); return r && !r.deleted ? (r.data as DataOf[C]) : undefined
}
export const getMeta = async <T>(key: string) => (await db.meta.get(key))?.value as T | undefined
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value })

/** Adds imported rows. Anything already on the phone wins, so an import never overwrites. */
export async function importRows(rows: Row[]) {
  let added = 0
  await db.transaction('rw', db.rows, async () => {
    // one read and one write for the whole file: row by row, a long diary took seconds
    const here = await db.rows.bulkGet(rows.map(r => [r.collection, r.id] as [string, string])), seen = new Set<string>()
    const fresh = rows.filter((r, i) => { const k = `${r.collection}/${r.id}`; return !here[i] && !seen.has(k) && seen.add(k) })
    await db.rows.bulkPut(fresh.map(r => toLocal(r, 1))); added = fresh.filter(r => r.collection === 'entry').length
  })
  listeners.forEach(f => f())
  return added
}
export async function exportAll() {
  const rows = (await db.rows.toArray()).filter(r => !r.deleted).map(({ dirty: _d, date: _x, ...r }) => r)
  return JSON.stringify({ app: 'cutlog', version: 2, rows })
}
export async function wipe() { await db.transaction('rw', db.rows, db.meta, async () => { await db.rows.clear(); await db.meta.clear() }) }
