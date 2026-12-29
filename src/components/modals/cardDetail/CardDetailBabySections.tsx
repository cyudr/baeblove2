import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import {
  TrendingUp,
  ShieldCheck,
} from 'lucide-react';
import { UnitSystem } from '../../../types';
import { formatPercentile } from '../../../utils/formatNumber';
import { UnitConverter, getActiveGrowthStandard } from '../../../data/growthStandards';
import type { PopupCardType } from '../CardDetailPopupModal';

export interface CardDetailBabySectionsProps {
  chartContent: React.ReactNode;
  data: {
        weightKg?: number;
        smoothedWeightKg?: number;
        smoothingBadgeLabel?: string;
        weightPct?: number;
        weightVelocityLabel?: string;
        weightVelocityDays?: number;
        weightZScore?: string;
        lengthCm?: number;
        lengthPct?: number;
        headCircumferenceCm?: number;
        hcPct?: number;
        completedMilestonesCount?: number;
        totalMilestonesCount?: number;
        currentBabyWeeks?: number;
        currentBabyMonth?: number;
        gestationalWeeks?: number;
        gestationalDays?: number;
        efwGrams?: number;
        fetalBpdMm?: number;
        fetalHcMm?: number;
        fetalAcMm?: number;
        fetalFlMm?: number;
        fetalScanDate?: string;
        fruitEmoji?: string;
        fruitName?: string;
        fruitLength?: string;
        kicksCount?: number;
        milestoneItem?: {
            id: string;
            title: string;
            description: string;
            category: string;
            tips?: string;
            recommendation?: string;
            whenToConsult?: string;
        };
        pointerTitle?: string;
        pointerCategory?: string;
        pointerBadge?: string;
        pointerDesc?: string;
        pointerMetrics?: Array<{
            label: string;
            value: string;
            sub?: string;
        }>;
        pointerEvidence?: string;
        pointerActionSteps?: string[];
        pointerWhenToConsult?: string;
    };
  type: PopupCardType;
  unitSystem: UnitSystem;
}

/** Baby sections of the card detail pop-up (weight, length, head). Only the baby's own numbers belong here: no fixed advice or sample values. */
export const CardDetailBabySections: React.FC<CardDetailBabySectionsProps> = ({ chartContent, data, type, unitSystem }) => {
  return (
    <>
          {type === 'baby-weight' && (
            <>
              {/* Visual Metric & Percentile Meter */}
              <div className="bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl p-4 border border-emerald-200/70 dark:border-emerald-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                    Current Weight
                  </span>
                  <span className="text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    {getActiveGrowthStandard().short} Standard
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 mt-1">
                  <div className="text-2xl font-bold text-stone-900 dark:text-white font-mono tabular-nums">
                    {data.weightKg ? UnitConverter.formatWeight(data.weightKg, unitSystem) : 'No weight yet'}
                  </div>
                  {data.smoothedWeightKg !== undefined && data.smoothingBadgeLabel && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 text-[0.625rem] font-bold font-mono tabular-nums">
                      {data.smoothingBadgeLabel}: {UnitConverter.formatFittedWeight(data.smoothedWeightKg, unitSystem)}
                    </span>
                  )}
                </div>

                {/* Percentile visual track */}
                {data.weightPct !== undefined && (
                <div className="mt-3">
                  <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 mb-1 font-medium">
                    <span>3rd percentile</span>
                    <span className="text-emerald-800 dark:text-emerald-300 font-bold">
                      {formatPercentile(data.weightPct)}
                    </span>
                    <span>97th percentile</span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full relative overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-emerald-500 to-teal-400 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(5, data.weightPct ?? 0))}%` }}
                    />
                  </div>
                </div>
                )}
              </div>

              {/* Visual Insights Grid */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60">
                  <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 text-[0.625rem] font-semibold uppercase">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                    Weight Gain
                  </div>
                  <div className="font-bold text-stone-900 dark:text-white mt-1 text-sm">
                    {data.weightVelocityLabel || 'Not enough weights'}
                  </div>
                  <p className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5">
                    {data.weightVelocityLabel ? `Over ${data.weightVelocityDays} days` : `Needs weights ${APP_CONFIG.clinical.weightProjection.minGainSpanDays} or more days apart`}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60">
                  <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 text-[0.625rem] font-semibold uppercase">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                    Z-Score
                  </div>
                  <div className="font-bold text-stone-900 dark:text-white mt-1 text-sm">
                    {data.weightZScore || '—'}
                  </div>
                  <p className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5">{getActiveGrowthStandard().short}, distance from the median</p>
                </div>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                Ask your doctor if the weight crosses two percentile lines downward, or if feeds are refused.
              </p>
            </>
          )}

          {/* ===================== BABY LENGTH ===================== */}
          {type === 'baby-length' && (
            <>
              <div className="bg-teal-50/60 dark:bg-teal-950/30 rounded-2xl p-4 border border-teal-200/70 dark:border-teal-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-teal-900 dark:text-teal-300">
                    Recumbent Length
                  </span>
                  <span className="text-[0.6875rem] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider">
                    Crown to Heel
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  {data.lengthCm ? UnitConverter.formatLength(data.lengthCm, unitSystem) : 'No length yet'}
                </div>

                {data.lengthPct !== undefined && (
                <div className="mt-3">
                  <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 mb-1 font-medium">
                    <span>3rd percentile</span>
                    <span className="text-teal-800 dark:text-teal-300 font-bold">
                      {formatPercentile(data.lengthPct)}
                    </span>
                    <span>97th percentile</span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full relative overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-teal-500 to-sky-400 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(5, data.lengthPct ?? 0))}%` }}
                    />
                  </div>
                </div>
                )}
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}
            </>
          )}

          {/* ===================== BABY HEAD CIRCUMFERENCE ===================== */}
          {type === 'baby-head' && (
            <>
              <div className="bg-amber-50/60 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/70 dark:border-amber-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                    Head size
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  {data.headCircumferenceCm
                    ? UnitConverter.formatLength(data.headCircumferenceCm, unitSystem)
                    : 'No head size yet'}
                </div>

                {data.hcPct !== undefined && (
                <div className="mt-3">
                  <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 mb-1 font-medium">
                    <span>3rd percentile</span>
                    <span className="text-amber-800 dark:text-amber-300 font-bold">
                      {formatPercentile(data.hcPct)}
                    </span>
                    <span>97th percentile</span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full relative overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-amber-500 to-orange-400 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(5, data.hcPct ?? 0))}%` }}
                    />
                  </div>
                </div>
                )}
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}
            </>
          )}
    </>
  );
};
