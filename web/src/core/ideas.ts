/** Home cooking ideas sized to what is left of the day. Values are typical home-recipe estimates and are labelled that way everywhere. */
import { sumItems } from './nutrition'
import type { Food, Item, Meal, Nutrients, Profile, Style } from './types'

export const STYLES: Record<Style, string> = { nepali: 'Nepali', indian: 'Indian', asian: 'East and Southeast Asian' }
/** per 100 g as eaten: kcal, protein, carbs, fat, fiber; then what it contains; then the uncooked form and how much of it makes 100 g */
type Row = [name: string, kcal: number, protein: number, carbs: number, fat: number, fiber: number, tags?: string, raw?: [string, number]]
const I: Record<string, Row> = {
  rice: ['Rice, cooked', 130, 2.7, 28.2, 0.3, 0.4, '', ['Rice, uncooked', 0.36]], brown: ['Brown rice, cooked', 123, 2.7, 25.6, 1, 1.6, '', ['Brown rice, uncooked', 0.38]],
  dal: ['Dal, cooked with tempering', 104, 6.5, 14.5, 2.4, 4.2, '', ['Lentils, uncooked', 0.3]], rajma: ['Rajma curry', 118, 6.4, 16, 3.3, 5, '', ['Kidney beans, uncooked', 0.3]], chole: ['Chickpea curry', 138, 6.6, 19, 4.2, 5.4, '', ['Chickpeas, uncooked', 0.33]], kwati: ['Kwati, mixed bean soup', 96, 6.3, 13, 2.1, 4.6, '', ['Mixed beans, uncooked', 0.27]],
  roti: ['Roti, whole wheat', 280, 9.6, 53, 4.2, 7.6, 'gluten', ['Whole wheat flour', 0.68]], dhindo: ['Dhindo, millet or buckwheat', 118, 3.2, 24.5, 0.9, 2.8, '', ['Millet or buckwheat flour', 0.32]], chiura: ['Chiura, beaten rice', 350, 6.6, 77.5, 1.2, 1.8], poha: ['Poha, cooked with vegetables', 150, 2.9, 25, 4.3, 1.6, '', ['Beaten rice', 0.33]], idli: ['Idli', 134, 4.4, 27.2, 0.5, 1.3], dosa: ['Dosa, plain', 178, 4.2, 29.5, 4.6, 1.4], upma: ['Vegetable upma', 124, 3.3, 18.5, 4, 1.6, 'gluten mustard', ['Semolina', 0.25]],
  tarkari: ['Seasonal vegetable tarkari', 78, 2.2, 9.4, 3.7, 2.7, 'mustard', ['Mixed vegetables', 0.95]], saag: ['Saag, mustard greens', 55, 2.6, 5, 3, 2.8, 'mustard', ['Mustard greens', 1.3]], alootama: ['Aloo tama, potato and bamboo shoot', 74, 2.8, 10.6, 2.4, 2.4], gundruk: ['Gundruk soup', 38, 2.4, 4.4, 1.2, 1.6, 'soybeans mustard'], achar: ['Tomato achar', 52, 1.3, 6.4, 2.5, 1.5, 'mustard'], sambar: ['Sambar', 62, 3, 9.2, 1.5, 2.6, 'mustard'], salad: ['Cucumber, tomato and onion salad', 24, 0.9, 5, 0.2, 1.3],
  chicken: ['Chicken curry', 126, 12.8, 4.2, 6.5, 0.9, 'meat', ['Chicken, raw', 0.75]], tandoori: ['Tandoori chicken', 156, 24.5, 3.2, 5, 0.4, 'meat milk', ['Chicken, raw', 1.3]], sekuwa: ['Chicken sekuwa', 172, 27, 2.4, 6, 0.4, 'meat mustard', ['Chicken, raw', 1.35]], fish: ['Fish curry', 121, 14.2, 3.9, 5.4, 0.7, 'fish mustard', ['White fish, raw', 0.8]], egg: ['Egg, boiled', 155, 12.6, 1.1, 10.6, 0, 'eggs'], bhurji: ['Egg bhurji', 172, 11.6, 3.6, 12.4, 0.8, 'eggs', ['Eggs', 0.9]], paneer: ['Palak paneer', 158, 8.4, 5.8, 11.6, 2.2, 'milk', ['Paneer', 0.4]], yogurt: ['Yogurt, plain', 61, 3.5, 4.7, 3.3, 0, 'milk'], chilla: ['Moong dal chilla', 172, 9.8, 22.5, 4.8, 4.2, '', ['Moong dal, uncooked', 0.42]],
  bhatmas: ['Roasted soybeans, bhatmas sadeko', 420, 33, 27, 22, 12, 'soybeans mustard'], momoc: ['Chicken momo, steamed', 186, 11.4, 20.5, 6.4, 1.2, 'meat gluten soybeans'], momov: ['Vegetable momo, steamed', 152, 5.2, 24.5, 3.7, 2.2, 'gluten soybeans'], thukpa: ['Chicken thukpa', 78, 5.6, 9.2, 2.1, 0.8, 'meat gluten soybeans'], khichdi: ['Khichdi, rice and moong dal', 112, 4.4, 18.2, 2.4, 1.9, '', ['Rice and moong dal, uncooked', 0.28]], chatamari: ['Chatamari with egg', 178, 8.2, 22.8, 5.9, 1.2, 'eggs'], curdrice: ['Curd rice', 112, 3.6, 17.4, 3, 0.5, 'milk mustard'], sprouts: ['Sprout chaat', 88, 6.2, 14.2, 0.9, 4.2], peanuts: ['Peanuts, roasted', 585, 24.4, 21, 49.7, 8.4, 'peanuts'], makhana: ['Roasted makhana', 380, 9.4, 71, 6.5, 8], chana: ['Roasted chana', 368, 20.5, 58, 6, 16],
  banana: ['Banana', 89, 1.1, 22.8, 0.3, 2.6], mango: ['Mango', 60, 0.8, 15, 0.4, 1.6], tea: ['Milk tea, little sugar', 42, 1.4, 5.6, 1.5, 0, 'milk'],
  stirc: ['Chicken and vegetable stir-fry', 112, 12.8, 5.6, 4.2, 1.6, 'meat soybeans gluten', ['Chicken and vegetables, raw', 1.15]], stirt: ['Tofu and vegetable stir-fry', 104, 7.6, 6.8, 5.6, 2.2, 'soybeans gluten', ['Tofu and vegetables', 1.1]], friedrice: ['Egg fried rice with vegetables', 158, 5.4, 23.5, 4.7, 1.1, 'eggs soybeans gluten', ['Rice, uncooked', 0.24]], salmon: ['Miso-glazed salmon', 198, 21.4, 4, 10.6, 0.2, 'fish soybeans', ['Salmon, raw', 1.25]], bibimbap: ['Bibimbap with egg and tofu', 128, 5.8, 17.6, 3.9, 1.8, 'eggs soybeans sesame-seeds gluten'], pho: ['Chicken pho', 62, 5.2, 7.8, 1.1, 0.4, 'meat fish'], basil: ['Thai basil chicken', 148, 16.4, 5.2, 6.8, 0.8, 'meat fish soybeans', ['Chicken mince, raw', 1.1]], noodle: ['Vegetable and tofu noodle soup', 72, 3.8, 10, 1.9, 1.1, 'gluten soybeans'], edamame: ['Edamame', 121, 11.9, 8.9, 5.2, 5.2, 'soybeans'], congee: ['Rice congee', 48, 1.1, 10.3, 0.2, 0.2, '', ['Rice, uncooked', 0.13]], soba: ['Soba noodles, cooked', 99, 5.1, 21.4, 0.1, 1.2, 'gluten', ['Soba, uncooked', 0.4]], rolls: ['Prawn rice-paper rolls', 108, 6.8, 17, 1.2, 1, 'crustaceans'], kimchi: ['Kimchi', 18, 1.1, 3, 0.4, 1.8, 'fish'], bokchoy: ['Bok choy with garlic', 36, 1.7, 2.8, 2.3, 1.2], misosoup: ['Miso soup with tofu', 36, 2.7, 3, 1.4, 0.6, 'soybeans fish'], tofu: ['Pan-seared tofu', 158, 15.5, 3.4, 9.6, 1.4, 'soybeans'],
}
export interface Dish { id: string; name: string; style: Style; meals: Meal[]; parts: [ingredient: string, grams: number][]; note: string }
const B: Meal[] = ['breakfast'], LD: Meal[] = ['lunch', 'dinner'], S: Meal[] = ['snack'], BS: Meal[] = ['breakfast', 'snack']
const d = (style: Style, id: string, name: string, meals: Meal[], parts: Record<string, number>, note: string): Dish => ({ id, name, style, meals, parts: Object.entries(parts), note })
/** The first part is the staple, which grows or shrinks to fit the day. */
export const DISHES: Dish[] = [
  d('nepali', 'dal-bhat', 'Dal bhat tarkari', LD, { rice: 200, dal: 220, tarkari: 120, saag: 80, achar: 30 }, 'A second ladle of dal adds protein for few calories.'),
  d('nepali', 'dal-bhat-chicken', 'Dal bhat with chicken', LD, { rice: 180, dal: 160, chicken: 160, saag: 80, achar: 30 }, 'Take the pieces and leave some of the oil in the pot.'),
  d('nepali', 'dhindo', 'Dhindo with gundruk and chicken', LD, { dhindo: 260, gundruk: 200, chicken: 150, achar: 30 }, 'Slower to digest than white rice, so it keeps you full.'),
  d('nepali', 'aloo-tama', 'Aloo tama with rice', LD, { rice: 180, alootama: 300, egg: 50, achar: 20 }, 'Black-eyed peas in the tama add more protein.'),
  d('nepali', 'kwati', 'Kwati with rice', LD, { rice: 150, kwati: 350, saag: 80 }, 'Nine beans in one bowl, with plenty of fiber.'),
  d('nepali', 'momo-chicken', 'Chicken momo, 8 pieces', [...LD, 'snack'], { momoc: 240, achar: 60 }, 'Steamed instead of fried saves around 200 kcal.'),
  d('nepali', 'momo-veg', 'Vegetable momo with soybeans', [...LD, 'snack'], { momov: 240, bhatmas: 25, achar: 60 }, 'Soybeans on the side make up the protein.'),
  d('nepali', 'thukpa', 'Chicken thukpa with an egg', LD, { thukpa: 550, egg: 50 }, 'Add greens at the end so they stay bright.'),
  d('nepali', 'sekuwa', 'Chicken sekuwa with chiura', [...LD, 'snack'], { chiura: 50, sekuwa: 170, salad: 120, achar: 40 }, 'Mostly protein. Go easy on the chiura.'),
  d('nepali', 'fish-rice', 'Fish curry, saag and rice', LD, { rice: 180, fish: 200, saag: 100 }, 'Any river fish or rohu works.'),
  d('nepali', 'jaulo', 'Jaulo with yogurt', ['breakfast', ...LD], { khichdi: 330, yogurt: 120, achar: 20 }, 'Soft and simple, good on a tired day.'),
  d('nepali', 'roti-egg', 'Roti, tarkari and an egg', ['breakfast', ...LD], { roti: 80, tarkari: 150, egg: 100 }, 'Two eggs here cover a fifth of most protein targets.'),
  d('nepali', 'chatamari', 'Chatamari with egg', BS, { chatamari: 160, achar: 40 }, 'Use a non-stick pan and hardly any oil.'),
  d('nepali', 'chiura-dahi', 'Chiura with yogurt and banana', BS, { chiura: 50, yogurt: 200, banana: 100 }, 'Ready in two minutes.'),
  d('nepali', 'bhatmas', 'Bhatmas sadeko with chiura', S, { chiura: 20, bhatmas: 35, salad: 60 }, 'A snack with real protein.'),
  d('indian', 'roti-sabzi', 'Roti, sabzi and dahi', LD, { roti: 90, tarkari: 200, dal: 150, yogurt: 100 }, 'Skip the extra ghee on the roti and add another spoon of dal.'),
  d('indian', 'rajma', 'Rajma chawal', LD, { rice: 180, rajma: 260, salad: 100 }, 'Beans and rice together give a complete protein.'),
  d('indian', 'chole', 'Chole with roti', LD, { roti: 80, chole: 240, salad: 120 }, 'Roti instead of bhature saves about 300 kcal.'),
  d('indian', 'palak-paneer', 'Palak paneer with roti', LD, { roti: 80, paneer: 230, salad: 100 }, 'Use half the cream. Spinach carries it.'),
  d('indian', 'tandoori', 'Tandoori chicken with roti', LD, { roti: 80, tandoori: 200, salad: 150, yogurt: 60 }, 'One of the leanest things on an Indian menu.'),
  d('indian', 'bhurji', 'Egg bhurji with roti', ['breakfast', ...LD], { roti: 80, bhurji: 160, salad: 80 }, 'One whole egg plus whites cuts the fat.'),
  d('indian', 'fish-curry', 'Fish curry with rice', LD, { rice: 180, fish: 220, tarkari: 100 }, 'Bengali, Goan or Kerala style all fit.'),
  d('indian', 'khichdi', 'Khichdi with dahi and salad', LD, { khichdi: 350, yogurt: 120, salad: 80 }, 'One pot, twenty minutes.'),
  d('indian', 'idli', 'Idli sambar', ['breakfast', 'dinner', 'snack'], { idli: 150, sambar: 250 }, 'Steamed, light and easy on the stomach.'),
  d('indian', 'dosa', 'Dosa with sambar', ['breakfast', 'dinner'], { dosa: 130, sambar: 250, egg: 50 }, 'An egg on the dosa adds 6 g of protein.'),
  d('indian', 'chilla', 'Moong dal chilla', BS, { chilla: 170, yogurt: 100 }, 'Batter keeps two days in the fridge.'),
  d('indian', 'poha', 'Poha with peanuts', BS, { poha: 200, peanuts: 12, yogurt: 100 }, 'Peas and an egg make it a full breakfast.'),
  d('indian', 'upma', 'Vegetable upma', B, { upma: 240, yogurt: 100 }, 'Roast the semolina first so it stays fluffy.'),
  d('indian', 'sprouts', 'Sprout chaat', S, { sprouts: 200, salad: 60 }, 'Lemon and chaat masala do all the work.'),
  d('indian', 'chana', 'Roasted chana and chai', S, { chana: 35, tea: 150 }, 'Crunchy, cheap and filling.'),
  d('asian', 'stir-chicken', 'Chicken stir-fry with rice', LD, { rice: 180, stirc: 280 }, 'Hot pan, small batches, one spoon of oil.'),
  d('asian', 'stir-tofu', 'Tofu stir-fry with brown rice', LD, { brown: 180, stirt: 300 }, 'Press the tofu for ten minutes so it browns.'),
  d('asian', 'salmon', 'Miso salmon, rice and bok choy', LD, { rice: 160, salmon: 140, bokchoy: 120 }, 'Ten minutes under the grill.'),
  d('asian', 'bibimbap', 'Bibimbap with egg and tofu', LD, { bibimbap: 420, kimchi: 40 }, 'Stir the gochujang in a little at a time.'),
  d('asian', 'basil', 'Thai basil chicken with rice', LD, { rice: 170, basil: 180, salad: 80 }, 'Plenty of basil, and fish sauce instead of salt.'),
  d('asian', 'pho', 'Chicken pho', ['breakfast', ...LD], { pho: 650, salad: 40 }, 'Big bowl, few calories, lots of broth.'),
  d('asian', 'noodle-soup', 'Tofu noodle soup', LD, { noodle: 520, tofu: 80 }, 'Good for using up vegetables.'),
  d('asian', 'fried-rice', 'Egg fried rice', LD, { friedrice: 300, egg: 50, bokchoy: 80 }, "Yesterday's rice fries better."),
  d('asian', 'congee', 'Congee with eggs', B, { congee: 450, egg: 100, bokchoy: 60 }, 'Ginger and spring onion on top.'),
  d('asian', 'tofu-rice', 'Rice, tofu and miso soup', ['breakfast', ...LD], { rice: 150, tofu: 130, misosoup: 250 }, 'A Japanese breakfast that works at any hour.'),
  d('asian', 'soba', 'Soba with egg and edamame', LD, { soba: 220, egg: 50, edamame: 100 }, 'Good cold in summer.'),
  d('asian', 'rolls', 'Prawn rice-paper rolls', [...LD, 'snack'], { rolls: 220, edamame: 60 }, 'Dip in chilli and lime, not peanut sauce, to keep them light.'),
  d('asian', 'edamame', 'Edamame', S, { edamame: 130 }, 'Straight from the freezer to the pot.'),
  d('asian', 'mango-tofu', 'Rice congee with mango', BS, { congee: 250, mango: 150, edamame: 40 }, 'Soft, sweet and quick.'),
]
const food = (k: string): Food => { const [name, kcal, protein, carbs, fat, fiber, tags] = I[k]!; return { source: 'custom', id: `idea:${k}`, name, per100: { kcal, protein, carbs, fat, fiber } satisfies Nutrients, allergens: (tags ?? '').split(' ').filter(t => t && t !== 'meat') } }
export const dishItems = (dish: Dish, staple = 1): Item[] => dish.parts.map(([k, g], i) => ({ id: `${dish.id}-${k}`, name: I[k]![0], grams: i ? g : Math.round((g * staple) / 5) * 5, food: food(k) }))
export const isEstimate = (i: Item) => !!i.food?.id.startsWith('idea:')

const ANIMAL = /\b(meat|fish|crustaceans)\b/
function suits(dish: Dish, p: Profile) {
  const tags = dish.parts.map(([k]) => I[k]![6] ?? '').join(' '), diet = (id: string) => p.diets.includes(id), n = sumItems(dishItems(dish))
  if (p.allergens.some(a => tags.split(' ').includes(a))) return false
  if ((diet('vegetarian') || diet('vegan')) && ANIMAL.test(tags)) return false
  if (diet('vegan') && /\b(milk|eggs)\b/.test(tags)) return false
  if (diet('gluten-free') && /\bgluten\b/.test(tags)) return false
  if (diet('lactose-free') && /\bmilk\b/.test(tags)) return false
  if (diet('keto') && n.carbs > 20) return false
  if (diet('low-carb') && n.carbs > 50) return false
  return true
}
const SHARE: Record<Meal, number> = { breakfast: 0.25, lunch: 0.33, dinner: 0.32, snack: 0.1 }, MIN: Record<Meal, number> = { breakfast: 250, lunch: 300, dinner: 300, snack: 100 }
/** What one meal can use while leaving room for the others still to come. */
export function mealBudget(meal: Meal, left: { kcal: number; protein: number }, logged: Set<Meal>) {
  const open = (Object.keys(SHARE) as Meal[]).filter(m => m === meal || !logged.has(m)).reduce((n, m) => n + SHARE[m], 0), part = SHARE[meal] / open
  return { kcal: Math.max(MIN[meal], Math.round(left.kcal * part)), protein: Math.max(0, Math.round(left.protein * part)) }
}
export interface Idea { dish: Dish; items: Item[]; kcal: number; protein: number }
export function ideas(p: Profile, meal: Meal, want: { kcal: number; protein: number }, count = 6): Idea[] {
  const styles = p.kitchen?.styles.length ? p.kitchen.styles : (Object.keys(STYLES) as Style[])
  const scored = DISHES.filter(x => styles.includes(x.style) && x.meals.includes(meal) && suits(x, p)).map(dish => {
    const base = sumItems(dishItems(dish)), staple = sumItems(dishItems(dish).slice(0, 1)).kcal, f = Math.min(1.35, Math.max(0.6, 1 + (want.kcal - base.kcal) / Math.max(1, staple))), items = dishItems(dish, f), n = sumItems(items)
    return { dish, items, kcal: n.kcal, protein: n.protein, off: Math.abs(n.kcal - want.kcal) / want.kcal + Math.max(0, want.protein - n.protein) / Math.max(20, want.protein) * 0.6 }
  }).sort((a, b) => a.off - b.off)
  // take the best of each chosen style in turn, so one cuisine doesn't fill the list
  const by = styles.map(s => scored.filter(x => x.dish.style === s)), out: Idea[] = []
  for (let i = 0; out.length < count && by.some(l => i < l.length); i++) for (const l of by) if (l[i] && out.length < count) { const { off: _off, ...x } = l[i]!; out.push(x) }
  return out
}
/** What to weigh out for everyone at home, uncooked where people measure it that way. */
export function forHousehold(dish: Dish, people: number, items = dishItems(dish)) {
  return dish.parts.map(([k], i) => { const raw = I[k]![7], g = items[i]!.grams! * people; return { name: raw ? raw[0] : I[k]![0], grams: Math.round((g * (raw ? raw[1] : 1)) / 5) * 5 } })
}
