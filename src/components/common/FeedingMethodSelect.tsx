import React from 'react';
import {
  FEEDING_METHOD_OPTIONS,
  getFeedingMethodBadgeClass,
  normalizeFeedingMethod,
} from '../../utils/careInterpreter';
import { DATA_KINDS } from '../../lib/dataKinds';

interface FeedingMethodSelectProps {
  value: string;
  onChange: (value: string) => void;
}

export const FeedingMethodSelect: React.FC<FeedingMethodSelectProps> = ({
  value,
  onChange,
}) => {
  const normalized = normalizeFeedingMethod(value);
  const isKnownOption = FEEDING_METHOD_OPTIONS.some((opt) => opt.value === normalized);
  const customValue = normalized && !isKnownOption ? normalized : '';

  return (
    <select
      aria-label="Feeding method"
      value={normalized}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-hidden focus:border-emerald-500 cursor-pointer transition-colors ${
        normalized
          ? `font-semibold ${getFeedingMethodBadgeClass(normalized)}`
          : 'text-stone-900 dark:text-white'
      }`}
    >
      <option value="" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100">
        None
      </option>
      {FEEDING_METHOD_OPTIONS.map((opt) => (
        <option
          key={opt.value}
          value={opt.value}
          className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
        >
          {opt.label}
        </option>
      ))}
      {customValue && (
        <option
          value={customValue}
          className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
        >
          {customValue}
        </option>
      )}
    </select>
  );
};

/**
 * The same choice as chips: one tap instead of opening a list (round 3 review, U22). Tapping the
 * chosen method again clears it.
 */
export const FeedingMethodChips: React.FC<FeedingMethodSelectProps> = ({ value, onChange }) => {
  const normalized = normalizeFeedingMethod(value);
  const isKnownOption = FEEDING_METHOD_OPTIONS.some((opt) => opt.value === normalized);
  const options: Array<{ value: string; label: string }> = [
    ...FEEDING_METHOD_OPTIONS,
    ...(normalized && !isKnownOption ? [{ value: normalized, label: normalized }] : []),
  ];
  return (
    <div role="group" aria-label="Feeding method" className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = normalized === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? '' : opt.value)}
            className={`h-9 px-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
              active
                ? DATA_KINDS.feed.solid
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
