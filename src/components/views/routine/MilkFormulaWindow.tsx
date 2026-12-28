import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { UnitConverter } from '../../../data/growthStandards';
import {
  MIN_MILK_TARGET_AGE_DAYS,
} from '../../../utils/careInterpreter';
import { FeedFormulaExplainer } from './FeedFormulaExplainer';
import { SUB_TAB_TRACK, subTabButton } from '../../common/subTabStyles';
import {
  Check,
  X,
  RotateCcw,
  Calculator,
} from 'lucide-react';

export interface MilkFormulaWindowProps {
  breastfeedsCountInput: boolean;
  currentWeightInfo: {
        weightKg: number | null;
        rawWeightKg: number | null;
        smoothingLabel: string | null;
        date: string | null;
        sourceLabel: string | null;
    };
  currentWeightKg: number | null;
  feedsPerDayInput: string;
  formulaFeedback: {
        type: 'success' | 'warning' | 'error';
        message: string;
    } | null;
  formulaTab: "how" | "settings";
  handleSaveMilkFormula: () => Promise<void>;
  hasCustomMilkFormulaConfig: boolean;
  hasUnsavedFormulaChanges: boolean;
  highFormulaRate: number;
  isFormulaCustomized: boolean;
  isFormulaModalOpen: boolean;
  isSavingFormula: boolean;
  lowFormulaRate: number;
  maxFeedInput: string;
  maxRateInput: string;
  milkFormulaConfig: {
        minFeedMl: number | null;
        maxFeedMl: number | null;
        minMlPerKg: number;
        maxMlPerKg: number;
        feedsPerDay: number;
        targetRangePct: number;
    };
  minFeedInput: string;
  minRateInput: string;
  resetMilkFormula: () => Promise<void>;
  routineInsights: import("../../../utils/careInterpreter").RoutineInterpretation;
  setBreastfeedsCountInput: React.Dispatch<React.SetStateAction<boolean>>;
  setFeedsPerDayInput: React.Dispatch<React.SetStateAction<string>>;
  setFormulaTab: React.Dispatch<React.SetStateAction<"how" | "settings">>;
  setIsFormulaModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setMaxFeedInput: React.Dispatch<React.SetStateAction<string>>;
  setMaxRateInput: React.Dispatch<React.SetStateAction<string>>;
  setMinFeedInput: React.Dispatch<React.SetStateAction<string>>;
  setMinRateInput: React.Dispatch<React.SetStateAction<string>>;
  setTargetPctInput: React.Dispatch<React.SetStateAction<string>>;
  suggestedNextFeed: import("../../../utils/careInterpreter").NextFeedRecommendation | null;
  targetPctInput: string;
}

/** Part of the Routine screen, moved out of RoutineView.tsx with its code unchanged. */
export const MilkFormulaWindow: React.FC<MilkFormulaWindowProps> = ({
  breastfeedsCountInput,
  currentWeightInfo,
  currentWeightKg,
  feedsPerDayInput,
  formulaFeedback,
  formulaTab,
  handleSaveMilkFormula,
  hasCustomMilkFormulaConfig,
  hasUnsavedFormulaChanges,
  highFormulaRate,
  isFormulaCustomized,
  isFormulaModalOpen,
  isSavingFormula,
  lowFormulaRate,
  maxFeedInput,
  maxRateInput,
  milkFormulaConfig,
  minFeedInput,
  minRateInput,
  resetMilkFormula,
  routineInsights,
  setBreastfeedsCountInput,
  setFeedsPerDayInput,
  setFormulaTab,
  setIsFormulaModalOpen,
  setMaxFeedInput,
  setMaxRateInput,
  setMinFeedInput,
  setMinRateInput,
  setTargetPctInput,
  suggestedNextFeed,
  targetPctInput,
}) => {
  return (
    <>
      {isFormulaModalOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsFormulaModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="milk-formula-modal-title"
        >
          <div
            className="bae-panel w-full max-w-xl h-[min(100%,46rem)] bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header: the card keeps one height on both tabs; only the body below the tabs scrolls */}
            <div className="shrink-0 px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <h3
                    id="milk-formula-modal-title"
                    className="text-sm font-bold text-stone-900 dark:text-white"
                  >
                    Milk Intake Formula &amp; Configuration
                  </h3>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Calculated automatically from baby&apos;s current weight · Applies from Day {MIN_MILK_TARGET_AGE_DAYS} onwards
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFormulaModalOpen(false)}
                className="bae-close p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                aria-label="Close milk intake formula window"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="shrink-0 px-5 pt-3">
              <div className={SUB_TAB_TRACK} role="tablist" aria-label="Milk intake formula sections">
                {(
                  [
                    ['settings', 'Settings'],
                    ['how', 'How it works'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={formulaTab === key}
                    onClick={() => setFormulaTab(key)}
                    className={subTabButton(formulaTab === key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {formulaTab === 'how' && (
              <div className="flex-1 min-h-0 p-5 overflow-y-auto overscroll-contain">
                <FeedFormulaExplainer
                  insights={routineInsights}
                  next={suggestedNextFeed}
                  weightKg={currentWeightKg}
                  targetPct={milkFormulaConfig.targetRangePct}
                />
              </div>
            )}

            {/* Modal Body */}
            {formulaTab === 'settings' && (<>
            <div className="flex-1 min-h-0 p-5 space-y-5 overflow-y-auto overscroll-contain">
              {/* Current Baby Weight Basis */}
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200/80 dark:border-stone-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[0.625rem] uppercase tracking-wider font-semibold text-stone-500 dark:text-stone-400">
                    Current Baby Weight Basis
                  </div>
                  <div className="text-sm font-bold text-stone-900 dark:text-white mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {currentWeightKg !== null ? (
                      <>
                        <span className="font-mono">
                          {UnitConverter.formatKgValue(currentWeightInfo.rawWeightKg ?? currentWeightKg)} kg
                        </span>
                        {currentWeightInfo.smoothingLabel && (
                          <span className="text-[0.625rem] font-mono font-semibold text-amber-700 dark:text-amber-400">
                            {currentWeightInfo.smoothingLabel}: {UnitConverter.formatKgValue(currentWeightKg)} kg
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-stone-500 font-normal">
                        No weight logged yet — log a weight in the Growth tab
                      </span>
                    )}
                  </div>
                </div>
                {(currentWeightInfo.date || currentWeightInfo.sourceLabel) && (
                  <span className="text-[0.6875rem] font-medium text-stone-500 dark:text-stone-400">
                    {currentWeightInfo.date ?? currentWeightInfo.sourceLabel}
                  </span>
                )}
              </div>

              {/* Editable Configuration Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Min Rate <span className="font-mono text-stone-400">(x, mL/kg/day)</span>
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="1"
                    step="5"
                    value={minRateInput}
                    onChange={(e) => setMinRateInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Max Rate <span className="font-mono text-stone-400">(y, mL/kg/day)</span>
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="1"
                    step="5"
                    value={maxRateInput}
                    onChange={(e) => setMaxRateInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Feeds / Day
                    </label>
                    <span className="text-[0.625rem] font-mono text-stone-400">
                      ~{(24 / routineInsights.feedsPerDay).toFixed(1)}h apart
                    </span>
                  </div>
                  <input
                    type="number" inputMode="decimal"
                    min="0.5"
                    max="24"
                    step="0.5"
                    value={feedsPerDayInput}
                    onChange={(e) => setFeedsPerDayInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                  {routineInsights.todayBucket.feedCount > 0 &&
                    routineInsights.todayBucket.feedCount !== routineInsights.feedsPerDay && (
                      <button
                        type="button"
                        onClick={() =>
                          setFeedsPerDayInput(String(routineInsights.todayBucket.feedCount))
                        }
                        className="mt-1.5 text-[0.6875rem] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Use {/^(Today|Yesterday)$/.test(routineInsights.activeDateLabel) ? routineInsights.activeDateLabel.toLowerCase() : routineInsights.activeDateLabel}&apos;s{' '}
                        {routineInsights.todayBucket.feedCount} feeds
                      </button>
                    )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Target in Range <span className="font-mono text-stone-400">(z%)</span>
                    </label>
                    <span className="text-[0.625rem] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                      {routineInsights.effectiveTargetMlPerKg} mL/kg
                    </span>
                  </div>
                  <input
                    type="number" inputMode="decimal"
                    min="0"
                    max="100"
                    step="5"
                    value={targetPctInput}
                    onChange={(e) => setTargetPctInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                  <input
                    type="range"
                    aria-label="Target percentage within min-max milk intake range"
                    min={0}
                    max={100}
                    step={5}
                    value={milkFormulaConfig.targetRangePct}
                    onChange={(e) => setTargetPctInput(e.target.value)}
                    className="w-full mt-2 accent-emerald-600 cursor-pointer h-1.5"
                  />
                </div>

                {/* Minimum and maximum feed size: an additional clamp on every suggested and
                    planned feed (owner, Dec 21 2026). Empty = not set. */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="formula-min-feed" className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Min feed size <span className="font-mono text-stone-400">(mL)</span>
                    </label>
                    <span className="text-[0.625rem] font-mono text-stone-400">optional</span>
                  </div>
                  <input
                    id="formula-min-feed"
                    type="number" inputMode="decimal"
                    min="0"
                    step="5"
                    placeholder="Not set"
                    value={minFeedInput}
                    onChange={(e) => setMinFeedInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="formula-max-feed" className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Max feed size <span className="font-mono text-stone-400">(mL)</span>
                    </label>
                    <span className="text-[0.625rem] font-mono text-stone-400">optional</span>
                  </div>
                  <input
                    id="formula-max-feed"
                    type="number" inputMode="decimal"
                    min="0"
                    step="5"
                    placeholder="Not set"
                    value={maxFeedInput}
                    onChange={(e) => setMaxFeedInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                  {minFeedInput.trim() !== '' && maxFeedInput.trim() !== '' && parseFloat(maxFeedInput) < parseFloat(minFeedInput) && (
                    <p className="mt-1 text-[0.6875rem] text-amber-700 dark:text-amber-400">
                      The maximum is below the minimum, so it is ignored.
                    </p>
                  )}
                </div>
              </div>

              {/* Whether a breastfeed moves the next feed (owner, Dec 28 2026). */}
              <div>
                <label className="flex items-center gap-2.5 min-h-11 text-xs font-semibold text-stone-800 dark:text-stone-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={breastfeedsCountInput}
                    onChange={(e) => setBreastfeedsCountInput(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Count a breastfeed towards the next feed time
                </label>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {breastfeedsCountInput
                    ? 'The next feed is timed from the last breastfeed or bottle, whichever is later.'
                    : 'The next feed is timed from the last bottle only. After 24 hours without a bottle, breastfeeds count again.'}
                </p>
              </div>

              {/* Full Formula Reference */}
              <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-2 text-xs">
                <div className="font-bold text-emerald-950 dark:text-emerald-200">
                  Formula Breakdown
                </div>
                <div className="space-y-1.5 font-mono text-[0.6875rem] text-stone-700 dark:text-stone-300">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>Daily Min = Weight × x</span>
                    <span className="font-bold text-stone-900 dark:text-white">
                      {currentWeightKg !== null && routineInsights.targetMinMl !== null
                        ? `${UnitConverter.formatKgValue(currentWeightKg)} × ${lowFormulaRate} = ${Math.round(currentWeightKg * lowFormulaRate) !== routineInsights.targetMinMl ? `${Math.round(currentWeightKg * lowFormulaRate)} → ` : ''}${routineInsights.targetMinMl} mL`
                        : `${lowFormulaRate} mL/kg`}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>Daily Max = Weight × y</span>
                    <span className="font-bold text-stone-900 dark:text-white">
                      {currentWeightKg !== null && routineInsights.targetMaxMl !== null
                        ? `${UnitConverter.formatKgValue(currentWeightKg)} × ${highFormulaRate} = ${Math.round(currentWeightKg * highFormulaRate) !== routineInsights.targetMaxMl ? `${Math.round(currentWeightKg * highFormulaRate)} → ` : ''}${routineInsights.targetMaxMl} mL`
                        : `${highFormulaRate} mL/kg`}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>Daily Target = Weight × [x + z% × (y − x)]</span>
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">
                      {currentWeightKg !== null && routineInsights.estimatedTargetMl !== null
                        ? `${UnitConverter.formatKgValue(currentWeightKg)} × ${routineInsights.effectiveTargetMlPerKg} = ${routineInsights.dailyTargetCapped ? `${Math.round(currentWeightKg * (routineInsights.effectiveTargetMlPerKg ?? 0))} → ` : ''}${routineInsights.estimatedTargetMl} mL`
                        : `${routineInsights.effectiveTargetMlPerKg} mL/kg`}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 pt-1.5 border-t border-emerald-200/70 dark:border-emerald-900/50">
                    <span>Per Feed Target = Daily Target ÷ Feeds/day</span>
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">
                      {routineInsights.estimatedTargetMl !== null &&
                      routineInsights.perFeedTarget !== null
                        ? `${routineInsights.estimatedTargetMl} ÷ ${routineInsights.perFeedTarget.feeds} = ${Math.round(routineInsights.estimatedTargetMl / routineInsights.perFeedTarget.feeds) !== routineInsights.perFeedTarget.ml ? `${Math.round(routineInsights.estimatedTargetMl / routineInsights.perFeedTarget.feeds)} → ` : ''}${routineInsights.perFeedTarget.ml} mL (${routineInsights.perFeedTarget.minMl}–${routineInsights.perFeedTarget.maxMl})`
                        : `÷ ${routineInsights.feedsPerDay} feeds`}
                    </span>
                  </div>
                  {routineInsights.perFeedTarget !== null && routineInsights.perFeedTarget.feeds !== routineInsights.feedsPerDay && (
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Your {routineInsights.feedsPerDay} feeds a day fall well short of (or go over) the daily target within your min and max feed size, so the target is shared over {routineInsights.perFeedTarget.feeds} feeds.
                    </div>
                  )}
                  {routineInsights.dailyTargetCapped && (
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      The formula goes over {APP_CONFIG.feeding.maxDailyMilkMl} mL a day here, so that value is held at the {APP_CONFIG.feeding.maxDailyMilkMl} mL cap (shown with →).
                    </div>
                  )}
                  {routineInsights.dailyTargetSource === 'toddler' && (
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      From 12 months milk sits beside meals, so the daily target is {routineInsights.targetMinMl}–{routineInsights.targetMaxMl} mL instead of weight × mL/kg. Change the mL/kg range above to use weight again.
                    </div>
                  )}
                  {routineInsights.recommendedFeedSource === 'own' && routineInsights.ownMedianFeedMl !== null && (
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>Suggested per feed = your baby's usual feed (last {APP_CONFIG.feeding.ownFeedAmount.lookbackDays} days), kept in range</span>
                      <span className="font-bold text-emerald-800 dark:text-emerald-300">
                        {routineInsights.ownMedianFeedMl} mL → {routineInsights.recommendedFeedMl} mL
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Visual Preview Bars */}
              {currentWeightKg !== null &&
                routineInsights.recommendedFeedMl !== null &&
                routineInsights.perFeedMinMl !== null &&
                routineInsights.perFeedMaxMl !== null &&
                routineInsights.estimatedTargetMl !== null &&
                routineInsights.targetMinMl !== null &&
                routineInsights.targetMaxMl !== null && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[0.6875rem] font-bold text-stone-700 dark:text-stone-200">
                        <span>Per Feed ({milkFormulaConfig.targetRangePct}%)</span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {routineInsights.recommendedFeedMl} mL
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-emerald-200/70 dark:bg-emerald-900/60">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-emerald-500/80 dark:bg-emerald-400/80"
                          style={{ width: `${milkFormulaConfig.targetRangePct}%` }}
                        />
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-stone-900 dark:bg-white border-2 border-emerald-500"
                          style={{ left: `${milkFormulaConfig.targetRangePct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[0.625rem] font-mono text-stone-500 dark:text-stone-400">
                        <span>Min {routineInsights.perFeedMinMl} mL</span>
                        <span>Max {routineInsights.perFeedMaxMl} mL</span>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[0.6875rem] font-bold text-stone-700 dark:text-stone-200">
                        <span>Per Day ({milkFormulaConfig.targetRangePct}%)</span>
                        <span className="font-mono text-stone-900 dark:text-white">
                          {routineInsights.estimatedTargetMl} mL
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-stone-200 dark:bg-stone-700">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-stone-500/80 dark:bg-stone-400/80"
                          style={{ width: `${milkFormulaConfig.targetRangePct}%` }}
                        />
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-stone-900 dark:bg-white border-2 border-stone-500"
                          style={{ left: `${milkFormulaConfig.targetRangePct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[0.625rem] font-mono text-stone-500 dark:text-stone-400">
                        <span>Min {routineInsights.targetMinMl} mL</span>
                        <span>Max {routineInsights.targetMaxMl} mL</span>
                      </div>
                    </div>
                  </div>
                )}
              {formulaFeedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                    formulaFeedback.type === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                      : formulaFeedback.type === 'warning'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {formulaFeedback.message}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="shrink-0 px-5 py-3.5 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70 dark:bg-stone-900/80">
              <button
                type="button"
                onClick={() => void resetMilkFormula()}
                disabled={!isFormulaCustomized || isSavingFormula}
                className="px-3 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to default</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveMilkFormula()}
                  disabled={isSavingFormula || (!hasUnsavedFormulaChanges && hasCustomMilkFormulaConfig)}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingFormula ? 'Saving…' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsFormulaModalOpen(false)}
                  className="px-4 py-1.5 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
            </>)}
          </div>
        </div>
      )}
    </>
  );
};
