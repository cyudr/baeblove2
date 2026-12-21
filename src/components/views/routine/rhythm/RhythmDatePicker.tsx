import React from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDateWords } from '../../../../utils/formatDate';

/**
 * Rhythm views added by the data organisation plan (Dec 2026): the day timeline (feeds, meals,
 * diapers, sleep, bath, activities and medicine doses on one 24 hour strip) and the 7 / 30 day charts for sleep,
 * meals and medicine doses.
 * Shown as tabs of the Routine "Rhythms" card. Plain SVG, sized from the card's width.
 */
import { shiftYmd } from './rhythmShared';

// Moved out of RhythmViews.tsx with the code unchanged.

/**
 * Date selector for the Rhythms card (owner, Dec 2026): previous / next day arrows, a calendar to
 * jump to any day and a Today button. The Day tab shows the chosen day; the other tabs end on it.
 */
export const RhythmDatePicker: React.FC<{
  date: string;
  today: string;
  /** Earliest day that can be picked (for example the birth date). */
  min?: string | null;
  onChange: (date: string) => void;
}> = ({ date, today, min, onChange }) => {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const go = (next: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
    let d = next > today ? today : next;
    if (min && d < min) d = min;
    onChange(d);
  };
  const stepBtn =
    'w-9 h-9 flex items-center justify-center rounded-md text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-700 hover:text-stone-900 dark:hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer touch-manipulation';
  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 p-0.5">
        <button type="button" onClick={() => go(shiftYmd(date, -1))} disabled={Boolean(min && date <= min)} aria-label="Previous day" className={stepBtn}>
          <ChevronLeft className="w-4 h-4" />
        </button>
        <label
          onClick={() => {
            const el = inputRef.current;
            if (el && typeof el.showPicker === 'function') {
              try {
                el.showPicker();
              } catch {
                // The native date input opens on tap anyway.
              }
            }
          }}
          className="relative inline-flex items-center gap-1 px-2 h-9 rounded-md text-xs font-mono tabular-nums font-semibold text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-stone-700 transition-colors cursor-pointer select-none whitespace-nowrap"
        >
          <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{date === today ? 'Today' : date === shiftYmd(today, -1) ? 'Yesterday' : formatDateWords(date)}</span>
          <input
            ref={inputRef}
            type="date"
            value={date}
            min={min ?? undefined}
            max={today}
            onChange={(e) => go(e.target.value)}
            aria-label="Choose the day the Rhythms charts show"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
        <button type="button" onClick={() => go(shiftYmd(date, 1))} disabled={date >= today} aria-label="Next day" className={stepBtn}>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      {date !== today && (
        <button
          type="button"
          onClick={() => onChange(today)}
          className="px-2.5 h-9 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer touch-manipulation"
        >
          Today
        </button>
      )}
    </div>
  );
};
