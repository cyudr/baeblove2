import React from 'react';
import type { FeedPart } from '../../lib/feedingStage';

const PARTS: Array<{ value: FeedPart; label: string }> = [
  { value: 'milk', label: 'Milk' },
  { value: 'meal', label: 'Meal' },
  { value: 'both', label: 'Both' },
];

interface FeedPartSwitchProps {
  value: FeedPart;
  onChange: (part: FeedPart) => void;
  /** Read out by screen readers, e.g. "Feed type". */
  label: string;
  /** Plural names for Records and Rhythms ("Meals" rather than "Meal"). */
  plural?: boolean;
}

/**
 * Milk / Meal / Both inside the Feed kind (harmonisation, Dec 2026). Shown only while the
 * feeding stage is "Milk and meals"; with one part the Feed kind is that part alone.
 */
export const FeedPartSwitch: React.FC<FeedPartSwitchProps> = ({ value, onChange, label, plural }) => (
  <div role="radiogroup" aria-label={label} className="flex gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800">
    {PARTS.map((p) => {
      const active = value === p.value;
      return (
        <button
          key={p.value}
          type="button"
          role="radio"
          aria-checked={active}
          onClick={() => onChange(p.value)}
          className={`h-9 flex-1 px-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            active
              ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
              : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
          }`}
        >
          {plural && p.value === 'meal' ? 'Meals' : p.label}
        </button>
      );
    })}
  </div>
);
