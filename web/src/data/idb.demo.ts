/** Preview only: a database in memory, so it works where storage is blocked and resets on reload. */
import { IDBKeyRange as Range, indexedDB as memory } from 'fake-indexeddb'
export const idb = { indexedDB: memory, IDBKeyRange: Range }
