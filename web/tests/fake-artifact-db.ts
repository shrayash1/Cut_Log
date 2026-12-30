/** Just enough of the artifact's database for tests: whole documents, live listeners, and writes that can fail. */
import type { ArtifactDb, DocSnap, QuerySnap } from '../src/artifact/store'

type Doc = Record<string, any>
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export class FakeDb implements ArtifactDb {
  docs: Map<string, Doc>
  writes: [string, Doc][] = []
  fail: string | null = null
  cacheFirst = false
  silent = false
  private watchers = new Set<() => void>()
  constructor(seed: Record<string, Doc> = {}) { this.docs = new Map(Object.entries(copy(seed))) }
  data(path: string): any { return copy(this.docs.get(path)) }
  /** A write from somewhere else: the Health sync chat, another device. */
  outside(path: string, data: Doc) { this.docs.set(path, copy(data)); this.watchers.forEach(f => f()) }
  private snap(path: string): DocSnap {
    const d = this.docs.get(path)
    return { id: path.split('/').pop()!, exists: !!d, data: () => d && copy(d), metadata: { fromCache: false } }
  }
  private watch(send: (fromCache: boolean) => void) {
    if (this.silent) return () => {}
    const f = () => queueMicrotask(() => send(false))
    this.watchers.add(f)
    if (this.cacheFirst) queueMicrotask(() => send(true))
    f()
    return () => { this.watchers.delete(f) }
  }
  doc(path: string) {
    return {
      get: async () => this.snap(path),
      set: async (d: Doc) => {
        if (this.fail) throw Object.assign(new Error(this.fail), { code: this.fail })
        this.docs.set(path, copy(d)); this.writes.push([path, copy(d)]); this.watchers.forEach(f => f())
      },
      onSnapshot: (next: (s: DocSnap) => void) => this.watch(cached => next(cached ? { id: 'main', exists: false, data: () => undefined, metadata: { fromCache: true } } : this.snap(path))),
    }
  }
  collection(name: string) {
    const query = {
      orderBy: () => query,
      limit: () => query,
      onSnapshot: (next: (s: QuerySnap) => void) => this.watch(cached => next({ docs: cached ? [] : [...this.docs.keys()].filter(p => p.startsWith(name + '/')).map(p => this.snap(p)), metadata: { fromCache: cached } })),
    }
    return query
  }
}
