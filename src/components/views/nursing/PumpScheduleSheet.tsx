import React from 'react';
import {
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { nightRangeText } from '../../../lib/dayTimes';
import { SETTINGS_PAGE_LABELS } from '../settingsPages';
import { toLocalYmd } from '../../../utils/nursingInsights';
import { NURSING_GUIDANCE, NURSING_SOURCES } from '../../../data/nursingGuidance';
import type {
  ExpressionMethod,
} from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';

import type { NursingGoals } from '../../../utils/nursingInsights';

export interface PumpScheduleSheetProps {
  breastfeedingSchedule: import("../../../types").BreastfeedingScheduleSettings;
  /** The goals in use: typed here, or from the last 7 days. */
  goals: NursingGoals;
  dailyScheduleSlots: string[];
  isScheduleModalOpen: boolean;
  setExprMethod: React.Dispatch<React.SetStateAction<ExpressionMethod>>;
  setFormMethod: React.Dispatch<React.SetStateAction<ExpressionMethod>>;
  setIsScheduleModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  updateBreastfeedingSchedule: (updates: Partial<import("../../../types").BreastfeedingScheduleSettings>) => void;
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const PumpScheduleSheet: React.FC<PumpScheduleSheetProps> = ({
  breastfeedingSchedule,
  goals,
  dailyScheduleSlots,
  isScheduleModalOpen,
  setExprMethod,
  setFormMethod,
  setIsScheduleModalOpen,
  updateBreastfeedingSchedule,
}) => {
  // Typing one goal keeps the other as it is shown now, and both stop following the week.
  const shownSessions = goals.sessions ?? breastfeedingSchedule.dailySessionsTarget;
  const shownMl = goals.volumeMl ?? breastfeedingSchedule.dailyVolumeTargetMl;
  const typeGoals = (sessions: number, ml: number) =>
    updateBreastfeedingSchedule({ dailySessionsTarget: sessions, dailyVolumeTargetMl: ml, goalsFromWeek: false });
  return (
    <>
      {isScheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
          onClick={() => setIsScheduleModalOpen(false)}
        >
          <div
            className="bae-panel bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 w-full sm:max-w-lg shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  Pump schedule and daily goals
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Pump every (hours)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min={APP_CONFIG.breastfeeding.intervalHoursBounds.min}
                    max={APP_CONFIG.breastfeeding.intervalHoursBounds.max}
                    step={APP_CONFIG.breastfeeding.intervalHoursBounds.step}
                    value={breastfeedingSchedule.intervalHours}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      const { min, max } = APP_CONFIG.breastfeeding.intervalHoursBounds;
                      if (Number.isFinite(val) && val >= min && val <= max) {
                        updateBreastfeedingSchedule({ intervalHours: val });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    First pump of the day
                  </label>
                  <input
                    type="time"
                    value={breastfeedingSchedule.firstSessionTime}
                    onChange={(e) =>
                      updateBreastfeedingSchedule({
                        firstSessionTime:
                          e.target.value || APP_CONFIG.breastfeeding.defaultSchedule.firstSessionTime,
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Pumps a day
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min={APP_CONFIG.breastfeeding.sessionsTargetBounds.min}
                    max={APP_CONFIG.breastfeeding.sessionsTargetBounds.max}
                    step={APP_CONFIG.breastfeeding.sessionsTargetBounds.step}
                    value={shownSessions}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      const { min, max } = APP_CONFIG.breastfeeding.sessionsTargetBounds;
                      if (Number.isFinite(val) && val >= min && val <= max) {
                        typeGoals(val, shownMl);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Daily goal (mL)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min={APP_CONFIG.breastfeeding.volumeTargetBounds.min}
                    max={APP_CONFIG.breastfeeding.volumeTargetBounds.max}
                    step={APP_CONFIG.breastfeeding.volumeTargetBounds.step}
                    value={shownMl}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      const { min, max } = APP_CONFIG.breastfeeding.volumeTargetBounds;
                      if (Number.isFinite(val) && val >= min && val <= max) {
                        typeGoals(shownSessions, val);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              <p className="text-xs text-stone-500 dark:text-stone-400">
                {goals.fromWeek ? (
                  'Pumps a day and the daily goal follow your last 7 days. Type a number to set your own.'
                ) : (
                  <>
                    Goals set by you.{' '}
                    <button
                      type="button"
                      onClick={() => updateBreastfeedingSchedule({ goalsFromWeek: true })}
                      className="font-semibold text-emerald-700 dark:text-emerald-400 underline underline-offset-2 cursor-pointer"
                    >
                      Follow my last 7 days
                    </button>
                  </>
                )}
              </p>

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(breastfeedingSchedule.nightIntervalHours ?? 0) > 0}
                    onChange={(e) => {
                      const d = APP_CONFIG.breastfeeding.nightInterval;
                      updateBreastfeedingSchedule(
                        e.target.checked
                          ? { nightIntervalHours: d.defaultHours }
                          : { nightIntervalHours: 0 }
                      );
                    }}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Longer gap at night
                </label>
                {(breastfeedingSchedule.nightIntervalHours ?? 0) > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Night gap (h)
                      <input
                        type="number" inputMode="decimal"
                        min={APP_CONFIG.breastfeeding.intervalHoursBounds.min}
                        max={12}
                        step={APP_CONFIG.breastfeeding.intervalHoursBounds.step}
                        value={breastfeedingSchedule.nightIntervalHours}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (Number.isFinite(val) && val >= APP_CONFIG.breastfeeding.intervalHoursBounds.min && val <= 12) {
                            updateBreastfeedingSchedule({ nightIntervalHours: val });
                          }
                        }}
                        className="mt-1 w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                      />
                    </label>
                    <p className="col-span-2 self-end pb-2 text-xs text-stone-500 dark:text-stone-400">
                      Night is {nightRangeText()}. Change it in Settings, {SETTINGS_PAGE_LABELS.preferences}.
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={breastfeedingSchedule.latchCountsForNextPump === true}
                    onChange={(e) => updateBreastfeedingSchedule({ latchCountsForNextPump: e.target.checked })}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Count a latch towards the next pump time
                </label>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {breastfeedingSchedule.latchCountsForNextPump
                    ? 'The next pump is counted from the last latch or pump, whichever is later.'
                    : 'The next pump is counted from the last pump only.'}
                </p>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!breastfeedingSchedule.weaning}
                    onChange={(e) =>
                      updateBreastfeedingSchedule({
                        weaning: e.target.checked
                          ? {
                              startDate: toLocalYmd(new Date()),
                              stepDays: APP_CONFIG.breastfeeding.weaning.defaultStepDays,
                              fromSessions: shownSessions,
                            }
                          : null,
                      })
                    }
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Weaning plan: drop one session at a time
                </label>
                {breastfeedingSchedule.weaning && (
                  <>
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Days between each step
                      <input
                        type="number" inputMode="decimal"
                        min={APP_CONFIG.breastfeeding.weaning.minStepDays}
                        max={APP_CONFIG.breastfeeding.weaning.maxStepDays}
                        value={breastfeedingSchedule.weaning.stepDays}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          const { minStepDays, maxStepDays } = APP_CONFIG.breastfeeding.weaning;
                          if (breastfeedingSchedule.weaning && Number.isFinite(val) && val >= minStepDays && val <= maxStepDays) {
                            updateBreastfeedingSchedule({ weaning: { ...breastfeedingSchedule.weaning, stepDays: val } });
                          }
                        }}
                        className="mt-1 w-24 px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                      />
                    </label>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Started {formatDateWords(breastfeedingSchedule.weaning.startDate)} from{' '}
                      {breastfeedingSchedule.weaning.fromSessions} sessions a day. {NURSING_GUIDANCE.weaning.text}{' '}
                      <a
                        href={NURSING_SOURCES.nhsHowToStop.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2"
                      >
                        Source: {NURSING_SOURCES.nhsHowToStop.label}
                      </a>
                    </p>
                  </>
                )}
              </div>

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1.5">
                  Usual method
                </label>
                <div className="flex gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800">
                  {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={breastfeedingSchedule.preferredMethod === m.value}
                      onClick={() => {
                        updateBreastfeedingSchedule({ preferredMethod: m.value });
                        setExprMethod(m.value);
                        setFormMethod(m.value);
                      }}
                      className={`h-9 flex-1 px-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        breastfeedingSchedule.preferredMethod === m.value
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                          : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                      }`}
                    >
                      {m.value === 'pump' ? 'Pump' : 'Hand'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
                <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                  Suggested 24-Hour Schedule Slots
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-mono font-bold text-stone-800 dark:text-stone-200 tabular-nums">
                  {dailyScheduleSlots.map((slot, i) => (
                    <span key={`${slot}-${i}`}>
                      {slot}
                      {i < dailyScheduleSlots.length - 1 && (
                        <span className="ml-3 text-stone-300 dark:text-stone-600 font-normal">·</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setIsScheduleModalOpen(false)}
                  className="min-h-11 px-5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-2xl cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
