import { useMemo } from 'react';
import { APP_CONFIG } from '../appConfig';
import { useApp } from '../context/AppContext';
import type { ChildProfile, FeedingStage } from '../types';
import { getProfileAgeDays } from '../utils/stageTimeline';

/**
 * Feeding stage (harmonisation, Dec 2026): milk and meals are one "Feed" kind. The stage says
 * which parts the Feed button, log form, Records and Rhythms offer, as a baby goes from milk only,
 * to milk and meals, to meals only. Saved on the child profile (`entries` payload `feedingStage`);
 * when not set it follows age: meals from about six months, or as soon as one has been logged.
 */
export type FeedPart = 'milk' | 'meal' | 'both';

export const FEEDING_STAGES: Array<{ value: FeedingStage; label: string }> = [
  { value: 'milk', label: 'Milk only' },
  { value: 'mixed', label: 'Milk and meals' },
  { value: 'meals', label: 'Meals only' },
];

export function defaultFeedingStage(ageDays: number | null, hasMeals: boolean): FeedingStage {
  if (hasMeals) return 'mixed';
  if (ageDays === null) return 'mixed';
  return ageDays >= APP_CONFIG.meals.startAgeDays ? 'mixed' : 'milk';
}

export interface FeedingStageState {
  stage: FeedingStage;
  /** True when the stage was chosen, false when it follows the baby's age. */
  chosen: boolean;
  milk: boolean;
  meal: boolean;
  /** Meal cards and rows (Overview, Routine, Rhythms): `meal`, but not before about 4 months without a meal logged. */
  mealCards: boolean;
  /** The part a new feed starts with. */
  defaultPart: Exclude<FeedPart, 'both'>;
  setStage: (stage: FeedingStage | null) => void;
}

export function resolveFeedingStage(profile: ChildProfile | null | undefined, hasMeals: boolean) {
  const chosen = profile?.feedingStage;
  const stage = chosen ?? defaultFeedingStage(getProfileAgeDays(profile ?? null), hasMeals);
  return { stage, chosen: Boolean(chosen) };
}

/** True while the meal cards of a stage with meals wait: young baby, no meal logged, not switched on early. */
export function mealCardsWait(profile: ChildProfile | null | undefined, hasMeals: boolean): boolean {
  const ageDays = getProfileAgeDays(profile ?? null);
  return !hasMeals && !profile?.mealsEarly && ageDays !== null && ageDays < APP_CONFIG.meals.cardsFromAgeDays;
}

export function useFeedingStage(): FeedingStageState {
  const { activeProfile, meals, updateProfile } = useApp();
  const hasMeals = meals.activeRecords.length > 0;
  return useMemo(() => {
    const { stage, chosen } = resolveFeedingStage(activeProfile, hasMeals);
    const fetal = activeProfile?.type === 'fetal';
    return {
      stage,
      chosen,
      milk: stage !== 'meals',
      meal: !fetal && stage !== 'milk',
      mealCards: !fetal && stage !== 'milk' && (stage === 'meals' || !mealCardsWait(activeProfile, hasMeals)),
      defaultPart: stage === 'meals' ? 'meal' : 'milk',
      setStage: (next) => {
        if (!activeProfile) return;
        void updateProfile(activeProfile.id, { feedingStage: next ?? undefined });
      },
    };
  }, [activeProfile, hasMeals, updateProfile]);
}
