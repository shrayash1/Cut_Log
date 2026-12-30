import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { index, type Index, match, parseFoods, preview, search } from '../src/core/foodMatch.ts'

let table: Index
beforeAll(() => { table = index(parseFoods(readFileSync(new URL('../src/assets/usda-foods.txt', import.meta.url), 'utf8'))) })
const name = (q: string) => match(table, q)?.name

describe('the USDA table on the device', () => {
  test('holds the foods, with their published numbers per 100 g', () => {
    expect(table.foods.length).toBeGreaterThan(5000)
    const dal = match(table, 'dal')!
    expect(dal).toMatchObject({ source: 'usda', id: '41305050', name: 'Dal', servingG: 240, servingLabel: '1 cup' })
    expect(dal.per100).toMatchObject({ kcal: 145, protein: 8.6, fiber: 7.5, sodium: 309 }); expect(dal.per100.micros).toMatchObject({ iron: 3.17 })
  })
})
describe('names as the AI gives them find the right food', () => {
  test.each([
    // the AI lists cooking oil as its own item, so a plain food must not carry fat a second time
    ['rice, white, cooked', 'Rice, white, cooked, no added fat'],
    ['cooked white rice', 'Rice, white, cooked, no added fat'],
    ['egg, whole, boiled', 'Egg, whole, boiled or poached'],
    ['chicken curry', 'Chicken curry'],
    ['vegetable curry', 'Vegetable curry'],
    ['banana, raw', 'Banana, raw'],
    ['apple', 'Apple, raw'],
    ['naan', 'Bread, naan'],
    ['bread, white', 'Bread, white'],
    ['samosa', 'Samosa'],
    ['chicken biryani', 'Biryani with chicken'],
    ['milk, whole', 'Milk, whole'],
    ['vegetable oil', 'Vegetable oil, NFS'],
    ['cookie, chocolate chip', 'Cookie, chocolate chip'],
    ['french fries', 'Potato, french fries, NFS'],
    ['mustard greens, sauteed', 'Mustard greens, fresh, cooked, no added fat'],
    ['idli', 'Idli'],
    ['paneer', 'Cheese, paneer'],
  ])('%s', (q, want) => expect(name(q)).toBe(want))

  test('South Asian words for foods USDA lists in English', () => {
    expect(name('dal, lentil, cooked')).toBe('Dal'); expect(name('yellow daal')).toBe('Dal')
    expect(name('roti')).toBe('Bread, chappatti or roti'); expect(name('chapati, whole wheat')).toBe('Bread, chappatti or roti')
    expect(name('momo, chicken, steamed')).toBe('Wonton, dumpling or pot sticker, steamed')
    expect(name('saag, cooked')).toBe('Mustard greens, fresh, cooked, no added fat')
    expect(name('yogurt, plain')).toMatch(/^Yogurt, .*plain/); expect(name('curd')).toMatch(/^Yogurt, .*plain/)
  })
  test.each([
    ['black coffee', 'Coffee, brewed'],
    ['coca cola', 'Soft drink, cola'],
    ['omelette', 'Egg omelet or scrambled egg, no added fat'],
    ['toast, whole wheat', 'Bread, whole wheat, toasted'],
    ['chow mein, chicken', 'Chicken or turkey chow mein or chop suey with noodles'],
    ['buff momo', 'Wonton, dumpling or pot sticker, steamed'],
    ['momo, chicken, fried', 'Wonton, dumpling or pot sticker, fried'],
    ['mutton curry', 'Stewed goat, Puerto Rican style'],
    ['potato curry', 'Vegetable curry'],
    ['cauliflower and potato curry', 'Vegetable curry'],
    ['aloo gobi tarkari', 'Vegetable curry'],
    ['oil, mustard', 'Vegetable oil, NFS'],
    ['oil, cooking', 'Vegetable oil, NFS'],
  ])('everyday: %s', (q, want) => expect(name(q)).toBe(want))
  test('the main food, named first, is not swapped for a dish that only contains it', () => {
    expect(name('chicken, fried')).toMatch(/^Chicken, .*fried/); expect(name('oats, cooked')).toMatch(/^Oatmeal/)
  })
  test('a sweet fried ring bread is not a flat roti', () => expect(name('sel roti')).toBeUndefined())
  test('a more specific query is honoured', () => {
    expect(name('yogurt, greek, plain')).toBe('Yogurt, Greek, NS as to type of milk, plain')
    expect(name('rice, brown, cooked')).toMatch(/^Rice, brown/)
    expect(name('chicken breast, grilled')).toMatch(/^Chicken breast, grilled without sauce, skin not eaten/)
    expect(name('egg, whole, fried with oil')).toBe('Egg, whole, fried with oil')
  })
  test('no good match is null, never a guess', () => { expect(name('martian stew of zorblax')).toBeUndefined(); expect(name('')).toBeUndefined() })
  test('search lists the closest first', () => {
    expect(search(table, 'paneer').map(f => f.name).slice(0, 2)).toContain('Cheese, paneer')
    expect(search(table, 'biry').length).toBeGreaterThan(0) // while still typing
    expect(search(table, 'zzzz')).toEqual([])
  })
})
describe('what shows while the AI is still answering', () => {
  test('calories as soon as a food has its name and weight', () => {
    const rice = { name: 'White rice', search: 'rice, white, cooked' }
    expect(preview(table, { ...rice, grams: 180 })).toEqual({ name: 'White rice', grams: 180, kcal: 232 })
    expect(preview(table, rice)).toEqual({ name: 'White rice' })
    expect(preview(table, { name: 'Zorblax', search: 'martian zorblax', grams: 50 })).toEqual({ name: 'Zorblax', grams: 50 })
  })
  test('the everyday name is tried when the search phrase finds nothing', () => expect(preview(table, { name: 'Dal', search: 'zorblax', grams: 100 })).toMatchObject({ kcal: 145 }))
})
