import React from 'react';
import { ExternalLink } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import type { MealRecord } from '../../../types';
import { foodKey, type TriedFood } from '../../../utils/mealSummary';

/** The meal part of a log form: what was eaten, how much, allergen and reaction. */
export interface MealDraft {
  food: string;
  amount: string;
  /** null = follow the automatic rule (first time when the food was never logged). */
  firstTime: boolean | null;
  allergen: string;
  reaction: string;
}

export const emptyMealDraft = (): MealDraft => ({ food: '', amount: '', firstTime: null, allergen: '', reaction: '' });

/** A food is new when no other saved meal has it. */
export function isNewFood(records: MealRecord[], food: string, editingId: number | null): boolean {
  const key = foodKey(food);
  if (!key) return false;
  return !records.some((r) => r.id !== editingId && foodKey(r.food) === key);
}

/** The `meals` columns this part of the form fills. */
export function mealDraftToPayload(draft: MealDraft, records: MealRecord[], editingId: number | null): Partial<MealRecord> {
  return {
    food: draft.food.trim(),
    amount: draft.amount || null,
    first_time: draft.firstTime ?? isNewFood(records, draft.food, editingId),
    allergen: draft.allergen || null,
    reaction: draft.reaction || null,
  };
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

function chipClass(active: boolean, tone: 'emerald' | 'rose' = 'emerald') {
  const on = tone === 'rose' ? 'bg-rose-700 border-rose-700 text-white' : 'bg-emerald-700 border-emerald-700 text-white';
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active ? on : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}

const SourceLink: React.FC = () => (
  <a
    href={APP_CONFIG.meals.allergySourceUrl}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1 underline underline-offset-2"
  >
    {APP_CONFIG.meals.allergySourceLabel}
    <ExternalLink className="w-3 h-3" aria-hidden="true" />
  </a>
);

interface MealFieldsProps {
  draft: MealDraft;
  onChange: (next: MealDraft) => void;
  /** Saved meals of the profile (for "first time") and the foods tried so far (quick picks). */
  records: MealRecord[];
  tried: TriedFood[];
  editingId?: number | null;
}

export const MealFields: React.FC<MealFieldsProps> = ({ draft, onChange, records, tried, editingId = null }) => {
  const firstTime = draft.firstTime ?? isNewFood(records, draft.food, editingId);
  return (
    <div className="space-y-3.5">
      <div>
        <label className={`${labelClass} block`}>
          Food
          <input
            type="text"
            value={draft.food}
            onChange={(e) => onChange({ ...draft, food: e.target.value })}
            placeholder="What was eaten"
            className={inputClass}
          />
        </label>
        {tried.length > 0 && (
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {tried.slice(0, 8).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => onChange({ ...draft, food: t.food, allergen: t.allergen ?? draft.allergen })}
                className={`shrink-0 ${chipClass(foodKey(draft.food) === t.key)}`}
              >
                {t.food}
              </button>
            ))}
          </div>
        )}
        <label className="mt-2 min-h-10 flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
          <input
            type="checkbox"
            checked={firstTime}
            onChange={(e) => onChange({ ...draft, firstTime: e.target.checked })}
            className="w-5 h-5 accent-emerald-700"
          />
          First time trying this food
        </label>
      </div>

      <div>
        <div className={`${labelClass} mb-1`}>Amount</div>
        <div className="flex flex-wrap gap-1.5">
          {APP_CONFIG.meals.amounts.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChange({ ...draft, amount: draft.amount === a ? '' : a })}
              className={chipClass(draft.amount === a)}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className={`${labelClass} mb-1`}>Contains a common allergen (optional)</div>
        <div className="flex flex-wrap gap-1.5">
          {APP_CONFIG.meals.allergens.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChange({ ...draft, allergen: draft.allergen === a ? '' : a })}
              className={chipClass(draft.allergen === a)}
            >
              {a}
            </button>
          ))}
        </div>
        {draft.allergen && (
          <p className="mt-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
            Introduce these foods one at a time, so a reaction is easy to spot. A reaction usually starts
            within minutes, but can take up to 2 hours. <SourceLink />
          </p>
        )}
      </div>

      <div>
        <div className={`${labelClass} mb-1`}>Reaction</div>
        <div className="flex flex-wrap gap-1.5">
          {APP_CONFIG.meals.reactions.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChange({ ...draft, reaction: draft.reaction === r ? '' : r })}
              className={chipClass(draft.reaction === r, r === APP_CONFIG.meals.noReaction ? 'emerald' : 'rose')}
            >
              {r}
            </button>
          ))}
        </div>
        {draft.reaction && draft.reaction !== APP_CONFIG.meals.noReaction && (
          <p className="mt-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-900 dark:text-rose-100">
            Breathing problems or a swollen throat or tongue are a medical emergency: call 995 now. For
            any other reaction, stop the food and talk to your doctor. <SourceLink />
          </p>
        )}
      </div>
    </div>
  );
};
