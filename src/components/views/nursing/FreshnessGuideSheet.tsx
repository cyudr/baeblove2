import React from 'react';
import {
  Beaker,
  RotateCcw,
  X,
} from 'lucide-react';
import { NURSING_GUIDANCE, NURSING_SOURCES, SG_HEALTHHUB_FRESHNESS_RULES } from '../../../data/nursingGuidance';
import type {
  MilkFreshnessCalculationMode,
  MilkStorageConditionKey,
} from '../../../types';
import {
  formatShortDurationLimit,
} from './nursingHelpers';

export interface FreshnessGuideSheetProps {
  isStorageGuideOpen: boolean;
  milkFreshnessConfig: import("../../../types").MilkFreshnessConfig;
  resetMilkFreshnessConfig: () => void;
  setIsStorageGuideOpen: React.Dispatch<React.SetStateAction<boolean>>;
  updateMilkFreshnessConfig: (updates: Partial<Omit<import("../../../types").MilkFreshnessConfig, 'rules'>> & {
        rules?: Partial<import("../../../types").MilkFreshnessConfig['rules']>;
    }) => void;
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const FreshnessGuideSheet: React.FC<FreshnessGuideSheetProps> = ({
  isStorageGuideOpen,
  milkFreshnessConfig,
  resetMilkFreshnessConfig,
  setIsStorageGuideOpen,
  updateMilkFreshnessConfig,
}) => {
  return (
    <>
      {isStorageGuideOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-4"
          onClick={() => setIsStorageGuideOpen(false)}
        >
          <div
            className="bae-panel bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 w-full sm:max-w-2xl overflow-y-auto shadow-2xl pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between sticky top-0 bg-white dark:bg-stone-900 z-10">
              <div className="flex items-center gap-2">
                <Beaker className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                  Milk freshness rules
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsStorageGuideOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              {/* Formula Calculation Mode Selector */}
              <div className="space-y-2">
                <div className="text-[0.6875rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  How freshness is counted
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        mode: 'cumulative_fraction' as MilkFreshnessCalculationMode,
                        title: 'Weighted Shelf-Life Budget',
                        equation: 'Remaining = (1 − Σ Δtᵢ / Lᵢ) × L_current',
                        desc: 'Tracks cumulative fraction consumed across every recorded movement condition and caps thawed batches at their thawed window.',
                      },
                      {
                        mode: 'movement_anchor' as MilkFreshnessCalculationMode,
                        title: 'Latest-Movement Anchor',
                        equation: 'Remaining = L_active − (Now − t_anchor)',
                        desc: 'Anchors remaining freshness to the latest recorded movement or thaw timestamp (or expression time if unmoved).',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = milkFreshnessConfig.calculationMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() =>
                          updateMilkFreshnessConfig({ calculationMode: opt.mode })
                        }
                        className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer space-y-1 ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30'
                            : 'border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-800/40 hover:border-stone-300 dark:hover:border-stone-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-stone-900 dark:text-white">
                            {opt.title}
                          </span>
                          {selected && (
                            <span className="text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-300">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[0.6875rem] text-sky-700 dark:text-sky-300">
                          {opt.equation}
                        </div>
                        <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-relaxed">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable Per-Condition Shelf Life & Warning Thresholds */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Storage limits
                  </span>
                  <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Expired &le; 0h · Use Soon &le; Warn · Fresh &gt; Warn
                  </span>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-800">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                        <th className="py-2.5 px-3.5">Storage Condition</th>
                        <th className="py-2.5 px-3.5">Max Shelf Life (hours)</th>
                        <th className="py-2.5 px-3.5">Use Soon Warn (hours)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                      {(
                        [
                          {
                            key: 'room' as MilkStorageConditionKey,
                            label: 'Room Temp (≤ 25°C / 77°F)',
                            step: 0.5,
                          },
                          {
                            key: 'fridge' as MilkStorageConditionKey,
                            label: 'Refrigerator (4°C / 40°F)',
                            step: 1,
                          },
                          {
                            key: 'freezer' as MilkStorageConditionKey,
                            label: 'Standard Freezer (-18°C / 0°F)',
                            step: 24,
                          },
                          {
                            key: 'deep-freezer' as MilkStorageConditionKey,
                            label: 'Deep Freezer (-20°C / -4°F)',
                            step: 24,
                          },
                          {
                            key: 'thawedInFridge' as MilkStorageConditionKey,
                            label: 'Thawed in Fridge',
                            step: 1,
                          },
                          {
                            key: 'thawedAtRoom' as MilkStorageConditionKey,
                            label: 'Thawed at Room Temp',
                            step: 0.5,
                          },
                        ] as const
                      ).map(({ key, label, step }) => {
                        const rule = milkFreshnessConfig.rules[key];
                        return (
                          <tr key={key}>
                            <td className="py-2 px-3.5 font-semibold text-stone-900 dark:text-white">
                              {label}
                            </td>
                            <td className="py-2 px-3.5">
                              <div className="inline-flex items-center gap-2">
                                <input
                                  type="number" inputMode="decimal"
                                  min="0.5"
                                  step={step}
                                  value={rule.maxHours}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    if (Number.isFinite(val) && val >= 0.5) {
                                      updateMilkFreshnessConfig({
                                        rules: {
                                          ...milkFreshnessConfig.rules,
                                          [key]: {
                                            ...rule,
                                            maxHours: val,
                                            warnHours: Math.min(rule.warnHours, val),
                                          },
                                        },
                                      });
                                    }
                                  }}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg"
                                />
                                <span className="text-[0.6875rem] font-mono text-stone-500 dark:text-stone-400">
                                  ({formatShortDurationLimit(rule.maxHours)})
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-3.5">
                              <div className="inline-flex items-center gap-2">
                                <input
                                  type="number" inputMode="decimal"
                                  min="0"
                                  step={step >= 24 ? 12 : 0.5}
                                  value={rule.warnHours}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    if (Number.isFinite(val) && val >= 0) {
                                      updateMilkFreshnessConfig({
                                        rules: {
                                          ...milkFreshnessConfig.rules,
                                          [key]: {
                                            ...rule,
                                            warnHours: Math.min(val, rule.maxHours),
                                          },
                                        },
                                      });
                                    }
                                  }}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg"
                                />
                                <span className="text-[0.6875rem] font-mono text-stone-500 dark:text-stone-400">
                                  ({formatShortDurationLimit(rule.warnHours)})
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1.5 text-[0.6875rem] text-stone-600 dark:text-stone-300">
                <p>
                  <strong className="text-stone-900 dark:text-white">FIFO Rotation &amp; Thawing:</strong>{' '}
                  Always thaw and feed oldest batches first. Moving a frozen batch to Fridge or Room records a movement timestamp and applies the thawed shelf-life limit; never refreeze thawed milk.
                </p>
                <p>
                  <strong className="text-stone-900 dark:text-white">Safe Warming:</strong>{' '}
                  Swirl gently rather than shaking; warm in lukewarm water and avoid microwaving. Leftover milk from a feed should be used within 2 hours.
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={milkFreshnessConfig.roomIsWarm === true}
                    onChange={(e) => updateMilkFreshnessConfig({ roomIsWarm: e.target.checked })}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Room is warmer than 25°C (no air-con)
                </label>
                {milkFreshnessConfig.roomIsWarm && (
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-300">
                    {NURSING_GUIDANCE.warmRoom.text} Milk logged at room temperature shows a reminder.{' '}
                    <a
                      href={NURSING_SOURCES.healthHubStorage.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      Source: {NURSING_SOURCES.healthHubStorage.label}
                    </a>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => updateMilkFreshnessConfig({ rules: SG_HEALTHHUB_FRESHNESS_RULES })}
                  title="Room 4 h, fridge 48 h, thawed in fridge 24 h, freezer 3 to 6 months, deep freezer 6 to 12 months"
                  className="px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl cursor-pointer"
                >
                  Use Singapore HealthHub times
                </button>
                <button
                  type="button"
                  onClick={resetMilkFreshnessConfig}
                  className="min-h-11 px-2 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to CDC and AAP times</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsStorageGuideOpen(false)}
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
