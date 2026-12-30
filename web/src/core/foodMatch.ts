/** Finds foods in the USDA table that ships with the app, so a scan needs no food server and no connection for the numbers. */
import type { Food, Nutrients } from './types.ts'

const MICRO = ['calcium', 'iron', 'potassium', 'vitC', 'vitD', 'vitB12'] as const
export function parseFoods(text: string): Food[] {
  return text.split('\n').filter(Boolean).map(line => {
    const [code, name, kcal, protein, carbs, fat, fiber, sugar, sodium, ...rest] = line.split('\t') as string[], grams = Number(rest[6]), label = rest[7]
    const per100: Nutrients = { kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat), fiber: Number(fiber), sugar: Number(sugar), sodium: Number(sodium) }
    const micros = Object.fromEntries(MICRO.flatMap((k, i) => (rest[i] ? [[k, Number(rest[i])]] : []))); if (Object.keys(micros).length) per100.micros = micros
    return { source: 'usda', id: code!, name: name!, per100, ...(grams && { servingG: grams }), ...(label && { servingLabel: label }) }
  })
}

const stem = (w: string) => (w.length < 3 ? w : w.replace(/oes$/, 'o').replace(/(?<=[^s])s$/, '').replace(/(ie|y)$/, 'i'))
const set = (words: string) => new Set(words.split(' ').map(stem))
const STOP = set('with without and the in of a an or as ns to no not nfs type form method cooking made from')
const METHOD = set('cooked boiled steamed grilled baked fried roasted sauteed stir broiled')
// words that describe the ordinary version of a food, so a name carrying them is still a plain answer
const PLAIN = set('cooked added fat fresh plain regular eaten peel skin sauce')
const words = (s: string) => s.toLowerCase().normalize('NFD').split(/[^a-z0-9]+/).filter(w => w.length > 1).map(stem).filter(w => !STOP.has(w))

/** What people here call a food, rewritten to what USDA calls it. Each rule may also drop words the USDA name has no room for. */
const OILS = /\b(olive|coconut|sunflower|canola|corn|soybean|peanut|sesame)\b/
const SAID: [when: RegExp, then: (q: string) => string][] = [
  [/\b(daal|dhal|dahl|dal)\b/, q => q.replace(/\b(daal|dhal|dahl)\b/g, 'dal').replace(/\b(lentils?|yellow|red|green|black|moong|mung|masoor|toor|arhar|urad|split|soup|tadka)\b/g, '')],
  [/(?<!sel )\b(chapp?att?i|phulka|roti)s?\b/, q => `bread chappatti roti ${q.replace(/\b(chapp?att?is?|phulkas?|rotis?|bread|whole|wheat|atta|flour|plain|cooked)\b/g, '')}`],
  [/\bmo:?mos?\b/, q => `wonton dumpling pot sticker ${/\bfried\b/.test(q) ? 'fried' : 'steamed'}`],
  [/\b(mutton|goat)\b.*\bcurry\b/, () => 'stewed goat'],
  [/^(?!.*\b(chicken|mutton|goat|fish|egg|beef|pork|lamb|paneer|lentil|dal)\b)(?=.*\b(curry|tarkari)\b)(?=.*\b(potato|aloo|alu|cauliflower|gobh?i|okra|bhindi|pumpkin|tarkari)\b)/, () => 'vegetable curry'],
  [/\boil\b/, q => (OILS.test(q) ? q : /\b(cooking|mustard)\b/.test(q) ? 'vegetable oil' : q)],
  [/\bsaa?g\b/, q => q.replace(/\bsaa?g\b/g, 'mustard greens')],
  [/\b(curd|dahi)\b/, q => `yogurt plain ${q.replace(/\b(curd|dahi|plain)\b/g, '')}`],
  [/\bblack coffee\b/, q => q.replace(/\bblack coffee\b/g, 'coffee brewed')],
  [/\b(coca[- ]?cola|coke|pepsi)\b/, q => q.replace(/\b(coca[- ]?cola|coke|pepsi)\b/g, 'soft drink cola')],
  [/\bomelette\b/, q => q.replace(/\bomelette\b/g, 'omelet')],
  [/\b(oats?|porridge)\b/, q => q.replace(/\b(oats?|porridge)\b/g, 'oatmeal')],
  [/^(?!.*\bfrench\b).*\btoast\b/, q => `bread, ${q.replace(/\b(toast|bread)\b/g, '').replace(/^[\s,]+/, '')} toasted`],
  [/\bchowmein\b/, q => q.replace(/\bchowmein\b/g, 'chow mein')],
  [/\bpoori\b/, q => q.replace(/\bpoori\b/g, 'puri')],
  [/\b(aloo|alu)\b/, q => q.replace(/\b(aloo|alu)\b/g, 'potato')],
  [/\bgobh?i\b/, q => q.replace(/\bgobh?i\b/g, 'cauliflower')],
  [/\bbhindi\b/, q => q.replace(/\bbhindi\b/g, 'okra')],
]
const canonical = (q: string) => SAID.reduce((s, [when, then]) => (when.test(s) ? then(s) : s), q.toLowerCase())

interface Entry { food: Food; words: Set<string>; lead: string[]; text: string }
export interface Index { foods: Food[]; entries: Entry[] }
export const index = (foods: Food[]): Index => ({ foods, entries: foods.map(food => { const text = food.name.toLowerCase(); return { food, text, words: new Set(words(text)), lead: words(text.split(',')[0]!) } }) })

interface Query { words: string[]; raw: string; head: string; main: string[]; total: number }
const weight = (w: string) => (METHOD.has(w) ? 0.3 : 1)
function read(q: string): Query | null {
  const raw = canonical(q), w = [...new Set(words(raw))]; if (!w.length) return null
  // the AI is told to name the main food first, so what comes before the first comma must lead the record too
  const main = raw.includes(',') ? words(raw.split(',')[0]!).filter(x => !METHOD.has(x)) : []
  return { words: w, raw, head: w.find(x => !METHOD.has(x)) ?? w[0]!, main, total: w.reduce((n, x) => n + weight(x), 0) }
}
/** About 1 for the same food, less for each asked word it misses and each unasked word it adds. */
function score(q: Query, e: Entry, has: (w: string) => boolean) {
  let hit = 0; for (const w of q.words) if (has(w)) hit += weight(w)
  if (!hit) return 0
  let s = (hit / q.total) * (has(q.head) ? 1 : 0.4)
  for (const w of e.words) if (!q.words.includes(w)) s -= PLAIN.has(w) ? 0.006 : w === 'raw' ? 0.02 : 0.045
  // cooking oil is listed as its own item, so a plain food must not bring its own fat
  if (!/\b(oil|butter|ghee|fat)\b/.test(q.raw)) { if (e.text.includes('no added fat')) s += 0.05 }
  if (/\b(nfs|ns as to)\b/.test(e.text)) s += 0.015
  if (e.lead.every(w => q.words.includes(w))) s += 0.02
  if (q.main.length && !q.main.some(w => e.lead.includes(w))) s -= 0.12
  if (/\bno noodles\b/.test(e.text)) s -= 0.1
  if (e.text.includes(' with ') && !/\bwith\b/.test(q.raw)) s -= 0.02
  if (e.text.includes('skin not eaten') && !q.words.includes('skin')) s += 0.02
  return s
}
const GOOD = 0.6
/** The one food to use without asking, or nothing when no name is close enough. */
export function match(table: Index, name: string): Food | undefined {
  const q = read(name); if (!q) return
  let best: Food | undefined, top = GOOD
  for (const e of table.entries) { const s = score(q, e, w => e.words.has(w)); if (s > top) { top = s; best = e.food } }
  return best
}
/** The record for a food the AI named: by its database phrase, or failing that by its everyday name. */
export const find = (table: Index, f: { name: string; search: string }) => match(table, f.search) ?? match(table, f.name)
/** What to show for a food that has just been named: calories once its weight has arrived and the table knows it. */
export function preview(table: Index, f: { name: string; search: string; grams?: number }): { name: string; grams?: number; kcal?: number } {
  const food = f.grams ? find(table, f) : undefined
  return { name: f.name, ...(f.grams && { grams: f.grams }), ...(food && { kcal: Math.round((food.per100.kcal * f.grams!) / 100) }) }
}
/** For someone typing: every word counts, and a half-typed word still finds its food. */
export function search(table: Index, text: string, limit = 25): Food[] {
  const q = read(text); if (!q) return []
  const found: { food: Food; s: number }[] = []
  for (const e of table.entries) {
    // the stemmer turns a final y into i, which a half-typed word must not lose its match over
    const has = (w: string) => e.words.has(w) || (w.length > 2 && [...e.words].some(x => x.startsWith(w) || x.startsWith(w.replace(/i$/, 'y'))))
    const s = score(q, e, has); if (s > 0.45) found.push({ food: e.food, s })
  }
  return found.sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.food)
}
