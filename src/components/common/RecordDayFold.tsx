import React, { useCallback, useMemo, useState } from 'react';
import { ChevronDown, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { toYmd } from '../../utils/dayLabel';

/**
 * Day folding for the Records cards (Routine, Growth, Nursing): the card itself stays open,
 * today opens showing its latest few rows, every other day opens folded, and one button
 * unfolds or folds every day.
 */
export interface DayFolds {
  isOpen: (date: string) => boolean;
  toggle: (date: string) => void;
  /** True once "Unfold all" was pressed (new days then open too). */
  allOpen: boolean;
  setAll: (open: boolean) => void;
  /** How many of a day's rows to show: the latest few for today until "Show all", otherwise every row. */
  rowLimit: (date: string) => number;
  /** True while today lists every row. */
  todayAll: boolean;
  toggleTodayAll: () => void;
  today: string;
}

export function useDayFolds(today: string = toYmd(new Date())): DayFolds {
  // Today starts open and the other days folded; "Unfold all" opens every day. The days the
  // user toggled by hand since are the exceptions.
  const [allOpen, setAllOpen] = useState(false);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set());
  const [todayAll, setTodayAll] = useState(false);
  const isOpen = useCallback(
    (date: string) => (allOpen || date === today) !== flipped.has(date),
    [allOpen, flipped, today]
  );
  const rowLimit = useCallback(
    (date: string) => (date === today && !allOpen && !todayAll ? APP_CONFIG.ui.foldedLogPreviewCount : Infinity),
    [today, allOpen, todayAll]
  );
  const toggleTodayAll = useCallback(() => setTodayAll((v) => !v), []);
  const toggle = useCallback((date: string) => {
    setFlipped((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }, []);
  const setAll = useCallback(
    (open: boolean) => {
      setAllOpen(open);
      // "Fold all" folds today too; "Unfold all" leaves no exception.
      setFlipped(open ? new Set() : new Set([today]));
    },
    [today]
  );
  return useMemo(
    () => ({ isOpen, toggle, allOpen, setAll, rowLimit, todayAll, toggleTodayAll, today }),
    [isOpen, toggle, allOpen, setAll, rowLimit, todayAll, toggleTodayAll, today]
  );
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

/** Under today's rows: "Show all N today" while only the latest few are listed, then "Show latest 5". */
export const TodayShowAllButton: React.FC<{ folds: DayFolds; date: string; count: number }> = ({ folds, date, count }) => {
  const limit = APP_CONFIG.ui.foldedLogPreviewCount;
  if (date !== folds.today || folds.allOpen || count <= limit) return null;
  return (
    <button
      type="button"
      onClick={folds.toggleTodayAll}
      aria-expanded={folds.todayAll}
      className="w-full min-h-11 px-5 py-2 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-stone-50 dark:hover:bg-stone-800/60 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
    >
      <span>{folds.todayAll ? `Show latest ${limit}` : `Show all ${count} today`}</span>
      <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${folds.todayAll ? 'rotate-180' : ''}`} />
    </button>
  );
};
