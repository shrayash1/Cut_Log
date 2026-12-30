/** The USDA food table, loaded the first time it is needed. It is part of the app, so this works offline. */
import { index, type Index, parseFoods } from '../core/foodMatch'

let loading: Promise<Index> | null = null
export const foodTable = () => (loading ??= import('../assets/usda-foods.txt?raw').then(m => index(parseFoods(m.default))).catch(e => { loading = null; throw e }))
