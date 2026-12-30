import type { Girths } from './body'
/** Amounts per item or per 100 g. A missing field means "not known", never zero. */
export interface Nutrients {
  kcal: number; protein: number; carbs: number; fat: number
  fiber?: number; sugar?: number
  /** milligrams */
  sodium?: number
  /** keyed by MICROS id, in the unit listed there */
  micros?: Record<string, number>
}
export type FoodSource = 'usda' | 'off' | 'custom'
export interface Food {
  source: FoodSource
  id: string
  name: string
  brand?: string
  per100: Nutrients
  servingG?: number
  servingLabel?: string
  /** allergen ids the source declares; undefined when the source says nothing */
  allergens?: string[]
}
/** Either `food` + `grams` (database-backed) or `manual` (typed in or imported). */
export interface Item {
  id: string
  name: string
  grams?: number
  food?: Food
  manual?: Nutrients
}
export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const
export type Meal = (typeof MEALS)[number]
export interface Entry {
  date: string
  meal: Meal
  name: string
  items: Item[]
  /** small data-URL thumbnail */
  photo?: string
  loggedAt: number
  /** local minutes since midnight when it was logged; stays true after travelling */
  at?: number
  origin: 'manual' | 'search' | 'scan' | 'saved' | 'import'
}
export interface SavedMeal {
  name: string; items: Item[]; photo?: string
  /** shown as a one-tap button on Today */
  quick?: boolean
  /** part of "the usual", logged together */
  usual?: boolean
}
export interface Water { date: string; ml: number; at: number; loggedAt: number }
/** `ml` is missing until the person chooses a goal: there is no amount that suits everyone. */
export interface WaterGoal { ml?: number; sizes: { name: string; ml: number }[] }
export type ReminderKind = Meal | 'water' | 'weekly' | 'morning' | 'evening'
/** Times are local minutes since midnight. */
export interface MealReminder { on: boolean; weekday: number; weekend: number; days: 'all' | 'weekdays' | 'weekends' }
export interface ReminderPrefs {
  meals: Record<Meal, MealReminder>
  morning: { on: boolean; at: number }
  evening: { on: boolean; at: number }
  water: { on: boolean; every: number }
  weekly: { on: boolean; day: number; at: number }
  circle: boolean
  quiet: { from: number; to: number }
  snooze: number
  perDay: number
  /** follow the diary; off means the chosen times are used as they are */
  learn: boolean
  /** days of history to learn from */
  window: number
}
/** What the person corrected, and when learning was last reset. */
export interface HabitFix { since?: string; set: Partial<Record<Meal, { weekday: number; weekend: number }>> }
export interface ReminderEvent { date: string; kind: ReminderKind; at: number; outcome: 'opened' | 'snoozed' | 'dismissed' | 'ignored' | 'logged' }
export interface Weight { date: string; kg: number }
export interface DayInfo {
  date: string; steps?: number; training?: 'gym' | 'rest'
  /** when the day's totals were last copied for Apple Health, and what they were */
  healthSent?: { at: string; kcal: number }
}

/** Tape measurements in centimetres, or a rough range read from a photo. The photo itself is never kept. */
export interface Body { date: string; girths: Girths; photo?: { low: number; high: number } }
export type Style = 'nepali' | 'indian' | 'asian'

export type Goal = 'lose' | 'maintain' | 'gain'
export type Sex = 'female' | 'male'
export type Activity = 'low' | 'light' | 'moderate' | 'high'
export interface Targets { kcal: number; protein: number; carbs: number; fat: number; fiber: number }
export interface Profile {
  goal: Goal
  sex?: Sex
  age?: number
  heightCm?: number
  activity?: Activity
  startKg?: number
  goalKg?: number
  targets: Targets
  diets: string[]
  allergens: string[]
  /** suggested quick-log foods the person removed */
  quickHidden?: string[]
  /** how the household cooks, for meal ideas */
  kitchen?: { styles: Style[]; people: number }
  hideScore?: boolean
  stepGoal?: number
  /** unit for tape measurements */
  tape?: 'cm' | 'in'
}

/** One synced row. The local store and the server table have the same shape. */
export interface DataOf {
  entry: Entry
  meal: SavedMeal
  weight: Weight
  day: DayInfo
  profile: Profile
  water: Water
  watergoal: WaterGoal
  notify: ReminderPrefs
  habits: HabitFix
  nudge: ReminderEvent
  body: Body
}
export type Collection = keyof DataOf
/** Every kind of row, for backups and sync. The type makes a missing one a build error. */
export const COLLECTIONS = Object.keys({ entry: 1, meal: 1, weight: 1, day: 1, profile: 1, water: 1, watergoal: 1, notify: 1, habits: 1, nudge: 1, body: 1 } satisfies Record<Collection, 1>) as Collection[]
export interface Row<C extends Collection = Collection> {
  collection: C
  id: string
  data: DataOf[C]
  updatedAt: number
  deleted: 0 | 1
}

export const MICROS: Record<string, { label: string; unit: string }> = {
  calcium: { label: 'Calcium', unit: 'mg' },
  iron: { label: 'Iron', unit: 'mg' },
  potassium: { label: 'Potassium', unit: 'mg' },
  vitC: { label: 'Vitamin C', unit: 'mg' },
  vitD: { label: 'Vitamin D', unit: 'µg' },
  vitB12: { label: 'Vitamin B12', unit: 'µg' },
}
export const ALLERGENS: Record<string, string> = {
  gluten: 'Cereals with gluten', crustaceans: 'Crustaceans', eggs: 'Eggs', fish: 'Fish', peanuts: 'Peanuts',
  soybeans: 'Soybeans', milk: 'Milk', nuts: 'Nuts', celery: 'Celery', mustard: 'Mustard',
  'sesame-seeds': 'Sesame', 'sulphur-dioxide-and-sulphites': 'Sulphites', lupin: 'Lupin', molluscs: 'Molluscs',
}
export const DIETS: Record<string, string> = {
  vegetarian: 'Vegetarian', vegan: 'Vegan', 'gluten-free': 'Gluten free', 'lactose-free': 'Lactose free',
  'low-sugar': 'No added sugar', keto: 'Keto', 'low-carb': 'Low carb', halal: 'Halal',
}
