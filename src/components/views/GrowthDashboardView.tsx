import React, { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { careToday, feedMergeGapMin } from '../../lib/dayTimes';
import { useMilkPlanEdits } from '../../lib/milkPlanEdits';
import { applyPlanToNextFeed, nextDayYmd, planForNextFeed } from '../../utils/milkPlan';
import { InstallAppButton } from '../common/InstallAppButton';
import { BabyOverview } from '../overview/BabyOverview';
import { usualMilkByNow } from '../../utils/milkByNow';
import { milkAmounts } from '../../utils/movingTotal';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { useApp } from '../../context/AppContext';
import { isNextDueStale } from '../../utils/nextDue';
import { APP_CONFIG } from '../../appConfig';
import { calculatePercentile } from '../../data/growthStandards';
import { calculateGestationalAge } from '../../data/fetalStandards';
import {
  getBabyWeekStage,
  getFetalWeekStage,
  getFetalWeekRecommendations,
  getBabyStageRecommendations,
} from '../../data/stagesExpectationsData';
import {
  CDC_MILESTONES,
  AGE_BRACKETS,
} from '../../data/milestonesData';
import { MilestoneItem } from '../../types';
import {
  Plus,
  Baby,
} from 'lucide-react';
import { ProfileIcon } from '../common/ProfileIcon';
import type { PopupCardType } from '../modals/CardDetailPopupModal';
import { GraduateFetalModal } from '../modals/GraduateFetalModal';
import { lazyView } from '../../utils/lazyView';

// Pop-ups: downloaded when first opened (and preloaded while idle), not with the first screen.
const AttachedPrenatalHistoryModal = lazyView(() =>
  import('../modals/AttachedPrenatalHistoryModal').then((m) => m.AttachedPrenatalHistoryModal)
);
import {
  buildDailyRoutineIntervalSummary,
  buildDailyWeightResolver,
  classifyTemperature,
  getAgeDaysOnDate,
  computeLastDiaperSummary,
  computeNextFeedRecommendation,
  nextFeedTimeText,
  nightRangeStatus,
  doesRecordMatchProfile,
  getGrowthRecordDate,
  interpretRoutineTable,
  withNursingLatchFeeds,
  mergeProfileGrowthMeasurements,
} from '../../utils/careInterpreter';
import {
  DAYS_PER_MONTH,
  computeExactAgeFromBirth,
  formatAdaptiveAgeFromDays,
  getLocalTodayDateStr,
} from '../../utils/ageCalculator';
import {
  computeSmoothedWeightTimeline,
  computeWeightVelocity,
} from '../../utils/growthSmoothing';
import {
  type OverviewPopupChartKind,
  formatCountdownMin,
  formatHoursHm,
} from './overview/overviewShared';
import { OverviewDetailPopup } from './overview/OverviewDetailPopup';
import { PregnancyRoutineOverviewCard } from './overview/PregnancyRoutineOverviewCard';
import { PregnancyGrowthOverviewCard } from './overview/PregnancyGrowthOverviewCard';
import { PregnancyHeroCard } from './overview/PregnancyHeroCard';

interface GrowthDashboardViewProps {
  onOpenLogModal: () => void;
  onNavigateTab: (tab: string) => void;
  onOpenProfileModal?: () => void;
  onOpenEditProfileModal?: () => void;
  onOpenFormulaModal?: () => void;
  onOpenLoveNoteModal?: (stageLabel: string) => void;
  onOpenCustomMilestoneModal?: () => void;
  onOpenExportModal?: () => void;
}

export const GrowthDashboardView: React.FC<GrowthDashboardViewProps> = ({
  onOpenLogModal,
  onNavigateTab,
  onOpenProfileModal,
  onOpenEditProfileModal,
  onOpenFormulaModal,
  onOpenLoveNoteModal,
}) => {
  const {
    activeProfile,
    activeBabyMeasurements,
    activeFetalMeasurements,
    activeCompletedMilestones,
    activeKickSessions,
    activeLoveNotes,
    growthRecords,
    routineRecords,
    activeMilkFormulaConfig,
    activeGrowthFormulaConfig,
    isEntriesLoading,
    addKickSession,
    toggleMilestone,
    unitSystem,
    formulaSettings,
    theme,
    activeBreastfeedingSessions,
    updateProfile,
  } = useApp();

  const isDark = theme === 'dark';

  // Popup modal state for pointer details & embedded full charts
  const [popupType, setPopupType] = useState<PopupCardType | null>(null);
  const [popupChartKind, setPopupChartKind] = useState<OverviewPopupChartKind>(null);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  // The pop-up's code is fetched at its first opening and stays mounted after that.
  const popupUsed = useRef(false);
  if (isPopupOpen) popupUsed.current = true;
  // Planned feeds changed by hand on the Routine Milk intake bar override the next feed here too.
  const milkPlanEdits = useMilkPlanEdits(activeProfile?.id);
  const [selectedMilestoneItem, setSelectedMilestoneItem] = useState<MilestoneItem | undefined>(
    undefined
  );
  const [customPointerData, setCustomPointerData] = useState<{
    pointerTitle?: string;
    pointerCategory?: string;
    pointerBadge?: string;
    pointerDesc?: string;
    pointerMetrics?: Array<{ label: string; value: string; sub?: string }>;
    pointerEvidence?: string;
    pointerActionSteps?: string[];
    pointerWhenToConsult?: string;
  }>({});

  const [isGraduateModalOpen, setIsGraduateModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  // Compact live kick counter state for fetal profiles
  const [isTimerActive, setIsTimerActive] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [liveKicksCount, setLiveKicksCount] = useState(0);

  useEffect(() => {
    if (!isTimerActive) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isTimerActive]);

  const isBaby = activeProfile?.type === 'baby';
  const todayDateStr = getLocalTodayDateStr();

  // Profile-scoped growth & routine records
  const profileGrowthRecords = useMemo(() => {
    if (!activeProfile) return [];
    return growthRecords.filter((g) => doesRecordMatchProfile(g, activeProfile));
  }, [growthRecords, activeProfile]);

  const profileRoutineRecords = useMemo(() => {
    if (!activeProfile) return [];
    return routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile));
  }, [routineRecords, activeProfile]);

  // Merge pediatric checkups (entries) with daily weight/length records (growth table)
  const mergedBabyMeasurements = useMemo(() => {
    if (!activeProfile || activeProfile.type !== 'baby') return [];
    return mergeProfileGrowthMeasurements(
      activeProfile,
      activeBabyMeasurements,
      growthRecords
    );
  }, [activeProfile, activeBabyMeasurements, growthRecords]);

  // Date-resolved smoothed weight helper for the full FeedingVolumeTrendChart inside Routine popups
  const resolveWeightForDate = useMemo(
    () =>
      buildDailyWeightResolver(
        profileGrowthRecords,
        activeBabyMeasurements,
        activeProfile,
        activeGrowthFormulaConfig
      ),
    [profileGrowthRecords, activeBabyMeasurements, activeProfile, activeGrowthFormulaConfig]
  );

  // Latest smoothed weight for anchoring milk intake recommendations
  const smoothedWeightTimeline = useMemo(
    () =>
      computeSmoothedWeightTimeline(
        profileGrowthRecords,
        activeBabyMeasurements,
        activeProfile,
        activeGrowthFormulaConfig
      ),
    [profileGrowthRecords, activeBabyMeasurements, activeProfile, activeGrowthFormulaConfig]
  );

  // Latest temperature logged in growth table
  const latestTempInfo = useMemo(() => {
    if (!isBaby || profileGrowthRecords.length === 0) return null;
    const withTemp = profileGrowthRecords
      .filter((r) => r.temperature !== null && Number.isFinite(r.temperature) && r.temperature > 0)
      .sort((a, b) => {
        const aKey = `${getGrowthRecordDate(a)}T${a.time ?? a.created_at.slice(11, 19)}`;
        const bKey = `${getGrowthRecordDate(b)}T${b.time ?? b.created_at.slice(11, 19)}`;
        return aKey.localeCompare(bKey);
      });
    const latest = withTemp[withTemp.length - 1];
    if (!latest || latest.temperature === null) return null;
    return {
      tempC: latest.temperature,
      date: getGrowthRecordDate(latest),
      classification: classifyTemperature(
        latest.temperature,
        getAgeDaysOnDate(getGrowthRecordDate(latest), activeProfile?.dateOfEvent)
      ),
    };
  }, [isBaby, profileGrowthRecords]);

  // Weight velocity (g/day) looking back `velocityDays` from `appConfig`
  const weightVelocityInfo = useMemo(() => {
    if (!isBaby) return null;
    const weights = mergedBabyMeasurements.filter((m) => m.weightKg !== undefined && m.weightKg > 0);
    // Clinic scales differ from the one at home, so checkup weights count only when there are no others.
    const home = weights.filter((m) => !m.pediatricianVisit);
    const res = computeWeightVelocity(
      (home.length > 0 ? home : weights)
        .map((m) => ({ date: m.date, weightKg: m.weightKg as number })),
      activeGrowthFormulaConfig.velocityDays
    );
    if (!res) return null;
    return {
      gPerDay: res.gPerDay,
      diffDays: res.actualDays,
      lookbackDays: res.lookbackDays,
    };
  }, [isBaby, mergedBabyMeasurements, activeGrowthFormulaConfig.velocityDays]);

  // Latest BMI strictly registered on the latest date where length data is available
  const latestBmiInfo = useMemo(() => {
    if (!activeProfile || activeProfile.type !== 'baby') return null;

    // Collect explicit length dates from growth logs & pediatric visits (including birth baseline if length present)
    const lengthPoints = mergedBabyMeasurements.filter(
      (m) => m.lengthCm !== undefined && m.lengthCm > 0
    );
    if (lengthPoints.length === 0) return null;

    const weightPoints = mergedBabyMeasurements.filter(
      (m) => m.weightKg !== undefined && m.weightKg > 0
    );

    for (let i = lengthPoints.length - 1; i >= 0; i--) {
      const lenPoint = lengthPoints[i];
      if (!lenPoint.lengthCm || lenPoint.lengthCm <= 0) continue;

      // Prefer weight on exact same date; fallback to most recent weight on or before this length date
      let matchedWeight: number | undefined =
        lenPoint.weightKg !== undefined && lenPoint.weightKg > 0 ? lenPoint.weightKg : undefined;

      if (matchedWeight === undefined) {
        for (let j = weightPoints.length - 1; j >= 0; j--) {
          if (weightPoints[j].date <= lenPoint.date && weightPoints[j].weightKg) {
            matchedWeight = weightPoints[j].weightKg;
            break;
          }
        }
      }

      if (matchedWeight === undefined && activeProfile.birthWeightKg && activeProfile.birthWeightKg > 0) {
        matchedWeight = activeProfile.birthWeightKg;
      }

      if (matchedWeight === undefined || matchedWeight <= 0) continue;

      const lengthM = lenPoint.lengthCm / 100;
      const bmi = matchedWeight / (lengthM * lengthM);
      if (!Number.isFinite(bmi) || bmi <= 0 || bmi > 60) continue;

      const pct = calculatePercentile(bmi, lenPoint.ageInMonths, 'bmi', activeProfile.gender);
      return {
        bmi,
        percentile: pct.percentile,
        date: lenPoint.date,
        weightKg: matchedWeight,
        lengthCm: lenPoint.lengthCm,
      };
    }
    return null;
  }, [activeProfile, mergedBabyMeasurements]);

  const { mode: installMode } = useInstallPrompt();

  if (isEntriesLoading && !activeProfile) {
    return (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center text-xs text-stone-500 dark:text-stone-400">
        Loading your family data from Supabase...
      </div>
    );
  }

  if (!activeProfile) {
    return (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-8 md:p-10 text-center space-y-4 shadow-xs transition-colors">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
          <Baby className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white">
            Welcome to baeblove
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-lg mx-auto">
            Add a baby or pregnancy profile to unlock personalized WHO growth curves, daily routine insights, stages, and milestones.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {onOpenProfileModal && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="px-4 py-2.5 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Baby or Pregnancy Profile</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateTab('routine')}
            className="px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors cursor-pointer"
          >
            Log Routine ({routineRecords.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('charts')}
            className="px-4 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 rounded-xl transition-colors cursor-pointer"
          >
            Log Growth ({growthRecords.length})
          </button>
        </div>
      </div>
    );
  }

  // Current age / gestational age
  let currentBabyMonth = 0;
  let currentBabyWeeks = 1;
  let currentBabyAgeLabel = 'Day 0';
  let currentBabyAgeDays: number | null = null;
  let gestationalAgeInfo: { weeks: number; days: number; totalDays: number } | null = null;

  if (isBaby) {
    const exact = computeExactAgeFromBirth(activeProfile.dateOfEvent, todayDateStr);
    const totalDays = exact?.totalDays ?? 0;
    currentBabyAgeDays = exact ? totalDays : null;
    currentBabyMonth = exact ? exact.calendarYears * 12 + exact.calendarMonths : 0;
    currentBabyWeeks = Math.max(1, Math.min(52, Math.floor(totalDays / 7) || 1));
    currentBabyAgeLabel = formatAdaptiveAgeFromDays(totalDays, {
      birthDateStr: activeProfile.dateOfEvent,
      recordDateStr: todayDateStr,
    });
  } else {
    gestationalAgeInfo = calculateGestationalAge(activeProfile.dateOfEvent);
  }

  const currentFetalWeek = gestationalAgeInfo?.weeks || 28;
  const activeBabyWeekStage = isBaby ? getBabyWeekStage(currentBabyWeeks) : null;
  const activeFetalStage = !isBaby ? getFetalWeekStage(currentFetalWeek) : null;

  // Latest measurements per metric (with birth baseline fallback)
  const birthDateShort = activeProfile.dateOfEvent ? activeProfile.dateOfEvent.slice(0, 10) : null;
  const latestWeightM = [...mergedBabyMeasurements]
    .reverse()
    .find((m) => m.weightKg !== undefined && m.weightKg > 0);
  const latestLengthM = [...mergedBabyMeasurements]
    .reverse()
    .find((m) => m.lengthCm !== undefined && m.lengthCm > 0);
  const latestHcM = [...mergedBabyMeasurements]
    .reverse()
    .find((m) => m.headCircumferenceCm !== undefined && m.headCircumferenceCm > 0);
  const latestFetalM = activeFetalMeasurements[activeFetalMeasurements.length - 1];

  const resolvedWeightKg =
    latestWeightM?.weightKg ??
    (activeProfile.birthWeightKg && activeProfile.birthWeightKg > 0
      ? activeProfile.birthWeightKg
      : undefined);
  const resolvedWeightAgeMonths = latestWeightM ? latestWeightM.ageInMonths : 0;
  const resolvedWeightDate =
    latestWeightM?.date ?? (resolvedWeightKg !== undefined ? birthDateShort : null);
  const weightIsFromBirth =
    !latestWeightM &&
    resolvedWeightKg !== undefined &&
    activeProfile.birthWeightKg !== undefined &&
    activeProfile.birthWeightKg > 0;

  const resolvedLengthCm =
    latestLengthM?.lengthCm ??
    (activeProfile.birthLengthCm && activeProfile.birthLengthCm > 0
      ? activeProfile.birthLengthCm
      : undefined);
  const resolvedLengthAgeMonths = latestLengthM ? latestLengthM.ageInMonths : 0;
  const resolvedLengthDate =
    latestLengthM?.date ?? (resolvedLengthCm !== undefined ? birthDateShort : null);
  const lengthIsFromBirth =
    resolvedLengthCm !== undefined &&
    (!latestLengthM || latestLengthM.id.startsWith('profile-birth-length-'));

  const resolvedHcCm =
    latestHcM?.headCircumferenceCm ??
    (activeProfile.birthHeadCircumferenceCm && activeProfile.birthHeadCircumferenceCm > 0
      ? activeProfile.birthHeadCircumferenceCm
      : undefined);
  const resolvedHcAgeMonths = latestHcM ? latestHcM.ageInMonths : 0;
  const resolvedHcDate = latestHcM?.date ?? (resolvedHcCm !== undefined ? birthDateShort : null);
  const hcIsFromBirth =
    !latestHcM &&
    resolvedHcCm !== undefined &&
    activeProfile.birthHeadCircumferenceCm !== undefined &&
    activeProfile.birthHeadCircumferenceCm > 0;

  const weightPct =
    isBaby && resolvedWeightKg !== undefined
      ? calculatePercentile(resolvedWeightKg, resolvedWeightAgeMonths, 'weight', activeProfile.gender)
      : null;

  // Same rule as the Growth tab's weight tile, chart and insight: the percentile of the weight
  // shown beside it (the latest weigh-in), at the age of that weigh-in (round 3 review, U4).
  const overviewWeightPercentile =
    isBaby && resolvedWeightKg !== undefined
      ? calculatePercentile(
          resolvedWeightKg,
          latestWeightM
            ? (latestWeightM.ageInDays ?? latestWeightM.ageInMonths * DAYS_PER_MONTH) / DAYS_PER_MONTH
            : resolvedWeightAgeMonths,
          'weight',
          activeProfile.gender
        ).percentile
      : null;

  const lengthPct =
    isBaby && resolvedLengthCm !== undefined
      ? calculatePercentile(resolvedLengthCm, resolvedLengthAgeMonths, 'length', activeProfile.gender)
      : null;

  const hcPct =
    isBaby && resolvedHcCm !== undefined
      ? calculatePercentile(
          resolvedHcCm,
          resolvedHcAgeMonths,
          'headCircumference',
          activeProfile.gender
        )
      : null;

  const daysToDueDate =
    !isBaby && gestationalAgeInfo
      ? Math.max(0, APP_CONFIG.clinical.fetal.standardGestationDays - gestationalAgeInfo.totalDays)
      : 0;
  const pregnancyPercent =
    !isBaby && gestationalAgeInfo
      ? Math.min(
          100,
          Math.round(
            (gestationalAgeInfo.totalDays / APP_CONFIG.clinical.fetal.standardGestationDays) * 100
          )
        )
      : 0;
  const currentTrimester =
    currentFetalWeek <= 13 ? 1 : currentFetalWeek <= 26 ? 2 : 3;

  // Routine calculations for the single Routine Overview card (milk targets anchored on smoothed weight)
  const smoothedWeightForMilkKg =
    smoothedWeightTimeline.latest?.smoothedWeightKg ?? resolvedWeightKg ?? null;
  // Latch sessions from Nursing count as breastfeeds in the feed numbers (calculation only).
  const feedCalcRecords = withNursingLatchFeeds(profileRoutineRecords, activeBreastfeedingSessions);
  const routineInsights = interpretRoutineTable(
    feedCalcRecords,
    smoothedWeightForMilkKg,
    activeMilkFormulaConfig,
    isBaby ? activeProfile.dateOfEvent : null
  );
  const usualMlByNow = isBaby ? usualMilkByNow(milkAmounts(feedCalcRecords), Date.now()) : null;
  const suggestedNextFeedRec = computeNextFeedRecommendation(
    feedCalcRecords,
    routineInsights.recommendedFeedMl,
    routineInsights.feedsPerDay,
    new Date(),
    {
      dailyTargetMl: routineInsights.estimatedTargetMl,
      ageDays: routineInsights.focusAgeDays,
      perFeedMinMl: routineInsights.perFeedMinMl,
      perFeedMaxMl: routineInsights.perFeedMaxMl,
    }
  );
  const overviewTodayYmd = careToday();
  const nextFeedRec =
    routineInsights.todayBucket.date === overviewTodayYmd
      ? applyPlanToNextFeed(
          suggestedNextFeedRec,
          planForNextFeed({
            rec: suggestedNextFeedRec,
            todayYmd: overviewTodayYmd,
            totalMl: routineInsights.todayBucket.totalMl,
            targetMl: routineInsights.estimatedTargetMl,
            recommendedFeedMl: routineInsights.recommendedFeedMl,
            perFeedMaxMl: routineInsights.perFeedMaxMl,
            minFeedMl: routineInsights.minFeedSettingMl,
            loggedTimes: [
              ...routineInsights.todayBucket.feedEntries.map((e) => e.time),
              ...routineInsights.todayBucket.breastfeedEntries.map((e) => e.time),
            ],
            edits: milkPlanEdits[overviewTodayYmd] ?? [],
      nextDayEdits: milkPlanEdits[nextDayYmd(overviewTodayYmd)] ?? [],
      feedsPerDay: routineInsights.feedsPerDay,
          }),
          Date.now()
        )
      : suggestedNextFeedRec;
  const lastDiaperSummary = computeLastDiaperSummary(profileRoutineRecords);
  const intervalSummary = buildDailyRoutineIntervalSummary(feedCalcRecords);
  const focusIntervalBucket = intervalSummary.dailyMap.get(routineInsights.todayBucket.date);

  const wetPlusMixed =
    routineInsights.todayBucket.wetDiapers + routineInsights.todayBucket.mixedDiapers;
  const hydrationBenchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
  const milkProgressBarPct =
    routineInsights.targetProgressPct !== null
      ? Math.min(100, Math.max(0, routineInsights.targetProgressPct))
      : 0;

  const nowMs = Date.now();
  const nextFeedDeltaMin = nextFeedRec
    ? Math.round((nextFeedRec.recommendedTimestampMs - nowMs) / 60_000)
    : null;

  // Stages & Milestones calculations for the single Stages & Milestones Overview card
  const recs = isBaby
    ? getBabyStageRecommendations(currentBabyWeeks, true)
    : getFetalWeekRecommendations(currentFetalWeek);

  const currentAgeBracket = isBaby
    ? AGE_BRACKETS.reduce(
        (closest, bracket) =>
          Math.abs(bracket.months - currentBabyMonth) < Math.abs(closest.months - currentBabyMonth)
            ? bracket
            : closest,
        AGE_BRACKETS[0]
      )
    : null;

  const bracketMilestones = currentAgeBracket
    ? CDC_MILESTONES.filter((m) => m.ageMonthBracket === currentAgeBracket.months)
    : [];

  const completedMilestoneIds = new Set(activeCompletedMilestones.map((c) => c.milestoneId));
  const completedCount = bracketMilestones.filter((m) => completedMilestoneIds.has(m.id)).length;
  const milestoneCompletionPct =
    bracketMilestones.length > 0
      ? Math.round((completedCount / bracketMilestones.length) * 100)
      : 0;

  // Show up to 3 prioritized milestones (unachieved first, then achieved)
  const previewMilestones = [
    ...bracketMilestones.filter((m) => !completedMilestoneIds.has(m.id)),
    ...bracketMilestones.filter((m) => completedMilestoneIds.has(m.id)),
  ].slice(0, 3);

  const latestLoveNote =
    activeLoveNotes.length > 0 ? activeLoveNotes[activeLoveNotes.length - 1] : null;
  const latestKickSession =
    activeKickSessions.length > 0 ? activeKickSessions[activeKickSessions.length - 1] : null;

  // Popup helpers
  const openPopup = (type: PopupCardType, chartKind: OverviewPopupChartKind = null) => {
    setSelectedMilestoneItem(undefined);
    setCustomPointerData({});
    setPopupType(type);
    setPopupChartKind(chartKind);
    setIsPopupOpen(true);
  };

  const openMilestonePointer = (item: MilestoneItem) => {
    setSelectedMilestoneItem(item);
    setCustomPointerData({});
    setPopupType('milestone-detail');
    setPopupChartKind(null);
    setIsPopupOpen(true);
  };

  const openPointerModal = (
    title: string,
    desc: string,
    evidence?: string,
    actionSteps?: string[],
    whenToConsult?: string,
    badge?: string,
    category?: string,
    metrics?: Array<{ label: string; value: string; sub?: string }>,
    chartKind: OverviewPopupChartKind = null
  ) => {
    setSelectedMilestoneItem(undefined);
    setCustomPointerData({
      pointerTitle: title,
      pointerDesc: desc,
      pointerMetrics: metrics,
      pointerEvidence: evidence,
      pointerActionSteps: actionSteps,
      pointerWhenToConsult: whenToConsult,
      pointerBadge: badge,
      pointerCategory: category,
    });
    setPopupType('pointer-detail');
    setPopupChartKind(chartKind);
    setIsPopupOpen(true);
  };

  const openMilkDetails = () => {
                  const totalMl = routineInsights.todayBucket.totalMl;
                  const ebmMl = routineInsights.todayBucket.ebmMl;
                  const formulaMl = routineInsights.todayBucket.formulaMl;
                  const feeds = routineInsights.todayBucket.feedCount;
                  const targetRangeText =
                    routineInsights.milkTargetEligible &&
                    routineInsights.targetMinMl !== null &&
                    routineInsights.targetMaxMl !== null
                      ? `${routineInsights.targetMinMl}–${routineInsights.targetMaxMl} ml/day`
                      : `Starts Day ${APP_CONFIG.feeding.minMilkTargetAgeDays}`;

                  openPointerModal(
                    `Daily milk intake (${routineInsights.activeDateLabel})`,
                    `Logged ${totalMl} ml across ${feeds} ${feeds === 1 ? 'feed' : 'feeds'} (${ebmMl} ml EBM, ${formulaMl} ml Formula).${
                      routineInsights.milkTargetEligible && routineInsights.estimatedTargetMl !== null
                        ? ` Daily weight-calibrated target is ${routineInsights.estimatedTargetMl} ml (${routineInsights.targetProgressPct ?? 0}% reached).`
                        : ''
                    }`,
                    `Feeds logged within ${feedMergeGapMin()} minutes are consolidated as a single feeding session. Daily fluid needs are calibrated using pediatric weight-based intake (${activeMilkFormulaConfig.minMlPerKg}–${activeMilkFormulaConfig.maxMlPerKg} ml/kg/day) once past Day ${APP_CONFIG.feeding.minMilkTargetAgeDays}.`,
                    [
                      'Offer responsive feeds on early hunger cues (rooting, lip smacking, hands to mouth)',
                      'Track EBM and formula splits to review tolerance and daily energy consistency',
                      'Use the Routine tab to flip through past days or check scoop preparation ratios',
                    ],
                    'Consult your pediatrician if daily intake drops markedly over consecutive days, wet diapers fall below 6/day, or feeding is accompanied by persistent vomiting or lethargy.',
                    'Feeding Summary',
                    'Daily milk intake',
                    [
                      {
                        label: 'Total Intake',
                        value: `${totalMl} ml`,
                        sub: `${feeds} ${feeds === 1 ? 'feed' : 'feeds'} logged`,
                      },
                      {
                        label: 'Daily Target',
                        value:
                          routineInsights.milkTargetEligible &&
                          routineInsights.estimatedTargetMl !== null
                            ? `${routineInsights.estimatedTargetMl} ml`
                            : '—',
                        sub:
                          routineInsights.milkTargetEligible &&
                          routineInsights.targetProgressPct !== null
                            ? `${routineInsights.targetProgressPct}% · ${targetRangeText}`
                            : targetRangeText,
                      },
                      {
                        label: 'EBM (Breastmilk)',
                        value: `${ebmMl} ml`,
                        sub: totalMl > 0 ? `${Math.round((ebmMl / totalMl) * 100)}% of day` : '0%',
                      },
                      {
                        label: 'Formula',
                        value: `${formulaMl} ml`,
                        sub: totalMl > 0 ? `${Math.round((formulaMl / totalMl) * 100)}% of day` : '0%',
                      },
                    ],
                    'routine-milk'
                  );
                };

  const openNextFeedDetails = () => {
                  const statusLabel = nextFeedRec
                    ? isNextDueStale(nextFeedRec.recommendedTimestampMs)
                      ? 'No recent feed'
                      : nextFeedRec.isDue
                      ? 'Due now'
                      : nightRangeStatus(nextFeedRec)
                      ? `Any time until ${nextFeedRec.nightRange?.toTime}`
                      : nextFeedDeltaMin !== null && nextFeedDeltaMin > 0
                        ? `In ${formatCountdownMin(nextFeedDeltaMin)}`
                        : nextFeedRec.isTomorrow
                          ? 'Scheduled tomorrow'
                          : 'Upcoming'
                    : 'No feed logged yet';

                  const activeAvgGap = focusIntervalBucket?.feedStats
                    ? formatHoursHm(focusIntervalBucket.feedStats.mean)
                    : intervalSummary.latestFeedIntervalHours !== null
                      ? formatHoursHm(intervalSummary.latestFeedIntervalHours)
                      : '—';

                  openPointerModal(
                    'Next Feed & Feeding Rhythm',
                    nextFeedRec
                      ? `Recommended next feed at ${nextFeedTimeText(nextFeedRec)} (${statusLabel})${
                          nextFeedRec.recommendedMl !== null ? ` with an estimated ${nextFeedRec.recommendedMl} ml` : ''
                        }, based on the last feed at ${nextFeedRec.lastFeedTime} (${nextFeedRec.lastFeedMl} ml) and your baby's feeding cadence.`
                      : 'Log a feed in the Routine tab to compute your baby’s next recommended feed window and cadence.',
                    `Timing adapts to both your baby's observed feed gap and daily feeding schedule (~${routineInsights.feedsPerDay} feeds a day). Separate logs within ${feedMergeGapMin()} minutes are grouped as one feeding session so top-ups do not distort intervals.`,
                    [
                      'Watch for early hunger cues even if slightly ahead of the suggested clock time',
                      `Top-up bottles within ${feedMergeGapMin()} minutes are automatically counted as the same feed`,
                      'Review the Milk Preparation Reference in the Routine tab for exact scoop-to-water ratios',
                    ],
                    'If your newborn sleeps beyond 4 hours without feeding in the early weeks, or shows weak sucking and low energy, check in with your pediatrician.',
                    'Feeding Schedule',
                    'Next Feed & Cadence',
                    [
                      {
                        label: 'Recommended Time',
                        value: nextFeedRec ? nextFeedTimeText(nextFeedRec) : '—',
                        sub: statusLabel,
                      },
                      {
                        label: 'Suggested Volume',
                        value:
                          nextFeedRec?.recommendedMl !== null &&
                          nextFeedRec?.recommendedMl !== undefined
                            ? `~${nextFeedRec.recommendedMl} ml`
                            : '—',
                        sub: 'Calibrated to target & rhythm',
                      },
                      {
                        label: 'Last Feed',
                        value: nextFeedRec ? nextFeedRec.lastFeedTime : '—',
                        sub: nextFeedRec ? `${nextFeedRec.lastFeedMl} ml` : 'No recent feed',
                      },
                      {
                        label: 'Avg Feed Gap',
                        value: activeAvgGap,
                        sub: focusIntervalBucket?.feedStats
                          ? `${formatHoursHm(focusIntervalBucket.feedStats.min)}–${formatHoursHm(focusIntervalBucket.feedStats.max)} range`
                          : 'Latest interval',
                      },
                    ],
                    'routine-next-feed'
                  );
                };

  const latestCheckupDate = isBaby
    ? mergedBabyMeasurements[mergedBabyMeasurements.length - 1]?.date ?? null
    : latestFetalM?.date ?? null;

  const tempStatusTextClass = (severity: 'low' | 'normal' | 'elevated' | 'fever') => {
    if (severity === 'normal') return 'text-emerald-700 dark:text-emerald-400';
    if (severity === 'elevated') return 'text-amber-700 dark:text-amber-400';
    if (severity === 'fever') return 'text-rose-700 dark:text-rose-400';
    return 'text-sky-700 dark:text-sky-400';
  };

  return (
    <>
      <div className="space-y-3 select-none">
        {/* ============================================================== */}
        {/* BABY: "TODAY AT A GLANCE" OVERVIEW (real logged data only)     */}
        {/* ============================================================== */}
        {isBaby && (
          <BabyOverview
            name={activeProfile.name}
            ageLabel={currentBabyAgeLabel}
            ageDays={currentBabyAgeDays}
            caption={activeProfile.overviewCaption}
            onSaveCaption={(value) => {
              void updateProfile(activeProfile.id, { overviewCaption: value });
            }}
            unitSystem={unitSystem}
            heroSlot={<InstallAppButton className="absolute top-3 right-3 z-20" />}
            icon={<ProfileIcon profile={activeProfile} className="w-13 h-13" />}
            onOpenStage={() => openPopup('baby-stage')}
            onOpenHistory={
              activeProfile.attachedFetalProfileId ? () => setIsHistoryModalOpen(true) : undefined
            }
            isTodayBucket={routineInsights.isToday}
            activeDateLabel={routineInsights.activeDateLabel}
            bucket={routineInsights.todayBucket}
            usualMlByNow={usualMlByNow}
            targetEligible={routineInsights.milkTargetEligible}
            targetMl={routineInsights.estimatedTargetMl}
            targetMinMl={routineInsights.targetMinMl}
            targetMaxMl={routineInsights.targetMaxMl}
            targetProgressPct={routineInsights.targetProgressPct}
            targetStartsDay={APP_CONFIG.feeding.minMilkTargetAgeDays}
            nextFeed={nextFeedRec}
            nextFeedDeltaMin={nextFeedDeltaMin}
            onOpenMilk={openMilkDetails}
            onOpenNextFeed={openNextFeedDetails}
            onOpenRoutineTab={() => onNavigateTab('routine')}
            weightKg={resolvedWeightKg ?? null}
            weightDate={resolvedWeightDate}
            weightIsFromBirth={weightIsFromBirth}
            fittedWeightKg={
              activeGrowthFormulaConfig.growthSmooth !== 'none'
                ? (smoothedWeightTimeline.latest?.smoothedWeightKg ?? null)
                : null
            }
            weightPercentile={overviewWeightPercentile}
            weightVelocityGPerDay={weightVelocityInfo?.gPerDay ?? null}
            weightPoints={smoothedWeightTimeline.points}
            showFittedLine={activeGrowthFormulaConfig.growthSmooth !== 'none'}
            lengthCm={resolvedLengthCm ?? null}
            lengthDate={resolvedLengthDate}
            lengthIsFromBirth={lengthIsFromBirth}
            lengthPercentile={lengthPct?.percentile ?? null}
            onOpenWeight={() => openPopup('baby-weight', 'baby-weight')}
            onOpenLength={() => openPopup('baby-length', 'baby-length')}
            onOpenGrowthTab={() => onNavigateTab('charts')}
            onNavigateTab={onNavigateTab}
          />
        )}

        {/* ============================================================== */}
        {/* HERO COCKPIT PROFILE HEADER CARD (pregnancy)                   */}
        {/* ============================================================== */}
        <PregnancyHeroCard
          activeBabyWeekStage={activeBabyWeekStage}
          activeFetalStage={activeFetalStage}
          activeProfile={activeProfile}
          currentBabyAgeLabel={currentBabyAgeLabel}
          currentBabyWeeks={currentBabyWeeks}
          currentTrimester={currentTrimester}
          daysToDueDate={daysToDueDate}
          formulaSettings={formulaSettings}
          gestationalAgeInfo={gestationalAgeInfo}
          installMode={installMode}
          isBaby={isBaby}
          onOpenLogModal={onOpenLogModal}
          openPointerModal={openPointerModal}
          openPopup={openPopup}
          pregnancyPercent={pregnancyPercent}
          setIsGraduateModalOpen={setIsGraduateModalOpen}
          setIsHistoryModalOpen={setIsHistoryModalOpen}
        />

        {/* ============================================================== */}
        {/* CARD 1: SINGLE CONCISE GROWTH OVERVIEW CARD (pregnancy)        */}
        {/* ============================================================== */}
        <PregnancyGrowthOverviewCard
          activeBabyMeasurements={activeBabyMeasurements}
          activeFetalMeasurements={activeFetalMeasurements}
          activeFetalStage={activeFetalStage}
          activeGrowthFormulaConfig={activeGrowthFormulaConfig}
          currentFetalWeek={currentFetalWeek}
          currentTrimester={currentTrimester}
          daysToDueDate={daysToDueDate}
          formulaSettings={formulaSettings}
          gestationalAgeInfo={gestationalAgeInfo}
          isBaby={isBaby}
          latestCheckupDate={latestCheckupDate}
          latestFetalM={latestFetalM}
          lengthIsFromBirth={lengthIsFromBirth}
          lengthPct={lengthPct}
          onNavigateTab={onNavigateTab}
          onOpenFormulaModal={onOpenFormulaModal}
          openPointerModal={openPointerModal}
          openPopup={openPopup}
          pregnancyPercent={pregnancyPercent}
          profileGrowthRecords={profileGrowthRecords}
          resolvedLengthCm={resolvedLengthCm}
          resolvedLengthDate={resolvedLengthDate}
          resolvedWeightDate={resolvedWeightDate}
          resolvedWeightKg={resolvedWeightKg}
          smoothedWeightTimeline={smoothedWeightTimeline}
          unitSystem={unitSystem}
          weightIsFromBirth={weightIsFromBirth}
          weightPct={weightPct}
          weightVelocityInfo={weightVelocityInfo}
        />

        {/* ============================================================== */}
        {/* CARD 2: SINGLE CONCISE ROUTINE OVERVIEW CARD (pregnancy)       */}
        {/* ============================================================== */}
        <PregnancyRoutineOverviewCard
          focusIntervalBucket={focusIntervalBucket}
          intervalSummary={intervalSummary}
          isBaby={isBaby}
          milkProgressBarPct={milkProgressBarPct}
          nextFeedDeltaMin={nextFeedDeltaMin}
          nextFeedRec={nextFeedRec}
          onNavigateTab={onNavigateTab}
          openMilkDetails={openMilkDetails}
          openNextFeedDetails={openNextFeedDetails}
          profileRoutineRecords={profileRoutineRecords}
          routineInsights={routineInsights}
        />

      </div>

      {/* Interactive Pop-up Card for Pointers, Details & Full Charts */}
      <OverviewDetailPopup
        activeBabyMeasurements={activeBabyMeasurements}
        activeCompletedMilestones={activeCompletedMilestones}
        activeFetalMeasurements={activeFetalMeasurements}
        activeFetalStage={activeFetalStage}
        activeGrowthFormulaConfig={activeGrowthFormulaConfig}
        activeProfile={activeProfile}
        birthDateShort={birthDateShort}
        bracketMilestones={bracketMilestones}
        currentBabyMonth={currentBabyMonth}
        currentBabyWeeks={currentBabyWeeks}
        customPointerData={customPointerData}
        feedCalcRecords={feedCalcRecords}
        gestationalAgeInfo={gestationalAgeInfo}
        hcPct={hcPct}
        isDark={isDark}
        isPopupOpen={isPopupOpen}
        latestFetalM={latestFetalM}
        lengthPct={lengthPct}
        mergedBabyMeasurements={mergedBabyMeasurements}
        onOpenFormulaModal={onOpenFormulaModal}
        onOpenLogModal={onOpenLogModal}
        popupChartKind={popupChartKind}
        popupType={popupType}
        popupUsed={popupUsed}
        profileGrowthRecords={profileGrowthRecords}
        resolveWeightForDate={resolveWeightForDate}
        resolvedHcCm={resolvedHcCm}
        resolvedLengthCm={resolvedLengthCm}
        resolvedWeightKg={resolvedWeightKg}
        routineInsights={routineInsights}
        selectedMilestoneItem={selectedMilestoneItem}
        setIsPopupOpen={setIsPopupOpen}
        setPopupChartKind={setPopupChartKind}
        smoothedWeightTimeline={smoothedWeightTimeline}
        unitSystem={unitSystem}
        weightPct={weightPct}
        weightVelocityInfo={weightVelocityInfo}
      />

      {/* Graduate Fetal Modal */}
      {!isBaby && activeProfile && (
        <GraduateFetalModal
          isOpen={isGraduateModalOpen}
          onClose={() => setIsGraduateModalOpen(false)}
          fetalProfile={activeProfile}
          onGraduated={() => {
            setIsGraduateModalOpen(false);
          }}
        />
      )}

      {/* Attached Prenatal History Review Modal */}
      {isBaby && activeProfile && isHistoryModalOpen && (
        <Suspense fallback={null}>
          <AttachedPrenatalHistoryModal
            isOpen={isHistoryModalOpen}
            onClose={() => setIsHistoryModalOpen(false)}
            babyProfile={activeProfile}
          />
        </Suspense>
      )}
    </>
  );
};
