import { parseLegacy } from '../core/legacy'
import { getMeta, importRows, setMeta } from '../data/db'
/** First launch over the original app: bring its diary across once. The old copy is left where it was. */
export async function importOldPhoneData() {
  const raw = localStorage.getItem('cutlog.db.v1')
  if (!raw || (await getMeta('importedV1'))) return
  await importRows(parseLegacy(JSON.parse(raw)))
  await setMeta('importedV1', Date.now())
}
