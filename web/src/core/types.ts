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
  origin: 'manual' | 'search' | 'scan' | 'saved' | 'import'
}
export interface SavedMeal { name: string; items: Item[]; photo?: string }
export interface Weight { date: string; kg: number }
export interface DayInfo { date: string; steps?: number }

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
}

/** One synced row. The local store and the server table have the same shape. */
export interface DataOf {
  entry: Entry
  meal: SavedMeal
  weight: Weight
  day: DayInfo
  profile: Profile
}
export type Collection = keyof DataOf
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
