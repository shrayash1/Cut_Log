/** Joining a guest's phone data with an account that already has data. Pure, so every case is testable. */
import type { Collection, Entry, Row } from './types'

export interface Conflict { key: string; collection: Collection; id: string; phone: Row; account: Row }
export interface MergePlan {
  /** what the phone holds afterwards */
  rows: Row[]
  /** rows the server lacks */
  push: Row[]
  /** same record, different contents: the user chooses; the account's copy is kept until then */
  conflicts: Conflict[]
}
export const rowKey = (r: { collection: string; id: string }) => `${r.collection}/${r.id}`
const stable = (v: unknown): string =>
  v && typeof v === 'object'
    ? Array.isArray(v) ? `[${v.map(stable)}]` : `{${Object.keys(v).filter(k => (v as any)[k] !== undefined).sort().map(k => k + ':' + stable((v as any)[k]))}}`
    : JSON.stringify(v)
const print = (r: Row) => { const e = r.data as Entry; return stable([e.date, e.meal, e.name, e.loggedAt, e.items]) }

export function planMerge(phone: Row[], account: Row[]): MergePlan {
  const remote = new Map(account.map(r => [rowKey(r), r]))
  const seen = new Set(account.filter(r => r.collection === 'entry' && !r.deleted).map(print))
  const rows = [...account], push: Row[] = [], conflicts: Conflict[] = []
  for (const r of phone) {
    const other = remote.get(rowKey(r))
    if (!other) {
      if (r.deleted) continue
      if (r.collection === 'entry' && seen.has(print(r))) continue
      rows.push(r); push.push(r); continue
    }
    if (r.deleted || (!other.deleted && stable(r.data) === stable(other.data))) continue
    conflicts.push({ key: rowKey(r), collection: r.collection, id: r.id, phone: r, account: other })
  }
  return { rows, push, conflicts }
}
