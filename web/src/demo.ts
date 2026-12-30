/** Preview only (`vite build --mode demo`): example data and canned AI replies, kept in memory. Never part of the real app. */
import type { Entry, Food, Item, Meal, Nutrients, Profile, Row } from './core/types'
import { addDays, isoDate, parseDate } from './core/dates'
import { importRows } from './data/db'
import { setBackend } from './services/backend'
import { matchScore } from '../supabase/functions/_shared/foods.ts'

const F: Record<string, [string, number, number, number, number, number, number]> = {
  oats: ['Oatmeal, cooked with milk', 85, 4, 12, 2.4, 1.6, 100], egg: ['Egg, whole, boiled', 155, 12.6, 1.1, 10.6, 0, 50], banana: ['Banana', 89, 1.1, 22.8, 0.3, 2.6, 118],
  rice: ['Rice, white, cooked', 130, 2.7, 28.2, 0.3, 0.4, 158], dal: ['Lentil dal, cooked', 104, 6.5, 14.5, 2.4, 4.2, 200], curry: ['Chicken curry', 126, 12.8, 4.2, 6.5, 0.9, 200],
  chicken: ['Chicken breast, grilled', 165, 31, 0, 3.6, 0, 120], greens: ['Mustard greens, sauteed', 55, 2.6, 5, 3, 2.8, 100], yogurt: ['Greek yogurt, plain', 73, 10, 3.9, 1.9, 0, 170],
  almonds: ['Almonds', 579, 21.2, 21.6, 49.9, 12.5, 28], cucumber: ['Cucumber, raw', 15, 0.7, 3.6, 0.1, 0.5, 60], oil: ['Mustard oil', 884, 0, 0, 100, 0, 14], roti: ['Roti, whole wheat', 297, 9.8, 56, 4.5, 8, 40], apple: ['Apple', 52, 0.3, 13.8, 0.2, 2.4, 180],
}
const foods: Record<string, Food> = Object.fromEntries(Object.entries(F).map(([id, [name, kcal, protein, carbs, fat, fiber, servingG]]) => [id, { source: 'custom', id, name, per100: { kcal, protein, carbs, fat, fiber } satisfies Nutrients, servingG }]))
const item = (k: string, grams: number): Item => ({ id: `${k}${grams}`, name: foods[k]!.name, grams, food: foods[k]! })
const jitter = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 41, 7) - 20
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

export async function samplePhoto(): Promise<Blob> {
  const dots = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join(''), rnd = (i: number, m: number) => ((Math.sin(i * 91.7) * 43758.5) % 1 + 1) % 1 * m
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1250" viewBox="0 0 1000 1250"><defs><radialGradient id="p"><stop offset=".72" stop-color="#fbfaf7"/><stop offset=".8" stop-color="#e4e2dc"/><stop offset=".84" stop-color="#fffefb"/><stop offset="1" stop-color="#dddad2"/></radialGradient><radialGradient id="r"><stop stop-color="#fffdf5"/><stop offset="1" stop-color="#e6dfcb"/></radialGradient><radialGradient id="d"><stop stop-color="#f3bd3a"/><stop offset="1" stop-color="#cf8a18"/></radialGradient><radialGradient id="c"><stop stop-color="#b9481d"/><stop offset="1" stop-color="#7d2811"/></radialGradient><linearGradient id="w" x2="1" y2="1"><stop stop-color="#34516a"/><stop offset="1" stop-color="#1d3345"/></linearGradient></defs>
<rect width="1000" height="1250" fill="url(#w)"/>${dots(9, i => `<path d="M0 ${i * 150 + 40}q500 ${rnd(i, 60) - 30} 1000 0" stroke="#fff" stroke-opacity=".05" stroke-width="26" fill="none"/>`)}
<circle cx="516" cy="664" r="432" fill="#000" opacity=".28"/><circle cx="500" cy="640" r="430" fill="url(#p)"/>
<path d="M250 560q60-170 230-150 170 30 150 180-20 160-190 160-200 0-190-190z" fill="url(#r)"/>${dots(150, i => { const a = rnd(i, 6.28), q = Math.sqrt(rnd(i + 300, 1)) * 150; return `<ellipse cx="${440 + Math.cos(a) * q * 1.1}" cy="${585 + Math.sin(a) * q}" rx="13" ry="4.6" fill="#fffef8" stroke="#d9d0b8" stroke-width="1.4" transform="rotate(${rnd(i + 9, 180)} ${440 + Math.cos(a) * q * 1.1} ${585 + Math.sin(a) * q})"/>` })}
<circle cx="700" cy="500" r="128" fill="#a9adb3"/><circle cx="700" cy="496" r="116" fill="url(#d)"/>${dots(26, i => `<circle cx="${700 + Math.cos(i * 2.4) * rnd(i, 92)}" cy="${496 + Math.sin(i * 2.4) * rnd(i, 92)}" r="${5 + rnd(i, 6)}" fill="#ffd769" opacity=".7"/>`)}${dots(9, i => `<path d="M${660 + rnd(i, 90)} ${450 + rnd(i + 4, 90)}q12-18 24 0-12 12-24 0z" fill="#3f8a35"/>`)}
<path d="M560 720q120-70 220 10 70 110-60 200-150 60-230-40-20-110 70-170z" fill="url(#c)"/>${dots(7, i => `<path d="M${570 + (i % 3) * 68} ${752 + Math.floor(i / 3) * 56}q34-32 64-4 14 40-22 48-46 6-42-44z" fill="#cf6f34" stroke="#8b3514" stroke-width="5"/>`)}${dots(8, i => `<circle cx="${570 + rnd(i, 180)}" cy="${750 + rnd(i + 3, 150)}" r="7" fill="#4b9a3d"/>`)}
<path d="M300 800q70-60 140 0 60 80-10 140-100 40-160-30-20-70 30-110z" fill="#2f6b2c"/>${dots(16, i => `<path d="M${290 + rnd(i, 130)} ${810 + rnd(i + 5, 110)}q26-22 40 6-22 22-40-6z" fill="${i % 2 ? '#478c3b' : '#235420'}"/>`)}
${dots(5, i => `<g transform="translate(${215 + i * 12} ${600 + i * 44})"><circle r="38" fill="#6fae52"/><circle r="32" fill="#dff0c4"/><circle r="15" fill="#c6e3a0"/></g>`)}
<g transform="translate(70 270) rotate(-7)"><rect x="0" y="240" width="26" height="560" rx="13" fill="#d7dade"/><ellipse cx="13" cy="150" rx="50" ry="112" fill="#e8eaed"/><ellipse cx="9" cy="140" rx="32" ry="86" fill="#c4c9cf"/></g></svg>`
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode()
  const c = document.createElement('canvas'); c.width = 1000; c.height = 1250; c.getContext('2d')!.drawImage(img, 0, 0)
  return new Promise(r => c.toBlob(b => r(b!), 'image/jpeg', 0.9))
}
export async function startDemo() {
  const today = isoDate(), rows: Row[] = []
  const profile: Profile = { goal: 'lose', sex: 'female', age: 31, heightCm: 168, activity: 'light', startKg: 78, goalKg: 68, targets: { kcal: 1850, protein: 125, carbs: 195, fat: 62, fiber: 28 }, diets: [], allergens: ['peanuts'], stepGoal: 8000, kitchen: { styles: ['nepali', 'indian'], people: 4 } }
  rows.push({ collection: 'profile', id: 'me', data: profile, updatedAt: 1, deleted: 0 })
  const add = (date: string, meal: Meal, name: string, items: Item[], h: number) => rows.push({ collection: 'entry', id: `${date}-${meal}-${name}`, data: { date, meal, name, items, loggedAt: parseDate(date).getTime() + (h * 60 + jitter(date + meal)) * 6e4, at: h * 60 + jitter(date + meal), origin: 'scan' } satisfies Entry, updatedAt: 1, deleted: 0 })
  for (let i = 118; i >= 0; i--) {
    // the older weeks are patchier, so the calendar has something to show
    const d = addDays(today, -i), old = Math.floor(i / 30), wk = [0, 6].includes(parseDate(d).getDay()), luck = jitter(`${d}x`) + 20, v = [0, 30, -20, 45, 10, -35, 60][i % 7]! + old * (jitter(d) * 2); if (i === 9 || i === 21 || (old && luck < old * 5)) continue
    add(d, 'breakfast', i % 2 ? 'Oats with banana' : 'Eggs and roti', i % 2 ? [item('oats', 260 + v), item('banana', 118)] : [item('egg', 100), item('roti', 80)], wk ? 9.75 : 8.1)
    add(d, 'lunch', i % 3 ? 'Chicken curry and rice' : 'Dal, rice and greens', i % 3 ? [item('curry', 210 + v), item('rice', 180 + v)] : [item('dal', 260), item('rice', 200 + v), item('greens', 90)], 13)
    if (i) { if (!old || luck > 12) add(d, 'dinner', 'Grilled chicken, rice, cucumber', [item('chicken', 170 + v), item('rice', 160 + v), item('cucumber', 80)], 19.5); add(d, 'snack', 'Yogurt and almonds', [item('yogurt', 170), item('almonds', 20)], 16.5) }
    else add(d, 'snack', 'Apple', [item('apple', 180)], 16)
  }
  for (let i = 118; i >= 0; i--) rows.push({ collection: 'day', id: addDays(today, -i), data: { date: addDays(today, -i), ...(i && { training: [1, 2, 4, 6].includes(parseDate(addDays(today, -i)).getDay()) ? 'gym' : 'rest' }), steps: i ? 5200 + ((i * 2741) % 5600) : 3140 }, updatedAt: 1, deleted: 0 })
  for (let i = 84; i >= 0; i -= 3) rows.push({ collection: 'weight', id: addDays(today, -i), data: { date: addDays(today, -i), kg: Math.round((73.6 + i * 0.052 + Math.sin(i * 1.7) * 0.45) * 10) / 10 }, updatedAt: 1, deleted: 0 })
  for (const [i, girths] of [[60, { waist: 84, neck: 33, hips: 104, chest: 96, arm: 30.5, thigh: 60 }], [32, { waist: 82, neck: 32.8, hips: 103, thigh: 59.4 }], [4, { waist: 79.5, neck: 32.5, hips: 101.5, chest: 94, shoulders: 106, arm: 29.8, forearm: 24.6, thigh: 58, calf: 37 }]] as const) rows.push({ collection: 'body', id: addDays(today, -i), data: { date: addDays(today, -i), girths }, updatedAt: 1, deleted: 0 })
  const quick = (id: string, name: string, items: Item[], usual = false) => rows.push({ collection: 'meal', id, data: { name, items, quick: true, ...(usual && { usual }) }, updatedAt: 1, deleted: 0 })
  quick('q1', '2 boiled eggs', [item('egg', 100)], true); quick('q2', 'Greek yogurt', [item('yogurt', 170)], true); quick('q3', 'Banana', [item('banana', 118)])
  for (let i = 6; i >= 0; i--) for (let g = 0; g < (i ? 5 + (i * 3) % 4 : 3); g++) { const d = addDays(today, -i), at = 480 + g * 110; rows.push({ collection: 'water', id: `w${i}-${g}`, data: { date: d, ml: g % 3 === 2 ? 350 : 250, at, loggedAt: parseDate(d).getTime() + at * 6e4 }, updatedAt: 1, deleted: 0 }) }
  rows.push({ collection: 'watergoal', id: 'me', data: { ml: 2000, sizes: [{ name: 'Glass', ml: 250 }, { name: 'Mug', ml: 350 }, { name: 'Bottle', ml: 500 }] }, updatedAt: 1, deleted: 0 })
  rows.push({ collection: 'meal', id: 'm1', data: { name: 'Dal bhat, my usual', items: [item('dal', 220), item('rice', 200), item('greens', 80)] }, updatedAt: 1, deleted: 0 })
  // what Today shows goes in before the first paint, the rest of the month right after it
  const soon = (r: Row) => !('date' in r.data) || (r.collection !== 'weight' && r.data.date >= addDays(today, -8) && (r.collection === 'entry' || r.data.date === today))
  await importRows(rows.filter(soon))
  setTimeout(() => void importRows(rows.filter(r => !soon(r))), 1200)
  const seen = (name: string, search: string, grams: number, lo: number, hi: number, confidence: number, uncertain = false) => ({ name, search, grams, gramsMin: lo, gramsMax: hi, method: 'boiled' as const, confidence, uncertain })
  const find = (q: string) => Object.values(foods).map(f => ({ f, s: matchScore(q, f.name) })).filter(x => x.s > 0.2).sort((a, b) => b.s - a.s).map(x => x.f)
  setBackend({
    wake() {},
    async scan(_i, _n, _p, onFound) {
      const r = { remaining: 4, result: { dish: 'Dal bhat with chicken curry', question: 'How much oil went into the curry?', items: [seen('White rice', 'rice, white, cooked', 190, 150, 240, 0.93), seen('Yellow dal', 'dal, lentil, cooked', 180, 140, 220, 0.88), seen('Chicken curry', 'chicken curry', 200, 160, 260, 0.84), seen('Sauteed greens', 'greens, mustard, sauteed', 90, 60, 120, 0.71), seen('Cucumber', 'cucumber, raw', 50, 35, 70, 0.95), seen('Cooking oil', 'oil, mustard', 12, 5, 20, 0.45, true)] } }
      await wait(600); for (let i = 1; i <= r.result.items.length; i++) { onFound?.(r.result.items.slice(0, i).map(x => x.name)); await wait(180) }
      return r
    },
    async body() { await wait(1400); return { remaining: 2, result: { low: 23, high: 31 } } },
    async matchFoods(names) { await wait(700); return names.map(n => find(n)[0] ?? null) },
    async searchFoods(q) { await wait(350); return find(q) },
    async coach(m, _c, onText) {
      const q = m.at(-1)!.text.toLowerCase(), r = { remaining: 9, result: { text: /week/.test(q) ? 'This is an example reply. Your week was steady: calories stayed close to target and your weight trend is still going down.\n\nProtein is the one to watch. Lunch is usually the lowest meal, so start there.' : 'This is an example reply. Grilled chicken with a cup of rice and cucumber fits what you have left, and covers most of the protein.\n\nIf you want something lighter, try Greek yogurt with an apple and a few almonds.' } }
      await wait(500); for (let i = 1; i * 6 < r.result.text.length; i++) { onText?.(r.result.text.slice(0, i * 6)); await wait(24) }
      return r
    },
  })
}
