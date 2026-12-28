import React from 'react';
import { APP_CONFIG } from '../../../appConfig';
import {
  TrendingUp,
  ShieldCheck,
} from 'lucide-react';
import { UnitSystem } from '../../../types';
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

/** Baby sections of the card detail pop-up (weight, length, head, milestones, stage), moved out of CardDetailPopupModal.tsx with its code unchanged. */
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
                    {data.weightKg ? UnitConverter.formatWeight(data.weightKg, unitSystem) : '9.12 kg'}
                  </div>
                  {data.smoothedWeightKg !== undefined && data.smoothingBadgeLabel && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 text-[0.625rem] font-bold font-mono tabular-nums">
                      {data.smoothingBadgeLabel}: {UnitConverter.formatFittedWeight(data.smoothedWeightKg, unitSystem)}
                    </span>
                  )}
                </div>

                {/* Percentile visual track */}
                <div className="mt-3">
                  <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 mb-1 font-medium">
                    <span>3rd percentile</span>
                    <span className="text-emerald-800 dark:text-emerald-300 font-bold">
                      {data.weightPct ?? 54}th Percentile (Ideal Median)
                    </span>
                    <span>97th percentile</span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full relative overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-emerald-500 to-teal-400 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(5, data.weightPct ?? 54))}%` }}
                    />
                  </div>
                </div>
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
                  <p className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5">WHO LMS standard deviation</p>
                </div>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              {/* Actionable Recommendations */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Pediatric Recommendations
                </div>
                <div className="space-y-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-2.5">
                    <span className="text-base">🥑</span>
                    <div>
                      <div className="font-semibold text-emerald-950 dark:text-emerald-200">
                        Nutritional Balance
                      </div>
                      <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                        Pair breastmilk/formula with iron-rich foods (purees, soft avocado, scrambled egg yolk, shredded meats) 2–3 times daily.
                      </p>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-2.5">
                    <span className="text-base">🩺</span>
                    <div>
                      <div className="font-semibold text-amber-950 dark:text-amber-200">
                        When to Consult Doctor
                      </div>
                      <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                        Weight crossing 2 major percentile curves downward or refusal of liquids/solids for consecutive days warrant pediatric checkup.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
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
                  {data.lengthCm ? UnitConverter.formatLength(data.lengthCm, unitSystem) : '72.4 cm'}
                </div>

                <div className="mt-3">
                  <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 mb-1 font-medium">
                    <span>3rd percentile</span>
                    <span className="text-teal-800 dark:text-teal-300 font-bold">
                      {data.lengthPct ?? 61}th Percentile (Slightly Above Average)
                    </span>
                    <span>97th percentile</span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full relative overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-teal-500 to-sky-400 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(5, data.lengthPct ?? 61))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60">
                  <div className="text-stone-500 dark:text-stone-400 text-[0.625rem] font-semibold uppercase">
                    Growth Pattern
                  </div>
                  <div className="font-bold text-stone-900 dark:text-white mt-1 text-sm">
                    Saltatory Spurts
                  </div>
                  <p className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5">Lengthens in surges during deep sleep</p>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60">
                  <div className="text-stone-500 dark:text-stone-400 text-[0.625rem] font-semibold uppercase">
                    Monthly Velocity
                  </div>
                  <div className="font-bold text-stone-900 dark:text-white mt-1 text-sm">
                    ~1.2 cm / month
                  </div>
                  <p className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5">Normal second-half infancy rate</p>
                </div>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Recommendations for Stature
                </div>
                <div className="p-2.5 rounded-xl bg-teal-500/10 border border-teal-500/20 text-xs space-y-1">
                  <div className="font-semibold text-teal-950 dark:text-teal-200">
                    🦴 Bone & Spinal Alignment
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Ensure 400 IU Vitamin D daily. Floor freedom to stretch legs, kick, and roll strengthens hip joints and long bones.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== BABY HEAD CIRCUMFERENCE ===================== */}
          {type === 'baby-head' && (
            <>
              <div className="bg-amber-50/60 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/70 dark:border-amber-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                    Cranial Development
                  </span>
                  <span className="text-[0.6875rem] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                    Neuro Marker
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  {data.headCircumferenceCm
                    ? UnitConverter.formatLength(data.headCircumferenceCm, unitSystem)
                    : '45.4 cm'}
                </div>

                <div className="mt-3">
                  <div className="flex justify-between text-[0.625rem] text-stone-500 dark:text-stone-400 mb-1 font-medium">
                    <span>3rd percentile</span>
                    <span className="text-amber-800 dark:text-amber-300 font-bold">
                      {data.hcPct ?? 58}th Percentile (Ideal Neuro Growth)
                    </span>
                    <span>97th percentile</span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full relative overflow-hidden">
                    <div
                      className="h-full bg-linear-to-r from-amber-500 to-orange-400 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(5, data.hcPct ?? 58))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60 text-xs">
                <div className="flex items-center justify-between font-semibold text-stone-900 dark:text-white">
                  <span>Anterior Fontanelle Status</span>
                  <span className="text-emerald-700 dark:text-emerald-400 text-[0.6875rem]">Open & Pulsatile (Normal)</span>
                </div>
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-1 leading-relaxed">
                  The soft spot on the crown naturally closes between 9 and 18 months, accommodating dramatic brain volume expansion.
                </p>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Brain Development Activities
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
                  <div className="font-semibold text-amber-950 dark:text-amber-200">
                    🧠 Cognitive & Synaptic Play
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Point and name everyday objects; play peek-a-boo to solidify object permanence; respond to every babble to foster language maps.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== BABY MILESTONES ===================== */}
          {type === 'baby-milestones' && (
            <>
              <div className="bg-rose-50/60 dark:bg-rose-950/30 rounded-2xl p-4 border border-rose-200/70 dark:border-rose-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-rose-900 dark:text-rose-300">
                    CDC Developmental Milestones
                  </span>
                  <span className="text-[0.6875rem] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                    AAP Surveillance
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  {data.completedMilestonesCount ?? 8} / {data.totalMilestonesCount ?? 8} Markers Achieved
                </div>
                <div className="text-[0.6875rem] text-rose-800 dark:text-rose-300 mt-1 font-medium">
                  Fully on track for Month 9 cognitive, social, and motor development!
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Key Skills to Nurture This Month
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                    <span className="font-semibold text-stone-900 dark:text-white">🧸 Gross Motor</span>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">Cruising furniture & sturdy sitting</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                    <span className="font-semibold text-stone-900 dark:text-white">🤏 Fine Motor</span>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">Thumb & index pincer grasp practice</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                    <span className="font-semibold text-stone-900 dark:text-white">🗣️ Language</span>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">Consonant chains (mamama, dadada)</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                    <span className="font-semibold text-stone-900 dark:text-white">💖 Social</span>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">Stranger awareness & peek-a-boo</p>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ===================== BABY STAGE WONDER ===================== */}
          {type === 'baby-stage' && (
            <>
              <div className="bg-linear-to-r from-amber-500/15 via-rose-500/10 to-teal-500/10 dark:from-amber-950/40 dark:via-rose-950/25 dark:to-teal-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🥑</span>
                  <div>
                    <h4 className="font-bold text-stone-900 dark:text-white text-sm">
                      Week {data.currentBabyWeeks || 38} · Wonder of Categories
                    </h4>
                    <span className="text-[0.6875rem] text-amber-800 dark:text-amber-300 font-medium">
                      Developmental Leap 6
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Baby realizes that the world is organized into categories: horses and dogs are animals; bananas and carrots are foods.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Four Pillars Recommendation
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <span className="font-semibold text-emerald-950 dark:text-emerald-200">🥗 Feeding</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Soft table finger foods + sip cups</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                    <span className="font-semibold text-indigo-950 dark:text-indigo-200">😴 Sleep</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">2.75–3.25h awake window, 2 naps</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
                    <span className="font-semibold text-amber-950 dark:text-amber-200">🧸 Activities</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Dropping balls into containers</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                    <span className="font-semibold text-rose-950 dark:text-rose-200">🩺 Safety</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Anchor heavy bookshelves and TVs</p>
                  </div>
                </div>
              </div>
            </>
          )}
    </>
  );
};
