import type { Row } from '../core/types'
import { rowKey } from '../core/merge'
import { db, getMeta, setMeta, toLocal } from './db'

/** What sync needs from a server. Supabase implements it in services/backend.ts; tests use a fake. */
export interface Remote {
  /** Stores each row only if it is newer than the server's copy. */
  push(rows: Row[]): Promise<void>
  /** Rows changed after `cursor`, oldest change first. */
  pull(cursor: number, limit: number): Promise<{ row: Row; rev: number }[]>
}
const PAGE = 200
let running: Promise<void> | null = null
let again = false

/** One sync at a time; a request during a run causes one more run. */
export function sync(remote: Remote): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => { do { again = false; await once(remote) } while (again) })().finally(() => { running = null })
  return running
}
async function once(remote: Remote) {
  for (;;) {
    const batch = await db.rows.where('dirty').equals(1).limit(PAGE).toArray()
    if (!batch.length) break
    await remote.push(batch.map(({ dirty: _d, date: _x, ...r }) => r))
    await db.transaction('rw', db.rows, async () => {
      for (const b of batch) {
        const now = await db.rows.get([b.collection, b.id])
        // edited again while uploading: leave it for the next round
        if (now && now.updatedAt === b.updatedAt) await db.rows.update([b.collection, b.id], { dirty: 0 })
      }
    })
  }
  let cursor = (await getMeta<number>('cursor')) ?? 0
  for (;;) {
    const page = await remote.pull(cursor, PAGE)
    if (!page.length) break
    await db.transaction('rw', db.rows, db.meta, async () => {
      for (const { row } of page) {
        const mine = await db.rows.get([row.collection, row.id])
        // a pending local edit that is newer wins; it goes up on the next push
        if (!mine || row.updatedAt > mine.updatedAt || (!mine.dirty && rowKey(mine) === rowKey(row))) await db.rows.put(toLocal(row, 0))
      }
      cursor = page.at(-1)!.rev
      await setMeta('cursor', cursor)
    })
    if (page.length < PAGE) break
  }
}
export async function pullAll(remote: Remote) {
  const rows: Row[] = []; let cursor = 0
  for (;;) {
    const page = await remote.pull(cursor, PAGE)
    rows.push(...page.map(p => p.row))
    if (page.length) cursor = page.at(-1)!.rev
    if (page.length < PAGE) return { rows, cursor }
  }
}
