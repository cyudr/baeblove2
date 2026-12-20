import React, { useCallback, useMemo, useState } from 'react';
import { ChevronDown, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';

/**
 * Day folding for the Records cards (Routine, Growth, Nursing): the card itself stays open,
 * each day inside it opens folded, and one button unfolds or folds every day.
 */
export interface DayFolds {
  isOpen: (date: string) => boolean;
  toggle: (date: string) => void;
  /** True once "Unfold all" was pressed (new days then open too). */
  allOpen: boolean;
  setAll: (open: boolean) => void;
}

export function useDayFolds(): DayFolds {
  // Every day follows `allOpen`, except the days the user toggled by hand since.
  const [allOpen, setAllOpen] = useState(false);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = useCallback((date: string) => allOpen !== flipped.has(date), [allOpen, flipped]);
  const toggle = useCallback((date: string) => {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }, []);
  const setAll = useCallback((open: boolean) => {
    setAllOpen(open);
    setFlipped(new Set());
  }, []);
  return useMemo(() => ({ isOpen, toggle, allOpen, setAll }), [isOpen, toggle, allOpen, setAll]);
}

/** The rows of the newest `days` days (rows are sorted newest first). */
export function limitToDays<T>(rows: T[], dateOf: (row: T) => string, days: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const d = dateOf(row);
    if (!seen.has(d)) {
      if (seen.size >= days) break;
      seen.add(d);
    }
    out.push(row);
  }
  return out;
}

export function countDays<T>(rows: T[], dateOf: (row: T) => string): number {
  return new Set(rows.map(dateOf)).size;
}

/** Day heading of a Records card: tap to show or hide that day's rows. */
export const DayFoldHeading: React.FC<{
  label: string;
  ageLabel?: string | null;
  /** Day totals, kept visible while the day is folded. */
  totals?: string;
  /** Number of rows in the day, shown while it is folded. */
  count: number;
  open: boolean;
  onToggle: () => void;
}> = ({ label, ageLabel, totals, count, open, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={open}
    data-day-fold={open ? 'open' : 'folded'}
    className="w-full min-h-11 px-4 py-2 border-t border-stone-100 dark:border-stone-800 first:border-t-0 bg-stone-50/80 dark:bg-stone-800/50 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
  >
    <span className="min-w-0 flex-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
      <span className="flex items-baseline gap-1.5 min-w-0">
        <span className="text-xs font-bold text-stone-900 dark:text-white">{label}</span>
        {ageLabel && <span className="text-[0.6875rem] font-semibold text-emerald-800 dark:text-emerald-300">{ageLabel}</span>}
      </span>
      <span className="text-[0.6875rem] font-mono text-stone-600 dark:text-stone-300">
        {totals || `${count} ${count === 1 ? 'record' : 'records'}`}
      </span>
    </span>
    <ChevronDown className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
  </button>
);

/** "Unfold all" / "Fold all" for the days of a Records card. */
export const UnfoldAllButton: React.FC<{ folds: DayFolds }> = ({ folds }) => {
  const Icon = folds.allOpen ? ChevronsDownUp : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={() => folds.setAll(!folds.allOpen)}
      aria-pressed={folds.allOpen}
      className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
    >
      <Icon className="w-3.5 h-3.5" />
      {folds.allOpen ? 'Fold all' : 'Unfold all'}
    </button>
  );
};
