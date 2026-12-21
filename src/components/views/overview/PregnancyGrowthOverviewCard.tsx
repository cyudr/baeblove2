import React from 'react';
import { UnitConverter, getActiveGrowthStandard } from '../../../data/growthStandards';
import {
  Scale,
  Ruler,
  Calendar,
  ArrowRight,
  LineChart,
  Apple,
} from 'lucide-react';
import type { PopupCardType } from '../../modals/CardDetailPopupModal';

import {
  FITTED_VALUE_CARD_LABEL,
} from '../../../utils/growthSmoothing';
import {
  type OverviewPopupChartKind,
} from './overviewShared';

export interface PregnancyGrowthOverviewCardProps {
  activeBabyMeasurements: import("../../../types").BabyMeasurement[];
  activeFetalMeasurements: import("../../../types").FetalMeasurement[];
  activeFetalStage: import("../../../data/stagesExpectationsData").FetalWeekStage | null;
  activeGrowthFormulaConfig: import("../../../types").GrowthFormulaConfig;
  currentFetalWeek: number;
  currentTrimester: number;
  daysToDueDate: number;
  formulaSettings: import("../../../types").FormulaSettings;
  gestationalAgeInfo: {
        weeks: number;
        days: number;
        totalDays: number;
    } | null;
  isBaby: boolean;
  latestCheckupDate: string;
  latestFetalM: import("../../../types").FetalMeasurement;
  lengthIsFromBirth: boolean;
  lengthPct: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  onNavigateTab: (tab: string) => void;
  onOpenFormulaModal: (() => void) | undefined;
  openPointerModal: (title: string, desc: string, evidence?: string, actionSteps?: string[], whenToConsult?: string, badge?: string, category?: string, metrics?: Array<{
        label: string;
        value: string;
        sub?: string;
    }>, chartKind?: OverviewPopupChartKind) => void;
  openPopup: (type: PopupCardType, chartKind?: OverviewPopupChartKind) => void;
  pregnancyPercent: number;
  profileGrowthRecords: import("../../../types").GrowthRecord[];
  resolvedLengthCm: number | undefined;
  resolvedLengthDate: string | null;
  resolvedWeightDate: string | null;
  resolvedWeightKg: number | undefined;
  smoothedWeightTimeline: import("../../../utils/growthSmoothing").SmoothedWeightTimeline;
  unitSystem: import("../../../types").UnitSystem;
  weightIsFromBirth: boolean;
  weightPct: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  weightVelocityInfo: {
        gPerDay: number;
        diffDays: number;
        lookbackDays: number;
    } | null;
}

/** Growth overview card of the Overview screen (pregnancy profiles), moved out of GrowthDashboardView.tsx with its code unchanged. */
export const PregnancyGrowthOverviewCard: React.FC<PregnancyGrowthOverviewCardProps> = ({
  activeBabyMeasurements,
  activeFetalMeasurements,
  activeFetalStage,
  activeGrowthFormulaConfig,
  currentFetalWeek,
  currentTrimester,
  daysToDueDate,
  formulaSettings,
  gestationalAgeInfo,
  isBaby,
  latestCheckupDate,
  latestFetalM,
  lengthIsFromBirth,
  lengthPct,
  onNavigateTab,
  onOpenFormulaModal,
  openPointerModal,
  openPopup,
  pregnancyPercent,
  profileGrowthRecords,
  resolvedLengthCm,
  resolvedLengthDate,
  resolvedWeightDate,
  resolvedWeightKg,
  smoothedWeightTimeline,
  unitSystem,
  weightIsFromBirth,
  weightPct,
  weightVelocityInfo,
}) => {
  return (
    <>
        {!isBaby && (
        <section
          id="card-growth-overview"
          className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
        >
          {/* Card Header */}
          <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <LineChart className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                  Growth Overview
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {onOpenFormulaModal ? (
                    <button
                      type="button"
                      onClick={onOpenFormulaModal}
                      className="hover:text-emerald-700 dark:hover:text-emerald-300 hover:underline cursor-pointer"
                    >
                      {isBaby
                        ? getActiveGrowthStandard().name
                        : `${formulaSettings.fetalEfwFormula.toUpperCase()} · ${formulaSettings.gestationalMethod}`}
                    </button>
                  ) : (
                    <span>{isBaby ? getActiveGrowthStandard().name : 'Ultrasound Biometrics'}</span>
                  )}
                  {latestCheckupDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Latest {latestCheckupDate}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('charts')}
              className="px-3 py-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Growth Tab</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card Body: Baby vs Fetal */}
          {isBaby ? (
            <div className="grid grid-cols-2 divide-x divide-stone-100 dark:divide-stone-800">
              {/* Weight */}
              <button
                type="button"
                onClick={() => openPopup('baby-weight', 'baby-weight')}
                className="p-4 sm:p-5 text-left flex flex-col justify-between gap-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                    <Scale className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Weight</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                    {weightPct ? `${weightPct.percentile}%` : '—'}
                  </span>
                </div>

                <div>
                  <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white leading-tight group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
                    {resolvedWeightKg !== undefined
                      ? UnitConverter.formatWeight(resolvedWeightKg, unitSystem)
                      : '—'}
                  </div>
                  {activeGrowthFormulaConfig.growthSmooth !== 'none' &&
                    smoothedWeightTimeline.latest && (
                      <div className="text-[0.625rem] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-0.5 break-words">
                        {FITTED_VALUE_CARD_LABEL}:{' '}
                        {UnitConverter.formatWeight(
                          smoothedWeightTimeline.latest.smoothedWeightKg,
                          unitSystem
                        )}
                      </div>
                    )}
                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1 break-words">
                    {weightVelocityInfo
                      ? `${weightVelocityInfo.gPerDay >= 0 ? '+' : ''}${weightVelocityInfo.gPerDay} g/day`
                      : resolvedWeightDate
                        ? weightIsFromBirth
                          ? `Birth · ${resolvedWeightDate}`
                          : resolvedWeightDate
                        : 'No log yet'}
                  </div>
                </div>

                <div className="w-full h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(4, weightPct?.percentile ?? 0))}%` }}
                  />
                </div>
              </button>

              {/* Length */}
              <button
                type="button"
                onClick={() => openPopup('baby-length', 'baby-length')}
                className="p-4 sm:p-5 text-left flex flex-col justify-between gap-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                    <Ruler className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>Length</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                    {lengthPct ? `${lengthPct.percentile}%` : '—'}
                  </span>
                </div>

                <div>
                  <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white leading-tight group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">
                    {resolvedLengthCm !== undefined
                      ? UnitConverter.formatLength(resolvedLengthCm, unitSystem)
                      : '—'}
                  </div>
                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1 break-words">
                    {resolvedLengthDate
                      ? lengthIsFromBirth
                        ? `Birth · ${resolvedLengthDate}`
                        : resolvedLengthDate
                      : 'No log yet'}
                  </div>
                </div>

                <div className="w-full h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(4, lengthPct?.percentile ?? 0))}%` }}
                  />
                </div>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-stone-100 dark:divide-stone-800">
              {/* Gestational Age */}
              <button
                type="button"
                onClick={() => openPopup('fetal-gestational-age', 'fetal-biometrics')}
                className="p-4 sm:p-5 text-left flex flex-col justify-between gap-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                    <Calendar className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Gestation</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                    Tri {currentTrimester}
                  </span>
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white leading-tight">
                    {gestationalAgeInfo?.weeks}w {gestationalAgeInfo?.days}d
                  </div>
                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1">
                    {daysToDueDate}d to due date · {pregnancyPercent}%
                  </div>
                </div>
                <div className="w-full h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-rose-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, pregnancyPercent)}%` }}
                  />
                </div>
              </button>

              {/* EFW */}
              <button
                type="button"
                onClick={() => openPopup('fetal-efw', 'fetal-biometrics')}
                className="p-4 sm:p-5 text-left flex flex-col justify-between gap-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                    <Scale className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Estimated EFW</span>
                  </span>
                </div>
                <div>
                  <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white leading-tight">
                    {latestFetalM?.efwGrams
                      ? UnitConverter.formatFetalWeight(latestFetalM.efwGrams, unitSystem)
                      : '—'}
                  </div>
                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1">
                    {latestFetalM?.date ? `Scan · ${latestFetalM.date}` : 'No scan yet'}
                  </div>
                </div>
                <div className="text-[0.6875rem] text-emerald-700 dark:text-emerald-400 font-semibold">
                  Biometric details →
                </div>
              </button>

              {/* Biometrics */}
              <button
                type="button"
                onClick={() =>
                  openPointerModal(
                    'Ultrasound Fetal Biometrics',
                    latestFetalM
                      ? `Latest prenatal scan recorded on ${latestFetalM.date} at ${latestFetalM.gestationalWeeks}w ${latestFetalM.gestationalDays}d gestation.`
                      : 'No ultrasound biometric measurements have been logged yet.',
                    'Standard second- and third-trimester obstetric biometry combines Biparietal Diameter (BPD), Head Circumference (HC), Abdominal Circumference (AC), and Femur Length (FL) to estimate fetal weight and track symmetric growth.',
                    [
                      'Enter BPD, HC, AC, and FL in millimeters from your ultrasound report',
                      'Compare serial scans 2–4 weeks apart to evaluate growth velocity',
                    ],
                    'Review any biometric discrepancy or percentile drop with your OB-GYN.',
                    'Obstetric Biometry',
                    'Ultrasound Scan Summary',
                    [
                      { label: 'BPD', value: latestFetalM?.bpdMm ? `${latestFetalM.bpdMm} mm` : '—', sub: 'Biparietal Diameter' },
                      { label: 'HC', value: latestFetalM?.hcMm ? `${latestFetalM.hcMm} mm` : '—', sub: 'Head Circumference' },
                      { label: 'AC', value: latestFetalM?.acMm ? `${latestFetalM.acMm} mm` : '—', sub: 'Abdominal Circumference' },
                      { label: 'FL', value: latestFetalM?.flMm ? `${latestFetalM.flMm} mm` : '—', sub: 'Femur Length' },
                    ],
                    'fetal-biometrics'
                  )
                }
                className="p-4 sm:p-5 text-left flex flex-col justify-between gap-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                  <Ruler className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>Ultrasound Scan</span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-stone-800 dark:text-stone-200">
                  <div>BPD {latestFetalM?.bpdMm ?? '—'}</div>
                  <div>HC {latestFetalM?.hcMm ?? '—'}</div>
                  <div>AC {latestFetalM?.acMm ?? '—'}</div>
                  <div>FL {latestFetalM?.flMm ?? '—'}</div>
                </div>
                <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Values in mm
                </div>
              </button>

              {/* Botanical Scale */}
              <button
                type="button"
                onClick={() => openPopup('fetal-size', 'fetal-biometrics')}
                className="p-4 sm:p-5 text-left flex flex-col justify-between gap-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300">
                  <Apple className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Size Reference</span>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-black text-stone-900 dark:text-white leading-tight break-words">
                    {activeFetalStage?.fruitEmoji || '🌱'}{' '}
                    {activeFetalStage?.fruitComparison || 'Growing'}
                  </div>
                  <div className="text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1">
                    {activeFetalStage?.babyLength || '—'} · {activeFetalStage?.babyWeight || '—'}
                  </div>
                </div>
                <div className="text-[0.6875rem] text-amber-700 dark:text-amber-400 font-semibold">
                  Week {currentFetalWeek} guide →
                </div>
              </button>
            </div>
          )}

          {/* Concise Footer Strip */}
          <div className="px-5 py-3 bg-stone-50/70 dark:bg-stone-800/40 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-stone-500 dark:text-stone-400 font-mono tabular-nums">
              {isBaby
                ? `${activeBabyMeasurements.length} checkups · ${profileGrowthRecords.length} daily logs`
                : `${activeFetalMeasurements.length} ultrasound scans logged`}
            </span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigateTab('charts')}
                className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap"
              >
                Growth Curves →
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('logs')}
                className="font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:underline cursor-pointer whitespace-nowrap"
              >
                Full History →
              </button>
            </div>
          </div>
        </section>
        )}
    </>
  );
};
