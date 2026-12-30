import React from 'react';
import type { BreastfeedingScheduleSettings, BreastfeedingSession } from '../../../types';
import { careDayStartMs, careNightBands, careToday, clockHourMarks, getActiveDayTimes } from '../../../lib/dayTimes';
import { linePart, plannedPumpTimes } from '../../../lib/nursingDayLine';
import { parseLocalDateTimeMs } from './nursingHelpers';

export interface NursingDayLineProps {
  sessions: BreastfeedingSession[];
  schedule: BreastfeedingScheduleSettings;
  nextDate: Date | null;
  nowMs: number;
  exprCount: number;
  latchCount: number;
  sessionsTarget: number | null;
}

/** Today from left to right: pumps (green), latches (violet), recommended pumps (dashed) and now (red line). */
export const NursingDayLine: React.FC<NursingDayLineProps> = ({
  sessions,
  schedule,
  nextDate,
  nowMs,
  exprCount,
  latchCount,
  sessionsTarget,
}) => {
  const dayTimes = getActiveDayTimes();
  const startMs = careDayStartMs(careToday());
  const endMs = careDayStartMs(careToday(), 1);
  const marks = sessions.flatMap((s) => {
    const ms = parseLocalDateTimeMs(s.date, s.time);
    const part = ms === null ? null : linePart(ms, ms + (s.durationMin || 0) * 60_000, startMs, endMs);
    return part ? [{ id: s.id, isLatch: s.sessionType === 'latch', part }] : [];
  });
  const planned = plannedPumpTimes(nextDate, nowMs, endMs, schedule.intervalHours, {
    nightIntervalHours: schedule.nightIntervalHours,
    nightStart: dayTimes.nightStart,
    nightEnd: dayTimes.dayStart,
  }).flatMap((ms) => linePart(ms, ms, startMs, endMs) ?? []);
  const now = linePart(nowMs, nowMs, startMs, endMs);
  const word = schedule.preferredMethod === 'hand' ? 'expression' : 'pump';
  const pumps = `${exprCount}${sessionsTarget !== null ? ` of ${sessionsTarget}` : ''} ${word}${(sessionsTarget ?? exprCount) === 1 ? '' : 's'}`;
  const latches = `${latchCount} ${latchCount === 1 ? 'latch' : 'latches'}`;

  return (
    <div>
      <div
        role="img"
        aria-label={`Today: ${pumps}, ${latches}, ${planned.length} more planned`}
        className="relative h-11 rounded-2xl bg-stone-100 dark:bg-stone-800 overflow-hidden"
      >
        {careNightBands(dayTimes).map(([from, to]) => (
          <div
            key={from}
            className="absolute inset-y-0 bg-stone-200/80 dark:bg-stone-700/50"
            style={{ left: `${from / 14.4}%`, width: `${(to - from) / 14.4}%` }}
          />
        ))}
        {planned.map(({ left }) => (
          <div
            key={left}
            className="absolute inset-y-1.5 w-2.5 -translate-x-1/2 rounded-md border-2 border-dashed border-emerald-600 dark:border-emerald-400 bg-white/70 dark:bg-stone-900/60"
            style={{ left: `clamp(0.375rem, ${left}%, calc(100% - 0.375rem))` }}
          />
        ))}
        {marks.map(({ id, isLatch, part }) => (
          <div
            key={id}
            className={`absolute inset-y-1.5 min-w-[0.3125rem] rounded-md ${isLatch ? 'bg-violet-600 dark:bg-violet-500' : 'bg-emerald-600 dark:bg-emerald-500'}`}
            style={{ left: `${part.left}%`, width: `${part.width}%` }}
          />
        ))}
        {now && <div className="absolute inset-y-0 w-0.5 bg-rose-500" style={{ left: `${now.left}%` }} />}
      </div>
      <div className="relative h-4 mt-0.5" aria-hidden="true">
        {clockHourMarks(6, dayTimes).map(({ at, hour }) => (
          <span
            key={at}
            className={`absolute text-[0.625rem] tabular-nums text-stone-500 dark:text-stone-400 ${
              at < 1 ? '' : at > 23 ? '-translate-x-full' : '-translate-x-1/2'
            }`}
            style={{ left: `${at / 0.24}%` }}
          >
            {String(hour % 24).padStart(2, '0')}:00
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 mt-0.5 text-[0.6875rem] tabular-nums text-stone-600 dark:text-stone-300" aria-hidden="true">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-sm bg-emerald-600 dark:bg-emerald-500" />
          {pumps}
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-sm bg-violet-600 dark:bg-violet-500" />
          {latches}
        </span>
        {planned.length > 0 && (
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm border border-dashed border-emerald-600 dark:border-emerald-400" />
            planned
          </span>
        )}
      </div>
    </div>
  );
};
