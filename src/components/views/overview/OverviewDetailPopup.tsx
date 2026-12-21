import React, { Suspense } from 'react';
import { getActiveGrowthStandard } from '../../../data/growthStandards';
import { MilestoneItem } from '../../../types';
import type { PopupCardType } from '../../modals/CardDetailPopupModal';
import { lazyView } from '../../../utils/lazyView';

// Pop-ups: downloaded when first opened (and preloaded while idle), not with the first screen.
const CardDetailPopupModal = lazyView(() => import('../../modals/CardDetailPopupModal').then((m) => m.CardDetailPopupModal));
import {
  FITTED_VALUE_CARD_LABEL,
} from '../../../utils/growthSmoothing';
import {
  DiaperOutputTrendChart,
  FeedingVolumeTrendChart,
  FetalBiometricsChart,
  InteractiveGrowthChart,
  MiniBmiCard,
  MiniTemperatureCard,
  MiniWhoMetricCard,
  type OverviewPopupChartKind,
  RoutineIntervalTrendChart,
  chartLoading,
} from './overviewShared';

export interface OverviewDetailPopupProps {
  activeBabyMeasurements: import("../../../types").BabyMeasurement[];
  activeCompletedMilestones: import("../../../types").CompletedMilestone[];
  activeFetalMeasurements: import("../../../types").FetalMeasurement[];
  activeFetalStage: import("../../../data/stagesExpectationsData").FetalWeekStage | null;
  activeGrowthFormulaConfig: import("../../../types").GrowthFormulaConfig;
  activeProfile: import("../../../types").ChildProfile;
  birthDateShort: string | null;
  bracketMilestones: MilestoneItem[];
  currentBabyMonth: number;
  currentBabyWeeks: number;
  customPointerData: {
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
  feedCalcRecords: import("../../../types").RoutineRecord[];
  gestationalAgeInfo: {
        weeks: number;
        days: number;
        totalDays: number;
    } | null;
  hcPct: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  isDark: boolean;
  isPopupOpen: boolean;
  latestFetalM: import("../../../types").FetalMeasurement;
  lengthPct: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  mergedBabyMeasurements: import("../../../types").BabyMeasurement[];
  onOpenFormulaModal: (() => void) | undefined;
  onOpenLogModal: () => void;
  popupChartKind: OverviewPopupChartKind;
  popupType: PopupCardType | null;
  popupUsed: React.RefObject<boolean>;
  profileGrowthRecords: import("../../../types").GrowthRecord[];
  resolveWeightForDate: (dateStr: string) => import("../../../utils/careInterpreter").ResolvedDailyWeight | null;
  resolvedHcCm: number | undefined;
  resolvedLengthCm: number | undefined;
  resolvedWeightKg: number | undefined;
  routineInsights: import("../../../utils/careInterpreter").RoutineInterpretation;
  selectedMilestoneItem: MilestoneItem | undefined;
  setIsPopupOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPopupChartKind: React.Dispatch<React.SetStateAction<OverviewPopupChartKind>>;
  smoothedWeightTimeline: import("../../../utils/growthSmoothing").SmoothedWeightTimeline;
  unitSystem: import("../../../types").UnitSystem;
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

/** Detail pop-up of the Overview screen (pointers, details and full charts), moved out of GrowthDashboardView.tsx with its code unchanged. */
export const OverviewDetailPopup: React.FC<OverviewDetailPopupProps> = ({
  activeBabyMeasurements,
  activeCompletedMilestones,
  activeFetalMeasurements,
  activeFetalStage,
  activeGrowthFormulaConfig,
  activeProfile,
  birthDateShort,
  bracketMilestones,
  currentBabyMonth,
  currentBabyWeeks,
  customPointerData,
  feedCalcRecords,
  gestationalAgeInfo,
  hcPct,
  isDark,
  isPopupOpen,
  latestFetalM,
  lengthPct,
  mergedBabyMeasurements,
  onOpenFormulaModal,
  onOpenLogModal,
  popupChartKind,
  popupType,
  popupUsed,
  profileGrowthRecords,
  resolveWeightForDate,
  resolvedHcCm,
  resolvedLengthCm,
  resolvedWeightKg,
  routineInsights,
  selectedMilestoneItem,
  setIsPopupOpen,
  setPopupChartKind,
  smoothedWeightTimeline,
  unitSystem,
  weightPct,
  weightVelocityInfo,
}) => {
  return (
    <>
      {popupUsed.current && (
      <Suspense fallback={null}>
      <CardDetailPopupModal
        isOpen={isPopupOpen}
        onClose={() => {
          setIsPopupOpen(false);
          setPopupChartKind(null);
        }}
        type={popupType}
        profile={activeProfile}
        unitSystem={unitSystem}
        chartContent={(() => {
          if (!isPopupOpen || !popupChartKind) return undefined;
          const chart = (() => {
          const focusDate = routineInsights.todayBucket.date;
          const targetCadenceHours =
            routineInsights.feedsPerDay > 0
              ? 24 / routineInsights.feedsPerDay
              : null;

          const handleOpenFormulaFromPopup = onOpenFormulaModal
            ? () => {
                setIsPopupOpen(false);
                setPopupChartKind(null);
                onOpenFormulaModal();
              }
            : undefined;
          const handleOpenLogFromPopup = () => {
            setIsPopupOpen(false);
            setPopupChartKind(null);
            onOpenLogModal();
          };

          switch (popupChartKind) {
            case 'baby-weight':
              return (
                <InteractiveGrowthChart
                  profile={activeProfile}
                  measurements={mergedBabyMeasurements}
                  unitSystem={unitSystem}
                  onOpenFormulaModal={handleOpenFormulaFromPopup}
                />
              );
            case 'baby-length':
              return (
                <MiniWhoMetricCard
                  title="Length"
                  subtitle={`Height / Length vs ${getActiveGrowthStandard().short} 3–97th`}
                  metric="length"
                  accent="teal"
                  profile={activeProfile}
                  measurements={mergedBabyMeasurements}
                  fetalMeasurements={activeFetalMeasurements}
                  unitSystem={unitSystem}
                  isDark={isDark}
                  onOpenLogModal={handleOpenLogFromPopup}
                />
              );
            case 'baby-head':
              return (
                <MiniWhoMetricCard
                  title="Cranial"
                  subtitle={`Head Circumference vs ${getActiveGrowthStandard().short} 3–97th`}
                  metric="headCircumference"
                  accent="violet"
                  profile={activeProfile}
                  measurements={mergedBabyMeasurements}
                  fetalMeasurements={activeFetalMeasurements}
                  unitSystem={unitSystem}
                  isDark={isDark}
                  onOpenLogModal={handleOpenLogFromPopup}
                />
              );
            case 'baby-bmi-temp':
              return (
                <div className="space-y-4">
                  <MiniBmiCard
                    profile={activeProfile}
                    pediatricMeasurements={activeBabyMeasurements}
                    allGrowthRecords={profileGrowthRecords}
                    isDark={isDark}
                    onOpenLogModal={handleOpenLogFromPopup}
                  />
                  <MiniTemperatureCard growthRecords={profileGrowthRecords} isDark={isDark} />
                </div>
              );
            case 'fetal-biometrics':
              return (
                <FetalBiometricsChart
                  profile={activeProfile}
                  measurements={activeFetalMeasurements}
                  unitSystem={unitSystem}
                  onOpenFormulaModal={handleOpenFormulaFromPopup}
                />
              );
            case 'routine-milk':
              return (
                <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
                  <FeedingVolumeTrendChart
                    records={feedCalcRecords}
                    estimatedTargetMl={routineInsights.estimatedTargetMl}
                    recommendedFeedMl={routineInsights.recommendedFeedMl}
                    targetMinMl={routineInsights.targetMinMl}
                    targetMaxMl={routineInsights.targetMaxMl}
                    minRateMlPerKg={routineInsights.minRateMlPerKg}
                    maxRateMlPerKg={routineInsights.maxRateMlPerKg}
                    effectiveTargetMlPerKg={routineInsights.effectiveTargetMlPerKg}
                    focusDate={focusDate}
                    birthDate={birthDateShort}
                    resolveWeightForDate={resolveWeightForDate}
                  />
                </div>
              );
            case 'routine-next-feed':
              return (
                <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
                  <RoutineIntervalTrendChart
                    records={feedCalcRecords}
                    focusDate={focusDate}
                    birthDate={birthDateShort}
                    targetFeedCadenceHours={targetCadenceHours}
                  />
                </div>
              );
            case 'routine-diaper':
              return (
                <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
                  <DiaperOutputTrendChart
                    records={feedCalcRecords}
                    focusDate={focusDate}
                    birthDate={birthDateShort}
                  />
                </div>
              );
            case 'routine-7d-rhythm':
              return (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
                    <FeedingVolumeTrendChart
                      records={feedCalcRecords}
                      estimatedTargetMl={routineInsights.estimatedTargetMl}
                      recommendedFeedMl={routineInsights.recommendedFeedMl}
                      targetMinMl={routineInsights.targetMinMl}
                      targetMaxMl={routineInsights.targetMaxMl}
                      minRateMlPerKg={routineInsights.minRateMlPerKg}
                      maxRateMlPerKg={routineInsights.maxRateMlPerKg}
                      effectiveTargetMlPerKg={routineInsights.effectiveTargetMlPerKg}
                      focusDate={focusDate}
                      birthDate={birthDateShort}
                      resolveWeightForDate={resolveWeightForDate}
                    />
                  </div>
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4">
                    <RoutineIntervalTrendChart
                      records={feedCalcRecords}
                      focusDate={focusDate}
                      birthDate={birthDateShort}
                      targetFeedCadenceHours={targetCadenceHours}
                    />
                  </div>
                </div>
              );
            default:
              return undefined;
          }
          })();
          return chart ? <Suspense fallback={chartLoading}>{chart}</Suspense> : undefined;
        })()}
        data={{
          weightKg: resolvedWeightKg,
          smoothedWeightKg:
            activeGrowthFormulaConfig.growthSmooth !== 'none'
              ? smoothedWeightTimeline.latest?.smoothedWeightKg
              : undefined,
          smoothingBadgeLabel:
            activeGrowthFormulaConfig.growthSmooth !== 'none' && smoothedWeightTimeline.latest
              ? FITTED_VALUE_CARD_LABEL
              : undefined,
          weightPct: weightPct?.percentile,
          weightVelocityLabel: weightVelocityInfo
            ? `${weightVelocityInfo.gPerDay >= 0 ? '+' : ''}${weightVelocityInfo.gPerDay} g/day`
            : undefined,
          weightZScore:
            weightPct !== null
              ? `${weightPct.zScore >= 0 ? '+' : ''}${weightPct.zScore.toFixed(2)} SD`
              : undefined,
          lengthCm: resolvedLengthCm,
          lengthPct: lengthPct?.percentile,
          headCircumferenceCm: resolvedHcCm,
          hcPct: hcPct?.percentile,
          completedMilestonesCount: activeCompletedMilestones.length,
          totalMilestonesCount: bracketMilestones.length || 8,
          currentBabyWeeks,
          currentBabyMonth,
          gestationalWeeks: gestationalAgeInfo?.weeks || 28,
          gestationalDays: gestationalAgeInfo?.days || 0,
          efwGrams: latestFetalM?.efwGrams,
          fetalBpdMm: latestFetalM?.bpdMm,
          fetalHcMm: latestFetalM?.hcMm,
          fetalAcMm: latestFetalM?.acMm,
          fetalFlMm: latestFetalM?.flMm,
          fetalScanDate: latestFetalM?.date,
          fruitEmoji: activeFetalStage?.fruitEmoji || '🌱',
          fruitName: activeFetalStage?.fruitComparison || 'Growing',
          fruitLength: activeFetalStage?.babyLength || '—',
          milestoneItem: selectedMilestoneItem,
          ...customPointerData,
        }}
      />
      </Suspense>
      )}
    </>
  );
};
