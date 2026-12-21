import React from 'react';
import { isNextDueStale } from '../../../utils/nextDue';
import { APP_CONFIG } from '../../../appConfig';
import {
  ArrowRight,
  ChevronRight,
  Droplets,
  Clock,
} from 'lucide-react';

import {
  formatCountdownMin,
  formatHoursHm,
} from './overviewShared';

export interface PregnancyRoutineOverviewCardProps {
  focusIntervalBucket: import("../../../utils/careInterpreter").DailyRoutineIntervalBucket | undefined;
  intervalSummary: import("../../../utils/careInterpreter").RoutineIntervalSummary;
  isBaby: boolean;
  milkProgressBarPct: number;
  nextFeedDeltaMin: number | null;
  nextFeedRec: import("../../../utils/careInterpreter").NextFeedRecommendation | null;
  onNavigateTab: (tab: string) => void;
  openMilkDetails: () => void;
  openNextFeedDetails: () => void;
  profileRoutineRecords: import("../../../types").RoutineRecord[];
  routineInsights: import("../../../utils/careInterpreter").RoutineInterpretation;
}

/** Routine overview card of the Overview screen (pregnancy profiles), moved out of GrowthDashboardView.tsx with its code unchanged. */
export const PregnancyRoutineOverviewCard: React.FC<PregnancyRoutineOverviewCardProps> = ({
  focusIntervalBucket,
  intervalSummary,
  isBaby,
  milkProgressBarPct,
  nextFeedDeltaMin,
  nextFeedRec,
  onNavigateTab,
  openMilkDetails,
  openNextFeedDetails,
  profileRoutineRecords,
  routineInsights,
}) => {
  return (
    <>
        {!isBaby && profileRoutineRecords.length > 0 && (
          <section
            id="card-routine-overview"
            className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
          >
            {/* Card Header */}
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Droplets className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                    Routine Overview
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    <span>{routineInsights.activeDateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {routineInsights.todayBucket.feedCount}{' '}
                      {routineInsights.todayBucket.feedCount === 1 ? 'feed' : 'feeds'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {routineInsights.todayBucket.totalDiapers}{' '}
                      {routineInsights.todayBucket.totalDiapers === 1 ? 'diaper' : 'diapers'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab('routine')}
                className="px-3 py-1.5 text-xs font-bold text-sky-900 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Routine Tab</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Two-tile Interactive Grid Body (Every tile opens a detail pop-up) */}
            <div className="grid grid-cols-2 gap-px bg-stone-100 dark:bg-stone-800">
              {/* Quadrant 1: Milk Intake & Daily Target */}
              <button
                type="button"
                onClick={openMilkDetails}
                className="p-4 sm:p-5 bg-white dark:bg-stone-900 hover:bg-stone-50/90 dark:hover:bg-stone-800/50 text-left flex flex-col justify-between gap-2.5 transition-colors cursor-pointer group min-w-0"
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-stone-600 dark:text-stone-300 break-words">
                      <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="break-words">Milk intake</span>
                    </span>
                    {routineInsights.milkTargetEligible && routineInsights.targetProgressPct !== null ? (
                      <span className="font-mono tabular-nums text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                        {routineInsights.targetProgressPct}%
                      </span>
                    ) : (
                      <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 shrink-0">
                        {!routineInsights.milkTargetEligible
                          ? `Day ${APP_CONFIG.feeding.minMilkTargetAgeDays}+`
                          : '—'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1.5 mt-1.5 flex-wrap">
                    <span className="text-xl sm:text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-300 transition-colors">
                      {routineInsights.todayBucket.totalMl}
                      <span className="text-xs font-sans font-semibold text-stone-400 ml-0.5">ml</span>
                    </span>
                    {routineInsights.milkTargetEligible && routineInsights.estimatedTargetMl !== null && (
                      <span className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                        / {routineInsights.estimatedTargetMl}
                      </span>
                    )}
                  </div>

                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1 break-words">
                    EBM {routineInsights.todayBucket.ebmMl} · Form {routineInsights.todayBucket.formulaMl}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-emerald-500 to-sky-500 rounded-full transition-all duration-300"
                      style={{ width: `${milkProgressBarPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 gap-1">
                    <span className="break-words">
                      {routineInsights.milkTargetEligible &&
                      routineInsights.targetMinMl !== null &&
                      routineInsights.targetMaxMl !== null
                        ? `${routineInsights.targetMinMl}–${routineInsights.targetMaxMl} ml`
                        : `${routineInsights.todayBucket.feedCount} feeds`}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-stone-300 dark:text-stone-600 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors" />
                  </div>
                </div>
              </button>

              {/* Quadrant 2: Next Feed & Cadence */}
              <button
                type="button"
                onClick={openNextFeedDetails}
                className="p-4 sm:p-5 bg-white dark:bg-stone-900 hover:bg-stone-50/90 dark:hover:bg-stone-800/50 text-left flex flex-col justify-between gap-2.5 transition-colors cursor-pointer group min-w-0"
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-stone-600 dark:text-stone-300 break-words">
                      <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="break-words">Next Feed</span>
                    </span>
                    {nextFeedRec && (
                      <span
                        className={`font-mono tabular-nums text-[0.6875rem] font-bold shrink-0 ${
                          nextFeedRec.isDue
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isNextDueStale(nextFeedRec.recommendedTimestampMs)
                          ? 'No recent feed'
                          : nextFeedRec.isDue
                          ? 'Due now'
                          : nextFeedDeltaMin !== null && nextFeedDeltaMin > 0
                            ? `in ${formatCountdownMin(nextFeedDeltaMin)}`
                            : nextFeedRec.isTomorrow
                              ? 'Tomorrow'
                              : 'Soon'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1.5 mt-1.5 flex-wrap">
                    <span className="text-xl sm:text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
                      {nextFeedRec ? nextFeedRec.recommendedTime : '—'}
                    </span>
                    {nextFeedRec?.recommendedMl !== null && nextFeedRec?.recommendedMl !== undefined && (
                      <span className="text-[0.6875rem] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        ~{nextFeedRec.recommendedMl} ml
                      </span>
                    )}
                  </div>

                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1 break-words">
                    {nextFeedRec
                      ? `Last ${nextFeedRec.lastFeedTime} (${nextFeedRec.lastFeedMl} ml)`
                      : 'No recent feed'}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 gap-1">
                  <span className="break-words">
                    Gap:{' '}
                    <strong className="text-stone-700 dark:text-stone-300">
                      {focusIntervalBucket?.feedStats
                        ? formatHoursHm(focusIntervalBucket.feedStats.mean)
                        : intervalSummary.latestFeedIntervalHours !== null
                          ? formatHoursHm(intervalSummary.latestFeedIntervalHours)
                          : '—'}
                    </strong>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-stone-300 dark:text-stone-600 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
                </div>
              </button>
            </div>

            {/* Concise Footer Strip */}
            <div className="px-5 py-3 bg-stone-50/70 dark:bg-stone-800/40 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                {routineInsights.sevenDayAvgMl !== null
                  ? `7D avg: ${routineInsights.sevenDayAvgMl} ml/day`
                  : 'Daily feeding & diaper summary'}
                {routineInsights.avgMlPerFeed !== null
                  ? ` · Avg ${routineInsights.avgMlPerFeed} ml/feed`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('routine')}
                className="font-semibold text-sky-800 dark:text-sky-300 hover:underline cursor-pointer whitespace-nowrap"
              >
                Log Feed or Diaper →
              </button>
            </div>
          </section>
        )}
    </>
  );
};
