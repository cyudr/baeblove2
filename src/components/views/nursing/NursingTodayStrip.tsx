import React from 'react';
import type { NursingGoals } from '../../../utils/nursingInsights';

export interface NursingTodayStripProps {
  goals: NursingGoals;
  effectiveSessionsTarget: number | null;
  /** Opens Schedule, where the goals are typed. */
  onChangeGoals: () => void;
  todayStats: {
        pumpedMl: number;
        exprCount: number;
        latchCount: number;
        latchMin: number;
        avgMl: number | null;
        leftPct: number | null;
    };
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingTodayStrip: React.FC<NursingTodayStripProps> = ({ goals, effectiveSessionsTarget, onChangeGoals, todayStats }) => {
  const goalMl = goals.volumeMl ?? 0;
  return (
    <>
      <div className="grid grid-cols-3 gap-2" aria-label="Today">
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-2.5 min-w-0 space-y-1">
          <div className="text-xs font-bold text-stone-700 dark:text-stone-300">Expressed</div>
          <div className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-white leading-none">
            {todayStats.pumpedMl}
            {goalMl > 0 && (
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                {' '}
                / {goalMl}
              </span>
            )}
          </div>
          {goalMl > 0 && (
            <div className="h-1.5 rounded-full bg-stone-200 dark:bg-stone-700 overflow-hidden">
              <div
                className="h-full bg-emerald-500"
                style={{
                  width: `${Math.min(100, Math.round((todayStats.pumpedMl / goalMl) * 100))}%`,
                }}
              />
            </div>
          )}
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            mL
            {goalMl > 0 &&
              ` · ${Math.round((todayStats.pumpedMl / goalMl) * 100)}%`}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-2.5 min-w-0 space-y-1">
          <div className="text-xs font-bold text-stone-700 dark:text-stone-300">Sessions</div>
          <div className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-white leading-none">
            {todayStats.exprCount}
            {effectiveSessionsTarget !== null && (
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                {' '}
                / {effectiveSessionsTarget}
              </span>
            )}
          </div>
          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
            {todayStats.exprCount} {todayStats.exprCount === 1 ? 'expression' : 'expressions'} · {todayStats.latchCount} {todayStats.latchCount === 1 ? 'latch' : 'latches'}
          </div>
          {todayStats.avgMl !== null && (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">average {todayStats.avgMl} mL</div>
          )}
        </div>
        <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-2.5 min-w-0 space-y-1">
          <div className="text-xs font-bold text-stone-700 dark:text-stone-300">Latch</div>
          <div className="text-xl font-bold font-mono tabular-nums text-violet-700 dark:text-violet-400 leading-none">
            {todayStats.latchMin} min
          </div>
          {todayStats.leftPct !== null ? (
            <>
              <div className="flex h-1.5 rounded-full overflow-hidden bg-stone-200 dark:bg-stone-700">
                <div className="bg-violet-600" style={{ width: `${todayStats.leftPct}%` }} />
                <div className="flex-1 bg-violet-300" />
              </div>
              <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Left {todayStats.leftPct}% · Right {100 - todayStats.leftPct}%
              </div>
            </>
          ) : (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              {todayStats.latchCount} session{todayStats.latchCount === 1 ? '' : 's'}
            </div>
          )}
        </div>
      </div>
      {goals.fromWeek && goals.sessions !== null && (
        <p className="mt-1.5 px-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
          Goal set from your last 7 days.{' '}
          <button type="button" onClick={onChangeGoals} className="font-semibold underline underline-offset-2 cursor-pointer">
            Change
          </button>
        </p>
      )}
    </>
  );
};
