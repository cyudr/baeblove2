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
  getRoutineRecordDate,
  formatStoolWord,
  interpretRoutineTable,
  withNursingLatchFeeds,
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
import { useFeedTimer } from './routine/FeedTimer';
import { readFeedTimer } from '../../lib/feedTimerStore';
import { feedQuickAmounts } from '../../utils/feedQuickAmounts';
import { ActivityCard } from './routine/ActivityCard';
import { MealsCard } from './routine/MealsCard';
import { MedicineCard } from './routine/MedicineCard';
import { ROUTINE_LOG_OPENS, type RoutineLogKind } from './routine/RoutineLogToggle';
import { GrowthNowStrip } from './growth/GrowthNowStrip';
import { RoutineRecordsCard } from './routine/RoutineRecordsCard';
import { requestQuickLog, takeRepeatRequest, useQuickLogIntent } from '../../lib/quickLogIntent';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { emptyMealDraft, mealDraftToPayload, type MealDraft } from './routine/MealFields';
import { summariseMeals } from '../../utils/mealSummary';
import { DayRhythm, MealsTrend, MedicineTrend, SleepTrend } from './routine/RhythmViews';
import { RhythmEditProvider } from '../charts/RhythmEdit';
import { readTimer } from '../../lib/sleepTimerStore';
import { readActivityTimer } from '../../lib/activityTimerStore';
import { useFeedingStage, type FeedPart } from '../../lib/feedingStage';
import { useFeedCourseDoses, useFeedDoseLinks } from './routine/FeedCourseDoses';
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
import { isNextDueStale } from '../../utils/nextDue';
import { formatDayLabel } from '../../utils/dayLabel';
import { formatMl, parseMl, roundMl } from '../../utils/mlAmount';
import { milkPartFor, showsMilk, type MilkPart } from '../../utils/milkPart';
import { RoutineStatusCards } from './routine/RoutineStatusCards';
import { RoutineLogSheet } from './routine/RoutineLogSheet';
import { MilkFormulaWindow } from './routine/MilkFormulaWindow';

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
          <RoutineStatusCards
            NextFeedArea={NextFeedArea}
            activeFeedAlarmTime={activeFeedAlarmTime}
            canOpenNextFeed={canOpenNextFeed}
            ebmMl={ebmMl}
            feedTimer={feedTimer}
            feedingNow={feedingNow}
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
      <RoutineLogSheet
        DIAPER_PRESETS={DIAPER_PRESETS}
        chooseFeedPart={chooseFeedPart}
        chooseMilkPart={chooseMilkPart}
        dateTimeCollision={dateTimeCollision}
        diaper={diaper}
        diaperLoad={diaperLoad}
        ebmMl={ebmMl}
        editingFeedDoses={editingFeedDoses}
        editingRoutineId={editingRoutineId}
        feedCourses={feedCourses}
        feedDurationMin={feedDurationMin}
        feedTimer={feedTimer}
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
        sheetFeedOn={sheetFeedOn}
        sheetFeedPart={sheetFeedPart}
        sheetTitle={sheetTitle}
        sheetToggleKinds={sheetToggleKinds}
        stashCountsLine={stashCountsLine}
        stashItemId={stashItemId}
        stashOpen={stashOpen}
        stashPlaceLabel={stashPlaceLabel}
        stool={stool}
        suggestedChipMl={suggestedChipMl}
        toggleSheetKind={toggleSheetKind}
      />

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
      <MilkFormulaWindow
        currentWeightInfo={currentWeightInfo}
        currentWeightKg={currentWeightKg}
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
          onClose={closeNextFeedPick}
        />
      )}
    </div>
  );
};
