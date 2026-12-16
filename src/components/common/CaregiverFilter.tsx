import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Filter } from 'lucide-react';
import { OTHER_CAREGIVERS_FILTER, groupCaregivers, toggleCaregiverPick } from '../../utils/caregiver';

interface CaregiverFilterProps {
  /** Every name logged on the card's records. */
  loggers: string[];
  /** The caregivers picked: names and/or OTHER_CAREGIVERS_FILTER. Empty shows everyone. */
  value: string[];
  onChange: (value: string[]) => void;
  /** Name for screen readers, for example "Filter records by caregiver". */
  label: string;
  /** 'select' is the compact pill on Records cards; 'segmented' is the button row in Settings, Data and History. */
  variant?: 'select' | 'segmented';
  allLabel?: string;
  className?: string;
}

/**
 * Caregiver filter for record lists, with several caregivers allowed at once. Mum, Dad and
 * Mum & Dad show directly; everyone else is grouped under "Others", which picks all of them or
 * opens a second level to pick single people. Nothing picked shows everyone.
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { main, others } = groupCaregivers(loggers);
  // Picked names that are no longer in the list (records deleted) still show, so a pick can be undone.
  const stale = value.filter((v) => v !== OTHER_CAREGIVERS_FILTER && !main.includes(v) && !others.includes(v));
  const allOthers = value.includes(OTHER_CAREGIVERS_FILTER);
  const someOthers = allOthers || others.some((o) => value.includes(o));
  const isOn = (v: string) => value.includes(v);
  const toggle = (v: string) => onChange(toggleCaregiverPick(value, v, others));
  const othersLabel = others.length === 1 ? `Others: ${others[0]}` : `Others (${others.length})`;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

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
          {chip('all', allLabel, value.length === 0, () => onChange([]))}
          {main.map((n) => chip(n, n, isOn(n), () => toggle(n)))}
          {stale.map((n) => chip(n, n, true, () => toggle(n)))}
          {others.length > 0 &&
            chip(OTHER_CAREGIVERS_FILTER, othersLabel, someOthers, () =>
              // On (all or some others picked): turns every other person off. Off: picks all of them.
              someOthers
                ? onChange(value.filter((v) => v !== OTHER_CAREGIVERS_FILTER && !others.includes(v)))
                : toggle(OTHER_CAREGIVERS_FILTER)
            )}
        </div>
        {someOthers && others.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto min-w-0 pl-1" role="group" aria-label="Pick other caregivers">
            <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
            {others.map((n) => {
              const on = allOthers || isOn(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => toggle(n)}
                  aria-pressed={on}
                  className={`h-8 px-3 rounded-full border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    on
                      ? 'bg-stone-800 border-stone-800 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
                      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Compact pill: shows what is picked and opens a checklist.
  const pickedWords = value.map((v) => (v === OTHER_CAREGIVERS_FILTER ? 'Others' : v));
  const summary =
    pickedWords.length === 0 ? allLabel : pickedWords.length <= 2 ? pickedWords.join(', ') : `${pickedWords.length} caregivers`;

  const row = (key: string, text: string, on: boolean, onClick: () => void, indent = false) => (
    <button
      key={key}
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      onClick={onClick}
      className={`w-full min-h-10 ${indent ? 'pl-8' : 'pl-3'} pr-3 flex items-center gap-2.5 text-left text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer`}
    >
      <span
        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
          on
            ? 'bg-stone-800 border-stone-800 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
            : 'border-stone-300 dark:border-stone-600'
        }`}
        aria-hidden="true"
      >
        {on && <Check className="w-3 h-3" strokeWidth={3} />}
      </span>
      <span className="truncate">{text}</span>
    </button>
  );

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={`${label}: ${summary}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs transition-colors cursor-pointer"
      >
        <Filter className="w-3.5 h-3.5 text-stone-400 shrink-0" aria-hidden="true" />
        <span className="text-stone-700 dark:text-stone-200 font-semibold truncate max-w-[10rem]">{summary}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-stone-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute right-0 top-full mt-1.5 z-30 w-56 max-h-[60vh] overflow-y-auto py-1 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-xl"
        >
          {row('all', allLabel, value.length === 0, () => onChange([]))}
          <div className="my-1 border-t border-stone-100 dark:border-stone-800" />
          {main.map((n) => row(n, n, isOn(n), () => toggle(n)))}
          {stale.map((n) => row(n, n, true, () => toggle(n)))}
          {others.length > 0 && (
            <>
              {row(OTHER_CAREGIVERS_FILTER, others.length === 1 ? othersLabel : 'All others', allOthers, () => toggle(OTHER_CAREGIVERS_FILTER))}
              {others.length > 1 && others.map((n) => row(n, n, allOthers || isOn(n), () => toggle(n), true))}
            </>
          )}
          <div className="px-3 pt-1.5 pb-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">Pick one or more. None picked shows everyone.</div>
        </div>
      )}
    </div>
  );
};
