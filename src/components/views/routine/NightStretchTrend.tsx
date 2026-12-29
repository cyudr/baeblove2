import React, { useMemo, useState } from 'react';
import { formatDayLabel, toYmd } from '../../../utils/dayLabel';
import { longestNightStretches } from '../../../utils/sleepPatterns';
import { formatSleepMinutes, type SleepSpan } from '../../../utils/sleepSummary';

const clock = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Longest sleep of each night, one bar a night. Tap a bar for its times. */
export const NightStretchTrend: React.FC<{ spans: SleepSpan[]; now: number }> = ({ spans, now }) => {
  // The nights only change with the records or the day, not with every tick of the clock.
  const today = toYmd(new Date(now));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nights = useMemo(() => longestNightStretches(spans, now), [spans, today]);
  const [picked, setPicked] = useState<string | null>(null);
  if (nights.length < 3) return null;
  const max = Math.max(...nights.map((n) => n.minutes));
  const shown = nights.find((n) => n.date === picked) ?? nights[nights.length - 1];
  const label = shown.date === today ? 'Last night' : `Night to ${formatDayLabel(shown.date, today)}`;

  return (
    <div className="pt-3 border-t border-stone-100 dark:border-stone-800">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-bold text-stone-900 dark:text-white">Longest night stretch</span>
        <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">{nights.length} nights logged</span>
      </div>
      <div className="flex gap-1 h-16 mt-2">
        {nights.map((n) => (
          <button
            key={n.date}
            type="button"
            onClick={() => setPicked(n.date)}
            aria-label={`Night to ${n.date}: ${formatSleepMinutes(n.minutes)}`}
            aria-pressed={n.date === shown.date}
            className="flex-1 min-w-0 h-full flex items-end cursor-pointer"
          >
            <span
              className={`block w-full rounded-t ${n.date === shown.date ? 'bg-indigo-700 dark:bg-indigo-400' : 'bg-indigo-200 dark:bg-indigo-900'}`}
              style={{ height: `${Math.max(4, (n.minutes / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-300">
        {label}: <b className="font-mono tabular-nums text-stone-900 dark:text-white">{formatSleepMinutes(shown.minutes)}</b>,{' '}
        <span className="font-mono tabular-nums">
          {clock(shown.startMs)} to {clock(shown.endMs)}
        </span>
      </p>
    </div>
  );
};
