import React from 'react';
import type { FeedingStage } from '../../types';
import { FEEDING_STAGES } from '../../lib/feedingStage';

interface FeedingStagePickerProps {
  stage: FeedingStage;
  /** False while the stage follows the baby's age. */
  chosen: boolean;
  /** null = follow age again. */
  onChange: (stage: FeedingStage | null) => void;
  /** Set while the meal cards wait for about 4 months: shows them now. */
  onShowMeals?: () => void;
}

/**
 * Feeding stage: what the Feed button, log form, Records and Rhythms offer
 * (milk only, milk and meals, meals only). Used in Settings > Family and the Routine log form.
 */
export const FeedingStagePicker: React.FC<FeedingStagePickerProps> = ({ stage, chosen, onChange, onShowMeals }) => (
  <div className="space-y-1.5">
    <div role="radiogroup" aria-label="Feeding stage" className="flex gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800">
      {FEEDING_STAGES.map((s) => {
        const active = stage === s.value;
        return (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(s.value)}
            className={`min-h-9 flex-1 px-2 rounded-xl text-xs font-bold leading-tight transition-colors cursor-pointer ${
              active
                ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            {s.label}
          </button>
        );
      })}
    </div>
    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
      {chosen ? (
        <>
          Chosen by you.{' '}
          <button
            type="button"
            onClick={() => onChange(null)}
            className="font-semibold text-emerald-700 dark:text-emerald-400 underline-offset-2 hover:underline cursor-pointer"
          >
            Follow age instead
          </button>
        </>
      ) : (
        'Follows age: meals are offered from about six months, or once one is logged.'
      )}
    </p>
    {stage === 'mixed' && onShowMeals && (
      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
        The meal cards appear at about 4 months, or once a meal is logged.{' '}
        <button
          type="button"
          onClick={onShowMeals}
          className="font-semibold text-emerald-700 dark:text-emerald-400 underline-offset-2 hover:underline cursor-pointer"
        >
          Show them now
        </button>
      </p>
    )}
  </div>
);
