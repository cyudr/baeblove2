import React from 'react';
import {
  AlarmClock,
  Check,
  Clock,
} from 'lucide-react';
import { NursingNotes } from './NursingNotes';
import type {
  BreastfeedingSession,
} from '../../../types';
import { formatRecentDate } from '../../../utils/formatDate';

export interface NursingStatusCardsProps {
  activeBreastfeedingSessions: BreastfeedingSession[];
  activeExpressionAlarmTime: string | null;
  breastfeedingSchedule: import("../../../types").BreastfeedingScheduleSettings;
  effectiveIntervalHours: number;
  /** Null: no goal yet (nothing pumped in the last 7 days). */
  effectiveSessionsTarget: number | null;
  handleAddNextExpressionAlarm: () => void;
  lastLatchInfo: {
        timeLabel: string;
        durationLabel: string;
        sideLabel: string;
        nextSide: string;
        elapsedLabel: string | null;
    } | null;
  latchLedHero: boolean;
  latestExpression: BreastfeedingSession | null;
  nextExpressionStatus: {
        hasLast: boolean;
        nextTimeLabel: string;
        nextDayLabel: string | null;
        nextDate: Date | null;
        isDue: boolean;
        staleLabel: string | null;
        countdownLabel: string;
        lastElapsedLabel: string | null;
        /** Time of the latch the next pump is counted from, when latches count and one came last. */
        afterLatchTime: string | null;
    };
  nowMs: number;
  todayStats: {
        pumpedMl: number;
        exprCount: number;
        latchCount: number;
        latchMin: number;
        avgMl: number | null;
        leftPct: number | null;
    };
  todayStr: string;
  updateBreastfeedingSchedule: (updates: Partial<import("../../../types").BreastfeedingScheduleSettings>) => void;
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingStatusCards: React.FC<NursingStatusCardsProps> = ({
  activeBreastfeedingSessions,
  activeExpressionAlarmTime,
  breastfeedingSchedule,
  effectiveIntervalHours,
  effectiveSessionsTarget,
  handleAddNextExpressionAlarm,
  lastLatchInfo,
  latchLedHero,
  latestExpression,
  nextExpressionStatus,
  nowMs,
  todayStats,
  todayStr,
  updateBreastfeedingSchedule,
}) => {
  return (
    <>
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors">
        {latchLedHero && lastLatchInfo ? (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Since last latch
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[1.625rem] leading-tight font-black font-mono tabular-nums text-amber-800 dark:text-amber-200">
                {(lastLatchInfo.elapsedLabel ?? '—').replace(/ ago$/, '')}
              </span>
              <span className="text-xs font-mono text-stone-500 dark:text-stone-400">at {lastLatchInfo.timeLabel}</span>
            </div>
            <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
              {lastLatchInfo.durationLabel} {lastLatchInfo.sideLabel.toLowerCase()} · start next on{' '}
              <strong className="text-stone-900 dark:text-white">{lastLatchInfo.nextSide}</strong> ·{' '}
              {todayStats.latchCount} latch{todayStats.latchCount === 1 ? '' : 'es'} today
            </div>
          </div>
        ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div
              className={`flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide ${
                nextExpressionStatus.isDue ? 'text-amber-700 dark:text-amber-300' : 'text-sky-700 dark:text-sky-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Next {breastfeedingSchedule.preferredMethod === 'hand' ? 'expression' : 'pump'}
            </div>
            {nextExpressionStatus.staleLabel ? (
              <div className="text-sm font-bold text-stone-800 dark:text-stone-100 mt-0.5">
                {nextExpressionStatus.staleLabel}.
              </div>
            ) : (
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span
                className={`text-[1.625rem] leading-tight font-black font-mono tabular-nums ${
                  nextExpressionStatus.isDue ? 'text-amber-700 dark:text-amber-300' : 'text-sky-900 dark:text-sky-200'
                }`}
              >
                {nextExpressionStatus.nextDayLabel && (
                  <span className="text-base font-bold mr-1.5">{nextExpressionStatus.nextDayLabel}</span>
                )}
                {nextExpressionStatus.nextTimeLabel}
              </span>
              <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                {nextExpressionStatus.countdownLabel}
              </span>
            </div>
            )}
            <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
              every {effectiveIntervalHours}h
              {effectiveIntervalHours !== breastfeedingSchedule.intervalHours ? ' (night)' : ''}
              {nextExpressionStatus.afterLatchTime && ` · from the ${nextExpressionStatus.afterLatchTime} latch`} ·{' '}
              {todayStats.exprCount}
              {effectiveSessionsTarget !== null ? ` of ${effectiveSessionsTarget}` : ''} today
            </div>
          </div>
          {nextExpressionStatus.nextDate && (
            <button
              type="button"
              onClick={handleAddNextExpressionAlarm}
              aria-label={
                activeExpressionAlarmTime
                  ? `Pump alarm set for ${activeExpressionAlarmTime}, tap to edit or cancel`
                  : `Add alarm for next pump at ${nextExpressionStatus.nextDayLabel ? `${nextExpressionStatus.nextDayLabel} ` : ''}${nextExpressionStatus.nextTimeLabel}`
              }
              className={`h-12 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                activeExpressionAlarmTime
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                  : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
              }`}
            >
              {activeExpressionAlarmTime ? <Check className="w-4 h-4" /> : <AlarmClock className="w-4 h-4" />}
              <span>{activeExpressionAlarmTime ? `Alarm ${activeExpressionAlarmTime}` : 'Alarm'}</span>
            </button>
          )}
        </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
            <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              Last pump
            </div>
            {latestExpression ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {latestExpression.date === todayStr
                    ? latestExpression.time
                    : `${formatRecentDate(latestExpression.date)} ${latestExpression.time}`}
                </div>
                <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums truncate">
                  {latestExpression.volumeMl ? `${latestExpression.volumeMl} mL` : `${latestExpression.durationMin}m`}{' '}
                  {latestExpression.method === 'hand' ? 'hand' : 'pump'}
                  {nextExpressionStatus.lastElapsedLabel && ` · ${nextExpressionStatus.lastElapsedLabel}`}
                </div>
              </>
            ) : (
              <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
            )}
          </div>
          {latchLedHero && lastLatchInfo ? (
            <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
              <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Next {breastfeedingSchedule.preferredMethod === 'hand' ? 'expression' : 'pump'}
              </div>
              <div
                className={`text-lg font-bold font-mono tabular-nums ${
                  nextExpressionStatus.isDue ? 'text-amber-700 dark:text-amber-400' : 'text-sky-800 dark:text-sky-300'
                }`}
              >
                {nextExpressionStatus.nextTimeLabel}
              </div>
              <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums">
                {nextExpressionStatus.staleLabel ?? nextExpressionStatus.countdownLabel}
                {!nextExpressionStatus.staleLabel && nextExpressionStatus.afterLatchTime &&
                  ` · from the ${nextExpressionStatus.afterLatchTime} latch`}
              </div>
            </div>
          ) : (
          <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
            <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              Last latch
            </div>
            {lastLatchInfo ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {lastLatchInfo.timeLabel}
                </div>
                <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums truncate">
                  {lastLatchInfo.durationLabel} {lastLatchInfo.sideLabel.toLowerCase()} · next{' '}
                  <strong className="text-stone-900 dark:text-white">{lastLatchInfo.nextSide}</strong>
                </div>
              </>
            ) : (
              <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
            )}
          </div>
          )}
        </div>
      </div>

      <NursingNotes
        sessions={activeBreastfeedingSessions}
        schedule={breastfeedingSchedule}
        nowMs={nowMs}
        onUpdateSchedule={updateBreastfeedingSchedule}
      />
    </>
  );
};
