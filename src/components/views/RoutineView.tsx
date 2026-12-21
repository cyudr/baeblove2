import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import { APP_CONFIG } from '../../appConfig';
import { formatProfileAge } from '../../utils/stageTimeline';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import { UnitConverter } from '../../data/growthStandards';
import {
  computeLastDiaperSummary,
  computeNextFeedRecommendation,
  DEFAULT_DIAPER_LOAD,
  DEFAULT_MILK_FORMULA,
  detectDefaultFeedingMethod,
  doesRecordMatchProfile,
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  getDiaperBadgeClass,
  getDiaperLoadBadgeClass,
  getRoutineRecordDate,
  getStoolBadgeClass,
  formatStoolWord,
  isStoolWarning,
  interpretRoutineTable,
  withNursingLatchFeeds,
  MIN_MILK_TARGET_AGE_DAYS,
  normalizeDiaperLoad,
  normalizeFeedingMethod,
  normalizeRoutineTimeHHMM,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../utils/careInterpreter';
import {
  computeSmoothedWeightTimeline,
  FITTED_VALUE_CARD_LABEL,
} from '../../utils/growthSmoothing';
import { EditAuthModal } from '../modals/EditAuthModal';
import { AskGeminiModal } from '../modals/AskGeminiModal';
import { TabHeader } from '../common/TabHeader';
import { MilkPrepReferenceModal } from '../modals/MilkPrepReferenceModal';
import { StoolSelect } from '../common/StoolSelect';
import { DiaperLoadControl } from '../common/DiaperLoadControl';
import { FeedingMethodChips } from '../common/FeedingMethodSelect';
import { TimeShortcuts } from '../common/TimeShortcuts';
import { CaregiverChips } from '../common/CaregiverChips';
import { SliderNumberField, feedAmountRange, feedDurationRange } from '../common/SliderNumberField';
import { FeedTimerControls, clock, useFeedTimer } from './routine/FeedTimer';
import { readFeedTimer } from '../../lib/feedTimerStore';
import { FeedFormulaExplainer } from './routine/FeedFormulaExplainer';
import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import { feedQuickAmounts } from '../../utils/feedQuickAmounts';
import { ActivityCard } from './routine/ActivityCard';
import { MealsCard } from './routine/MealsCard';
import { MedicineCard } from './routine/MedicineCard';
import { RoutineLogToggle, ROUTINE_LOG_OPENS, type RoutineLogKind } from './routine/RoutineLogToggle';
import { GrowthNowStrip } from './growth/GrowthNowStrip';
import { RoutineRecordsCard } from './routine/RoutineRecordsCard';
import { requestQuickLog, takeRepeatRequest, useQuickLogIntent } from '../../lib/quickLogIntent';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { MealFields, emptyMealDraft, mealDraftToPayload, type MealDraft } from './routine/MealFields';
import { summariseMeals } from '../../utils/mealSummary';
import { DayRhythm, MealsTrend, MedicineTrend, SleepTrend } from './routine/RhythmViews';
import { RhythmEditProvider } from '../charts/RhythmEdit';
import { readTimer } from '../../lib/sleepTimerStore';
import { readActivityTimer } from '../../lib/activityTimerStore';
import { FEEDING_STAGES, useFeedingStage, type FeedPart } from '../../lib/feedingStage';
import { FeedCourseDoses, useFeedCourseDoses, useFeedDoseLinks } from './routine/FeedCourseDoses';
import { FeedingStagePicker } from '../common/FeedingStagePicker';
import { FeedPartSwitch } from '../common/FeedPartSwitch';
import { RoutineSummaryAndChartsGrid, type PlannedFeedPick } from '../charts/RoutineTrendCharts';
import { PlannedFeedModal } from '../charts/MilkBarEditModals';
import { useMilkPlanEdits } from '../../lib/milkPlanEdits';
import { sanitizeFeedSizeLimits } from '../../utils/feedSizeLimits';
import { applyPlanToNextFeed, nextDayYmd, planForNextFeed } from '../../utils/milkPlan';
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
  Check,
  ChevronDown,
  X,
  Sparkles,
  RotateCcw,
  Lock,
  Calculator,
  SlidersHorizontal,
  AlertTriangle,
  Clock,
  AlarmClock,
  Beaker,
  ChevronRight,
  Pause,
  Play,
} from 'lucide-react';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
  computeExactAgeFromBirth,
} from '../../utils/ageCalculator';
import { formatDateWords, formatRecentDate } from '../../utils/formatDate';
import { isNextDueStale, nothingSinceLabel } from '../../utils/nextDue';
import { formatDayLabel } from '../../utils/dayLabel';
import { formatMl, parseMl, roundMl } from '../../utils/mlAmount';
import { MILK_PARTS, milkPartFor, showsMilk, type MilkPart } from '../../utils/milkPart';

const DIAPER_PRESETS = APP_CONFIG.diaper.presets;

/** Which routine sections the log sheet shows. 'meal' = neither milk nor diaper, a meal only. */
type LogSheetMode = 'feed' | 'diaper' | 'both' | 'meal';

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
  initialEditRecord?: RoutineRecord | null;
  onClearInitialEdit?: () => void;
}

export const RoutineView: React.FC<RoutineViewProps> = ({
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
    updateMilkStashItem,
    meals,
    sleep,
    activities,
    health,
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
  // Feed stopwatch in the feed form; it fills the duration (minutes) while it runs, but only while
  // the form is open on a new feed with Milk on, so other forms are never touched by it.
  const feedTimer = useFeedTimer(
    activeProfile?.id,
    feedDurationMin,
    setFeedDurationMin,
    editingRoutineId === null && (logSheetMode === 'feed' || logSheetMode === 'both')
  );
  const [mealDraft, setMealDraft] = useState<MealDraft>(emptyMealDraft);
  const mealSummary = useMemo(
    () => summariseMeals(meals.activeRecords, getCurrentDateStr()),
    [meals.activeRecords]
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
  }, [
    activeMilkFormulaConfig.minMlPerKg,
    activeMilkFormulaConfig.maxMlPerKg,
    activeMilkFormulaConfig.feedsPerDay,
    activeMilkFormulaConfig.targetRangePct,
    activeMilkFormulaConfig.minFeedMl,
    activeMilkFormulaConfig.maxFeedMl,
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
    setRoutineRemark(initialEditRecord.remark ?? '');
    setRoutineError(null);
    setRetrieveNotice(null);
    setLogSheetMode('both');
    onClearInitialEdit?.();
  }, [initialEditRecord, onClearInitialEdit]);

  // Scope routine & growth records to the active profile loaded from "entries" via profile_id
  const profileRoutineRecords = useMemo(() => {
    if (!activeProfile) return routineRecords;
    return routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile));
  }, [routineRecords, activeProfile]);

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
    };
  }, [minRateInput, maxRateInput, feedsPerDayInput, targetPctInput, minFeedInput, maxFeedInput]);

  const lowFormulaRate = Math.min(milkFormulaConfig.minMlPerKg, milkFormulaConfig.maxMlPerKg);
  const highFormulaRate = Math.max(milkFormulaConfig.minMlPerKg, milkFormulaConfig.maxMlPerKg);
  const isFormulaCustomized =
    hasCustomMilkFormulaConfig ||
    minRateInput !== String(DEFAULT_MILK_FORMULA.minMlPerKg) ||
    maxRateInput !== String(DEFAULT_MILK_FORMULA.maxMlPerKg) ||
    feedsPerDayInput !== String(DEFAULT_MILK_FORMULA.feedsPerDay) ||
    targetPctInput !== String(DEFAULT_MILK_FORMULA.targetRangePct) ||
    milkFormulaConfig.minFeedMl !== null ||
    milkFormulaConfig.maxFeedMl !== null;

  const hasUnsavedFormulaChanges =
    milkFormulaConfig.minMlPerKg !== activeMilkFormulaConfig.minMlPerKg ||
    milkFormulaConfig.maxMlPerKg !== activeMilkFormulaConfig.maxMlPerKg ||
    milkFormulaConfig.feedsPerDay !== activeMilkFormulaConfig.feedsPerDay ||
    milkFormulaConfig.targetRangePct !== activeMilkFormulaConfig.targetRangePct ||
    milkFormulaConfig.minFeedMl !== (activeMilkFormulaConfig.minFeedMl ?? null) ||
    milkFormulaConfig.maxFeedMl !== (activeMilkFormulaConfig.maxFeedMl ?? null);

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

  // Latch sessions from Nursing count as breastfeeds in every Routine calculation (never listed).
  const feedCalcRecords = useMemo(
    () =>
      withNursingLatchFeeds(
        filteredRoutine,
        activeBreastfeedingSessions.filter(
          (s) => loggerFilter.length === 0 || matchesCaregiverFilter(s.loggedBy ?? null, loggerFilter)
        )
      ),
    [filteredRoutine, activeBreastfeedingSessions, loggerFilter]
  );
  const allFeedCalcRecords = useMemo(
    () => withNursingLatchFeeds(profileRoutineRecords, activeBreastfeedingSessions),
    [profileRoutineRecords, activeBreastfeedingSessions]
  );

  const routineInsights = useMemo(
    () =>
      // All records, whatever the caregiver filter: the filter changes the lists, never the suggestion.
      interpretRoutineTable(
        allFeedCalcRecords,
        currentWeightKg,
        milkFormulaConfig,
        activeProfile?.type === 'baby' ? activeProfile.dateOfEvent : null
      ),
    [allFeedCalcRecords, currentWeightKg, milkFormulaConfig, activeProfile]
  );

  // The suggestion alone (formula explainer, the Milk intake card works the plan out itself).
  const suggestedNextFeed = useMemo(
    () =>
      computeNextFeedRecommendation(
        allFeedCalcRecords,
        routineInsights.recommendedFeedMl,
        routineInsights.feedsPerDay,
        new Date(nowTick),
        {
          dailyTargetMl: routineInsights.estimatedTargetMl,
          ageDays: routineInsights.focusAgeDays,
          perFeedMinMl: routineInsights.perFeedMinMl,
          perFeedMaxMl: routineInsights.perFeedMaxMl,
        }
      ),
    [
      allFeedCalcRecords,
      routineInsights.recommendedFeedMl,
      routineInsights.estimatedTargetMl,
      routineInsights.focusAgeDays,
      routineInsights.perFeedMinMl,
      routineInsights.perFeedMaxMl,
      routineInsights.feedsPerDay,
      nowTick,
    ]
  );

  // The next feed with today's plan applied: a planned feed changed by hand on the Milk intake
  // bar overrides the suggestion, so this card and the bar always match (owner, Dec 19 2026).
  const milkPlanEdits = useMilkPlanEdits(activeProfile?.id);
  const nextFeedPlan = useMemo(() => {
    const todayYmd = getCurrentDateStr();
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
      loggedTimes: [...bucket.feedEntries.map((e) => e.time), ...bucket.breastfeedEntries.map((e) => e.time)],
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

  // Tap the Next feed area on the header card: the same planned feed pop-up as the next feed's
  // slice on the Milk intake bar (change its time and amount, skip it, or go back to the suggestion).
  const nextFeedPick = useMemo((): PlannedFeedPick | null => {
    const first = nextFeedPlan?.slots[0];
    if (!first) return null;
    const d = new Date(first.atMs);
    const pad = (v: number) => String(v).padStart(2, '0');
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const forecast = date !== getCurrentDateStr();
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
    };
  }, [nextFeedPlan]);
  const [nextFeedPickOpen, setNextFeedPickOpen] = useState<PlannedFeedPick | null>(null);
  const closeNextFeedPick = useCallback(() => setNextFeedPickOpen(null), []);

  // The next feed's own amount (adjusts to what is left today and the last feed), else the usual amount.
  const nextFeedAmountMl = nextFeedRecommendation?.recommendedMl ?? routineInsights.recommendedFeedMl;
  // The suggested amount as a quick chip in the feed form (new feeds only).
  const suggestedChipMl = editingRoutineId === null && nextFeedAmountMl !== null && nextFeedAmountMl > 0 ? nextFeedAmountMl : null;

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

  // Detect potentially duplicated or conflicting routine entry strictly by Date & Time
  const dateTimeCollision = useMemo<{
    level: 'duplicate' | 'conflict';
    existing: RoutineRecord;
    summary: string;
  } | null>(() => {
    const cleanDate = routineDate.trim().slice(0, 10);
    if (!cleanDate) return null;
    const cleanTime = normalizeRoutineTimeHHMM(routineTime);

    const parsedEbm = parseMl(ebmMl);
    const parsedFormula = parseMl(formulaMl);
    const parsedDuration = feedDurationMin.trim() !== '' ? parseInt(feedDurationMin, 10) : null;
    const cleanMethod = normalizeFeedingMethod(feedingMethod);
    const cleanDiaper = diaper.trim().toLowerCase();
    const cleanStool = normalizeStoolValue(stool).toLowerCase();
    const loadCount = parseDiaperLoadCount(diaperLoad, 1);
    const loadChanged = loadCount !== 1;
    const effectiveLoad = cleanDiaper || cleanStool || loadChanged ? loadCount : null;
    const cleanRemark = routineRemark.trim().toLowerCase();

    const hasEnteredData =
      parsedEbm !== null ||
      parsedFormula !== null ||
      parsedDuration !== null ||
      cleanMethod !== '' ||
      cleanDiaper !== '' ||
      cleanStool !== '' ||
      loadChanged ||
      cleanRemark !== '';

    for (const rec of profileRoutineRecords) {
      if (editingRoutineId !== null && rec.id === editingRoutineId) continue;
      const recDate = getRoutineRecordDate(rec);
      if (recDate !== cleanDate) continue;

      const recTime = normalizeRoutineTimeHHMM(rec.time);
      if (cleanTime !== recTime) continue;

      const recMethod = normalizeFeedingMethod(rec.feeding_method);
      const recDiaper = (rec.diaper || '').trim().toLowerCase();
      const recStool = normalizeStoolValue(rec.stool).toLowerCase();
      const recRemark = (rec.remark || '').trim().toLowerCase();

      const summaryParts: string[] = [recDate];
      if (recTime) summaryParts.push(recTime);
      if (rec.emb_mL !== null) summaryParts.push(`EBM ${rec.emb_mL} mL`);
      if (rec.formula_mL !== null) summaryParts.push(`Formula ${rec.formula_mL} mL`);
      if (rec.feed_duration_min !== null) summaryParts.push(`${rec.feed_duration_min} min`);
      if (rec.feeding_method) summaryParts.push(formatFeedingMethodLabel(rec.feeding_method));
      if (rec.diaper) summaryParts.push(rec.diaper);
      if (rec['diaper load'] !== null) summaryParts.push(formatDiaperLoadText(rec['diaper load']));
      if (rec.stool) summaryParts.push(`Stool ${rec.stool}`);

      const allMatch =
        hasEnteredData &&
        parsedEbm === rec.emb_mL &&
        parsedFormula === rec.formula_mL &&
        parsedDuration === rec.feed_duration_min &&
        cleanMethod === recMethod &&
        cleanDiaper === recDiaper &&
        effectiveLoad === rec['diaper load'] &&
        cleanStool === recStool &&
        cleanRemark === recRemark;

      return {
        level: allMatch ? 'duplicate' : 'conflict',
        existing: rec,
        summary: summaryParts.join(' · '),
      };
    }

    return null;
  }, [
    routineDate,
    routineTime,
    ebmMl,
    formulaMl,
    feedDurationMin,
    feedingMethod,
    diaper,
    diaperLoad,
    stool,
    routineRemark,
    profileRoutineRecords,
    editingRoutineId,
  ]);

  /** `keepFeedTimer`: a feed being timed carries on (its minutes stay for the feed form). */
  const resetRoutineForm = (preserveLogger = false, keepFeedTimer = false) => {
    setEditingRoutineId(null);
    setStashItemId('');
    setStashOpen(false);
    if (!preserveLogger) setLoggedBy('');
    setRoutineDate(getCurrentDateStr());
    setRoutineTime(getCurrentTimeStr());
    setEbmMl('');
    setFormulaMl('');
    setMilkPartChoice(null);
    hiddenMilkRef.current = { ebm: '', formula: '' };
    if (!(keepFeedTimer && feedTimer.active)) {
      setFeedDurationMin('');
      feedTimer.reset();
    }
    setFeedingMethod('');
    setMethodTouched(false);
    setDiaper('');
    setDiaperLoad(DEFAULT_DIAPER_LOAD);
    setStool('');
    setRoutineRemark('');
    setRoutineError(null);
    setRetrieveNotice(null);
    setMealOn(false);
    setMealDraft(emptyMealDraft());
    feedCourses.reset();
  };

  const handleRetrieveLastRoutine = (source: RoutineRecord | null = latestRoutineRecord) => {
    const latestRoutineRecord = source;
    if (!latestRoutineRecord) return;
    setMealOn(false);
    setEditingRoutineId(null);
    setRoutineDate(getCurrentDateStr());
    setRoutineTime(getCurrentTimeStr());
    setLoggedBy(latestRoutineRecord.name ?? '');
    setEbmMl(
      latestRoutineRecord.emb_mL !== null ? String(latestRoutineRecord.emb_mL) : ''
    );
    setFormulaMl(
      latestRoutineRecord.formula_mL !== null
        ? String(latestRoutineRecord.formula_mL)
        : ''
    );
    setMilkPartChoice(milkPartFor(latestRoutineRecord.emb_mL, latestRoutineRecord.formula_mL));
    hiddenMilkRef.current = { ebm: '', formula: '' };
    // A feed being timed keeps its own minutes; otherwise take the last feed's.
    if (!feedTimer.active) {
      feedTimer.takeOver();
      setFeedDurationMin(
        latestRoutineRecord.feed_duration_min !== null
          ? String(latestRoutineRecord.feed_duration_min)
          : ''
      );
    }
    const lastMethod = normalizeFeedingMethod(latestRoutineRecord.feeding_method);
    setFeedingMethod(
      lastMethod ||
        detectDefaultFeedingMethod({
          ebmMl: latestRoutineRecord.emb_mL,
          formulaMl: latestRoutineRecord.formula_mL,
          feedDurationMin: latestRoutineRecord.feed_duration_min,
        })
    );
    setMethodTouched(Boolean(lastMethod));
    setDiaper(latestRoutineRecord.diaper ?? '');
    setDiaperLoad(normalizeDiaperLoad(latestRoutineRecord['diaper load'], DEFAULT_DIAPER_LOAD));
    setStool(normalizeStoolValue(latestRoutineRecord.stool));
    setRoutineRemark(latestRoutineRecord.remark ?? '');
    setRoutineError(null);
    const lastDate = getRoutineRecordDate(latestRoutineRecord);
    const whenLabel = [
      lastDate ? formatDayLabel(lastDate) : '',
      latestRoutineRecord.time ? latestRoutineRecord.time.slice(0, 5) : '',
    ]
      .filter(Boolean)
      .join(' ');
    setRetrieveNotice(`Filled in from the last entry (${whenLabel}). Check the time, then save.`);
  };

  const applyEditRoutine = (row: RoutineRecord) => {
    setEditingRoutineId(row.id);
    setLoggedBy(row.name ?? '');
    setRoutineDate(row.date ? row.date.slice(0, 10) : getCurrentDateStr());
    setRoutineTime(row.time ? row.time.slice(0, 5) : getCurrentTimeStr());
    setEbmMl(row.emb_mL !== null ? String(row.emb_mL) : '');
    setFormulaMl(row.formula_mL !== null ? String(row.formula_mL) : '');
    setMilkPartChoice(milkPartFor(row.emb_mL, row.formula_mL));
    hiddenMilkRef.current = { ebm: '', formula: '' };
    // Editing another record: a feed being timed carries on in the background.
    if (!feedTimer.active) feedTimer.takeOver();
    setFeedDurationMin(
      row.feed_duration_min !== null ? String(row.feed_duration_min) : ''
    );
    const existingMethod = normalizeFeedingMethod(row.feeding_method);
    setFeedingMethod(
      existingMethod ||
        detectDefaultFeedingMethod({
          ebmMl: row.emb_mL,
          formulaMl: row.formula_mL,
          feedDurationMin: row.feed_duration_min,
        })
    );
    setMethodTouched(Boolean(existingMethod));
    setDiaper(row.diaper ?? '');
    setDiaperLoad(normalizeDiaperLoad(row['diaper load'], DEFAULT_DIAPER_LOAD));
    setStool(normalizeStoolValue(row.stool));
    setRoutineRemark(row.remark ?? '');
    setRoutineError(null);
    setRetrieveNotice(null);
    setLogSheetMode('both');
  };

  const requestEditRoutine = (row: RoutineRecord) => {
    if (isEditUnlocked) {
      applyEditRoutine(row);
      return;
    }
    setPendingAuthRecord(row);
  };

  // Bags ready to feed: thawing first, then fridge and room, oldest first. Frozen bags are left out.
  const feedableStash = useMemo(
    () =>
      activeMilkStashItems
        .filter(
          (it) =>
            (it.status === 'available' || it.status === 'thawing') &&
            it.remainingVolumeMl > 0 &&
            (it.status === 'thawing' || it.location === 'fridge' || it.location === 'room')
        )
        .sort((a, b) => {
          if ((a.status === 'thawing') !== (b.status === 'thawing')) return a.status === 'thawing' ? -1 : 1;
          return `${a.expressedDate}T${a.expressedTime}`.localeCompare(`${b.expressedDate}T${b.expressedTime}`);
        })
        .slice(0, APP_CONFIG.feeding.stashChoicesInFeedForm),
    [activeMilkStashItems]
  );
  const stashPlaceLabel = (it: (typeof activeMilkStashItems)[number]) =>
    it.status === 'thawing' ? 'Thawed' : it.location === 'room' ? 'Room' : 'Fridge';
  // Folded stash line in the feed form: bags on hand per place, frozen ones included.
  const [stashOpen, setStashOpen] = useState(false);
  const stashCountsLine = useMemo(() => {
    const order = ['Thawed', 'Fridge', 'Room', 'Freezer', 'Deep freezer'] as const;
    const counts = new Map<string, number>();
    for (const it of activeMilkStashItems) {
      if ((it.status !== 'available' && it.status !== 'thawing') || it.remainingVolumeMl <= 0) continue;
      const place =
        it.status === 'thawing'
          ? 'Thawed'
          : it.location === 'room'
            ? 'Room'
            : it.location === 'fridge'
              ? 'Fridge'
              : it.location === 'deep-freezer'
                ? 'Deep freezer'
                : 'Freezer';
      counts.set(place, (counts.get(place) ?? 0) + 1);
    }
    return order
      .filter((p) => counts.has(p))
      .map((p) => `${p} ${counts.get(p)} ${counts.get(p) === 1 ? 'bag' : 'bags'}`)
      .join(' · ');
  }, [activeMilkStashItems]);

  const handleSaveRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoutineError(null);

    const parsedEbm = parseMl(ebmMl);
    const parsedFormula = parseMl(formulaMl);
    // Milk part on a new feed: only then does a timed feed's duration belong to this save.
    const savedMilk = editingRoutineId === null && sheetMilkOn;
    const parsedDuration =
      (sheetMilkOn || editingRoutineId !== null) && feedDurationMin.trim() !== '' ? parseInt(feedDurationMin, 10) : null;
    const cleanMethod = methodTouched
      ? normalizeFeedingMethod(feedingMethod) || null
      : detectDefaultFeedingMethod({
          ebmMl: parsedEbm,
          formulaMl: parsedFormula,
          feedDurationMin: parsedDuration,
        }) || null;
    const cleanStool = normalizeStoolValue(stool) || null;
    const loadCount = parseDiaperLoadCount(diaperLoad, 1);
    const loadChanged = loadCount !== 1;
    const hasDiaperContext = Boolean(diaper.trim() || cleanStool || loadChanged);

    if (feedCourses.hasUnnamedExtra) {
      setRoutineError('Enter the name of the medicine given with this feed, or remove it.');
      return;
    }
    const savingMeal = mealOn && editingRoutineId === null;
    const mealOnly = savingMeal && logSheetMode === 'meal';
    if (savingMeal && !mealDraft.food.trim()) {
      setRoutineError('Enter what was eaten, or switch Meal off.');
      return;
    }
    if (savingMeal && (!routineDate || !routineTime)) {
      setRoutineError('Enter the date and time of the meal.');
      return;
    }
    const saveMeal = async (): Promise<{ error: string | null; id: number | null }> => {
      const res = await meals.add({
        date: routineDate,
        time: routineTime,
        ...mealDraftToPayload(mealDraft, meals.activeRecords, null),
        name: loggedBy.trim() || null,
        remark: routineRemark.trim() || null,
      });
      return res.record
        ? { error: null, id: res.record.id > 0 ? res.record.id : null }
        : { error: res.error ?? 'Could not save this meal.', id: null };
    };
    if (mealOnly) {
      setIsSavingRoutine(true);
      try {
        const saved = await saveMeal();
        if (saved.error) setRoutineError(saved.error);
        else {
          const medProblem = await feedCourses.saveChecked({
            caregiver: loggedBy,
            durationMin: null,
            feed: saved.id !== null ? { table: 'meals', id: saved.id } : null,
          });
          if (medProblem) {
            setRoutineError(`The meal was saved. ${medProblem}`);
            return;
          }
          resetRoutineForm(true, true);
          setLogSheetMode(null);
        }
      } finally {
        setIsSavingRoutine(false);
      }
      return;
    }

    if (
      parsedEbm === null &&
      parsedFormula === null &&
      parsedDuration === null &&
      !cleanMethod &&
      !diaper.trim() &&
      !cleanStool &&
      !loadChanged &&
      !routineRemark.trim()
    ) {
      setRoutineError(
        'Enter at least one routine value (EBM, Formula, duration, method, diaper, stool, or remark).'
      );
      return;
    }

    setIsSavingRoutine(true);
    try {
      const payload = {
        profile_id: activeProfile?.id ?? null,
        date: routineDate || null,
        time: routineTime || null,
        emb_mL: parsedEbm,
        formula_mL: parsedFormula,
        diaper: diaper.trim() || null,
        'diaper load': hasDiaperContext ? loadCount : null,
        stool: cleanStool,
        name: loggedBy.trim() || null,
        remark:
          routineRemark.trim() ||
          (editingRoutineId === null && stashItemId && (parsedEbm ?? 0) > 0
            ? (() => {
                const bag = activeMilkStashItems.find((it) => it.id === stashItemId);
                return bag ? `From ${stashPlaceLabel(bag).toLowerCase()} stash (${bag.containerLabel || bag.expressedDate})` : null;
              })()
            : null),
        feed_duration_min: parsedDuration,
        feeding_method: cleanMethod,
      };

      const res =
        editingRoutineId !== null
          ? await editRoutineRecord(editingRoutineId, payload)
          : await addRoutineRecord(payload);

      if (res.error) {
        setRoutineError(res.error);
      } else {
        // A new feed timed with the stopwatch: its draft record is complete now.
        if (savedMilk) {
          feedTimer.reset({
            status: 'completed',
            recordTable: 'routine',
            recordId: res.record && res.record.id > 0 ? res.record.id : null,
          });
        }
        // Take the bottle out of the chosen stash bag (new feeds only).
        const bag =
          editingRoutineId === null && stashItemId && (parsedEbm ?? 0) > 0
            ? activeMilkStashItems.find((it) => it.id === stashItemId)
            : undefined;
        if (bag) {
          const left = Math.max(0, roundMl(bag.remainingVolumeMl - (parsedEbm ?? 0)));
          await updateMilkStashItem(bag.id, {
            remainingVolumeMl: left,
            status: left <= 0 ? 'used' : bag.status,
            usedAt: left <= 0 ? `${routineDate || getCurrentDateStr()}T${routineTime || getCurrentTimeStr()}` : bag.usedAt,
          });
        }
        if (savingMeal) {
          const problem = (await saveMeal()).error;
          if (problem) {
            // The milk or diaper part is saved: keep only the meal open so a retry cannot double it.
            // A feed still being timed (this save had no milk) carries on.
            clearMilkFields(!savedMilk);
            clearDiaperFields();
            setLogSheetMode('meal');
            setRoutineError(`Saved, except the meal. ${problem}`);
            return;
          }
        }
        // Medicine with the feed, linked to the saved feed row (new feeds and edited ones).
        const feedId = editingRoutineId ?? (res.record && res.record.id > 0 ? res.record.id : null);
        const medProblem = await feedCourses.saveChecked({
          caregiver: loggedBy,
          durationMin: parsedDuration,
          feed: feedId !== null ? { table: 'routine', id: feedId } : null,
        });
        if (medProblem) {
          if (editingRoutineId === null) {
            // The feed is saved: clear it so a retry cannot double it, and keep the message open.
            // A feed still being timed (this save had no milk) carries on.
            clearMilkFields(!savedMilk);
            clearDiaperFields();
            setMealOn(false);
          }
          setRoutineError(`The feed was saved. ${medProblem}`);
          return;
        }
        resetRoutineForm(editingRoutineId === null, !savedMilk);
        setLogSheetMode(null);
      }
    } finally {
      setIsSavingRoutine(false);
    }
  };

  /** `keepFeedTimer`: a feed being timed carries on (only a saved feed or Reset ends it). */
  const clearMilkFields = (keepFeedTimer = false) => {
    setEbmMl('');
    setFormulaMl('');
    setMilkPartChoice(null);
    hiddenMilkRef.current = { ebm: '', formula: '' };
    if (!(keepFeedTimer && feedTimer.active)) {
      setFeedDurationMin('');
      feedTimer.reset();
    }
    setFeedingMethod('');
    setMethodTouched(false);
    setStashItemId('');
  };
  const clearDiaperFields = () => {
    setDiaper('');
    setDiaperLoad(DEFAULT_DIAPER_LOAD);
    setStool('');
  };

  const openLogSheet = (mode: LogSheetMode, withMeal = mode === 'meal') => {
    if (editingRoutineId !== null) resetRoutineForm(true, true);
    else {
      setRoutineDate(getCurrentDateStr());
      setRoutineTime(getCurrentTimeStr());
    }
    // A feed being timed started when its timer did: the form shows that time.
    const timedFeed = mode === 'feed' || mode === 'both' ? readFeedTimer(activeProfile?.id) : null;
    if (timedFeed) {
      const at = new Date(timedFeed.firstStartMs);
      const p2 = (n: number) => String(n).padStart(2, '0');
      setRoutineDate(`${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`);
      setRoutineTime(`${p2(at.getHours())}:${p2(at.getMinutes())}`);
    }
    if (mode === 'feed' || mode === 'meal') clearDiaperFields();
    if (mode === 'diaper' || mode === 'meal') clearMilkFields(true);
    setMealOn(withMeal);
    setMealDraft(emptyMealDraft());
    feedCourses.reset();
    setRetrieveNotice(null);
    setRoutineError(null);
    // Start with the caregiver of the last entry (round 3 review, P2).
    if (!loggedBy.trim() && latestRoutineRecord?.name) setLoggedBy(latestRoutineRecord.name);
    setLogSheetMode(mode);
  };

  // The kind toggle at the top of the form: Feed (milk, meal or both) and Diaper combine;
  // sleep and medicine have their own forms.
  const sheetMilkOn = logSheetMode === 'feed' || logSheetMode === 'both';
  const sheetDiaperOn = logSheetMode === 'diaper' || logSheetMode === 'both';
  const sheetFeedOn = sheetMilkOn || mealOn;
  // Medicine with the feed: course doses due with it (never pre-ticked) and any added medicine.
  // When editing a feed, the doses already saved with it can be changed or deleted, and their courses are left out.
  const feedDoseLinks = useFeedDoseLinks();
  const editingFeedDoses = useMemo(
    () => (editingRoutineId !== null ? feedDoseLinks.byFeed.get(`routine:${editingRoutineId}`) ?? [] : []),
    [editingRoutineId, feedDoseLinks]
  );
  const feedCourses = useFeedCourseDoses(routineDate, routineTime, logSheetMode !== null && sheetFeedOn, {
    alreadyLinked: editingFeedDoses,
  });
  const sheetKinds: DataKind[] = [
    ...(sheetMilkOn ? (['milk'] as DataKind[]) : []),
    ...(mealOn ? (['meal'] as DataKind[]) : []),
    ...(sheetDiaperOn ? (['diaper'] as DataKind[]) : []),
  ];
  const sheetFeedPart: FeedPart = sheetMilkOn && mealOn ? 'both' : mealOn ? 'meal' : 'milk';
  const applySheetParts = (milk: boolean, meal: boolean, diaper: boolean) => {
    if (!milk && !diaper && !meal) return; // one kind always stays on
    if (!milk && sheetMilkOn) clearMilkFields(true);
    if (!diaper && sheetDiaperOn) clearDiaperFields();
    setMealOn(meal);
    setRoutineError(null);
    setLogSheetMode(milk && diaper ? 'both' : milk ? 'feed' : diaper ? 'diaper' : 'meal');
  };
  const toggleSheetKind = (kind: DataKind) => {
    // Sleep and medicine have their own forms: hand over to them.
    if (kind === 'sleep' || kind === 'medicine') {
      setLogSheetMode(null);
      requestQuickLog(ROUTINE_LOG_OPENS[kind]);
      return;
    }
    if (kind === 'feed') {
      if (sheetFeedOn) applySheetParts(false, false, sheetDiaperOn);
      else applySheetParts(feeding.defaultPart === 'milk', feeding.defaultPart === 'meal', sheetDiaperOn);
      return;
    }
    applySheetParts(sheetMilkOn, mealOn, !sheetDiaperOn);
  };
  const chooseFeedPart = (part: FeedPart) =>
    applySheetParts(part !== 'meal', part !== 'milk', sheetDiaperOn);
  /** Feed opens with the stage's part: milk, or meal once the baby has meals only. */
  const openFeedSheet = (part: Exclude<FeedPart, 'both'> = feeding.defaultPart) => {
    // A feed timer is running or paused: Feed reopens that feed's form instead of a blank one.
    if (part !== 'meal' && feedTimer.active && editingRoutineId === null) openRunningFeedSheet();
    else openLogSheet(part === 'meal' ? 'meal' : 'feed');
  };

  // The last kind of feed form the running feed timer was in (Milk, or Milk + Diaper).
  const timedSheetModeRef = useRef<'feed' | 'both'>('feed');
  useEffect(() => {
    if (editingRoutineId === null && (logSheetMode === 'feed' || logSheetMode === 'both')) {
      timedSheetModeRef.current = logSheetMode;
    }
  }, [logSheetMode, editingRoutineId]);
  /** A feed is being timed: reopen its form as it was left (fields kept), at the time the timer started. */
  const openRunningFeedSheet = () => {
    if (editingRoutineId !== null) {
      openLogSheet('feed');
      return;
    }
    const timedFeed = readFeedTimer(activeProfile?.id);
    if (timedFeed) {
      const at = new Date(timedFeed.firstStartMs);
      const p2 = (n: number) => String(n).padStart(2, '0');
      setRoutineDate(`${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`);
      setRoutineTime(`${p2(at.getHours())}:${p2(at.getMinutes())}`);
    }
    setRoutineError(null);
    setLogSheetMode(timedSheetModeRef.current);
  };

  // Quick log from any tab: Feed, Diaper or Meal opens this tab's log sheet.
  useQuickLogIntent(['feed', 'diaper', 'meal'], (kind) => {
    // Long press on a Feed or Diaper tile: the form opens filled in from the last entry (P3).
    if (takeRepeatRequest() && (kind === 'feed' || kind === 'diaper')) {
      // Records may still be loading when the tab opens: fill in once they arrive.
      setRepeatKind(kind);
      return;
    }
    if (kind === 'diaper') openLogSheet('diaper');
    else openFeedSheet(kind === 'meal' && mealsOffered ? 'meal' : undefined);
  });

  const [repeatKind, setRepeatKind] = useState<'feed' | 'diaper' | null>(null);
  useEffect(() => {
    if (!repeatKind) return;
    const last =
      repeatKind === 'feed'
        ? profileRoutineRecords.find(
            (r) => r.emb_mL !== null || r.formula_mL !== null || r.feed_duration_min !== null
          )
        : profileRoutineRecords.find((r) => Boolean(r.diaper));
    if (!last) {
      if (profileRoutineRecords.length === 0) return; // wait for records to load
      setRepeatKind(null);
      openLogSheet(repeatKind);
      return;
    }
    setRepeatKind(null);
    openLogSheet(repeatKind);
    handleRetrieveLastRoutine(last);
    if (repeatKind === 'feed') clearDiaperFields();
    else clearMilkFields(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeatKind, profileRoutineRecords]);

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
                          `Last feed: ${formatRecentDate(nextFeedRecommendation.lastFeedDate)} ${nextFeedRecommendation.lastFeedTime}${
                            nextFeedRecommendation.lastFeedMl > 0
                              ? ` (${nextFeedRecommendation.lastFeedMl} mL)`
                              : nextFeedRecommendation.lastFeedDurationMin > 0
                                ? ` (${nextFeedRecommendation.lastFeedDurationMin} min)`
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
                        ? `Per-feed target: ${routineInsights.targetFeedMl} mL (${routineInsights.feedsPerDay} a day). Log a feed to estimate the next feed time.`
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
        title="Routine"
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
      {((!mealsOnlyStage && (nextFeedRecommendation || routineInsights.recommendedFeedMl !== null)) ||
        lastDiaperSummary ||
        lastMealRecord) && (
        <div
          className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
          title={statusTitle}
        >
          {!mealsOnlyStage && (feedingNow || nextFeedRecommendation || routineInsights.recommendedFeedMl !== null) && (
            <div className="flex items-center gap-3">
              <NextFeedArea
                {...(canOpenNextFeed
                  ? {
                      type: 'button' as const,
                      onClick: () => setNextFeedPickOpen(nextFeedPick),
                      'aria-label': `Next feed at ${nextFeedPick?.time ?? ''}, tap to change it`,
                      className:
                        'min-w-0 flex-1 text-left cursor-pointer rounded-2xl -m-1.5 p-1.5 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors',
                    }
                  : { className: 'min-w-0 flex-1' })}
              >
                <div
                  className={`flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wide ${
                    nextFeedRecommendation?.isDue && !nextFeedStale && !feedingNow
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-sky-700 dark:text-sky-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  {feedingNow ? 'Feed in progress' : 'Next feed'}
                  {canOpenNextFeed && <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />}
                </div>
                {feedingNow ? (
                  <button
                    type="button"
                    onClick={openRunningFeedSheet}
                    aria-label={`Feed in progress, ${Math.floor(feedTimer.elapsedMs / 60_000)} minutes${feedTimer.running ? '' : ', paused'}. Tap to open the feed`}
                    className="flex flex-wrap items-baseline gap-x-2 text-left cursor-pointer rounded-xl -mx-1 px-1 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors"
                  >
                    <span
                      className={`text-3xl font-black font-mono tabular-nums ${
                        feedTimer.running ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {clock(feedTimer.elapsedMs)}
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        feedTimer.running ? 'text-sky-900 dark:text-sky-200' : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {feedTimer.running ? 'Feeding now' : 'Paused'}
                    </span>
                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Tap to open</span>
                  </button>
                ) : nextFeedRecommendation && nextFeedStale ? (
                  <div className="text-sm font-bold text-stone-800 dark:text-stone-100 mt-0.5">
                    {nothingSinceLabel('feed', nextFeedRecommendation.lastFeedDate, nextFeedRecommendation.lastFeedTime)}.
                    <span className="block text-xs font-normal text-stone-500 dark:text-stone-400">
                      Log a feed to see when the next one is due.
                    </span>
                  </div>
                ) : nextFeedRecommendation ? (
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span
                      className={`text-3xl font-black font-mono tabular-nums ${
                        nextFeedRecommendation.isDue
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-sky-900 dark:text-sky-200'
                      }`}
                    >
                      {nextFeedRecommendation.isTomorrow ? (
                        <>
                          <span className="text-base font-bold mr-1.5">Tomorrow</span>
                          {nextFeedRecommendation.recommendedTime}
                        </>
                      ) : nextFeedRecommendation.isToday
                          ? nextFeedRecommendation.recommendedTime
                          : `${formatDateWords(nextFeedRecommendation.recommendedDate)} ${nextFeedRecommendation.recommendedTime}`}
                    </span>
                    {nextFeedRecommendation.gapFromLastLabel && (
                      <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                        ({nextFeedRecommendation.gapFromLastLabel})
                      </span>
                    )}
                    {'planned' in nextFeedRecommendation && Boolean(nextFeedRecommendation.planned) && (
                      <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">your plan</span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Log a feed to estimate the next one.
                  </div>
                )}
                {feedingNow ? (
                  <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                    {feedTimer.firstStartMs !== null && (
                      <span>
                        Started{' '}
                        {new Date(feedTimer.firstStartMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </span>
                    )}
                    {(() => {
                      const entered = (parseMl(ebmMl) ?? 0) + (parseMl(formulaMl) ?? 0);
                      const target = routineInsights.recommendedFeedMl;
                      if (entered <= 0 && target === null) return null;
                      return (
                        <span>
                          {feedTimer.firstStartMs !== null && ' · '}
                          {entered > 0 ? (
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatMl(entered)} mL</strong>
                          ) : (
                            'no amount yet'
                          )}
                          {target !== null && <span> of about {target} mL</span>}
                        </span>
                      );
                    })()}
                  </div>
                ) : (
                <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                  {nextFeedCountdown && <span>{nextFeedCountdown}</span>}
                  {nextFeedCountdown && nextFeedAmountMl !== null && <span> · </span>}
                  {nextFeedAmountMl !== null && (
                    <span>
                      about{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {nextFeedAmountMl} mL
                      </strong>
                    </span>
                  )}
                </div>
                )}
              </NextFeedArea>
              {feedingNow && (
                <button
                  type="button"
                  onClick={feedTimer.running ? feedTimer.pause : feedTimer.start}
                  aria-label={feedTimer.running ? 'Pause the feed timer' : 'Resume the feed timer'}
                  className={`h-12 px-3.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer text-white ${
                    feedTimer.running ? 'bg-amber-500' : 'bg-emerald-600'
                  }`}
                >
                  {feedTimer.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{feedTimer.running ? 'Pause' : 'Resume'}</span>
                </button>
              )}
              {nextFeedRecommendation && !nextFeedStale && !feedingNow && (
                <button
                  type="button"
                  onClick={handleAddNextFeedAlarm}
                  aria-label={
                    activeFeedAlarmTime
                      ? `Feed alarm set for ${activeFeedAlarmTime}, tap to edit or cancel`
                      : `Add alarm for next feed at ${nextFeedRecommendation.recommendedTime}`
                  }
                  className={`h-12 px-3.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    activeFeedAlarmTime
                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                      : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                  }`}
                >
                  {activeFeedAlarmTime ? <Check className="w-4 h-4" /> : <AlarmClock className="w-4 h-4" />}
                  <span>{activeFeedAlarmTime ? `Alarm ${activeFeedAlarmTime}` : 'Alarm'}</span>
                </button>
              )}
            </div>
          )}

          {(nextFeedRecommendation || lastDiaperSummary || mealsOnlyStage) && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
                <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  {mealsOnlyStage ? 'Last meal' : 'Last feed'}
                </div>
                {mealsOnlyStage ? (
                  lastMealRecord ? (
                    <>
                      <div className="text-lg font-bold font-mono tabular-nums text-orange-700 dark:text-orange-400">
                        {lastMealRecord.date === getCurrentDateStr()
                          ? (lastMealRecord.time ?? '').slice(0, 5)
                          : `${lastMealRecord.date ? formatRecentDate(lastMealRecord.date) : ''} ${(lastMealRecord.time ?? '').slice(0, 5)}`.trim()}
                      </div>
                      <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">
                        {[lastMealRecord.food, lastMealRecord.amount?.toLowerCase()].filter(Boolean).join(' · ')}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
                  )
                ) : nextFeedRecommendation ? (
                  <>
                    <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {nextFeedRecommendation.lastFeedIsToday
                        ? nextFeedRecommendation.lastFeedTime
                        : `${formatRecentDate(nextFeedRecommendation.lastFeedDate)} ${nextFeedRecommendation.lastFeedTime}`}
                    </div>
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums">
                      {nextFeedRecommendation.lastFeedMl > 0
                        ? `${nextFeedRecommendation.lastFeedMl} mL`
                        : nextFeedRecommendation.lastFeedDurationMin > 0
                          ? `${nextFeedRecommendation.lastFeedDurationMin} min`
                          : ''}
                      {nextFeedRecommendation.elapsedSinceLastLabel &&
                        `${nextFeedRecommendation.lastFeedMl > 0 || nextFeedRecommendation.lastFeedDurationMin > 0 ? ' · ' : ''}${nextFeedRecommendation.elapsedSinceLastLabel}`}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
                )}
              </div>
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
                <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Last diaper
                </div>
                {lastDiaperSummary ? (
                  <>
                    <div className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-white">
                      {lastDiaperSummary.lastDiaperIsToday
                        ? lastDiaperSummary.lastDiaperTime
                        : `${formatRecentDate(lastDiaperSummary.lastDiaperDate)} ${lastDiaperSummary.lastDiaperTime}`}
                    </div>
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 tabular-nums flex flex-wrap items-center gap-x-1">
                      {lastDiaperSummary.diaperLabel && (
                        <span className={`font-semibold ${getDiaperBadgeClass(lastDiaperSummary.rawDiaper)}`}>
                          {lastDiaperSummary.diaperLabel}
                        </span>
                      )}
                      {lastDiaperSummary.diaperLoadLabel && (
                        <span className={`font-mono font-semibold ${getDiaperLoadBadgeClass(lastDiaperSummary.diaperLoadCount)}`}>
                          {lastDiaperSummary.diaperLoadLabel}
                        </span>
                      )}
                      {lastDiaperSummary.stool && (
                        <span className={`font-semibold ${getStoolBadgeClass(lastDiaperSummary.stool)}`}>
                          {formatStoolWord(lastDiaperSummary.stool)}
                        </span>
                      )}
                      {lastDiaperSummary.elapsedSinceLastLabel && (
                        <span>· {lastDiaperSummary.elapsedSinceLastLabel}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">None yet</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Now: next medicine dose, when one was given recently */}
      {activeProfile?.type !== 'fetal' && <GrowthNowStrip kinds={['medicine']} />}

      {/* Quick log: Milk / Meal / Diaper open the log sheet; Sleep starts the timer; Medicine opens the dose form */}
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
                      ? openFeedSheet()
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
          records={feedCalcRecords}
          routineInsights={routineInsights}
          profile={activeProfile}
          growthRecords={profileGrowthRecords}
          babyMeasurements={activeBabyMeasurements}
          feedsPerDay={routineInsights.feedsPerDay}
          nextFeedRecommendation={suggestedNextFeed}
          feedParts={{ milk: feeding.milk, meal: feeding.meal }}
          milkSuggestionSlot={
            activeProfile?.type !== 'fetal' ? (
              <div className="flex items-start justify-between gap-2 mt-2">
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 min-w-0 flex-1">
                  <span className="block">
                    Weight basis
                    {currentWeightKg !== null &&
                      (currentWeightInfo.date ? (
                        <span className="text-stone-500 dark:text-stone-400"> ({formatRecentDate(currentWeightInfo.date)})</span>
                      ) : currentWeightInfo.sourceLabel ? (
                        <span className="text-stone-500 dark:text-stone-400"> ({currentWeightInfo.sourceLabel})</span>
                      ) : null)}
                  </span>
                  {currentWeightKg !== null ? (
                    <>
                      <span className="block mt-0.5">
                        Measured:{' '}
                        <strong className="font-mono text-stone-800 dark:text-stone-200">
                          {UnitConverter.formatKgValue(currentWeightInfo.rawWeightKg ?? currentWeightKg)} kg
                        </strong>
                      </span>
                      {currentWeightInfo.smoothingLabel && (
                        <span className="block text-[0.625rem] font-mono font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                          {currentWeightInfo.smoothingLabel}: {currentWeightKg.toFixed(2)} kg
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="block mt-0.5">No current weight logged yet</span>
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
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
              </div>
            ) : undefined
          }
        />
      )}

      {/* Activity: Sleep, Bath and Activity sub tabs, each with a timer and a log; folded by default */}
      <ActivityCard />

      {/* Meals: solids log, foods tried, allergens and reactions */}
      {feeding.meal && <MealsCard />}

      {/* Medicine: doses, when the next dose is allowed, reminder */}
      {activeProfile?.type !== 'fetal' && <MedicineCard />}

      {/* Log sheet (new entry or edit) */}
      {logSheetMode !== null && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setLogSheetMode(null)}
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitle}
          // The page never auto-refreshes while this form is open (it would lose what was entered).
          data-bae-open-form=""
        >
          <form
            onSubmit={handleSaveRoutine}
            onClick={(e) => e.stopPropagation()}
            onInput={resetRoutineAutoFold}
            onFocusCapture={resetRoutineAutoFold}
            onPointerDownCapture={resetRoutineAutoFold}
            className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">{sheetTitle}</h3>
              <button
                type="button"
                onClick={() => {
                  setLogSheetMode(null);
                  if (editingRoutineId !== null) resetRoutineForm(true, true);
                }}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editingRoutineId === null && (
              <RoutineLogToggle selected={sheetToggleKinds} onToggle={toggleSheetKind} />
            )}
            {editingRoutineId === null && sheetFeedOn && feeding.milk && feeding.meal && (
              <FeedPartSwitch label="Feed type" value={sheetFeedPart} onChange={chooseFeedPart} />
            )}
            {/* The feeding stage is set in Settings, Profile (round 3 review, U21). */}

            {retrieveNotice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200">
                {retrieveNotice}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Date
                <input
                  type="date"
                  value={routineDate}
                  onChange={(e) => setRoutineDate(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Time
                <input
                  type="time"
                  value={routineTime}
                  onChange={(e) => setRoutineTime(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
            </div>
            <TimeShortcuts
              onPick={(d, t) => {
                setRoutineDate(d);
                setRoutineTime(t);
              }}
            />

            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Caregiver</div>
              <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
            </div>

            {(logSheetMode === 'feed' || logSheetMode === 'both') && (
              <div className="space-y-2.5">
                <div role="radiogroup" aria-label="Milk" className={SUB_TAB_TRACK}>
                  {MILK_PARTS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      role="radio"
                      aria-checked={milkPart === p.value}
                      onClick={() => chooseMilkPart(p.value)}
                      className={subTabButton(milkPart === p.value)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {(
                  [
                    { key: 'ebm', label: 'EBM', value: ebmMl, set: setEbmMl, text: 'text-emerald-700 dark:text-emerald-400', accent: 'accent-emerald-600' },
                    { key: 'formula', label: 'Formula', value: formulaMl, set: setFormulaMl, text: 'text-amber-700 dark:text-amber-400', accent: 'accent-amber-600' },
                  ] as const
                ).filter((f) => showsMilk(milkPart, f.key)).map((f) => (
                  <SliderNumberField
                    key={f.key}
                    label={f.label}
                    unit="mL"
                    value={f.value}
                    onChange={f.set}
                    range={{ ...feedAmountRange(routineInsights.recommendedFeedMl), centre: lastFeedMl[f.key] }}
                    labelClassName={f.text}
                    accentClassName={f.accent}
                    emptyIsZero
                    suggestions={
                      suggestedChipMl !== null && !quickFeedMl[f.key].includes(suggestedChipMl)
                        ? [suggestedChipMl, ...quickFeedMl[f.key]]
                        : quickFeedMl[f.key]
                    }
                    highlight={suggestedChipMl}
                  />
                ))}
                {editingRoutineId === null && stashCountsLine !== '' && showsMilk(milkPart, 'ebm') && (
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-700 px-3">
                    <button
                      type="button"
                      onClick={() => setStashOpen((v) => !v)}
                      aria-expanded={stashOpen}
                      className="w-full min-h-11 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                          EBM from the stash
                        </span>
                        {!stashOpen && (
                          <span className="block text-xs text-stone-500 dark:text-stone-400 tabular-nums truncate">
                            {(() => {
                              const bag = feedableStash.find((it) => it.id === stashItemId);
                              return bag ? `Using ${stashPlaceLabel(bag).toLowerCase()} ${bag.remainingVolumeMl} mL · ` : '';
                            })()}
                            {stashCountsLine}
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${stashOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {stashOpen && (
                      <div className="pb-3">
                        <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mb-1.5">{stashCountsLine}</div>
                        {feedableStash.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setStashItemId('')}
                          aria-pressed={stashItemId === ''}
                          className={`min-h-[2.25rem] px-3 rounded-full border text-xs font-semibold cursor-pointer ${
                            stashItemId === ''
                              ? 'bg-stone-900 text-white border-stone-900 dark:bg-white dark:text-stone-900 dark:border-white'
                              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          Not from stash
                        </button>
                        {feedableStash.map((it) => {
                          const on = stashItemId === it.id;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => {
                                setStashItemId(it.id);
                                if (!ebmMl.trim() || ebmMl.trim() === '0') setEbmMl(String(it.remainingVolumeMl));
                              }}
                              aria-pressed={on}
                              className={`min-h-[2.25rem] px-3 rounded-full border text-xs font-semibold cursor-pointer tabular-nums ${
                                on
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {stashPlaceLabel(it)} {it.remainingVolumeMl} mL ·{' '}
                              <span className="font-mono">{formatDateWords(it.expressedDate)} {it.expressedTime}</span>
                            </button>
                          );
                        })}
                          </div>
                        ) : (
                          <div className="text-xs text-stone-500 dark:text-stone-400">
                            No thawed, fridge or room bags ready to feed.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  Total{' '}
                  <strong className="font-mono text-stone-900 dark:text-white">
                    {formatMl((parseMl(ebmMl) ?? 0) + (parseMl(formulaMl) ?? 0))} mL
                  </strong>
                  {routineInsights.recommendedFeedMl !== null && (
                    <span>
                      {' '}
                      · recommended{' '}
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {routineInsights.recommendedFeedMl} mL
                      </span>
                    </span>
                  )}
                </div>
                <SliderNumberField
                  label="Duration"
                  unit="min"
                  value={feedDurationMin}
                  onChange={(v) => {
                    setFeedDurationMin(v);
                    // Minutes set by hand on the timed feed: the timer moves there and the feed stays
                    // in progress (it used to end the timer, and the page could then auto-refresh and
                    // lose the amounts). Editing another record never touches the timer.
                    if (editingRoutineId === null) feedTimer.setMinutes(v);
                  }}
                  range={feedDurationRange()}
                  emptyIsZero
                >
                  <FeedTimerControls timer={feedTimer} onReset={() => setFeedDurationMin('')} />
                </SliderNumberField>
                <div>
                  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Method
                    <div className="mt-1">
                      <FeedingMethodChips
                        value={feedingMethod}
                        onChange={(val) => {
                          setFeedingMethod(val);
                          setMethodTouched(true);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mealOn && editingRoutineId === null && (
              <div className="pt-1 space-y-2">
                {logSheetMode !== 'meal' && (
                  <div className={`text-xs font-bold uppercase tracking-wider ${DATA_KINDS.meal.text}`}>Meal</div>
                )}
                <MealFields
                  draft={mealDraft}
                  onChange={setMealDraft}
                  records={meals.activeRecords}
                  tried={mealSummary.tried}
                />
              </div>
            )}

            {(logSheetMode === 'diaper' || logSheetMode === 'both') && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {DIAPER_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDiaper(diaper === preset ? '' : preset)}
                      aria-pressed={diaper === preset}
                      className={`h-11 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                        diaper === preset
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Load
                    <div className="mt-1">
                      <DiaperLoadControl value={diaperLoad} onChange={setDiaperLoad} />
                    </div>
                  </div>
                  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Stool
                    <div className="mt-1">
                      <StoolSelect value={stool} onChange={setStool} />
                      {isStoolWarning(stool) && (
                        <p role="note" className="mt-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                          {APP_CONFIG.diaper.stoolWarningText}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
                {diaper && !DIAPER_PRESETS.includes(diaper as (typeof DIAPER_PRESETS)[number]) && (
                  <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">Diaper: {diaper}</div>
                )}
              </div>
            )}

            {sheetFeedOn && <FeedCourseDoses state={feedCourses} alreadyLinked={editingFeedDoses} />}

            <input
              type="text"
              value={routineRemark}
              onChange={(e) => setRoutineRemark(e.target.value)}
              placeholder="Remark (optional)"
              aria-label="Remark"
              className="w-full min-w-0 px-3 h-10 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
            />

            {dateTimeCollision && (
              <div
                className={`px-3 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  dateTimeCollision.level === 'duplicate'
                    ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200'
                    : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-bold">
                      {dateTimeCollision.level === 'duplicate'
                        ? 'Duplicate entry detected (same date & time): '
                        : 'Conflicting entry at same date & time: '}
                    </span>
                    <span className="break-words">{dateTimeCollision.summary}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => requestEditRoutine(dateTimeCollision.existing)}
                  className="px-2.5 py-1 text-[0.6875rem] font-bold bg-white dark:bg-stone-900 border border-current/25 rounded-lg hover:opacity-85 transition-opacity cursor-pointer shrink-0"
                >
                  Edit Existing
                </button>
              </div>
            )}

            {routineError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{routineError}</p>
            )}

            <button
              type="submit"
              disabled={isSavingRoutine}
              className="w-full h-12 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {editingRoutineId !== null ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {isSavingRoutine ? 'Saving…' : editingRoutineId !== null ? 'Update entry' : 'Save'}
            </button>
          </form>
        </div>
      )}

      {/* Rhythms: day timeline and Daily / Weekly / Monthly charts (the Milk intake card sits under the sleep timer).
          Tap a dot or day, then Edit in its tip to open that record's form. */}
      <RhythmEditProvider onEditRoutine={requestEditRoutine}>
      <RoutineSummaryAndChartsGrid
        records={feedCalcRecords}
        routineInsights={routineInsights}
        profile={activeProfile}
        growthRecords={profileGrowthRecords}
        babyMeasurements={activeBabyMeasurements}
        feedsPerDay={routineInsights.feedsPerDay}
        nextFeedRecommendation={suggestedNextFeed}
        daySlot={
          activeProfile?.type !== 'fetal' ? (
            <DayRhythm
              routine={feedCalcRecords}
              meals={meals.activeRecords}
              sleep={sleep.activeRecords}
              medicine={health.activeRecords}
              runningSleep={readTimer(activeProfile?.id)}
              activities={activities.activeRecords}
              runningActivities={{
                bath: readActivityTimer(activeProfile?.id, 'bath'),
                activity: readActivityTimer(activeProfile?.id, 'activity'),
              }}
              showMeals={mealsOffered}
              alwaysShowMedicine
            />
          ) : undefined
        }
        sleepSlot={activeProfile?.type !== 'fetal' ? <SleepTrend sleep={sleep.activeRecords} /> : undefined}
        mealsSlot={mealsOffered ? <MealsTrend meals={meals.activeRecords} /> : undefined}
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
                      routineInsights.targetFeedMl !== null
                        ? `${routineInsights.estimatedTargetMl} ÷ ${routineInsights.feedsPerDay} = ${routineInsights.targetFeedMl} mL (${routineInsights.perFeedMinMl}–${routineInsights.perFeedMaxMl})`
                        : `÷ ${routineInsights.feedsPerDay} feeds`}
                    </span>
                  </div>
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
          onClose={closeNextFeedPick}
        />
      )}
    </div>
  );
};
