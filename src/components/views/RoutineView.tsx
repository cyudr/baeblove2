import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { splitTextureRemark, stoolTextureOf } from '../../utils/stoolTexture';
import { careDayOf, careToday } from '../../lib/dayTimes';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import { nextFeedDueMs, useReportNextFeed } from '../../lib/appBadge';
import { APP_CONFIG } from '../../appConfig';
import { formatProfileAge } from '../../utils/stageTimeline';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import {
  computeLastDiaperSummary,
  computeNextFeedRecommendation,
  nightRangeStatus,
  DEFAULT_DIAPER_LOAD,
  DEFAULT_MILK_FORMULA,
  detectDefaultFeedingMethod,
  doesRecordMatchProfile,
  formatFeedingMethodLabel,
  getRoutineRecordDate,
  formatStoolWord,
  interpretRoutineTable,
  normalizeDiaperLoad,
  normalizeFeedingMethod,
  normalizeStoolValue,
} from '../../utils/careInterpreter';
import {
  computeSmoothedWeightTimeline,
  FITTED_VALUE_CARD_LABEL,
} from '../../utils/growthSmoothing';
import { EditAuthModal } from '../modals/EditAuthModal';
import { AskGeminiModal } from '../modals/AskGeminiModal';
import { TabHeader } from '../common/TabHeader';
import { MilkPrepReferenceModal } from '../modals/MilkPrepReferenceModal';
import { useFeedTimer } from './routine/FeedTimer';
import { readFeedTimer } from '../../lib/feedTimerStore';
import { restOfFeedMl } from '../../utils/restOfFeed';
import { feedQuickAmounts } from '../../utils/feedQuickAmounts';
import { ActivityCard } from './routine/ActivityCard';
import { MealsCard } from './routine/MealsCard';
import { MedicineCard } from './routine/MedicineCard';
import { type RoutineLogKind } from './routine/RoutineLogToggle';
import { GrowthNowStrip } from './growth/GrowthNowStrip';
import { RoutineRecordsCard } from './routine/RoutineRecordsCard';
import { requestQuickLog } from '../../lib/quickLogIntent';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { emptyMealDraft, type MealDraft } from './routine/MealFields';
import { summariseMeals } from '../../utils/mealSummary';
import { FeedPlanCard } from './routine/FeedPlanCard';
import { AlignRhythm, DayRhythm, MealsTrend, MedicineTrend, SleepTrend } from './routine/RhythmViews';
import { RhythmEditProvider } from '../charts/RhythmEdit';
import { readTimer } from '../../lib/sleepTimerStore';
import { readActivityTimer } from '../../lib/activityTimerStore';
import { useFeedingStage } from '../../lib/feedingStage';
import { RoutineSummaryAndChartsGrid, type PlannedFeedPick } from '../charts/RoutineTrendCharts';
import { PlannedFeedModal } from '../charts/MilkBarEditModals';
import { useMilkPlanEdits } from '../../lib/milkPlanEdits';
import { sanitizeFeedSizeLimits } from '../../utils/feedSizeLimits';
import { applyPlanToNextFeed, loggedFeedTimes, nextDayYmd, planForNextFeed } from '../../utils/milkPlan';
import type { RoutineRecord } from '../../types';
import {
  findActiveDbAlarmForCategory,
  getActiveAlarmForCategory,
  openAlarmPrompt,
  parseLocalDateTime,
  subscribeScheduledAlarms,
} from '../../utils/alarmTrigger';
import {
  Plus,
  RotateCcw,
  Lock,
  SlidersHorizontal,
  Beaker,
} from 'lucide-react';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../utils/ageCalculator';
import { formatRecentDate } from '../../utils/formatDate';
import { WeightBasisText } from './routine/WeightBasisText';
import { isNextDueStale } from '../../utils/nextDue';
import { formatMl } from '../../utils/mlAmount';
import { milkPartFor, showsMilk, type MilkPart } from '../../utils/milkPart';
import { RoutineStatusCards } from './routine/RoutineStatusCards';
import { RoutineLogSheet } from './routine/RoutineLogSheet';
import { MilkFormulaWindow } from './routine/MilkFormulaWindow';
import { useRoutineLogForm } from './routine/useRoutineLogForm';

const DIAPER_PRESETS = APP_CONFIG.diaper.presets;

/** Which routine sections the log sheet shows. 'meal' = neither milk nor diaper, a meal only. */
export type LogSheetMode = 'feed' | 'diaper' | 'both' | 'meal';

/** Log buttons under the status tiles. Feed holds milk and meals (Sleep hands over to its timer). */
const QUICK_LOG_KINDS: DataKind[] = ['feed', 'diaper', 'sleep', 'medicine'];

/** Adds `delta` mL to a numeric text field, never below 0 (empty when it reaches 0). */


/** One-line summary of a routine row, e.g. "40 EBM + 60 formula = 100 mL". */
function describeRoutineRow(row: RoutineRecord): string {
  const parts: string[] = [];
  if ((row.emb_mL ?? 0) > 0) parts.push(`${row.emb_mL} EBM`);
  if ((row.formula_mL ?? 0) > 0) parts.push(`${row.formula_mL} formula`);
  let text =
    parts.length > 1
      ? `${parts.join(' + ')} = ${formatMl((row.emb_mL ?? 0) + (row.formula_mL ?? 0))} mL`
      : parts.length === 1
        ? (row.emb_mL ?? 0) > 0
          ? `${row.emb_mL} mL EBM`
          : `${row.formula_mL} mL formula`
        : '';
  if (!text && (row.feed_duration_min ?? 0) > 0) {
    const method = formatFeedingMethodLabel(row.feeding_method);
    text = `${method || 'Feed'} ${row.feed_duration_min} min`;
  }
  if (row.diaper) text = text ? `${text} · ${row.diaper}` : row.diaper;
  if (!text && row.remark) text = row.remark;
  return text || 'Entry';
}



interface RoutineViewProps {
  /** The Rhythms tab's sub tabs, shown under the title. */
  subTabs?: React.ReactNode;
  initialEditRecord?: RoutineRecord | null;
  onClearInitialEdit?: () => void;
}

export const RoutineView: React.FC<RoutineViewProps> = ({
  subTabs,
  initialEditRecord = null,
  onClearInitialEdit,
}) => {
  const {
    activeProfile,
    activeBabyMeasurements,
    growthRecords,
    routineRecords,
    addRoutineRecord,
    editRoutineRecord,
    removeRoutineRecord,
    activeMilkFormulaConfig,
    hasCustomMilkFormulaConfig,
    saveMilkFormulaConfig,
    resetMilkFormulaConfigToDefaults,
    activeGrowthFormulaConfig,
    activeAlarms,
    isEditUnlocked,
    activeBreastfeedingSessions,
    activeMilkStashItems,
    milkFreshnessConfig,
    updateMilkStashItem,
    meals,
    sleep,
    activities,
    health,
    dayTimes,
  } = useApp();

  const [loggerFilter, setLoggerFilter] = useState<string[]>([]);

  // Routine form state (`name` column = person logging the info; `profile_id` = active profile from entries)
  const [editingRoutineId, setEditingRoutineId] = useState<number | null>(null);
  const [loggedBy, setLoggedBy] = useState<string>('');
  const [routineDate, setRoutineDate] = useState<string>(getCurrentDateStr);
  const [routineTime, setRoutineTime] = useState<string>(getCurrentTimeStr);
  const [ebmMl, setEbmMl] = useState<string>('');
  /** Stash bag an EBM bottle is taken from ('' = not from the stash). New feeds only. */
  const [stashItemId, setStashItemId] = useState<string>('');
  const [formulaMl, setFormulaMl] = useState<string>('');
  /** EBM / Formula / Both sub tab in the feed form; `null` = follow the last milk feed. */
  const [milkPartChoice, setMilkPartChoice] = useState<MilkPart | null>(null);
  /** Amount typed in a field the sub tab hid; it comes back when that field is shown again. */
  const hiddenMilkRef = useRef<{ ebm: string; formula: string }>({ ebm: '', formula: '' });
  const [feedDurationMin, setFeedDurationMin] = useState<string>('');
  const [feedingMethod, setFeedingMethod] = useState<string>('');
  const [methodTouched, setMethodTouched] = useState<boolean>(false);
  const [diaper, setDiaper] = useState<string>('');
  const [diaperLoad, setDiaperLoad] = useState<string>(DEFAULT_DIAPER_LOAD);
  const [stool, setStool] = useState<string>('');
  const [stoolTexture, setStoolTexture] = useState<string>('');
  /** The diaper's own time in a feed form; empty = same time as the feed. */
  const [diaperTime, setDiaperTime] = useState<string>('');
  const [routineRemark, setRoutineRemark] = useState<string>('');
  const [routineError, setRoutineError] = useState<string | null>(null);
  const [retrieveNotice, setRetrieveNotice] = useState<string | null>(null);
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);

  // Two-step inline delete confirmation & bae_Key edit auth
  const [pendingAuthRecord, setPendingAuthRecord] = useState<RoutineRecord | null>(null);
  const [isAskGeminiOpen, setIsAskGeminiOpen] = useState(false);
  const [logSheetMode, setLogSheetMode] = useState<LogSheetMode | null>(null);
  // Meal part of the shared log form (saved to the `meals` table alongside the routine row).
  const [mealOn, setMealOn] = useState(false);
  // Scope routine & growth records to the active profile loaded from "entries" via profile_id
  const profileRoutineRecords = useMemo(() => {
    if (!activeProfile) return routineRecords;
    return routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile));
  }, [routineRecords, activeProfile]);
  // Feed stopwatch in the feed form; it fills the duration (minutes) while it runs, but only while
  // the form is open on that feed with Milk on, so other forms are never touched by it.
  // A saved feed whose timer was resumed is changed by that timer, so its form is the edit form.
  const resumedFeedId = readFeedTimer(activeProfile?.id)?.resumeOf;
  const timedFeedId = resumedFeedId !== undefined && profileRoutineRecords.some((r) => r.id === resumedFeedId) ? resumedFeedId : null;
  const feedTimer = useFeedTimer(
    activeProfile?.id,
    feedDurationMin,
    setFeedDurationMin,
    editingRoutineId === timedFeedId && (logSheetMode === 'feed' || logSheetMode === 'both'),
    parseLocalDateTime(routineDate, routineTime)?.getTime() ?? null
  );
  const [mealDraft, setMealDraft] = useState<MealDraft>(emptyMealDraft);
  const mealSummary = useMemo(
    () => summariseMeals(meals.activeRecords, careToday()),
    [meals.activeRecords, careToday()]
  );
  // Feeding stage: milk only, milk and meals, or meals only (chosen, or by age when not chosen).
  const feeding = useFeedingStage();
  const mealsOffered = feeding.meal;
  const mealsOnlyStage = !feeding.milk;
  const lastMealRecord = mealsOnlyStage ? mealSummary.sorted[0] ?? null : null;
  // The feed form never times out while its feed timer is running or paused; the usual
  // inactivity fold starts again once the timer is saved or reset.
  const feedFormTimed = feedTimer.active && (logSheetMode === 'feed' || logSheetMode === 'both');
  const { resetAutoFoldTimer: resetRoutineAutoFold } = useAutoFoldTimer(
    logSheetMode !== null && !feedFormTimed,
    () => setLogSheetMode(null)
  );

  // Editable Milk Intake Formula state (x–y mL/kg/day, feeds/day, z% target in range)
  const [formulaTab, setFormulaTab] = useState<'settings' | 'how'>('settings');
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  const [isMilkPrepModalOpen, setIsMilkPrepModalOpen] = useState(false);
  const [minRateInput, setMinRateInput] = useState<string>(
    String(activeMilkFormulaConfig.minMlPerKg)
  );
  const [maxRateInput, setMaxRateInput] = useState<string>(
    String(activeMilkFormulaConfig.maxMlPerKg)
  );
  const [feedsPerDayInput, setFeedsPerDayInput] = useState<string>(
    String(activeMilkFormulaConfig.feedsPerDay)
  );
  const [targetPctInput, setTargetPctInput] = useState<string>(
    String(activeMilkFormulaConfig.targetRangePct)
  );
  // Minimum and maximum feed size (mL); empty = not set.
  const [minFeedInput, setMinFeedInput] = useState<string>(
    activeMilkFormulaConfig.minFeedMl ? String(activeMilkFormulaConfig.minFeedMl) : ''
  );
  const [maxFeedInput, setMaxFeedInput] = useState<string>(
    activeMilkFormulaConfig.maxFeedMl ? String(activeMilkFormulaConfig.maxFeedMl) : ''
  );
  // Whether a breastfeed moves the next feed time (owner, Dec 28 2026).
  const [breastfeedsCountInput, setBreastfeedsCountInput] = useState<boolean>(
    activeMilkFormulaConfig.breastfeedsCountForNextFeed !== false
  );
  const [isSavingFormula, setIsSavingFormula] = useState(false);
  const [formulaFeedback, setFormulaFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    setMinRateInput(String(activeMilkFormulaConfig.minMlPerKg));
    setMaxRateInput(String(activeMilkFormulaConfig.maxMlPerKg));
    setFeedsPerDayInput(String(activeMilkFormulaConfig.feedsPerDay));
    setTargetPctInput(String(activeMilkFormulaConfig.targetRangePct));
    setMinFeedInput(activeMilkFormulaConfig.minFeedMl ? String(activeMilkFormulaConfig.minFeedMl) : '');
    setMaxFeedInput(activeMilkFormulaConfig.maxFeedMl ? String(activeMilkFormulaConfig.maxFeedMl) : '');
    setBreastfeedsCountInput(activeMilkFormulaConfig.breastfeedsCountForNextFeed !== false);
  }, [
    activeMilkFormulaConfig.minMlPerKg,
    activeMilkFormulaConfig.maxMlPerKg,
    activeMilkFormulaConfig.feedsPerDay,
    activeMilkFormulaConfig.targetRangePct,
    activeMilkFormulaConfig.minFeedMl,
    activeMilkFormulaConfig.maxFeedMl,
    activeMilkFormulaConfig.breastfeedsCountForNextFeed,
  ]);

  useEffect(() => {
    if (isFormulaModalOpen) {
      setFormulaFeedback(null);
    }
  }, [isFormulaModalOpen]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setLoggerFilter([]);
  }, [activeProfile?.id]);

  useEffect(() => {
    if (!isFormulaModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFormulaModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFormulaModalOpen]);

  // Auto-detect feeding method while not manually overridden
  useEffect(() => {
    if (methodTouched) return;
    setFeedingMethod(
      detectDefaultFeedingMethod({
        ebmMl,
        formulaMl,
        feedDurationMin,
      })
    );
  }, [ebmMl, formulaMl, feedDurationMin, methodTouched]);

  // Populate form when navigated from History tab to edit a specific record
  useEffect(() => {
    if (!initialEditRecord) return;
    setEditingRoutineId(initialEditRecord.id);
    setLoggedBy(initialEditRecord.name ?? '');
    setRoutineDate(
      initialEditRecord.date ? initialEditRecord.date.slice(0, 10) : getCurrentDateStr()
    );
    setRoutineTime(
      initialEditRecord.time ? initialEditRecord.time.slice(0, 5) : getCurrentTimeStr()
    );
    setEbmMl(initialEditRecord.emb_mL !== null ? String(initialEditRecord.emb_mL) : '');
    setFormulaMl(
      initialEditRecord.formula_mL !== null ? String(initialEditRecord.formula_mL) : ''
    );
    setMilkPartChoice(milkPartFor(initialEditRecord.emb_mL, initialEditRecord.formula_mL));
    hiddenMilkRef.current = { ebm: '', formula: '' };
    // Editing another record: a feed being timed carries on in the background.
    if (!feedTimer.active) feedTimer.takeOver();
    setFeedDurationMin(
      initialEditRecord.feed_duration_min !== null
        ? String(initialEditRecord.feed_duration_min)
        : ''
    );
    const existingMethod = normalizeFeedingMethod(initialEditRecord.feeding_method);
    setFeedingMethod(
      existingMethod ||
        detectDefaultFeedingMethod({
          ebmMl: initialEditRecord.emb_mL,
          formulaMl: initialEditRecord.formula_mL,
          feedDurationMin: initialEditRecord.feed_duration_min,
        })
    );
    setMethodTouched(Boolean(existingMethod));
    setDiaper(initialEditRecord.diaper ?? '');
    setDiaperLoad(normalizeDiaperLoad(initialEditRecord['diaper load'], DEFAULT_DIAPER_LOAD));
    setStool(normalizeStoolValue(initialEditRecord.stool));
    setStoolTexture(stoolTextureOf(initialEditRecord));
    setDiaperTime('');
    setRoutineRemark(splitTextureRemark(initialEditRecord.remark).rest);
    setRoutineError(null);
    setRetrieveNotice(null);
    setLogSheetMode('both');
    onClearInitialEdit?.();
  }, [initialEditRecord, onClearInitialEdit]);

  const latestRoutineRecord = profileRoutineRecords[0] ?? null;

  // EBM and formula of the last milk feed: the feed sliders start there.
  const lastFeedMl = useMemo(() => {
    const last = profileRoutineRecords.find((r) => (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0);
    return last ? { ebm: last.emb_mL || null, formula: last.formula_mL || null } : { ebm: null, formula: null };
  }, [profileRoutineRecords]);

  // Quick amount chips: the EBM and formula amounts this child is fed most often.
  const quickFeedMl = useMemo(
    () => ({
      ebm: feedQuickAmounts(profileRoutineRecords.map((r) => r.emb_mL)),
      formula: feedQuickAmounts(profileRoutineRecords.map((r) => r.formula_mL)),
    }),
    [profileRoutineRecords],
  );

  // EBM / Formula / Both: a new feed opens on what the last milk feed had.
  const milkPart: MilkPart = milkPartChoice ?? milkPartFor(lastFeedMl.ebm, lastFeedMl.formula) ?? 'both';
  const chooseMilkPart = (part: MilkPart) => {
    setMilkPartChoice(part);
    const fields = [
      { key: 'ebm' as const, value: ebmMl, set: setEbmMl },
      { key: 'formula' as const, value: formulaMl, set: setFormulaMl },
    ];
    for (const f of fields) {
      if (!showsMilk(part, f.key)) {
        // A hidden field is not saved: keep its amount aside and empty it.
        if (f.value.trim()) {
          hiddenMilkRef.current[f.key] = f.value;
          f.set('');
        }
        if (f.key === 'ebm') setStashItemId('');
      } else if (!f.value.trim() && hiddenMilkRef.current[f.key]) {
        f.set(hiddenMilkRef.current[f.key]);
        hiddenMilkRef.current[f.key] = '';
      }
    }
  };

  const profileGrowthRecords = useMemo(() => {
    if (!activeProfile) return growthRecords;
    return growthRecords.filter((g) => doesRecordMatchProfile(g, activeProfile));
  }, [growthRecords, activeProfile]);

  const availableLoggers = useMemo(() => {
    const set = new Set<string>();
    for (const r of profileRoutineRecords) {
      if (r.name?.trim()) set.add(r.name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [profileRoutineRecords]);

  const filteredRoutine = useMemo(() => {
    if (loggerFilter.length === 0) return profileRoutineRecords;
    return profileRoutineRecords.filter((r) => matchesCaregiverFilter(r.name, loggerFilter));
  }, [profileRoutineRecords, loggerFilter]);

  // Anchor milk intake recommendations on baby's smoothed weight (driven by appConfig growthSmooth & growthDays)
  const currentWeightInfo = useMemo<{
    weightKg: number | null;
    rawWeightKg: number | null;
    smoothingLabel: string | null;
    date: string | null;
    sourceLabel: string | null;
  }>(() => {
    const timeline = computeSmoothedWeightTimeline(
      profileGrowthRecords,
      activeBabyMeasurements,
      activeProfile,
      activeGrowthFormulaConfig
    );

    if (timeline.latest) {
      const { smoothedWeightKg, rawWeightKg, date } = timeline.latest;
      const smoothLabel =
        activeGrowthFormulaConfig.growthSmooth !== 'none'
          ? FITTED_VALUE_CARD_LABEL
          : null;
      const sourceLabel = smoothLabel
        ? `${smoothLabel} · ${date}`
        : `Latest · ${date}`;

      return {
        weightKg: smoothedWeightKg,
        rawWeightKg,
        smoothingLabel: smoothLabel,
        date,
        sourceLabel,
      };
    }

    if (activeProfile?.birthWeightKg && activeProfile.birthWeightKg > 0) {
      return {
        weightKg: activeProfile.birthWeightKg,
        rawWeightKg: activeProfile.birthWeightKg,
        smoothingLabel: null,
        date: null,
        sourceLabel: 'Birth weight',
      };
    }

    return { weightKg: null, rawWeightKg: null, smoothingLabel: null, date: null, sourceLabel: null };
  }, [
    profileGrowthRecords,
    activeBabyMeasurements,
    activeProfile,
    activeGrowthFormulaConfig,
  ]);

  const currentWeightKg = currentWeightInfo.weightKg;

  const milkFormulaConfig = useMemo(() => {
    const parsedMin = parseFloat(minRateInput);
    const parsedMax = parseFloat(maxRateInput);
    const parsedFeeds = parseFloat(feedsPerDayInput);
    const parsedZ = parseFloat(targetPctInput);

    const minMlPerKg =
      Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : DEFAULT_MILK_FORMULA.minMlPerKg;
    const maxMlPerKg =
      Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : DEFAULT_MILK_FORMULA.maxMlPerKg;
    const feedsPerDay =
      Number.isFinite(parsedFeeds) && parsedFeeds > 0
        ? Math.min(24, parsedFeeds)
        : DEFAULT_MILK_FORMULA.feedsPerDay;
    const targetRangePct = Number.isFinite(parsedZ)
      ? Math.min(100, Math.max(0, parsedZ))
      : DEFAULT_MILK_FORMULA.targetRangePct;

    return {
      minMlPerKg,
      maxMlPerKg,
      feedsPerDay,
      targetRangePct,
      ...sanitizeFeedSizeLimits({ minFeedMl: minFeedInput, maxFeedMl: maxFeedInput }),
      breastfeedsCountForNextFeed: breastfeedsCountInput,
    };
  }, [minRateInput, maxRateInput, feedsPerDayInput, targetPctInput, minFeedInput, maxFeedInput, breastfeedsCountInput]);

  const lowFormulaRate = Math.min(milkFormulaConfig.minMlPerKg, milkFormulaConfig.maxMlPerKg);
  const highFormulaRate = Math.max(milkFormulaConfig.minMlPerKg, milkFormulaConfig.maxMlPerKg);
  const isFormulaCustomized =
    hasCustomMilkFormulaConfig ||
    minRateInput !== String(DEFAULT_MILK_FORMULA.minMlPerKg) ||
    maxRateInput !== String(DEFAULT_MILK_FORMULA.maxMlPerKg) ||
    feedsPerDayInput !== String(DEFAULT_MILK_FORMULA.feedsPerDay) ||
    targetPctInput !== String(DEFAULT_MILK_FORMULA.targetRangePct) ||
    milkFormulaConfig.minFeedMl !== null ||
    milkFormulaConfig.maxFeedMl !== null ||
    !breastfeedsCountInput;

  const hasUnsavedFormulaChanges =
    milkFormulaConfig.minMlPerKg !== activeMilkFormulaConfig.minMlPerKg ||
    milkFormulaConfig.maxMlPerKg !== activeMilkFormulaConfig.maxMlPerKg ||
    milkFormulaConfig.feedsPerDay !== activeMilkFormulaConfig.feedsPerDay ||
    milkFormulaConfig.targetRangePct !== activeMilkFormulaConfig.targetRangePct ||
    milkFormulaConfig.minFeedMl !== (activeMilkFormulaConfig.minFeedMl ?? null) ||
    milkFormulaConfig.maxFeedMl !== (activeMilkFormulaConfig.maxFeedMl ?? null) ||
    breastfeedsCountInput !== (activeMilkFormulaConfig.breastfeedsCountForNextFeed !== false);

  const handleSaveMilkFormula = async () => {
    setIsSavingFormula(true);
    setFormulaFeedback(null);
    try {
      const res = await saveMilkFormulaConfig(
        milkFormulaConfig,
        loggedBy.trim() || APP_CONFIG.breastfeeding.defaultLoggedBy
      );
      if (res.error) {
        setFormulaFeedback({ type: 'error', message: res.error });
      } else if (res.roundedForInt2) {
        setFormulaFeedback({
          type: 'warning',
          message:
            'Saved to database (decimal values were rounded because the column type is int2 — switch decimal columns to float4 for exact decimals).',
        });
      } else {
        setFormulaFeedback({
          type: 'success',
          message: 'Milk intake formula saved to database.',
        });
      }
    } finally {
      setIsSavingFormula(false);
    }
  };

  const resetMilkFormula = async () => {
    setIsSavingFormula(true);
    setFormulaFeedback(null);
    try {
      const res = await resetMilkFormulaConfigToDefaults();
      setMinRateInput(String(DEFAULT_MILK_FORMULA.minMlPerKg));
      setMaxRateInput(String(DEFAULT_MILK_FORMULA.maxMlPerKg));
      setFeedsPerDayInput(String(DEFAULT_MILK_FORMULA.feedsPerDay));
      setTargetPctInput(String(DEFAULT_MILK_FORMULA.targetRangePct));
      setMinFeedInput('');
      setMaxFeedInput('');
      setBreastfeedsCountInput(true);
      if (res.error) {
        setFormulaFeedback({ type: 'error', message: res.error });
      } else {
        setFormulaFeedback({
          type: 'success',
          message: `Restored defaults (${DEFAULT_MILK_FORMULA.minMlPerKg}–${DEFAULT_MILK_FORMULA.maxMlPerKg} mL/kg, ${DEFAULT_MILK_FORMULA.feedsPerDay} feeds/day, ${DEFAULT_MILK_FORMULA.targetRangePct}%).`,
        });
      }
    } finally {
      setIsSavingFormula(false);
    }
  };

  const routineInsights = useMemo(
    () =>
      // All records, whatever the caregiver filter: the filter changes the lists, never the suggestion.
      interpretRoutineTable(
        profileRoutineRecords,
        currentWeightKg,
        milkFormulaConfig,
        activeProfile?.type === 'baby' ? activeProfile.dateOfEvent : null
      ),
    [profileRoutineRecords, currentWeightKg, milkFormulaConfig, activeProfile]
  );

  // The suggestion alone (formula explainer, the Milk intake card works the plan out itself).
  const suggestedNextFeed = useMemo(
    () =>
      computeNextFeedRecommendation(
        profileRoutineRecords,
        routineInsights.recommendedFeedMl,
        routineInsights.feedsPerDay,
        new Date(nowTick),
        {
          dailyTargetMl: routineInsights.estimatedTargetMl,
          ageDays: routineInsights.focusAgeDays,
          perFeedMinMl: routineInsights.perFeedMinMl,
          perFeedMaxMl: routineInsights.perFeedMaxMl,
          breastfeedsCount: routineInsights.breastfeedsCountForNextFeed,
        }
      ),
    [
      profileRoutineRecords,
      routineInsights.recommendedFeedMl,
      routineInsights.estimatedTargetMl,
      routineInsights.focusAgeDays,
      routineInsights.perFeedMinMl,
      routineInsights.perFeedMaxMl,
      routineInsights.breastfeedsCountForNextFeed,
      routineInsights.feedsPerDay,
      nowTick,
      dayTimes,
    ]
  );

  // The next feed with today's plan applied: a planned feed changed by hand on the Milk intake
  // bar overrides the suggestion, so this card and the bar always match (owner, Dec 19 2026).
  const milkPlanEdits = useMilkPlanEdits(activeProfile?.id);
  const nextFeedPlan = useMemo(() => {
    const todayYmd = careToday();
    const bucket = routineInsights.todayBucket;
    if (!suggestedNextFeed || bucket.date !== todayYmd) return null;
    return planForNextFeed({
      rec: suggestedNextFeed,
      todayYmd,
      totalMl: bucket.totalMl,
      targetMl: routineInsights.estimatedTargetMl,
      recommendedFeedMl: routineInsights.recommendedFeedMl,
      perFeedMaxMl: routineInsights.perFeedMaxMl,
      minFeedMl: routineInsights.minFeedSettingMl,
      loggedTimes: loggedFeedTimes(bucket, suggestedNextFeed),
      edits: milkPlanEdits[todayYmd] ?? [],
      nextDayEdits: milkPlanEdits[nextDayYmd(todayYmd)] ?? [],
      feedsPerDay: routineInsights.feedsPerDay,
    });
    // nowTick: the day can roll over while the screen stays open.
  }, [suggestedNextFeed, routineInsights, milkPlanEdits, nowTick]);
  const nextFeedRecommendation = useMemo(
    () => (nextFeedPlan ? applyPlanToNextFeed(suggestedNextFeed, nextFeedPlan, nowTick) : suggestedNextFeed),
    [suggestedNextFeed, nextFeedPlan, nowTick]
  );

  useReportNextFeed(nextFeedDueMs(nextFeedRecommendation), routineRecords); // number on the app icon

  // Tap the Next feed area on the header card: the same planned feed pop-up as the next feed's
  // slice on the Milk intake bar (change its time and amount, skip it, or go back to the suggestion).
  const nextFeedPick = useMemo((): PlannedFeedPick | null => {
    const first = nextFeedPlan?.slots[0];
    if (!first) return null;
    const d = new Date(first.atMs);
    const pad = (v: number) => String(v).padStart(2, '0');
    const date = careDayOf(d);
    const forecast = date !== careToday();
    const earliest = nextFeedPlan.earliestPlanMs;
    return {
      date,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      volumeMl: first.volumeMl,
      edited: first.edited,
      afterTime:
        !forecast && earliest !== null
          ? `${pad(new Date(earliest).getHours())}:${pad(new Date(earliest).getMinutes())}`
          : null,
      forecast,
      feedNumber: first.feedNumber,
      added: first.added,
      slots: nextFeedPlan.slots,
      nextNumber: first.feedNumber,
    };
  }, [nextFeedPlan]);
  const [nextFeedPickOpen, setNextFeedPickOpen] = useState<PlannedFeedPick | null>(null);
  const closeNextFeedPick = useCallback(() => setNextFeedPickOpen(null), []);

  // The next feed's own amount (adjusts to what is left today and the last feed), else the usual amount.
  const nextFeedAmountMl = nextFeedRecommendation?.recommendedMl ?? routineInsights.recommendedFeedMl;
  // The suggested amount as a quick chip in the feed form (new feeds only).
  // Soon after a small first bottle it is the rest of that feed instead.
  const restChipMl = useMemo(
    () =>
      editingRoutineId === null
        ? restOfFeedMl(profileRoutineRecords, routineInsights.recommendedFeedMl, parseLocalDateTime(routineDate, routineTime)?.getTime() ?? NaN)
        : null,
    [editingRoutineId, profileRoutineRecords, routineInsights.recommendedFeedMl, routineDate, routineTime]
  );
  const suggestedChipMl = restChipMl !== null ? restChipMl : editingRoutineId === null && nextFeedAmountMl !== null && nextFeedAmountMl > 0 ? nextFeedAmountMl : null;

  const lastDiaperSummary = useMemo(
    () => computeLastDiaperSummary(profileRoutineRecords, new Date(nowTick)),
    [profileRoutineRecords, nowTick]
  );

  const [localFeedAlarmTime, setLocalFeedAlarmTime] = useState<string | null>(
    () => getActiveAlarmForCategory('feed')?.timeLabel ?? null
  );
  useEffect(() => {
    return subscribeScheduledAlarms(() => {
      setLocalFeedAlarmTime(getActiveAlarmForCategory('feed')?.timeLabel ?? null);
    });
  }, []);
  const dbFeedAlarm = useMemo(
    () => findActiveDbAlarmForCategory(activeAlarms, 'feed'),
    [activeAlarms]
  );
  const activeFeedAlarmTime = dbFeedAlarm?.alarm_time ?? localFeedAlarmTime;

  const handleAddNextFeedAlarm = () => {
    if (!nextFeedRecommendation) return;
    const targetDate = parseLocalDateTime(
      nextFeedRecommendation.recommendedDate,
      nextFeedRecommendation.recommendedTime
    );
    if (!targetDate) return;
    const babyLabel = activeProfile?.name ? ` — ${activeProfile.name}` : '';
    // The next feed's own amount (what the Next feed card shows), else the usual feed.
    const alarmMl = nextFeedRecommendation.recommendedMl ?? routineInsights.recommendedFeedMl;
    const volumeNote = alarmMl !== null ? `About ${alarmMl} mL` : 'Scheduled next feed';
    openAlarmPrompt({
      category: 'feed',
      title: `Next Feed${babyLabel}`,
      targetDate,
      notes: `${volumeNote} (estimated from recent feeding rhythm)`,
    });
  };

  const {
    applyEditRoutine,
    chooseFeedPart,
    dateTimeCollision,
    editingFeedDoses,
    feedCourses,
    feedableStash,
    handleRetrieveLastRoutine,
    handleSaveRoutine,
    logGivenFeed,
    openFeedSheet,
    openLogSheet,
    cancelRunningFeed,
    finishRunningFeed,
    oldestFirst,
    openRunningFeedSheet,
    requestEditRoutine,
    resetRoutineForm,
    setStashOpen,
    sheetDiaperOn,
    sheetFeedOn,
    sheetFeedPart,
    sheetKinds,
    showDiaperTime,
    stashCountsLine,
    stashOpen,
    stashPlaceLabel,
    timerOnForm,
    toggleSheetKind,
  } = useRoutineLogForm({
    activeBreastfeedingSessions,
    activeMilkStashItems,
    activeProfile,
    addRoutineRecord,
    diaper,
    diaperLoad,
    diaperTime,
    ebmMl,
    editRoutineRecord,
    editingRoutineId,
    feedDurationMin,
    feedTimer,
    feeding,
    feedingMethod,
    formulaMl,
    hiddenMilkRef,
    isEditUnlocked,
    latestRoutineRecord,
    logSheetMode,
    loggedBy,
    mealDraft,
    mealOn,
    meals,
    mealsOffered,
    methodTouched,
    milkFreshnessConfig,
    profileRoutineRecords,
    routineDate,
    routineRemark,
    routineTime,
    setDiaper,
    setDiaperLoad,
    setDiaperTime,
    setEbmMl,
    setEditingRoutineId,
    setFeedDurationMin,
    setFeedingMethod,
    setFormulaMl,
    setIsSavingRoutine,
    setLogSheetMode,
    setLoggedBy,
    setMealDraft,
    setMealOn,
    setMethodTouched,
    lastFeedMl,
    setMilkPartChoice,
    setPendingAuthRecord,
    setRetrieveNotice,
    setRoutineDate,
    setRoutineError,
    setRoutineRemark,
    setRoutineTime,
    setStashItemId,
    setStool,
    setStoolTexture,
    stashItemId,
    stool,
    stoolTexture,
    updateMilkStashItem,
  });

  // Big log buttons: medicine is not offered on pregnancy profiles.
  const quickLogKinds = QUICK_LOG_KINDS.filter((k) => k !== 'medicine' || activeProfile?.type !== 'fetal');
  const sheetToggleKinds: RoutineLogKind[] = [
    ...(sheetFeedOn ? (['feed'] as RoutineLogKind[]) : []),
    ...(sheetDiaperOn ? (['diaper'] as RoutineLogKind[]) : []),
  ];

  const sheetTitle =
    editingRoutineId !== null
      ? 'Edit entry'
      : `Log ${sheetKinds.map((k) => DATA_KINDS[k].label.toLowerCase()).join(' + ') || 'entry'}`;

  const ageLine = activeProfile?.type === 'baby' ? formatProfileAge(activeProfile) : null;

  // Logging paused for a while: an old "due" time would mislead, so the card says when the last feed was.
  const nextFeedStale = isNextDueStale(nextFeedRecommendation?.recommendedTimestampMs, nowTick);

  // A feed is being timed: the card says so instead of "due now".
  const feedingNow = !mealsOnlyStage && feedTimer.active;
  const nextFeedCountdown = (() => {
    if (!nextFeedRecommendation || nextFeedStale || feedingNow) return null;
    if (nextFeedRecommendation.isDue) return 'due now';
    const inRange = nightRangeStatus(nextFeedRecommendation, nowTick);
    if (inRange) return inRange;
    const target = parseLocalDateTime(
      nextFeedRecommendation.recommendedDate,
      nextFeedRecommendation.recommendedTime
    );
    if (!target) return null;
    const mins = Math.round((target.getTime() - nowTick) / 60_000);
    if (mins <= 0) return 'due now';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `in ${h > 0 ? `${h} h ` : ''}${m} min`;
  })();

  const lastEntrySummary = latestRoutineRecord ? describeRoutineRow(latestRoutineRecord) : '';

  // The Next feed area opens the planned feed pop-up (not while a feed is timed or logging paused).
  const canOpenNextFeed = Boolean(nextFeedPick && activeProfile?.id && nextFeedRecommendation && !nextFeedStale && !feedingNow);
  const NextFeedArea = canOpenNextFeed ? 'button' : 'div';


  const statusTitle =
                  [
                    nextFeedRecommendation
                      ? [
                          `Last feed: ${formatRecentDate(nextFeedRecommendation.latestLogged.date)} ${nextFeedRecommendation.latestLogged.time}${
                            nextFeedRecommendation.latestLogged.ml > 0
                              ? ` (${nextFeedRecommendation.latestLogged.ml} mL)`
                              : nextFeedRecommendation.latestLogged.durationMin > 0
                                ? ` (${nextFeedRecommendation.latestLogged.durationMin} min)`
                                : ''
                          }`,
                          nextFeedRecommendation.rhythmSource === 'formula-cadence'
                            ? `Target cadence: every ${nextFeedRecommendation.cadenceIntervalLabel} (${nextFeedRecommendation.feedsPerDayUsed} feeds/day)`
                            : `Rhythm: ${nextFeedRecommendation.rhythmIntervalLabel} (${
                                nextFeedRecommendation.rhythmSource === 'time-of-day'
                                  ? `time-of-day, ${nextFeedRecommendation.sampleCount} feeds`
                                  : `recent median, ${nextFeedRecommendation.sampleCount} intervals`
                              }) + ${nextFeedRecommendation.feedsPerDayUsed}/d cadence (${nextFeedRecommendation.cadenceIntervalLabel}) → ${nextFeedRecommendation.baselineIntervalLabel}`,
                          nextFeedRecommendation.lastFeedIsToday
                            ? `Today: ${nextFeedRecommendation.todayFeedCount}/${nextFeedRecommendation.feedsPerDayUsed} feeds${
                                nextFeedRecommendation.gapAdjustmentMin !== 0
                                  ? ` · Gap adj: ${
                                      nextFeedRecommendation.gapAdjustmentMin > 0 ? '+' : ''
                                    }${nextFeedRecommendation.gapAdjustmentMin}m${
                                      nextFeedRecommendation.dailyGapMl !== null
                                        ? nextFeedRecommendation.dailyGapMl > 0
                                          ? ` (${nextFeedRecommendation.dailyGapMl} mL behind over 24 hours)`
                                          : ' (on target over 24 hours)'
                                        : ''
                                    } → ${nextFeedRecommendation.intervalLabel}`
                                  : ''
                              }`
                            : nextFeedRecommendation.gapAdjustmentMin !== 0
                              ? `Gap adj: ${
                                  nextFeedRecommendation.gapAdjustmentMin > 0 ? '+' : ''
                                }${nextFeedRecommendation.gapAdjustmentMin}m → ${nextFeedRecommendation.intervalLabel}`
                              : null,
                          nextFeedRecommendation.recommendedMl !== null
                            ? `Next feed: about ${nextFeedRecommendation.recommendedMl} mL (usual ${nextFeedRecommendation.baseFeedMl} mL, ${nextFeedRecommendation.feedsLeftToday} feeds left today${nextFeedRecommendation.rolling24Ml !== null ? `, ${nextFeedRecommendation.rolling24Ml} mL in the last 24 hours` : ''}${nextFeedRecommendation.yesterdayDiffMl !== null ? `, yesterday ${nextFeedRecommendation.yesterdayDiffMl >= 0 ? `${nextFeedRecommendation.yesterdayDiffMl} mL over` : `${Math.abs(nextFeedRecommendation.yesterdayDiffMl)} mL under`} target` : ''}${nextFeedRecommendation.output?.note ? `, ${nextFeedRecommendation.output.note}` : ''})`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : routineInsights.targetFeedMl !== null
                        ? `Per-feed target: ${routineInsights.targetFeedMl} mL (${routineInsights.perFeedTarget?.feeds ?? routineInsights.feedsPerDay} a day). Log a feed to estimate the next feed time.`
                        : null,
                    lastDiaperSummary
                      ? `Last diaper: ${formatRecentDate(lastDiaperSummary.lastDiaperDate)} ${lastDiaperSummary.lastDiaperTime} · ${[
                          lastDiaperSummary.diaperLabel,
                          lastDiaperSummary.diaperLoadLabel,
                          lastDiaperSummary.stool ? `Stool ${formatStoolWord(lastDiaperSummary.stool)}` : null,
                        ]
                          .filter(Boolean)
                          .join(' ')}${
                          lastDiaperSummary.elapsedSinceLastLabel
                            ? ` (${lastDiaperSummary.elapsedSinceLastLabel})`
                            : ''
                        }`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' | ') || undefined;

  return (
    <div className="space-y-3">
      {/* Header: title, age line, Ask Gemini */}
      <TabHeader
        title="Rhythms"
        geminiLabel="Ask Gemini about routine"
        subTabs={subTabs}
        subtitle={
          activeProfile && (
            <>
              {activeProfile.name}
              {ageLine && <span className="font-mono"> · {ageLine}</span>}
            </>
          )
        }
        onAskGemini={() => setIsAskGeminiOpen(true)}
      />

      {/* Status: Next feed, Last feed, Last diaper. On Meals only there is no milk estimate:
          the Last feed tile shows the last meal instead. */}
          <RoutineStatusCards
            NextFeedArea={NextFeedArea}
            activeFeedAlarmTime={activeFeedAlarmTime}
            canOpenNextFeed={canOpenNextFeed}
            ebmMl={ebmMl}
            feedTimer={feedTimer}
            feedingNow={feedingNow}
            cancelRunningFeed={cancelRunningFeed}
            finishRunningFeed={finishRunningFeed}
            formulaMl={formulaMl}
            handleAddNextFeedAlarm={handleAddNextFeedAlarm}
            lastDiaperSummary={lastDiaperSummary}
            lastMealRecord={lastMealRecord}
            mealsOnlyStage={mealsOnlyStage}
            nextFeedAmountMl={nextFeedAmountMl}
            nextFeedCountdown={nextFeedCountdown}
            nextFeedPick={nextFeedPick}
            nextFeedRecommendation={nextFeedRecommendation}
            nextFeedStale={nextFeedStale}
            openRunningFeedSheet={openRunningFeedSheet}
            routineInsights={routineInsights}
            setNextFeedPickOpen={setNextFeedPickOpen}
            statusTitle={statusTitle}
          />

      {/* Now: next medicine dose, when one was given recently */}
      {activeProfile?.type !== 'fetal' && <GrowthNowStrip kinds={['medicine']} />}

      {/* Quick log: Feed and Sleep start their timer; Diaper opens the log sheet; Medicine opens the dose form */}
      <div className="space-y-1.5">
        <div data-log-tiles className={`grid gap-2 ${quickLogKinds.length >= 5 ? 'grid-cols-5' : quickLogKinds.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {quickLogKinds.map((kind) => {
            const style = DATA_KINDS[kind];
            const Icon = kind === 'feed' && !feeding.milk ? DATA_KINDS.meal.icon : style.icon;
            return (
              <button
                key={kind}
                type="button"
                onClick={() =>
                  kind === 'sleep' || kind === 'medicine'
                    ? requestQuickLog(kind)
                    : kind === 'feed'
                      ? openFeedSheet(undefined, true)
                      : openLogSheet('diaper')
                }
                className={`h-[4.5rem] min-w-0 rounded-2xl border flex flex-col items-center justify-center gap-1 ${
                  quickLogKinds.length >= 5 ? 'text-xs' : 'text-sm'
                } font-bold shadow-xs transition-opacity hover:opacity-90 cursor-pointer ${style.solid}`}
              >
                <Icon className="w-5 h-5" />
                {style.label}
              </button>
            );
          })}
        </div>
        {latestRoutineRecord && (
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                handleRetrieveLastRoutine();
                setLogSheetMode('both');
              }}
              className="min-h-9 text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 cursor-pointer min-w-0"
              title="Copy values from the latest entry into a new log"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Repeat last{lastEntrySummary ? ` (${lastEntrySummary})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => requestEditRoutine(latestRoutineRecord)}
              className="min-h-9 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer shrink-0"
              title="Edit the latest entry"
            >
              <Lock className="w-3 h-3" />
              Edit last
            </button>
          </div>
        )}
      </div>

      {/* Milk intake: today's total against the target, tomorrow's forecast, weight basis and formula controls */}
      {feeding.milk && (
        <RoutineSummaryAndChartsGrid
          part="milk"
          onEditFeedRecord={requestEditRoutine}
          onLogGivenFeed={logGivenFeed}
          records={filteredRoutine}
          routineInsights={routineInsights}
          profile={activeProfile}
          growthRecords={profileGrowthRecords}
          babyMeasurements={activeBabyMeasurements}
          feedsPerDay={routineInsights.feedsPerDay}
          nextFeedRecommendation={suggestedNextFeed}
          feedParts={{ milk: feeding.milk, meal: feeding.meal }}
          milkSuggestionSlot={
            activeProfile?.type !== 'fetal' ? (pastDayWeight, pastDay) => (
              <div className="flex items-start justify-between gap-2 mt-2">
                <WeightBasisText current={currentWeightInfo} pastDayWeight={pastDayWeight} />
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsMilkPrepModalOpen(true)}
                    className="px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Beaker className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Info</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsFormulaModalOpen(true)}
                    className="px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Formula</span>
                  </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => logGivenFeed(pastDay ? { date: pastDay } : {})}
                    aria-label={pastDay ? `Log a feed for ${pastDay}` : 'Log a feed given'}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-opacity hover:opacity-90 flex items-center gap-1.5 cursor-pointer ${DATA_KINDS.feed.solid}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Log feed</span>
                  </button>
                </div>
              </div>
            ) : undefined
          }
        />
      )}

      {feeding.milk && activeProfile?.type === 'baby' && (
        <FeedPlanCard
          profileId={activeProfile.id}
          weightKg={currentWeightKg}
          targetMl={hasUnsavedFormulaChanges ? null : routineInsights.estimatedTargetMl}
          config={activeMilkFormulaConfig}
          dayFeedCounts={routineInsights.dailySeries.filter((d) => d.date !== careToday()).map((d) => d.feedCount)}
          onSave={(next) => saveMilkFormulaConfig(next, loggedBy.trim() || APP_CONFIG.breastfeeding.defaultLoggedBy)}
        />
      )}

      {/* Activity: Sleep, Bath and Activity sub tabs, each with a timer and a log; folded by default */}
      <ActivityCard />

      {/* Meals: solids log, foods tried, allergens and reactions */}
      {feeding.mealCards && <MealsCard />}

      {/* Medicine: doses, when the next dose is allowed, reminder */}
      {activeProfile?.type !== 'fetal' && <MedicineCard />}

      {/* Log sheet (new entry or edit) */}
      <RoutineLogSheet
        DIAPER_PRESETS={DIAPER_PRESETS}
        chooseFeedPart={chooseFeedPart}
        chooseMilkPart={chooseMilkPart}
        dateTimeCollision={dateTimeCollision}
        diaper={diaper}
        diaperLoad={diaperLoad}
        diaperTime={diaperTime}
        cancelRunningFeed={cancelRunningFeed}
        ebmMl={ebmMl}
        editingFeedDoses={editingFeedDoses}
        editingRoutineId={editingRoutineId}
        feedCourses={feedCourses}
        feedDurationMin={feedDurationMin}
        feedTimer={feedTimer}
        timerOnForm={timerOnForm}
        feedableStash={feedableStash}
        feeding={feeding}
        feedingMethod={feedingMethod}
        formulaMl={formulaMl}
        handleSaveRoutine={handleSaveRoutine}
        isSavingRoutine={isSavingRoutine}
        lastFeedMl={lastFeedMl}
        logSheetMode={logSheetMode}
        loggedBy={loggedBy}
        mealDraft={mealDraft}
        mealOn={mealOn}
        mealSummary={mealSummary}
        oldestFirst={oldestFirst}
        meals={meals}
        milkPart={milkPart}
        quickFeedMl={quickFeedMl}
        requestEditRoutine={requestEditRoutine}
        resetRoutineAutoFold={resetRoutineAutoFold}
        resetRoutineForm={resetRoutineForm}
        retrieveNotice={retrieveNotice}
        routineDate={routineDate}
        routineError={routineError}
        routineInsights={routineInsights}
        routineRemark={routineRemark}
        routineTime={routineTime}
        setDiaper={setDiaper}
        setDiaperLoad={setDiaperLoad}
        setDiaperTime={setDiaperTime}
        setEbmMl={setEbmMl}
        setFeedDurationMin={setFeedDurationMin}
        setFeedingMethod={setFeedingMethod}
        setFormulaMl={setFormulaMl}
        setLogSheetMode={setLogSheetMode}
        setLoggedBy={setLoggedBy}
        setMealDraft={setMealDraft}
        setMethodTouched={setMethodTouched}
        setRoutineDate={setRoutineDate}
        setRoutineRemark={setRoutineRemark}
        setRoutineTime={setRoutineTime}
        setStashItemId={setStashItemId}
        setStashOpen={setStashOpen}
        setStool={setStool}
        setStoolTexture={setStoolTexture}
        sheetFeedOn={sheetFeedOn}
        sheetFeedPart={sheetFeedPart}
        sheetTitle={sheetTitle}
        sheetToggleKinds={sheetToggleKinds}
        showDiaperTime={showDiaperTime}
        stashCountsLine={stashCountsLine}
        stashItemId={stashItemId}
        stashOpen={stashOpen}
        stashPlaceLabel={stashPlaceLabel}
        stool={stool}
        stoolTexture={stoolTexture}
        suggestedChipMl={suggestedChipMl}
        suggestedChipIsRest={restChipMl !== null}
        toggleSheetKind={toggleSheetKind}
      />

      {/* Rhythms: day timeline and Daily / Weekly / Monthly charts (the Milk intake card sits under the sleep timer).
          Tap a dot or day, then Edit in its tip to open that record's form. */}
      <RhythmEditProvider onEditRoutine={requestEditRoutine}>
      <RoutineSummaryAndChartsGrid
        records={filteredRoutine}
        routineInsights={routineInsights}
        profile={activeProfile}
        growthRecords={profileGrowthRecords}
        babyMeasurements={activeBabyMeasurements}
        feedsPerDay={routineInsights.feedsPerDay}
        nextFeedRecommendation={suggestedNextFeed}
        daySlot={
          activeProfile?.type !== 'fetal' ? (
            <DayRhythm
              routine={filteredRoutine}
              meals={meals.activeRecords}
              sleep={sleep.activeRecords}
              medicine={health.activeRecords}
              runningSleep={readTimer(activeProfile?.id)}
              activities={activities.activeRecords}
              runningActivities={{
                bath: readActivityTimer(activeProfile?.id, 'bath'),
                activity: readActivityTimer(activeProfile?.id, 'activity'),
                fussy: readActivityTimer(activeProfile?.id, 'fussy'),
              }}
              showMeals={feeding.mealCards}
              plannedFeeds={nextFeedPlan?.slots}
              alwaysShowMedicine
            />
          ) : undefined
        }
        alignSlot={
          activeProfile?.type !== 'fetal' ? (
            <AlignRhythm
              routine={filteredRoutine}
              meals={meals.activeRecords}
              sleep={sleep.activeRecords}
              medicine={health.activeRecords}
              runningSleep={readTimer(activeProfile?.id)}
              activities={activities.activeRecords}
              runningActivities={{
                bath: readActivityTimer(activeProfile?.id, 'bath'),
                activity: readActivityTimer(activeProfile?.id, 'activity'),
                fussy: readActivityTimer(activeProfile?.id, 'fussy'),
              }}
              showMeals={feeding.mealCards}
            />
          ) : undefined
        }
        sleepSlot={activeProfile?.type !== 'fetal' ? <SleepTrend sleep={sleep.activeRecords} /> : undefined}
        mealsSlot={feeding.mealCards ? <MealsTrend meals={meals.activeRecords} /> : undefined}
        meals={meals.activeRecords}
        feedParts={{ milk: feeding.milk, meal: feeding.meal }}
        medicineSlot={activeProfile?.type !== 'fetal' ? <MedicineTrend medicine={health.activeRecords} /> : undefined}
        part="rhythms"
      />
      </RhythmEditProvider>

      {/* Records: milk feeds, meals, diapers, sleep and medicine in one list with the kind toggle */}
      <RoutineRecordsCard
        routineRows={filteredRoutine}
        loggerFilter={loggerFilter}
        onLoggerFilterChange={setLoggerFilter}
        routineLoggers={availableLoggers}
        feedParts={{ milk: feeding.milk, meal: feeding.meal }}
        onEditRoutine={requestEditRoutine}
        onDeleteRoutine={(id) => void removeRoutineRecord(id)}
      />

      {/* Floating Milk Intake Formula & Configuration Window */}
      <MilkFormulaWindow
        currentWeightInfo={currentWeightInfo}
        currentWeightKg={currentWeightKg}
        breastfeedsCountInput={breastfeedsCountInput}
        feedsPerDayInput={feedsPerDayInput}
        formulaFeedback={formulaFeedback}
        formulaTab={formulaTab}
        handleSaveMilkFormula={handleSaveMilkFormula}
        hasCustomMilkFormulaConfig={hasCustomMilkFormulaConfig}
        hasUnsavedFormulaChanges={hasUnsavedFormulaChanges}
        highFormulaRate={highFormulaRate}
        isFormulaCustomized={isFormulaCustomized}
        isFormulaModalOpen={isFormulaModalOpen}
        isSavingFormula={isSavingFormula}
        lowFormulaRate={lowFormulaRate}
        maxFeedInput={maxFeedInput}
        maxRateInput={maxRateInput}
        milkFormulaConfig={milkFormulaConfig}
        minFeedInput={minFeedInput}
        minRateInput={minRateInput}
        resetMilkFormula={resetMilkFormula}
        routineInsights={routineInsights}
        setBreastfeedsCountInput={setBreastfeedsCountInput}
        setFeedsPerDayInput={setFeedsPerDayInput}
        setFormulaTab={setFormulaTab}
        setIsFormulaModalOpen={setIsFormulaModalOpen}
        setMaxFeedInput={setMaxFeedInput}
        setMaxRateInput={setMaxRateInput}
        setMinFeedInput={setMinFeedInput}
        setMinRateInput={setMinRateInput}
        setTargetPctInput={setTargetPctInput}
        suggestedNextFeed={suggestedNextFeed}
        targetPctInput={targetPctInput}
      />

      {/* Confirmation Modal for Editing Routine Entries */}
      <EditAuthModal
        isOpen={Boolean(pendingAuthRecord)}
        title="Confirm Edit Routine Entry"
        description={
          pendingAuthRecord
            ? `Check the box below to edit routine record #${pendingAuthRecord.id} (${getRoutineRecordDate(pendingAuthRecord)}${pendingAuthRecord.time ? ` ${pendingAuthRecord.time.slice(0, 5)}` : ''}).`
            : undefined
        }
        onClose={() => setPendingAuthRecord(null)}
        onAuthenticated={() => {
          if (pendingAuthRecord) {
            const target = pendingAuthRecord;
            setPendingAuthRecord(null);
            applyEditRoutine(target);
          }
        }}
      />

      <MilkPrepReferenceModal
        isOpen={isMilkPrepModalOpen}
        onClose={() => setIsMilkPrepModalOpen(false)}
        recommendedFeedMl={routineInsights.recommendedFeedMl}
      />

      <AskGeminiModal
        isOpen={isAskGeminiOpen}
        onClose={() => setIsAskGeminiOpen(false)}
        focus="routine"
      />

      {nextFeedPickOpen && activeProfile?.id && (
        <PlannedFeedModal
          pick={nextFeedPickOpen}
          profileId={activeProfile.id}
          dayHasEdits={(milkPlanEdits[nextFeedPickOpen.date] ?? []).length > 0}
          recommendedFeedMl={routineInsights.recommendedFeedMl}
          onLogGiven={logGivenFeed}
          onClose={closeNextFeedPick}
        />
      )}
    </div>
  );
};
