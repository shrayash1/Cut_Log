import { addDays } from './dates'
import { sumEntries } from './nutrition'
import { weekReport } from './report'
import { STYLES } from './ideas'
import { ALLERGENS, type DayInfo, DIETS, type Entry, type Profile, type Weight } from './types'

/** What the coach is told: goals, today, and the week. No names, no photos, no account details. */
export function coachContext(p: Profile, entries: Entry[], weights: Weight[], today: string, days: DayInfo[] = []): string {
  const t = p.targets, day = entries.filter(e => e.date === today), s = sumEntries(day), w = weekReport(entries, weights, t, today)
  const k = p.kitchen, info = days.find(d => d.date === today), gym = days.filter(d => d.training === 'gym' && d.date > addDays(today, -7)).length
  const r = Math.round, kg = [...weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1)
  return [
    `Goal: ${p.goal}${p.goalKg ? `, target weight ${p.goalKg} kg` : ''}${kg ? `, latest weight ${kg.kg} kg on ${kg.date}` : ', no weight logged'}`,
    `Daily targets: ${t.kcal} kcal, protein ${t.protein} g, carbs ${t.carbs} g, fat ${t.fat} g, fiber ${t.fiber} g`,
    p.diets.length ? `Diet: ${p.diets.map(d => DIETS[d] ?? d).join(', ')}` : '', p.allergens.length ? `Allergens to avoid: ${p.allergens.map(a => ALLERGENS[a] ?? a).join(', ')}` : '',
    k?.styles.length ? `Cooks at home: ${k.styles.map(s => STYLES[s]).join(', ')}` : '', k && k.people > 1 ? `Cooks for ${k.people} people` : '',
    info?.training ? `Today is a ${info.training === 'gym' ? 'gym' : 'rest'} day` : '', info?.steps != null ? `Today so far: ${info.steps} steps${p.stepGoal ? `, goal ${p.stepGoal}` : ''}` : '', gym ? `Gym days in the last 7 days: ${gym}` : '',
    `Today (${today}): ${r(s.kcal)} kcal, protein ${r(s.protein)} g, carbs ${r(s.carbs)} g, fat ${r(s.fat)} g${s.fiber != null ? `, fiber ${s.partial.has('fiber') ? 'at least ' : ''}${r(s.fiber)} g` : ''}`,
    ...day.map(e => `- ${e.meal}: ${e.name} (${r(sumEntries([e]).kcal)} kcal, ${r(sumEntries([e]).protein)} g protein)`),
    `Last 7 days: ${w.loggedDays} logged${w.avgKcal != null ? `, average ${r(w.avgKcal)} kcal and ${r(w.avgProtein!)} g protein` : ''}${w.weightChange != null ? `, weight change ${w.weightChange.toFixed(1)} kg` : ''}`,
    `Days with nothing logged since ${addDays(today, -6)} are unknown, not zero.`,
  ].filter(Boolean).join('\n')
}
