import { careDayOfDateTime } from '../lib/dayTimes';
import { APP_CONFIG } from '../appConfig';
import type { MealRecord } from '../types';

/** Case- and space-insensitive key for a food name. */
export const foodKey = (food: string | null | undefined) => (food ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Words that mean "no reaction" (compared ignoring case and spaces). */
const NO_REACTION_WORDS = new Set([APP_CONFIG.meals.noReaction, 'none', 'no', 'nil', 'no reaction', '-'].map(foodKey));

/** True when a reaction other than "None" was recorded. */
export const hasReaction = (r: MealRecord) => {
  const key = foodKey(r.reaction);
  return Boolean(key) && !NO_REACTION_WORDS.has(key);
};

const stamp = (r: MealRecord) => `${r.date ?? ''}T${(r.time ?? '').slice(0, 5)}`;

export interface TriedFood {
  key: string;
  food: string;
  /** Date (yyyy-mm-dd) of the earliest meal with this food. */
  firstDate: string | null;
  allergen: string | null;
  /** True when any meal with this food had a reaction. */
  reaction: boolean;
}

export interface MealSummary {
  /** Newest first. */
  sorted: MealRecord[];
  todayCount: number;
  /** One entry per food, most recently first-tried first. */
  tried: TriedFood[];
  /** Foods first tried in the last 7 days (today included). */
  newThisWeek: number;
  /** Distinct common allergens among the meals. */
  allergensTried: string[];
  /** Meals with a reaction, newest first. */
  reactions: MealRecord[];
}

export function summariseMeals(records: MealRecord[], todayStr: string): MealSummary {
  const sorted = records.filter((r) => foodKey(r.food)).sort((a, b) => stamp(b).localeCompare(stamp(a)));
  const byFood = new Map<string, TriedFood>();
  // Oldest first, so the first meal of each food sets its first date and display name.
  for (let i = sorted.length - 1; i >= 0; i--) {
    const r = sorted[i];
    const key = foodKey(r.food);
    const seen = byFood.get(key);
    if (!seen) {
      byFood.set(key, {
        key,
        food: (r.food ?? '').trim(),
        firstDate: r.date,
        allergen: r.allergen || null,
        reaction: hasReaction(r),
      });
    } else {
      if (!seen.allergen && r.allergen) seen.allergen = r.allergen;
      if (hasReaction(r)) seen.reaction = true;
    }
  }
  const tried = [...byFood.values()].sort((a, b) => (b.firstDate ?? '').localeCompare(a.firstDate ?? ''));
  const weekAgo = new Date(`${todayStr}T00:00`);
  weekAgo.setDate(weekAgo.getDate() - 6);
  const pad = (n: number) => String(n).padStart(2, '0');
  const weekAgoStr = `${weekAgo.getFullYear()}-${pad(weekAgo.getMonth() + 1)}-${pad(weekAgo.getDate())}`;
  return {
    sorted,
    todayCount: sorted.filter((r) => r.date && careDayOfDateTime(r.date, r.time) === todayStr).length,
    tried,
    newThisWeek: tried.filter((t) => (t.firstDate ?? '') >= weekAgoStr).length,
    allergensTried: [...new Set(sorted.map((r) => r.allergen).filter((a): a is string => Boolean(a)))],
    reactions: sorted.filter(hasReaction),
  };
}
