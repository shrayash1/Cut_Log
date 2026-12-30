import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, test } from 'vitest'
import { all, db, exportAll, importRows, put, remove, wipe } from '../src/data/db'
import { type Remote, sync } from '../src/data/sync'
import type { Row } from '../src/core/types'

/** A server with the same rule as push_rows: the newest edit wins. */
class Server implements Remote {
  rows = new Map<string, { row: Row; rev: number }>(); rev = 0; fail = false
  async push(rs: Row[]) { if (this.fail) throw new Error('offline'); for (const r of rs) { const k = r.collection + '/' + r.id, o = this.rows.get(k); if (!o || r.updatedAt > o.row.updatedAt) this.rows.set(k, { row: r, rev: ++this.rev }) } }
  async pull(c: number, n: number) { return [...this.rows.values()].filter(x => x.rev > c).sort((a, b) => a.rev - b.rev).slice(0, n) }
}
const w = (kg: number) => ({ date: '2026-01-01', kg })
beforeEach(wipe)

test('uploads local edits once', async () => { const s = new Server(); await put('weight', 'a', w(70)); await sync(s); await sync(s); expect(s.rev).toBe(1); expect(await db.rows.where('dirty').equals(1).count()).toBe(0) })
test('keeps an edit made offline and sends it later', async () => {
  const s = new Server(); s.fail = true; await put('weight', 'a', w(70)); await expect(sync(s)).rejects.toThrow()
  expect(await all('weight')).toHaveLength(1); s.fail = false; await sync(s); expect(s.rows.size).toBe(1)
})
test('takes a newer edit from another device and refuses an older one', async () => {
  const s = new Server(); await put('weight', 'a', w(70)); await sync(s)
  await s.push([{ collection: 'weight', id: 'a', data: w(71), updatedAt: Date.now() + 50, deleted: 0 }]); await sync(s); expect((await all('weight'))[0]!.kg).toBe(71)
  await put('weight', 'a', w(72)); await sync(s); expect((s.rows.get('weight/a')!.row.data as any).kg).toBe(72)
})
test('a deletion reaches the other device', async () => { const s = new Server(); await put('weight', 'a', w(70)); await sync(s); await remove('weight', 'a'); await sync(s); expect(s.rows.get('weight/a')!.row.deleted).toBe(1); await wipe(); await sync(s); expect(await all('weight')).toHaveLength(0) })
test('a backup restores, and restoring never overwrites newer data', async () => {
  await put('weight', 'a', w(70)); const copy = JSON.parse(await exportAll()).rows; await put('weight', 'a', w(75)); await importRows(copy); expect((await all('weight'))[0]!.kg).toBe(75)
  await wipe(); await importRows(copy); expect((await all('weight'))[0]!.kg).toBe(70)
})
describe('bringing in a backup', () => {
  const row = (id: string, kcal: number) => ({ collection: 'entry' as const, id, updatedAt: 5, deleted: 0 as const, data: { date: '2026-01-01', meal: 'lunch' as const, name: 'x', loggedAt: 0, origin: 'manual' as const, items: [{ id: 'a', name: 'x', manual: { kcal, protein: 0, carbs: 0, fat: 0 } }] } })
  test('never replaces what is here, not even something deleted here', async () => {
    await wipe(); await put('entry', 'mine', row('mine', 1).data); await put('entry', 'gone', row('gone', 1).data); await remove('entry', 'gone')
    expect(await importRows([row('mine', 9), row('gone', 9), row('new', 9), row('new', 10)])).toBe(1)
    expect((await all('entry')).map(e => [e.id, e.items[0]!.manual!.kcal]).sort()).toEqual([['mine', 1], ['new', 9]])
  })
  test('a long diary comes in quickly', async () => { await wipe(); const t = performance.now(); await importRows(Array.from({ length: 3000 }, (_, i) => row(`e${i}`, 1))); expect(performance.now() - t).toBeLessThan(700); expect(await all('entry')).toHaveLength(3000) })
})
