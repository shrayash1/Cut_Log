/** The browser's own database. The preview build swaps this file for idb.demo.ts. */
export const idb: { indexedDB?: IDBFactory; IDBKeyRange?: typeof IDBKeyRange } = {}
