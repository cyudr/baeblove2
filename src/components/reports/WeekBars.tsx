import React from 'react';
import { formatChartDay, formatDateWords } from '../../utils/formatDate';

export interface WeekBarDay {
  date: string;
  /** Stacked parts, bottom first. Null when nothing was logged. */
  parts: number[] | null;
  running: boolean;
}

/** Seven days as bars, each with its number on top. A day opens its daily report. */
export const WeekBars: React.FC<{
  days: WeekBarDay[];
  colours: Array<{ fill: string; opacity?: number; label: string }>;
  format: (total: number) => string;
  /** Said for each day by screen readers, for example "947 mL of milk". */
  spoken: (total: number) => string;
  /** A dashed line across the bars, for example the daily milk target. */
  target?: number | null;
  onOpenDay: (date: string) => void;
}> = ({ days, colours, format, spoken, target = null, onOpenDay }) => {
  const total = (d: WeekBarDay) => (d.parts ? d.parts.reduce((a, b) => a + b, 0) : 0);
  const max = Math.max(1, target ?? 0, ...days.map(total));
  const used = colours.filter((_, n) => days.some((d) => (d.parts?.[n] ?? 0) > 0));
  return (
    <div className="space-y-2">
      <div className="relative">
        {/* The plot is 6rem high and starts below the numbers (1rem) of the tallest bar. */}
        {target !== null && target > 0 && (
          <div
            className="absolute inset-x-0 z-10 border-t border-dashed border-stone-500 dark:border-stone-400 pointer-events-none"
            style={{ top: `${1 + 6 * (1 - target / max)}rem` }}
            aria-hidden="true"
          />
        )}
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const sum = total(d);
            const future = d.running && d.parts === null;
            return (
              <button
                key={d.date}
                type="button"
                disabled={future}
                onClick={() => onOpenDay(d.date)}
                aria-label={`${formatDateWords(d.date, { weekday: true })}: ${d.parts ? spoken(sum) : 'not logged'}. Open the daily report`}
                className="min-w-0 flex flex-col items-center rounded-lg cursor-pointer disabled:cursor-default enabled:hover:bg-stone-100 dark:enabled:hover:bg-stone-800"
              >
                <span className="h-28 w-full flex flex-col justify-end items-center">
                  <span className="relative z-20 h-4 px-0.5 bg-white dark:bg-stone-900 text-[0.625rem] leading-4 font-mono tabular-nums font-semibold text-stone-700 dark:text-stone-200">
                    {d.parts ? format(sum) : future ? '' : '–'}
                  </span>
                  <span className={`w-5 flex flex-col-reverse gap-[2px] ${d.running ? 'opacity-60' : ''}`} style={{ height: `${(6 * sum) / max}rem` }}>
                    {d.parts?.map((p, n) =>
                      p > 0 ? <span key={n} className="w-full rounded-[2px] min-h-[2px]" style={{ flexGrow: p, flexBasis: 0, backgroundColor: colours[n].fill, opacity: colours[n].opacity ?? 1 }} /> : null
                    )}
                  </span>
                </span>
                <span className="w-full border-t border-stone-200 dark:border-stone-700 pt-1 text-center text-[0.625rem] leading-tight font-mono text-stone-500 dark:text-stone-400">
                  {new Date(`${d.date}T12:00`).toLocaleDateString('en-GB', { weekday: 'narrow' })}
                  <br />
                  {formatChartDay(d.date)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {(used.length > 1 || target !== null) && (
        <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
          {used.map((c) => (
            <span key={c.label} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px]" style={{ backgroundColor: c.fill, opacity: c.opacity ?? 1 }} />
              {c.label}
            </span>
          ))}
          {target !== null && target > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t border-dashed border-stone-500 dark:border-stone-400" />
              Target {format(target)}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
