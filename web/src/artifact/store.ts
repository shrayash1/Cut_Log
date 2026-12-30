/**
 * Keeps the app's local rows and the artifact's database in step. The database is the source of truth: it is read into
 * rows, and an edit made here is applied to a fresh copy of the one document it belongs to.
 */
import { addDays, isoDate } from '../core/dates'
import type { Row } from '../core/types'
import { db, type LocalRow, onLocalChange, toLocal } from '../data/db'
import { type Change, configRows, dayRows, type Doc, docPath, leftovers, patchConfig, patchDay, same } from './format'

export interface DocSnap { id: string; exists: boolean; data(): Doc | undefined; metadata?: { fromCache?: boolean } }
export interface QuerySnap { docs: DocSnap[]; metadata?: { fromCache?: boolean } }
type Listen<S> = (next: (s: S) => void, error?: (e: unknown) => void) => () => void
interface Query { orderBy(field: string, dir?: 'asc' | 'desc'): Query; limit(n: number): Query; onSnapshot: Listen<QuerySnap> }
/** The part of the artifact's `db` this needs. */
export interface ArtifactDb {
  doc(path: string): { get(): Promise<DocSnap>; set(data: Doc): Promise<void>; onSnapshot: Listen<DocSnap> }
  collection(path: string): Query
}
export type Problem = 'save' | 'full' | 'readonly' | 'lost'
export interface StoreOptions {
  canWrite: boolean
  onProblem: (p: Problem) => void
  today?: () => string
  /** how long to gather edits before saving them */
  delay?: number
  /** how long to wait for the diary before giving up */
  timeout?: number
  /** where food photos are kept on this device */
  cache?: Pick<Storage, 'getItem' | 'setItem'>
}
export interface Store {
  flush(): Promise<void>
  /** resolves once everything received so far has been applied */
  settle(): Promise<void>
  /** copies yesterday's dinner to today's lunch; called again when a new day starts */
  carry(): Promise<void>
  stop(): void
}

const CONFIG = 'config/main', PHOTOS = 'cutlog.photos', KEPT = 30
const keyOf = (r: Pick<Row, 'collection' | 'id'>) => `${r.collection}/${r.id}`
const shortId = () => Math.random().toString(36).slice(2, 9)

/** Photos are far too big for the database, so the latest ones stay on the device that took them. */
function photoCache(store: StoreOptions['cache']) {
  let all: Record<string, string> = {}
  try { all = JSON.parse(store?.getItem(PHOTOS) ?? '{}') } catch { /* nothing kept */ }
  return {
    get: (id: string) => all[id],
    keep(id: string, photo: string) {
      if (all[id] === photo) return
      delete all[id]; all[id] = photo
      for (const old of Object.keys(all).slice(0, -KEPT)) delete all[old]
      try { store?.setItem(PHOTOS, JSON.stringify(all)) } catch { /* full or blocked: kept until the page closes */ }
    },
  }
}
const deviceStorage = () => { try { return localStorage } catch { return undefined } }
const bare = (data: Row['data']) => { const out = { ...data } as { photo?: unknown }; if (typeof out.photo === 'string') delete out.photo; return out as Row['data'] }

export async function connectStore(remote: ArtifactDb, o: StoreOptions): Promise<Store> {
  const docs = new Map<string, Doc | undefined>()
  /** per document, each row as it was last read; for a row with an unsaved edit, as it was when the edit began */
  const base = new Map<string, Map<string, Row>>()
  const where = new Map<string, string>()
  const photos = photoCache(o.cache ?? deviceStorage())
  const stops: (() => void)[] = []
  let canWrite = o.canWrite, loaded = false, timer: ReturnType<typeof setTimeout> | undefined, retries = 0
  let queue: Promise<unknown> = Promise.resolve()
  /** One thing at a time, in the order it arrived. */
  const run = (f: () => Promise<void>) => (queue = queue.then(f).catch(e => { console.error(e) })) as Promise<void>

  async function apply(path: string, doc: Doc | undefined) {
    docs.set(path, doc)
    const rows = path === CONFIG ? configRows(doc) : dayRows(path.slice(5), doc)
    const before = base.get(path) ?? new Map<string, Row>(), after = new Map<string, Row>(), incoming = new Set(rows.map(keyOf))
    await db.transaction('rw', db.rows, async () => {
      for (const r of rows) {
        const k = keyOf(r), local = await db.rows.get([r.collection, r.id])
        where.set(k, path)
        if (local?.dirty) { const was = before.get(k); if (was) after.set(k, was); continue }
        after.set(k, r)
        const photo = photos.get(r.id), data = photo && (r.collection === 'entry' || r.collection === 'meal') ? { ...r.data, photo } as Row['data'] : r.data
        if (!local || local.deleted || !same(local.data, data)) await db.rows.put(toLocal({ ...r, data, updatedAt: Math.max(Date.now(), (local?.updatedAt ?? 0) + 1) }, 0))
      }
      for (const [k, r] of before) {
        if (incoming.has(k)) continue
        const local = await db.rows.get([r.collection, r.id])
        if (local?.dirty) { after.set(k, r); continue }
        if (local) await db.rows.delete([r.collection, r.id])
        where.delete(k)
      }
    })
    base.set(path, after)
  }

  const problem = (e: unknown): Problem => {
    const code = (e as { code?: string })?.code
    if (code === 'invalid_argument') { canWrite = false; return 'readonly' }
    return code === 'quota_exceeded' ? 'full' : 'save'
  }

  async function save() {
    if (!canWrite) return
    const dirty = await db.rows.where('dirty').equals(1).toArray()
    if (!dirty.length) return
    const byPath = new Map<string, Change[]>()
    const add = (path: string, row: Row) => {
      const was = base.get(path)?.get(keyOf(row))
      byPath.set(path, [...(byPath.get(path) ?? []), { row, base: was && bare(was.data) }])
    }
    for (const { dirty: _, date: __, ...r } of dirty as (LocalRow & { date?: string })[]) {
      const photo = (r.data as { photo?: string }).photo
      if (photo) photos.keep(r.id, photo)
      const row = { ...r, data: bare(r.data) } as Row, path = docPath(row), old = where.get(keyOf(row))
      if (path) add(path, row)
      // moved to another day: taken out of the old one after it is safely in the new one
      if (old && path && old !== path) add(old, { ...row, deleted: 1 })
    }
    try {
      const written: [string, Doc | undefined][] = []
      for (const [path, changes] of byPath) {
        const ref = remote.doc(path), snap = await ref.get(), now = snap.exists ? snap.data() : undefined
        const next = path === CONFIG ? patchConfig(now, changes) : patchDay(now, path.slice(5), changes)
        if (next) await ref.set(next)
        written.push([path, next ?? now])
      }
      await db.transaction('rw', db.rows, async () => {
        for (const r of dirty) {
          const local = await db.rows.get([r.collection, r.id])
          // edited again while this was being saved: leave it for the next round
          if (!local || local.updatedAt !== r.updatedAt) continue
          if (local.deleted) await db.rows.delete([r.collection, r.id])
          else await db.rows.update([r.collection, r.id], { dirty: 0 })
        }
      })
      for (const [path, doc] of written) await apply(path, doc)
      retries = 0
    } catch (e) {
      const p = problem(e)
      o.onProblem(p)
      if (p === 'save' && retries++ < 3) later(5000 * retries)
    }
  }
  const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => { void run(save) }, ms) }

  async function carry() {
    if (!canWrite || !loaded) return
    const today = o.today?.() ?? isoDate()
    for (const date of [addDays(today, -1), today]) {
      const path = `days/${date}`, prev = docs.get(`days/${addDays(date, -1)}`)
      if (!leftovers(prev, docs.get(path), date, shortId)) continue
      try {
        // read again just before writing, so a stale copy can't wipe anything
        const ref = remote.doc(path), snap = await ref.get(), next = leftovers(prev, snap.exists ? snap.data() : undefined, date, shortId)
        if (next) { await ref.set(next); await apply(path, next) }
      } catch (e) { o.onProblem(problem(e)) }
    }
  }

  await new Promise<void>((resolve, reject) => {
    let haveDays = false, haveConfig = false
    const fail = (e: unknown) => { clearTimeout(limit); if (loaded) o.onProblem('lost'); reject(e) }
    const limit = setTimeout(() => fail(new Error('timeout')), o.timeout ?? 20000)
    const check = () => { if (loaded || !haveDays || !haveConfig) return; loaded = true; clearTimeout(limit); resolve(); void run(carry) }
    stops.push(remote.collection('days').orderBy('date', 'desc').limit(1000).onSnapshot(snap => {
      void run(async () => {
        const seen = new Set<string>()
        for (const d of snap.docs) {
          const path = `days/${d.id}`, data = d.data()
          seen.add(path)
          if (!docs.has(path) || !same(docs.get(path), data)) await apply(path, data)
        }
        // a first look from the cache may be partial, so it proves nothing about what is missing
        if (snap.metadata?.fromCache) return
        for (const path of [...docs.keys()]) if (path !== CONFIG && !seen.has(path) && docs.get(path)) await apply(path, undefined)
        haveDays = true; check()
        if (loaded) await carry()
      })
    }, fail))
    stops.push(remote.doc(CONFIG).onSnapshot(snap => {
      void run(async () => {
        if (snap.metadata?.fromCache) return
        const data = snap.exists ? snap.data() : undefined
        if (!docs.has(CONFIG) || !same(docs.get(CONFIG), data)) await apply(CONFIG, data)
        haveConfig = true; check()
      })
    }, fail))
  }).catch(e => { stops.forEach(f => f()); throw e })

  stops.push(onLocalChange(() => later(o.delay ?? 300)))
  return {
    flush: () => { clearTimeout(timer); return run(save) },
    settle: async () => { for (let i = 0; i < 3; i++) { await new Promise(r => setTimeout(r)); await queue } },
    carry: () => run(carry),
    stop: () => { clearTimeout(timer); stops.forEach(f => f()) },
  }
}
