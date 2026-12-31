import React from 'react';
import {
  getDiaperBadgeClass,
  nextFeedTimeText,
  getDiaperLoadBadgeClass,
  getStoolBadgeClass,
} from '../../../utils/careInterpreter';
import { clock } from './FeedTimer';
import { type PlannedFeedPick } from '../../charts/RoutineTrendCharts';
import {
  Check,
  Clock,
  AlarmClock,
  ChevronRight,
  Pause,
  Play,
  X,
} from 'lucide-react';
import {
  getLocalTodayDateStr as getCurrentDateStr,
} from '../../../utils/ageCalculator';
import { formatDateWords, formatRecentDate } from '../../../utils/formatDate';
import { nothingSinceLabel } from '../../../utils/nextDue';
import { formatMl, parseMl } from '../../../utils/mlAmount';

export interface RoutineStatusCardsProps {
  NextFeedArea: 'button' | 'div';
  activeFeedAlarmTime: string | null;
  canOpenNextFeed: boolean;
  ebmMl: string;
  feedTimer: import("./FeedTimer").FeedTimer;
  feedingNow: boolean;
  cancelRunningFeed: () => Promise<void>;
  finishRunningFeed: () => void;
  formulaMl: string;
  handleAddNextFeedAlarm: () => void;
  lastDiaperSummary: import("../../../utils/careInterpreter").LastDiaperSummary | null;
  lastMealRecord: import("../../../types").MealRecord | null;
  mealsOnlyStage: boolean;
  nextFeedAmountMl: number | null;
  nextFeedCountdown: string | null;
  nextFeedPick: PlannedFeedPick | null;
  nextFeedRecommendation: import("../../../utils/careInterpreter").NextFeedRecommendation | null;
  nextFeedStale: boolean;
  openRunningFeedSheet: () => void;
  routineInsights: import("../../../utils/careInterpreter").RoutineInterpretation;
  setNextFeedPickOpen: React.Dispatch<React.SetStateAction<PlannedFeedPick | null>>;
  statusTitle: string | undefined;
}

/** Part of the Routine screen, moved out of RoutineView.tsx with its code unchanged. */
export const RoutineStatusCards: React.FC<RoutineStatusCardsProps> = ({
  NextFeedArea,
  activeFeedAlarmTime,
  canOpenNextFeed,
  ebmMl,
  feedTimer,
  feedingNow,
  cancelRunningFeed,
  finishRunningFeed,
  formulaMl,
  handleAddNextFeedAlarm,
  lastDiaperSummary,
  lastMealRecord,
  mealsOnlyStage,
  nextFeedAmountMl,
  nextFeedCountdown,
  nextFeedPick,
  nextFeedRecommendation,
  nextFeedStale,
  openRunningFeedSheet,
  routineInsights,
  setNextFeedPickOpen,
  statusTitle,
}) => {
  return (
    <>
      {((!mealsOnlyStage && (feedingNow || nextFeedRecommendation || routineInsights.recommendedFeedMl !== null)) ||
        lastDiaperSummary ||
        lastMealRecord) && (
        <div
          className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
          title={statusTitle}
        >
          {!mealsOnlyStage && (feedingNow || nextFeedRecommendation || routineInsights.recommendedFeedMl !== null) && (
            <div className="flex items-center gap-3">
              <NextFeedArea
                {...(canOpenNextFeed
                  ? {
                      type: 'button' as const,
                      onClick: () => setNextFeedPickOpen(nextFeedPick),
                      'aria-label': `Next feed at ${nextFeedPick?.time ?? ''}, tap to change it`,
                      className:
                        'min-w-0 flex-1 text-left cursor-pointer rounded-2xl -m-1.5 p-1.5 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors',
                    }
                  : { className: 'min-w-0 flex-1' })}
              >
                <div
                  className={`flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide ${
                    nextFeedRecommendation?.isDue && !nextFeedStale && !feedingNow
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-sky-700 dark:text-sky-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  {feedingNow ? 'Feed in progress' : 'Next feed'}
                  {canOpenNextFeed && <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />}
                </div>
                {feedingNow ? (
                  <button
                    type="button"
                    onClick={openRunningFeedSheet}
                    aria-label={`Feed in progress, ${Math.floor(feedTimer.elapsedMs / 60_000)} minutes${feedTimer.running ? '' : ', paused'}. Tap to open the feed`}
                    className="flex flex-wrap items-baseline gap-x-2 text-left cursor-pointer rounded-xl -mx-1 px-1 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors"
                  >
                    <span
                      className={`text-3xl font-black font-mono tabular-nums ${
                        feedTimer.running ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {clock(feedTimer.elapsedMs)}
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        feedTimer.running ? 'text-sky-900 dark:text-sky-200' : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {feedTimer.running ? 'Feeding now' : 'Paused'}
                    </span>
                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Tap to open</span>
                  </button>
                ) : nextFeedRecommendation && nextFeedStale ? (
                  <div className="text-sm font-bold text-stone-800 dark:text-stone-100 mt-0.5">
                    {nothingSinceLabel('feed', nextFeedRecommendation.latestLogged.date, nextFeedRecommendation.latestLogged.time)}.
                    <span className="block text-xs font-normal text-stone-500 dark:text-stone-400">
                      Log a feed to see when the next one is due.
                    </span>
                  </div>
                ) : nextFeedRecommendation ? (
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span
                      className={`${nextFeedRecommendation.nightRange ? 'text-2xl' : 'text-3xl'} font-black font-mono tabular-nums ${
                        nextFeedRecommendation.isDue
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-sky-900 dark:text-sky-200'
                      }`}
                    >
                      {nextFeedRecommendation.isTomorrow ? (
                        <>
                          <span className="text-base font-bold mr-1.5">Tomorrow</span>
                          {nextFeedTimeText(nextFeedRecommendation)}
                        </>
                      ) : nextFeedRecommendation.isToday
                          ? nextFeedTimeText(nextFeedRecommendation)
                          : `${formatDateWords(nextFeedRecommendation.recommendedDate)} ${nextFeedRecommendation.recommendedTime}`}
                    </span>
                    {nextFeedRecommendation.gapFromLastLabel && !nextFeedRecommendation.nightRange && (
                      <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                        ({nextFeedRecommendation.gapFromLastLabel})
                      </span>
                    )}
                    {'planned' in nextFeedRecommendation && Boolean(nextFeedRecommendation.planned) && (
                      <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">your plan</span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Log a feed to estimate the next one.
                  </div>
                )}
                {feedingNow ? (
                  <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                    {feedTimer.firstStartMs !== null && (
                      <span>
                        Started{' '}
                        {new Date(feedTimer.firstStartMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </span>
                    )}
                    {(() => {
                      const entered = (parseMl(ebmMl) ?? 0) + (parseMl(formulaMl) ?? 0);
                      const target = routineInsights.recommendedFeedMl;
                      if (entered <= 0 && target === null) return null;
                      return (
                        <span>
                          {feedTimer.firstStartMs !== null && ' · '}
                          {entered > 0 ? (
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatMl(entered)} mL</strong>
                          ) : (
                            'no amount yet'
                          )}
                          {target !== null && <span> of about {target} mL</span>}
                        </span>
                      );
                    })()}
                  </div>
                ) : (
                <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                  {nextFeedCountdown && <span>{nextFeedCountdown}</span>}
                  {nextFeedCountdown && nextFeedAmountMl !== null && <span> · </span>}
                  {nextFeedAmountMl !== null && (
                    <span>
                      about{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {nextFeedAmountMl} mL
                      </strong>
                    </span>
                  )}
                  {nextFeedRecommendation?.breastfeedSkipped && !nextFeedStale && (
                    <span className="block text-stone-500 dark:text-stone-400">
                      timed from the {nextFeedRecommendation.lastFeedTime} {nextFeedRecommendation.lastFeedMl > 0 ? 'bottle' : 'feed'}
                    </span>
                  )}
                </div>
                )}
                {/* On the other side of the card from Pause and Finish, so it is not pressed by mistake (owner, Jan 1 2027). */}
                {feedingNow && (
                  <button
                    type="button"
                    onClick={() => void cancelRunningFeed()}
                    aria-label="Cancel the feed: stops the timer and saves nothing"
                    className="mt-3 h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel feed</span>
                  </button>
                )}
              </NextFeedArea>
              {feedingNow && (
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={feedTimer.running ? feedTimer.pause : feedTimer.start}
                    aria-label={feedTimer.running ? 'Pause the feed timer' : 'Resume the feed timer'}
                    className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer text-white ${
                      feedTimer.running ? 'bg-amber-500' : 'bg-sky-600'
                    }`}
                  >
                    {feedTimer.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{feedTimer.running ? 'Pause' : 'Resume'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={finishRunningFeed}
                    aria-label="Finish the feed: stops the timer and opens the feed to save"
                    className="h-9 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer text-white bg-emerald-600"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Finish</span>
                  </button>
                </div>
              )}
              {nextFeedRecommendation && !nextFeedStale && !feedingNow && (
                <button
                  type="button"
                  onClick={handleAddNextFeedAlarm}
                  aria-label={
                    activeFeedAlarmTime
                      ? `Feed alarm set for ${activeFeedAlarmTime}, tap to edit or cancel`
                      : `Add alarm for next feed at ${nextFeedRecommendation.recommendedTime}`
                  }
                  className={`h-12 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    activeFeedAlarmTime
                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                      : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                  }`}
                >
                  {activeFeedAlarmTime ? <Check className="w-4 h-4" /> : <AlarmClock className="w-4 h-4" />}
                  <span>{activeFeedAlarmTime ? `Alarm ${activeFeedAlarmTime}` : 'Alarm'}</span>
                </button>
              )}
            </div>
          )}

          {(nextFeedRecommendation || lastDiaperSummary || mealsOnlyStage) && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
                <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  {mealsOnlyStage ? 'Last meal' : 'Last feed'}
                </div>
                {mealsOnlyStage ? (
                  lastMealRecord ? (
                    <>
                      <div className="text-lg font-bold font-mono tabular-nums text-orange-700 dark:text-orange-400">
                        {lastMealRecord.date === getCurrentDateStr()
                          ? (lastMealRecord.time ?? '').slice(0, 5)
                          : `${lastMealRecord.date ? formatRecentDate(lastMealRecord.date) : ''} ${(lastMealRecord.time ?? '').slice(0, 5)}`.trim()}
                      </div>
                      <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">
                        {[lastMealRecord.food, lastMealRecord.amount?.toLowerCase()].filter(Boolean).join(' · ')}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
                  )
                ) : nextFeedRecommendation ? (
                  <>
                    <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {nextFeedRecommendation.latestLogged.isToday
                        ? nextFeedRecommendation.latestLogged.time
                        : `${formatRecentDate(nextFeedRecommendation.latestLogged.date)} ${nextFeedRecommendation.latestLogged.time}`}
                    </div>
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums">
                      {nextFeedRecommendation.latestLogged.ml > 0
                        ? `${nextFeedRecommendation.latestLogged.ml} mL`
                        : nextFeedRecommendation.latestLogged.durationMin > 0
                          ? `${nextFeedRecommendation.latestLogged.durationMin} min`
                          : ''}
                      {nextFeedRecommendation.latestLogged.elapsedLabel &&
                        `${nextFeedRecommendation.latestLogged.ml > 0 || nextFeedRecommendation.latestLogged.durationMin > 0 ? ' · ' : ''}${nextFeedRecommendation.latestLogged.elapsedLabel}`}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
                )}
              </div>
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
                <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Last diaper
                </div>
                {lastDiaperSummary ? (
                  <>
                    <div className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-white">
                      {lastDiaperSummary.lastDiaperIsToday
                        ? lastDiaperSummary.lastDiaperTime
                        : `${formatRecentDate(lastDiaperSummary.lastDiaperDate)} ${lastDiaperSummary.lastDiaperTime}`}
                    </div>
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums flex flex-wrap items-center gap-x-1">
                      {lastDiaperSummary.diaperLabel && (
                        <span className={`font-semibold ${getDiaperBadgeClass(lastDiaperSummary.rawDiaper)}`}>
                          {lastDiaperSummary.diaperLabel}
                        </span>
                      )}
                      {lastDiaperSummary.diaperLoadLabel && (
                        <span className={`font-mono font-semibold ${getDiaperLoadBadgeClass(lastDiaperSummary.diaperLoadCount)}`}>
                          {lastDiaperSummary.diaperLoadLabel}
                        </span>
                      )}
                      {lastDiaperSummary.stoolText && (
                        <span className={`font-semibold ${getStoolBadgeClass(lastDiaperSummary.stool)}`}>
                          {lastDiaperSummary.stoolText}
                        </span>
                      )}
                      {lastDiaperSummary.elapsedSinceLastLabel && (
                        <span>· {lastDiaperSummary.elapsedSinceLastLabel}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
