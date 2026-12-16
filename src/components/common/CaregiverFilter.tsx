import React from 'react';
import { ChevronRight, Filter } from 'lucide-react';
import { OTHER_CAREGIVERS_FILTER, groupCaregivers } from '../../utils/caregiver';

interface CaregiverFilterProps {
  /** Every name logged on the card's records. */
  loggers: string[];
  /** 'all', a caregiver name, or OTHER_CAREGIVERS_FILTER. */
  value: string;
  onChange: (value: string) => void;
  /** Name for screen readers, for example "Filter records by caregiver". */
  label: string;
  /** 'select' is the compact pill on Records cards; 'segmented' is the button row in Settings, Data and History. */
  variant?: 'select' | 'segmented';
  allLabel?: string;
  className?: string;
}

const OPTION = 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100';

/**
 * Caregiver filter for record lists. Mum, Dad and Mum & Dad show directly; everyone else
 * is grouped under "Others", which filters to all of them or opens a second level to pick one.
 */
export const CaregiverFilter: React.FC<CaregiverFilterProps> = ({
  loggers,
  value,
  onChange,
  label,
  variant = 'select',
  allLabel = 'All caregivers',
  className = '',
}) => {
  const { main, others } = groupCaregivers(loggers);
  const inOthers = value === OTHER_CAREGIVERS_FILTER || others.includes(value);
  // With a single other person, "Others" already means that person: no second level needed.
  const showSecond = inOthers && others.length > 1;
  const firstValue = inOthers ? OTHER_CAREGIVERS_FILTER : value;
  // A name that is no longer in the list (records deleted) still shows, so the filter never looks empty.
  const stale = firstValue !== 'all' && firstValue !== OTHER_CAREGIVERS_FILTER && !main.includes(firstValue);

  if (variant === 'segmented') {
    const chip = (key: string, text: string, on: boolean, onClick: () => void) => (
      <button
        key={key}
        type="button"
        onClick={onClick}
        aria-pressed={on}
        className={`h-8 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
          on
            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-xs'
            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
        }`}
      >
        {text}
      </button>
    );
    return (
      <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-xl overflow-x-auto min-w-0" role="group" aria-label={label}>
          {chip('all', allLabel, value === 'all', () => onChange('all'))}
          {main.map((n) => chip(n, n, value === n, () => onChange(n)))}
          {stale && chip(firstValue, firstValue, true, () => onChange(firstValue))}
          {others.length > 0 &&
            chip(OTHER_CAREGIVERS_FILTER, `Others (${others.length})`, inOthers, () => onChange(OTHER_CAREGIVERS_FILTER))}
        </div>
        {showSecond && (
          <div className="flex items-center gap-1 overflow-x-auto min-w-0 pl-1" role="group" aria-label="Pick one of the other caregivers">
            <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
            {[OTHER_CAREGIVERS_FILTER, ...others].map((n) => {
              const on = value === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChange(n)}
                  aria-pressed={on}
                  className={`h-8 px-3 rounded-full border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    on
                      ? 'bg-stone-800 border-stone-800 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
                      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                  }`}
                >
                  {n === OTHER_CAREGIVERS_FILTER ? 'All others' : n}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs transition-colors ${className}`}
    >
      <Filter className="w-3.5 h-3.5 text-stone-400" />
      <select
        aria-label={label}
        value={firstValue}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-stone-700 dark:text-stone-200 font-semibold focus:outline-hidden cursor-pointer max-w-[9rem]"
      >
        <option value="all" className={OPTION}>{allLabel}</option>
        {main.map((n) => (
          <option key={n} value={n} className={OPTION}>{n}</option>
        ))}
        {stale && <option value={firstValue} className={OPTION}>{firstValue}</option>}
        {others.length > 0 && (
          <option value={OTHER_CAREGIVERS_FILTER} className={OPTION}>
            {others.length === 1 ? `Others: ${others[0]}` : `Others (${others.length})`}
          </option>
        )}
      </select>
      {showSecond && (
        <>
          <ChevronRight className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
          <select
            aria-label="Pick one of the other caregivers"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="bg-transparent text-stone-700 dark:text-stone-200 font-semibold focus:outline-hidden cursor-pointer max-w-[8rem]"
          >
            <option value={OTHER_CAREGIVERS_FILTER} className={OPTION}>All others</option>
            {others.map((n) => (
              <option key={n} value={n} className={OPTION}>{n}</option>
            ))}
          </select>
        </>
      )}
    </div>
  );
};
