import React, { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { useMilkPlanEdits } from '../../lib/milkPlanEdits';
import { applyPlanToNextFeed, getLocalTodayYmd, nextDayYmd, planForNextFeed } from '../../utils/milkPlan';
import { InstallAppButton } from '../common/InstallAppButton';
import { BabyOverview } from '../overview/BabyOverview';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { useApp } from '../../context/AppContext';
import { isNextDueStale } from '../../utils/nextDue';
import { APP_CONFIG } from '../../appConfig';
import { calculatePercentile, UnitConverter, getActiveGrowthStandard } from '../../data/growthStandards';
import { calculateGestationalAge } from '../../data/fetalStandards';
import {
  getBabyWeekStage,
  getFetalWeekStage,
  getFetalWeekRecommendations,
  getBabyStageRecommendations,
} from '../../data/stagesExpectationsData';
import {
  CDC_MILESTONES,
  CATEGORY_METADATA,
  AGE_BRACKETS,
} from '../../data/milestonesData';
import { MilestoneItem } from '../../types';
import {
  Scale,
  Ruler,
  Brain,
  Calendar,
  Sparkles,
  Plus,
  ArrowRight,
  ChevronRight,
  HeartPulse,
  Heart,
  LineChart,
  Activity,
  Baby,
  Apple,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  History,
  Droplets,
  Thermometer,
  Clock,
  Timer,
  Pencil,
} from 'lucide-react';
import { ProfileIcon } from '../common/ProfileIcon';
import type { PopupCardType } from '../modals/CardDetailPopupModal';
import { GraduateFetalModal } from '../modals/GraduateFetalModal';
import { lazyView } from '../../utils/lazyView';

// Pop-ups: downloaded when first opened (and preloaded while idle), not with the first screen.
const CardDetailPopupModal = lazyView(() => import('../modals/CardDetailPopupModal').then((m) => m.CardDetailPopupModal));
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
  FITTED_VALUE_CARD_LABEL,
} from '../../utils/growthSmoothing';

// The charts only show inside the detail pop-ups, so their (large) files are loaded when a
// pop-up first needs one, not with the first screen. lazyView also fetches them quietly once
// the app is idle, so they open at once and work without a connection.
const InteractiveGrowthChart = lazyView(() => import('../charts/InteractiveGrowthChart').then((m) => m.InteractiveGrowthChart));
const FetalBiometricsChart = lazyView(() => import('../charts/FetalBiometricsChart').then((m) => m.FetalBiometricsChart));
const MiniWhoMetricCard = lazyView(() => import('../charts/GrowthSecondaryCharts').then((m) => m.MiniWhoMetricCard));
const MiniBmiCard = lazyView(() => import('../charts/GrowthSecondaryCharts').then((m) => m.MiniBmiCard));
const MiniTemperatureCard = lazyView(() => import('../charts/GrowthSecondaryCharts').then((m) => m.MiniTemperatureCard));
const FeedingVolumeTrendChart = lazyView(() => import('../charts/RoutineTrendCharts').then((m) => m.FeedingVolumeTrendChart));
const DiaperOutputTrendChart = lazyView(() => import('../charts/RoutineTrendCharts').then((m) => m.DiaperOutputTrendChart));
const RoutineIntervalTrendChart = lazyView(() => import('../charts/RoutineTrendCharts').then((m) => m.RoutineIntervalTrendChart));

const chartLoading = (
  <div role="status" className="py-10 text-center text-xs text-stone-500 dark:text-stone-400">
    Loading chart…
  </div>
);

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

function formatHoursHm(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

function formatCountdownMin(minutes: number): string {
  const absMin = Math.max(0, Math.round(Math.abs(minutes)));
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

type OverviewPopupChartKind =
  | 'baby-weight'
  | 'baby-length'
  | 'baby-head'
  | 'baby-bmi-temp'
  | 'fetal-biometrics'
  | 'routine-milk'
  | 'routine-next-feed'
  | 'routine-diaper'
  | 'routine-7d-rhythm'
  | null;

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
    const res = computeWeightVelocity(
      mergedBabyMeasurements
        .filter((m) => m.weightKg !== undefined && m.weightKg > 0)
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
  const overviewTodayYmd = getLocalTodayYmd();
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
                    `Feeds logged within ${APP_CONFIG.feeding.sessionMergeGapMin} minutes are consolidated as a single feeding session. Daily fluid needs are calibrated using pediatric weight-based intake (${activeMilkFormulaConfig.minMlPerKg}–${activeMilkFormulaConfig.maxMlPerKg} ml/kg/day) once past Day ${APP_CONFIG.feeding.minMilkTargetAgeDays}.`,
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
                      ? `Recommended next feed at ${nextFeedRec.recommendedTime} (${statusLabel})${
                          nextFeedRec.recommendedMl !== null ? ` with an estimated ${nextFeedRec.recommendedMl} ml` : ''
                        }, based on the last feed at ${nextFeedRec.lastFeedTime} (${nextFeedRec.lastFeedMl} ml) and your baby's feeding cadence.`
                      : 'Log a feed in the Routine tab to compute your baby’s next recommended feed window and cadence.',
                    `Timing adapts to both your baby's observed feed gap and daily feeding schedule (~${routineInsights.feedsPerDay} feeds a day). Separate logs within ${APP_CONFIG.feeding.sessionMergeGapMin} minutes are grouped as one feeding session so top-ups do not distort intervals.`,
                    [
                      'Watch for early hunger cues even if slightly ahead of the suggested clock time',
                      `Top-up bottles within ${APP_CONFIG.feeding.sessionMergeGapMin} minutes are automatically counted as the same feed`,
                      'Review the Milk Preparation Reference in the Routine tab for exact scoop-to-water ratios',
                    ],
                    'If your newborn sleeps beyond 4 hours without feeding in the early weeks, or shows weak sucking and low energy, check in with your pediatrician.',
                    'Feeding Schedule',
                    'Next Feed & Cadence',
                    [
                      {
                        label: 'Recommended Time',
                        value: nextFeedRec ? nextFeedRec.recommendedTime : '—',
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
        {!isBaby && (
        <section
          id="card-cockpit"
          className={`relative overflow-hidden rounded-3xl border p-5 sm:p-6 md:p-7 shadow-xs transition-colors ${
            isBaby
              ? 'bg-white dark:bg-stone-900 bg-linear-to-br from-emerald-50/90 via-teal-50/50 to-amber-50/50 dark:from-emerald-950/40 dark:via-stone-900 dark:to-teal-950/35 border-emerald-200/70 dark:border-emerald-900/50'
              : 'bg-white dark:bg-stone-900 bg-linear-to-br from-rose-50/90 via-amber-50/60 to-orange-50/50 dark:from-rose-950/40 dark:via-stone-900 dark:to-amber-950/35 border-rose-200/70 dark:border-rose-900/50'
          }`}
        >
          {/* Decorative ambient glow orb */}
          <div
            className={`absolute -top-14 -right-14 w-52 h-52 rounded-full blur-2xl pointer-events-none ${
              isBaby
                ? 'bg-emerald-200/40 dark:bg-emerald-500/10'
                : 'bg-rose-200/40 dark:bg-rose-500/10'
            }`}
          />

          {/* Top-right: install web app (hidden once installed) */}
          <InstallAppButton className="absolute top-3 right-3 z-20" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Left: Interactive Stage Emblem & Profile Identity */}
            <div className={`flex items-start sm:items-center gap-4 min-w-0 ${installMode ? 'pr-24 md:pr-0' : ''}`}>
              <button
                type="button"
                onClick={() => openPopup(isBaby ? 'baby-stage' : 'fetal-heartbeat')}
                title={isBaby ? 'View active stage overview' : 'View fetal cardiac rhythm & physiology'}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl shrink-0 shadow-sm transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <ProfileIcon profile={activeProfile} className="w-full h-full" />
              </button>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openPopup(isBaby ? 'baby-stage' : 'fetal-gestational-age', !isBaby ? 'fetal-biometrics' : null)}
                    className={`text-[0.6875rem] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer ${
                      isBaby
                        ? 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70 hover:bg-emerald-200/70'
                        : 'bg-rose-100/80 dark:bg-rose-950/70 text-rose-900 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70 hover:bg-rose-200/70'
                    }`}
                  >
                    {isBaby
                      ? `${currentBabyAgeLabel} · Week ${currentBabyWeeks}`
                      : `Trimester ${currentTrimester} · Week ${gestationalAgeInfo?.weeks}, Day ${gestationalAgeInfo?.days}`}
                  </button>
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400 capitalize">
                    {activeProfile.gender === 'undisclosed' ? 'Surprise' : activeProfile.gender}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white tracking-tight break-words">
                  {activeProfile.name}
                </h1>

                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 font-medium leading-snug max-w-2xl">
                  {isBaby
                    ? `${activeBabyWeekStage?.stageTitle || `Week ${currentBabyWeeks} Growth`} · Born ${activeProfile.dateOfEvent.slice(0, 10)}`
                    : `${activeFetalStage?.fruitEmoji || '🌱'} Size of a ${activeFetalStage?.fruitComparison || 'growing baby'} · Due ${activeProfile.dateOfEvent.slice(0, 10)} (${daysToDueDate}d remaining)`}
                </p>
              </div>
            </div>

            {/* Right: Primary Profile & Logging Actions */}
            <div className="flex items-center gap-2 self-start md:self-center shrink-0 flex-wrap">
              {!isBaby && (
                <button
                  type="button"
                  onClick={() => setIsGraduateModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-bold rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Baby className="w-3.5 h-3.5" />
                  <span>Graduate to Baby</span>
                </button>
              )}

              {isBaby && activeProfile.attachedFetalProfileId && (
                <button
                  type="button"
                  onClick={() => setIsHistoryModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-950/60 dark:hover:bg-amber-900 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>In-Womb Journey</span>
                </button>
              )}

              {!isBaby && (
                <button
                  type="button"
                  onClick={onOpenLogModal}
                  className="px-3.5 py-2 text-xs font-bold rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Ultrasound</span>
                </button>
              )}
            </div>
          </div>

          {/* Bottom Interactive Cockpit Strip (pregnancy only) */}
          {!isBaby && (
          <div
            className={`relative z-10 mt-4 pt-3.5 border-t flex flex-wrap items-center justify-between gap-2.5 text-xs ${
              isBaby
                ? 'border-emerald-200/60 dark:border-emerald-900/40'
                : 'border-rose-200/60 dark:border-rose-900/40'
            }`}
          >
              <div className="w-full space-y-2.5">
                <div className="flex items-center justify-between text-[0.6875rem] font-medium text-stone-600 dark:text-stone-300 tabular-nums">
                  <span>Gestation Progress</span>
                  <span className="font-bold text-rose-800 dark:text-rose-300">
                    {pregnancyPercent}% · {daysToDueDate} days to due date
                  </span>
                </div>
                <div className="w-full h-2 bg-white/80 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-rose-500 to-amber-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(4, pregnancyPercent)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openPopup('fetal-heartbeat')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/75 dark:bg-stone-800/70 hover:bg-white dark:hover:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70 text-rose-800 dark:text-rose-300 font-semibold transition-colors cursor-pointer"
                  >
                    <HeartPulse className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    <span>Fetal Heartbeat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openPointerModal(
                        'Prenatal Profile & Calibration',
                        `Current active pregnancy profile: ${activeProfile.name}. Fetal weight and biometric curves calibrate against ${formulaSettings.fetalEfwFormula.toUpperCase()} ultrasound regression standards and ${formulaSettings.gestationalMethod} gestational dating.`,
                        'Fetal biometric reference curves (BPD, HC, AC, FL, and EFW) are calibrated by gestational week from ultrasound regression standards.',
                        [
                          'Verify estimated due date accuracy for gestational week alignment',
                          'Log serial ultrasound measurements as scans are completed',
                          'Configure your preferred EFW formula in Settings → Formulas',
                        ],
                        'Share serial ultrasound biometrics with your OB-GYN provider.',
                        'Profile Metadata',
                        'Obstetric Calibration'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/75 dark:bg-stone-800/70 hover:bg-white dark:hover:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70 text-amber-900 dark:text-amber-300 font-semibold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{formulaSettings.fetalEfwFormula.toUpperCase()} Calibration</span>
                  </button>
                </div>
              </div>
          </div>
          )}
        </section>
        )}

        {/* ============================================================== */}
        {/* CARD 1: SINGLE CONCISE GROWTH OVERVIEW CARD (pregnancy)        */}
        {/* ============================================================== */}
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

        {/* ============================================================== */}
        {/* CARD 2: SINGLE CONCISE ROUTINE OVERVIEW CARD (pregnancy)       */}
        {/* ============================================================== */}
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
      </div>

      {/* Interactive Pop-up Card for Pointers, Details & Full Charts */}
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
