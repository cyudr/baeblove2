import React, { useState, useMemo, useEffect } from 'react';
import { APP_CONFIG } from '../../appConfig';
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
  formatDiaperLoad,
  formatFeedingMethodLabel,
  getDiaperBadgeClass,
  getDiaperLoadBadgeClass,
  getRoutineRecordDate,
  getStoolBadgeClass,
  interpretRoutineTable,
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
import { MilkPrepReferenceModal } from '../modals/MilkPrepReferenceModal';
import { StoolSelect } from '../common/StoolSelect';
import { DiaperLoadControl } from '../common/DiaperLoadControl';
import { FeedingMethodSelect } from '../common/FeedingMethodSelect';
import { RoutineSummaryAndChartsGrid } from '../charts/RoutineTrendCharts';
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
  Pencil,
  Trash2,
  Check,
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
  Minus,
} from 'lucide-react';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
  computeExactAgeFromBirth,
} from '../../utils/ageCalculator';

const DIAPER_PRESETS = APP_CONFIG.diaper.presets;
const FEED_MERGE_GAP_MIN = APP_CONFIG.feeding.sessionMergeGapMin;

type LogSheetMode = 'feed' | 'diaper' | 'both';

const QUICK_LOG_BUTTONS: Array<{ mode: LogSheetMode; label: string; className: string }> = [
  { mode: 'feed', label: 'Feed', className: 'bg-emerald-700 hover:bg-emerald-800' },
  { mode: 'diaper', label: 'Diaper', className: 'bg-sky-700 hover:bg-sky-800' },
  {
    mode: 'both',
    label: 'Both',
    className: 'bg-stone-900 hover:bg-stone-800 dark:bg-stone-700 dark:hover:bg-stone-600',
  },
];

/** Adds `delta` mL to a numeric text field, never below 0 (empty when it reaches 0). */
function stepMl(value: string, delta: number): string {
  const current = parseInt(value, 10);
  const next = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
  return next > 0 ? String(next) : '';
}

function isFeedRow(row: RoutineRecord): boolean {
  return (
    (row.emb_mL ?? 0) > 0 ||
    (row.formula_mL ?? 0) > 0 ||
    (row.feed_duration_min ?? 0) > 0
  );
}

/** One-line summary of a routine row, e.g. "40 EBM + 60 formula = 100 mL". */
function describeRoutineRow(row: RoutineRecord): string {
  const parts: string[] = [];
  if ((row.emb_mL ?? 0) > 0) parts.push(`${row.emb_mL} EBM`);
  if ((row.formula_mL ?? 0) > 0) parts.push(`${row.formula_mL} formula`);
  let text =
    parts.length > 1
      ? `${parts.join(' + ')} = ${(row.emb_mL ?? 0) + (row.formula_mL ?? 0)} mL`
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

function timeToMinutes(time: string | null | undefined): number | null {
  const clean = normalizeRoutineTimeHHMM(time);
  if (!clean) return null;
  const [h, m] = clean.split(':').map((v) => parseInt(v, 10));
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

interface RoutineLogGroup {
  key: string;
  time: string;
  main: string;
  sub: string;
  diaper: string | null;
  diaperLoad: number | null;
  stool: string | null;
  rows: RoutineRecord[];
}

interface RoutineLogDay {
  date: string;
  title: string;
  totals: string;
  groups: RoutineLogGroup[];
}

function formatLogDayTitle(date: string, today: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const t = new Date(`${today}T00:00:00`);
  const diffDays = Math.round((t.getTime() - d.getTime()) / 86_400_000);
  if (diffDays === 0) return `Today · ${label}`;
  if (diffDays === 1) return `Yesterday · ${label}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} · ${label}`;
}

/**
 * Groups logged rows by day (newest first). Feed rows within FEED_MERGE_GAP_MIN of
 * each other on the same day form one session row, matching how charts count feeds.
 */
function buildRoutineLogDays(
  records: RoutineRecord[],
  typeFilter: 'all' | 'feed' | 'diaper'
): RoutineLogDay[] {
  const today = getCurrentDateStr();
  const sorted = [...records]
    .filter((r) =>
      typeFilter === 'all' ? true : typeFilter === 'feed' ? isFeedRow(r) : Boolean(r.diaper || r.stool)
    )
    .sort((a, b) => {
      const ka = `${getRoutineRecordDate(a)} ${normalizeRoutineTimeHHMM(a.time)}`;
      const kb = `${getRoutineRecordDate(b)} ${normalizeRoutineTimeHHMM(b.time)}`;
      return kb.localeCompare(ka) || b.id - a.id;
    });

  const days: RoutineLogDay[] = [];
  const byDate = new Map<string, RoutineRecord[][]>();
  for (const row of sorted) {
    const date = getRoutineRecordDate(row) || 'Unknown date';
    let groups = byDate.get(date);
    if (!groups) {
      groups = [];
      byDate.set(date, groups);
    }
    const prev = groups[groups.length - 1];
    if (prev && isFeedRow(row) && prev.every(isFeedRow)) {
      const prevEarliest = timeToMinutes(prev[prev.length - 1].time);
      const cur = timeToMinutes(row.time);
      if (prevEarliest !== null && cur !== null && prevEarliest - cur <= FEED_MERGE_GAP_MIN) {
        prev.push(row);
        continue;
      }
    }
    groups.push([row]);
  }

  for (const [date, groups] of byDate) {
    let feedSessions = 0;
    let totalMl = 0;
    let diapers = 0;
    const builtGroups: RoutineLogGroup[] = groups.map((rows) => {
      const oldest = rows[rows.length - 1];
      const feed = rows.some(isFeedRow);
      if (feed) feedSessions += 1;
      const ebm = rows.reduce((t, r) => t + (r.emb_mL ?? 0), 0);
      const formula = rows.reduce((t, r) => t + (r.formula_mL ?? 0), 0);
      const duration = rows.reduce((t, r) => t + (r.feed_duration_min ?? 0), 0);
      totalMl += ebm + formula;
      const diaperRow = rows.find((r) => r.diaper || r.stool) ?? null;
      diapers += rows.filter((r) => r.diaper).length;

      let main: string;
      if (ebm > 0 || formula > 0) {
        const parts: string[] = [];
        if (ebm > 0) parts.push(`${ebm} EBM`);
        if (formula > 0) parts.push(`${formula} formula`);
        main =
          parts.length > 1
            ? `${parts.join(' + ')} = ${ebm + formula} mL`
            : ebm > 0
              ? `${ebm} mL EBM`
              : `${formula} mL formula`;
      } else if (duration > 0) {
        main = `${formatFeedingMethodLabel(oldest.feeding_method) || 'Feed'} ${duration} min`;
      } else if (diaperRow) {
        main = 'Diaper change';
      } else {
        main = oldest.remark || 'Entry';
      }

      const names = Array.from(new Set(rows.map((r) => r.name?.trim()).filter(Boolean)));
      const subParts: string[] = [];
      if (names.length) subParts.push(names.join(', '));
      const method = formatFeedingMethodLabel(oldest.feeding_method);
      if (feed && method && !main.startsWith(method)) subParts.push(method);
      if (feed && duration > 0 && (ebm > 0 || formula > 0)) subParts.push(`${duration} min`);
      if (rows.length > 1) {
        subParts.push(
          `${rows.length} entries ${rows
            .map((r) => normalizeRoutineTimeHHMM(r.time))
            .filter(Boolean)
            .reverse()
            .join(' + ')}`
        );
      } else if (oldest.remark && main !== oldest.remark) {
        subParts.push(oldest.remark);
      }

      return {
        key: `${date}-${rows.map((r) => r.id).join('-')}`,
        time: normalizeRoutineTimeHHMM(oldest.time) || '—',
        main,
        sub: subParts.join(' · '),
        diaper: diaperRow?.diaper ?? null,
        diaperLoad: diaperRow ? diaperRow['diaper load'] : null,
        stool: diaperRow?.stool ? normalizeStoolValue(diaperRow.stool) : null,
        rows,
      };
    });

    const totals = [
      `${feedSessions} feed${feedSessions === 1 ? '' : 's'}`,
      totalMl > 0 ? `${totalMl} mL` : null,
      `${diapers} diaper${diapers === 1 ? '' : 's'}`,
    ]
      .filter(Boolean)
      .join(' · ');
    days.push({ date, title: formatLogDayTitle(date, today), totals, groups: builtGroups });
  }
  return days;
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
  } = useApp();

  const [loggerFilter, setLoggerFilter] = useState<string>('all');

  // Routine form state (`name` column = person logging the info; `profile_id` = active profile from entries)
  const [editingRoutineId, setEditingRoutineId] = useState<number | null>(null);
  const [loggedBy, setLoggedBy] = useState<string>('');
  const [routineDate, setRoutineDate] = useState<string>(getCurrentDateStr);
  const [routineTime, setRoutineTime] = useState<string>(getCurrentTimeStr);
  const [ebmMl, setEbmMl] = useState<string>('');
  const [formulaMl, setFormulaMl] = useState<string>('');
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
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [pendingAuthRecord, setPendingAuthRecord] = useState<RoutineRecord | null>(null);
  const [isAskGeminiOpen, setIsAskGeminiOpen] = useState(false);
  const [logSheetMode, setLogSheetMode] = useState<LogSheetMode | null>(null);
  const { resetAutoFoldTimer: resetRoutineAutoFold } = useAutoFoldTimer(
    logSheetMode !== null,
    () => setLogSheetMode(null)
  );
  const [logTypeFilter, setLogTypeFilter] = useState<'all' | 'feed' | 'diaper'>('all');
  const [openLogGroup, setOpenLogGroup] = useState<string | null>(null);
  const [visibleLogDays, setVisibleLogDays] = useState<number>(APP_CONFIG.ui.routineLogInitialDays);

  // Editable Milk Intake Formula state (x–y mL/kg/day, feeds/day, z% target in range)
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
  }, [
    activeMilkFormulaConfig.minMlPerKg,
    activeMilkFormulaConfig.maxMlPerKg,
    activeMilkFormulaConfig.feedsPerDay,
    activeMilkFormulaConfig.targetRangePct,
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
    setLoggerFilter('all');
    setLogTypeFilter('all');
    setOpenLogGroup(null);
    setVisibleLogDays(APP_CONFIG.ui.routineLogInitialDays);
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
    if (loggerFilter === 'all') return profileRoutineRecords;
    const target = loggerFilter.trim().toLowerCase();
    return profileRoutineRecords.filter((r) => (r.name ?? '').trim().toLowerCase() === target);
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

    return { minMlPerKg, maxMlPerKg, feedsPerDay, targetRangePct };
  }, [minRateInput, maxRateInput, feedsPerDayInput, targetPctInput]);

  const lowFormulaRate = Math.min(milkFormulaConfig.minMlPerKg, milkFormulaConfig.maxMlPerKg);
  const highFormulaRate = Math.max(milkFormulaConfig.minMlPerKg, milkFormulaConfig.maxMlPerKg);
  const isFormulaCustomized =
    hasCustomMilkFormulaConfig ||
    minRateInput !== String(DEFAULT_MILK_FORMULA.minMlPerKg) ||
    maxRateInput !== String(DEFAULT_MILK_FORMULA.maxMlPerKg) ||
    feedsPerDayInput !== String(DEFAULT_MILK_FORMULA.feedsPerDay) ||
    targetPctInput !== String(DEFAULT_MILK_FORMULA.targetRangePct);

  const hasUnsavedFormulaChanges =
    milkFormulaConfig.minMlPerKg !== activeMilkFormulaConfig.minMlPerKg ||
    milkFormulaConfig.maxMlPerKg !== activeMilkFormulaConfig.maxMlPerKg ||
    milkFormulaConfig.feedsPerDay !== activeMilkFormulaConfig.feedsPerDay ||
    milkFormulaConfig.targetRangePct !== activeMilkFormulaConfig.targetRangePct;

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
      interpretRoutineTable(
        filteredRoutine,
        currentWeightKg,
        milkFormulaConfig,
        activeProfile?.type === 'baby' ? activeProfile.dateOfEvent : null
      ),
    [filteredRoutine, currentWeightKg, milkFormulaConfig, activeProfile]
  );

  const nextFeedRecommendation = useMemo(
    () =>
      computeNextFeedRecommendation(
        profileRoutineRecords,
        routineInsights.recommendedFeedMl,
        milkFormulaConfig.feedsPerDay,
        new Date(nowTick),
        {
          dailyTargetMl: routineInsights.estimatedTargetMl,
        }
      ),
    [
      profileRoutineRecords,
      routineInsights.recommendedFeedMl,
      routineInsights.estimatedTargetMl,
      milkFormulaConfig.feedsPerDay,
      nowTick,
    ]
  );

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
    const volumeNote =
      routineInsights.recommendedFeedMl !== null
        ? `Target: ${routineInsights.recommendedFeedMl} mL`
        : 'Scheduled next feed';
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

    const parsedEbm = ebmMl.trim() !== '' ? parseInt(ebmMl, 10) : null;
    const parsedFormula = formulaMl.trim() !== '' ? parseInt(formulaMl, 10) : null;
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
      if (rec['diaper load'] !== null) summaryParts.push(formatDiaperLoad(rec['diaper load']));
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

  const resetRoutineForm = (preserveLogger = false) => {
    setEditingRoutineId(null);
    if (!preserveLogger) setLoggedBy('');
    setRoutineDate(getCurrentDateStr());
    setRoutineTime(getCurrentTimeStr());
    setEbmMl('');
    setFormulaMl('');
    setFeedDurationMin('');
    setFeedingMethod('');
    setMethodTouched(false);
    setDiaper('');
    setDiaperLoad(DEFAULT_DIAPER_LOAD);
    setStool('');
    setRoutineRemark('');
    setRoutineError(null);
    setRetrieveNotice(null);
  };

  const handleRetrieveLastRoutine = () => {
    if (!latestRoutineRecord) return;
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
    setFeedDurationMin(
      latestRoutineRecord.feed_duration_min !== null
        ? String(latestRoutineRecord.feed_duration_min)
        : ''
    );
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
    const whenLabel = [
      getRoutineRecordDate(latestRoutineRecord),
      latestRoutineRecord.time ? latestRoutineRecord.time.slice(0, 5) : '',
    ]
      .filter(Boolean)
      .join(' ');
    setRetrieveNotice(`Loaded values from last entry (${whenLabel}) as a new log.`);
  };

  const applyEditRoutine = (row: RoutineRecord) => {
    setEditingRoutineId(row.id);
    setLoggedBy(row.name ?? '');
    setRoutineDate(row.date ? row.date.slice(0, 10) : getCurrentDateStr());
    setRoutineTime(row.time ? row.time.slice(0, 5) : getCurrentTimeStr());
    setEbmMl(row.emb_mL !== null ? String(row.emb_mL) : '');
    setFormulaMl(row.formula_mL !== null ? String(row.formula_mL) : '');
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

  const handleSaveRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoutineError(null);

    const parsedEbm = ebmMl.trim() !== '' ? parseInt(ebmMl, 10) : null;
    const parsedFormula = formulaMl.trim() !== '' ? parseInt(formulaMl, 10) : null;
    const parsedDuration = feedDurationMin.trim() !== '' ? parseInt(feedDurationMin, 10) : null;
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
        remark: routineRemark.trim() || null,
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
        resetRoutineForm(editingRoutineId === null);
        setLogSheetMode(null);
      }
    } finally {
      setIsSavingRoutine(false);
    }
  };

  const openLogSheet = (mode: LogSheetMode) => {
    if (editingRoutineId !== null) resetRoutineForm(true);
    else {
      setRoutineDate(getCurrentDateStr());
      setRoutineTime(getCurrentTimeStr());
    }
    if (mode === 'feed') {
      setDiaper('');
      setDiaperLoad(DEFAULT_DIAPER_LOAD);
      setStool('');
    } else if (mode === 'diaper') {
      setEbmMl('');
      setFormulaMl('');
      setFeedDurationMin('');
      setFeedingMethod('');
      setMethodTouched(false);
    }
    setRetrieveNotice(null);
    setRoutineError(null);
    setLogSheetMode(mode);
  };

  const sheetTitle =
    editingRoutineId !== null
      ? 'Edit entry'
      : logSheetMode === 'feed'
        ? 'Log feed'
        : logSheetMode === 'diaper'
          ? 'Log diaper'
          : 'Log feed + diaper';

  const ageLine = (() => {
    if (activeProfile?.type !== 'baby' || !activeProfile.dateOfEvent) return null;
    const age = computeExactAgeFromBirth(activeProfile.dateOfEvent);
    if (!age) return null;
    return `Day ${age.totalDays} · ${age.wholeWeeks}w ${age.remainingWeekDays}d`;
  })();

  const nextFeedCountdown = (() => {
    if (!nextFeedRecommendation) return null;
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
    return `in ${h > 0 ? `${h}h ` : ''}${m}m`;
  })();

  const lastEntrySummary = latestRoutineRecord ? describeRoutineRow(latestRoutineRecord) : '';

  const logDays = buildRoutineLogDays(filteredRoutine, logTypeFilter);

  const statusTitle =
                  [
                    nextFeedRecommendation
                      ? [
                          `Last feed: ${nextFeedRecommendation.lastFeedDate} ${nextFeedRecommendation.lastFeedTime}${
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
                                          ? ` (${nextFeedRecommendation.dailyGapMl} mL left)`
                                          : ' (target met)'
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
                            ? `Target: ${nextFeedRecommendation.recommendedMl} mL/feed (${nextFeedRecommendation.feedsPerDayUsed}/day)`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : routineInsights.recommendedFeedMl !== null
                        ? `Recommended target: ${routineInsights.recommendedFeedMl} mL/feed (${milkFormulaConfig.feedsPerDay}/day — log a feed to estimate next feed time)`
                        : null,
                    lastDiaperSummary
                      ? `Last diaper: ${lastDiaperSummary.lastDiaperDate} ${lastDiaperSummary.lastDiaperTime} · ${[
                          lastDiaperSummary.diaperLabel,
                          lastDiaperSummary.diaperLoadLabel,
                          lastDiaperSummary.stool ? `Stool ${lastDiaperSummary.stool}` : null,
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
      {/* Header: title + Ask Gemini, age line */}
      <div className="flex items-center gap-2.5 px-1 pt-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-white">Routine</h2>
            <button
              type="button"
              onClick={() => setIsAskGeminiOpen(true)}
              aria-label="Ask Gemini"
              className="px-3 h-8 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-xs font-bold text-emerald-900 dark:text-emerald-200 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Ask Gemini</span>
            </button>
          </div>
          {activeProfile && (
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {activeProfile.name}
              {ageLine && <span className="font-mono"> · {ageLine}</span>}
            </p>
          )}
        </div>
      </div>

      {/* Status: Next feed, Last feed, Last diaper */}
      {(nextFeedRecommendation || routineInsights.recommendedFeedMl !== null || lastDiaperSummary) && (
        <div
          className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
          title={statusTitle}
        >
          {(nextFeedRecommendation || routineInsights.recommendedFeedMl !== null) && (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div
                  className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide ${
                    nextFeedRecommendation?.isDue
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-sky-700 dark:text-sky-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  Next feed
                </div>
                {nextFeedRecommendation ? (
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span
                      className={`text-3xl font-bold font-mono tabular-nums ${
                        nextFeedRecommendation.isDue
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-sky-900 dark:text-sky-200'
                      }`}
                    >
                      {nextFeedRecommendation.isTomorrow
                        ? `Tmr ${nextFeedRecommendation.recommendedTime}`
                        : nextFeedRecommendation.isToday
                          ? nextFeedRecommendation.recommendedTime
                          : `${nextFeedRecommendation.recommendedDate.slice(5)} ${nextFeedRecommendation.recommendedTime}`}
                    </span>
                    {nextFeedRecommendation.gapFromLastLabel && (
                      <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                        ({nextFeedRecommendation.gapFromLastLabel})
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Log a feed to estimate the next one.
                  </div>
                )}
                <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                  {nextFeedCountdown && <span>{nextFeedCountdown}</span>}
                  {nextFeedCountdown && routineInsights.recommendedFeedMl !== null && <span> · </span>}
                  {routineInsights.recommendedFeedMl !== null && (
                    <span>
                      target{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {routineInsights.recommendedFeedMl} mL
                      </strong>
                    </span>
                  )}
                </div>
              </div>
              {nextFeedRecommendation && (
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

          {(nextFeedRecommendation || lastDiaperSummary) && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/70 px-3 py-2.5 min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Last feed
                </div>
                {nextFeedRecommendation ? (
                  <>
                    <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {nextFeedRecommendation.lastFeedIsToday
                        ? nextFeedRecommendation.lastFeedTime
                        : `${nextFeedRecommendation.lastFeedDate.slice(5)} ${nextFeedRecommendation.lastFeedTime}`}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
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
                <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Last diaper
                </div>
                {lastDiaperSummary ? (
                  <>
                    <div className="text-lg font-bold font-mono tabular-nums text-stone-900 dark:text-white">
                      {lastDiaperSummary.lastDiaperIsToday
                        ? lastDiaperSummary.lastDiaperTime
                        : `${lastDiaperSummary.lastDiaperDate.slice(5)} ${lastDiaperSummary.lastDiaperTime}`}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums flex flex-wrap items-center gap-x-1">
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
                        <span className={`font-mono font-semibold ${getStoolBadgeClass(lastDiaperSummary.stool)}`}>
                          {lastDiaperSummary.stool}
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

      {/* Quick log: Feed / Diaper / Both open the log sheet */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-3 gap-2">
          {QUICK_LOG_BUTTONS.map((btn) => (
            <button
              key={btn.mode}
              type="button"
              onClick={() => openLogSheet(btn.mode)}
              className={`h-[72px] rounded-2xl flex flex-col items-center justify-center gap-1 text-sm font-bold text-white shadow-xs transition-colors cursor-pointer ${btn.className}`}
            >
              <Plus className="w-5 h-5" />
              {btn.label}
            </button>
          ))}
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

      {/* Log sheet (new entry or edit) */}
      {logSheetMode !== null && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setLogSheetMode(null)}
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitle}
        >
          <form
            onSubmit={handleSaveRoutine}
            onClick={(e) => e.stopPropagation()}
            onInput={resetRoutineAutoFold}
            onFocusCapture={resetRoutineAutoFold}
            onPointerDownCapture={resetRoutineAutoFold}
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-stone-900 dark:text-white">{sheetTitle}</h3>
              <button
                type="button"
                onClick={() => {
                  setLogSheetMode(null);
                  if (editingRoutineId !== null) resetRoutineForm(true);
                }}
                aria-label="Close"
                className="w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {retrieveNotice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200">
                {retrieveNotice}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                Date
                <input
                  type="date"
                  value={routineDate}
                  onChange={(e) => setRoutineDate(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              <label className="min-w-0 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                Time
                <input
                  type="time"
                  value={routineTime}
                  onChange={(e) => setRoutineTime(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">Caregiver</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {availableLoggers.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setLoggedBy(loggedBy === n ? '' : n)}
                    aria-pressed={loggedBy === n}
                    className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                      loggedBy === n
                        ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="text"
                  value={availableLoggers.includes(loggedBy) ? '' : loggedBy}
                  onChange={(e) => setLoggedBy(e.target.value)}
                  placeholder={availableLoggers.length ? 'Other…' : 'e.g. Mom, Dad'}
                  aria-label="Caregiver name"
                  className="flex-1 min-w-[100px] px-3 h-9 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-full focus:outline-hidden focus:border-emerald-500"
                />
              </div>
            </div>

            {(logSheetMode === 'feed' || logSheetMode === 'both') && (
              <div className="space-y-2.5">
                {(
                  [
                    { key: 'ebm', label: 'EBM', value: ebmMl, set: setEbmMl, color: 'text-emerald-700 dark:text-emerald-400' },
                    { key: 'formula', label: 'Formula', value: formulaMl, set: setFormulaMl, color: 'text-amber-700 dark:text-amber-400' },
                  ] as const
                ).map((f) => (
                  <div key={f.key} className="flex items-center gap-2">
                    <span className={`w-16 text-xs font-bold ${f.color}`}>{f.label}</span>
                    <button
                      type="button"
                      onClick={() => f.set(stepMl(f.value, -APP_CONFIG.feeding.quickStepMl))}
                      aria-label={`Less ${f.label}`}
                      className="w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <div className="flex-1 min-w-0 relative">
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={f.value}
                        onChange={(e) => f.set(e.target.value)}
                        placeholder="0"
                        aria-label={`${f.label} mL`}
                        className="w-full h-11 text-center text-xl font-bold font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500 pr-8"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400">mL</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => f.set(stepMl(f.value, APP_CONFIG.feeding.quickStepMl))}
                      aria-label={`More ${f.label}`}
                      className="w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  Total{' '}
                  <strong className="font-mono text-stone-900 dark:text-white">
                    {(parseInt(ebmMl, 10) || 0) + (parseInt(formulaMl, 10) || 0)} mL
                  </strong>
                  {routineInsights.recommendedFeedMl !== null && (
                    <span>
                      {' '}
                      · rec.{' '}
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {routineInsights.recommendedFeedMl} mL
                      </span>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    Duration (min)
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      value={feedDurationMin}
                      onChange={(e) => setFeedDurationMin(e.target.value)}
                      placeholder="—"
                      className="mt-1 w-full min-w-0 px-3 h-10 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                  </label>
                  <div className="min-w-0 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    Method
                    <div className="mt-1">
                      <FeedingMethodSelect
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
                  <div className="min-w-0 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    Load
                    <div className="mt-1">
                      <DiaperLoadControl value={diaperLoad} onChange={setDiaperLoad} />
                    </div>
                  </div>
                  <div className="min-w-0 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    Stool
                    <div className="mt-1">
                      <StoolSelect value={stool} onChange={setStool} />
                    </div>
                  </div>
                </div>
                {diaper && !DIAPER_PRESETS.includes(diaper as (typeof DIAPER_PRESETS)[number]) && (
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">Diaper: {diaper}</div>
                )}
              </div>
            )}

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
                  className="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-stone-900 border border-current/25 rounded-lg hover:opacity-85 transition-opacity cursor-pointer shrink-0"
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
              className="w-full h-12 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {editingRoutineId !== null ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {isSavingRoutine ? 'Saving…' : editingRoutineId !== null ? 'Update entry' : 'Save'}
            </button>
          </form>
        </div>
      )}

      {/* Analytics & Interactive Daily / Weekly / Monthly Box Plot Charts
          (the Milk Intake card here also holds the former Milk Intake Suggestion controls) */}
      <RoutineSummaryAndChartsGrid
        records={filteredRoutine}
        routineInsights={routineInsights}
        profile={activeProfile}
        growthRecords={profileGrowthRecords}
        babyMeasurements={activeBabyMeasurements}
        feedsPerDay={milkFormulaConfig.feedsPerDay}
        nextFeedRecommendation={nextFeedRecommendation}
        milkSuggestionSlot={
          activeProfile?.type !== 'fetal' ? (
            <div className="flex items-start justify-between gap-2 mt-2">
              <p className="text-[11px] text-stone-500 dark:text-stone-400 min-w-0 flex-1">
                <span className="block">
                  Weight basis
                  {currentWeightKg !== null &&
                    (currentWeightInfo.date ? (
                      <span className="text-stone-400 dark:text-stone-500"> ({currentWeightInfo.date})</span>
                    ) : currentWeightInfo.sourceLabel ? (
                      <span className="text-stone-400 dark:text-stone-500"> ({currentWeightInfo.sourceLabel})</span>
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
                      <span className="block text-[10px] font-mono font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                        {currentWeightInfo.smoothingLabel}: {UnitConverter.formatKgValue(currentWeightKg)} kg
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

      {/* Log: entries grouped by day, feeds within the merge gap shown as one session */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 space-y-2.5 transition-colors">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white">Log</h3>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {filteredRoutine.length} {filteredRoutine.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter log">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'feed', label: 'Feeds' },
              { key: 'diaper', label: 'Diapers' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={logTypeFilter === f.key}
              onClick={() => setLogTypeFilter(f.key)}
              className={`h-8 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                logTypeFilter === f.key
                  ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
              }`}
            >
              {f.label}
            </button>
          ))}
          {availableLoggers.length > 1 && (
            <>
              <span className="w-px h-6 self-center bg-stone-200 dark:bg-stone-700 mx-0.5" aria-hidden="true" />
              {availableLoggers.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={loggerFilter === n}
                  onClick={() => setLoggerFilter(loggerFilter === n ? 'all' : n)}
                  title="Filters the log and the charts above"
                  className={`h-8 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                    loggerFilter === n
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  {n}
                </button>
              ))}
            </>
          )}
        </div>

        {logDays.length === 0 ? (
          <div className="py-8 text-center text-xs text-stone-500 dark:text-stone-400">
            No routine entries yet. Use Feed, Diaper or Both above to log one.
          </div>
        ) : (
          <div>
            {logDays.slice(0, visibleLogDays).map((day) => (
              <div key={day.date}>
                <div className="flex items-baseline justify-between gap-2 pt-2.5 pb-1 border-b border-stone-200 dark:border-stone-700">
                  <span className="text-xs font-extrabold text-stone-900 dark:text-white">{day.title}</span>
                  <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                    {day.totals}
                  </span>
                </div>
                {day.groups.map((g) => {
                  const isOpen = openLogGroup === g.key;
                  return (
                    <div key={g.key} className="border-b border-stone-100 dark:border-stone-800">
                      <button
                        type="button"
                        onClick={() => setOpenLogGroup(isOpen ? null : g.key)}
                        aria-expanded={isOpen}
                        className={`w-full text-left py-2.5 px-0.5 flex items-center gap-2.5 min-h-[52px] cursor-pointer ${
                          isOpen ? 'bg-stone-50 dark:bg-stone-800/50' : ''
                        }`}
                      >
                        <span className="w-11 shrink-0 text-[13px] font-bold font-mono tabular-nums text-stone-900 dark:text-white">
                          {g.time}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13px] text-stone-900 dark:text-stone-100 truncate">{g.main}</span>
                          {g.sub && (
                            <span className="block text-[11px] text-stone-500 dark:text-stone-400 truncate">{g.sub}</span>
                          )}
                        </span>
                        {g.diaper && (
                          <span className={`shrink-0 text-[11px] font-bold ${getDiaperBadgeClass(g.diaper)}`}>
                            {g.diaper}
                            {g.diaperLoad !== null && g.diaperLoad > 1 ? ` ×${g.diaperLoad}` : ''}
                          </span>
                        )}
                        {g.stool && (
                          <span className={`shrink-0 text-[11px] font-mono font-bold ${getStoolBadgeClass(g.stool)}`}>
                            {g.stool}
                          </span>
                        )}
                      </button>
                      {isOpen && (
                        <div className="pb-2.5 pl-[52px] space-y-1.5">
                          {g.rows.map((row) => (
                            <div key={row.id} className="flex flex-wrap items-center gap-1.5">
                              {g.rows.length > 1 && (
                                <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400 w-full">
                                  {row.time ? row.time.slice(0, 5) : '—'} · {describeRoutineRow(row)}
                                </span>
                              )}
                              {row.remark && g.rows.length === 1 && (
                                <span className="text-[11px] text-stone-500 dark:text-stone-400 w-full break-words">
                                  {row.remark}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => requestEditRoutine(row)}
                                className="h-9 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5 cursor-pointer"
                              >
                                {!isEditUnlocked && <Lock className="w-3 h-3" />}
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              {pendingDeleteId === row.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingDeleteId(null);
                                    void removeRoutineRecord(row.id);
                                  }}
                                  className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white cursor-pointer"
                                >
                                  Confirm delete
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteId(row.id)}
                                  className="h-9 px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Delete
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
            {logDays.length > visibleLogDays && (
              <button
                type="button"
                onClick={() => setVisibleLogDays((n) => n + APP_CONFIG.ui.routineLogDaysStep)}
                className="mt-2.5 w-full h-11 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
              >
                Show earlier days ({logDays.length - visibleLogDays} more)
              </button>
            )}
          </div>
        )}
      </div>

      {/* Floating Milk Intake Formula & Configuration Window */}
      {isFormulaModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsFormulaModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="milk-formula-modal-title"
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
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
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Calculated automatically from baby&apos;s current weight · Applies from Day {MIN_MILK_TARGET_AGE_DAYS} onwards
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFormulaModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                aria-label="Close milk intake formula window"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-5 overflow-y-auto">
              {/* Current Baby Weight Basis */}
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200/80 dark:border-stone-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-stone-500 dark:text-stone-400">
                    Current Baby Weight Basis
                  </div>
                  <div className="text-sm font-bold text-stone-900 dark:text-white mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {currentWeightKg !== null ? (
                      <>
                        <span className="font-mono">
                          {UnitConverter.formatKgValue(currentWeightInfo.rawWeightKg ?? currentWeightKg)} kg
                        </span>
                        {currentWeightInfo.smoothingLabel && (
                          <span className="text-[10px] font-mono font-semibold text-amber-700 dark:text-amber-400">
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
                  <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                    {currentWeightInfo.date ?? currentWeightInfo.sourceLabel}
                  </span>
                )}
              </div>

              {/* Editable Configuration Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Min Rate <span className="font-mono text-stone-400">(x, mL/kg/day)</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="5"
                    value={minRateInput}
                    onChange={(e) => setMinRateInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Max Rate <span className="font-mono text-stone-400">(y, mL/kg/day)</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="5"
                    value={maxRateInput}
                    onChange={(e) => setMaxRateInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                      Feeds / Day
                    </label>
                    <span className="text-[10px] font-mono text-stone-400">
                      ~{(24 / milkFormulaConfig.feedsPerDay).toFixed(1)}h apart
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0.5"
                    max="24"
                    step="0.5"
                    value={feedsPerDayInput}
                    onChange={(e) => setFeedsPerDayInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                  {routineInsights.todayBucket.feedCount > 0 &&
                    routineInsights.todayBucket.feedCount !== milkFormulaConfig.feedsPerDay && (
                      <button
                        type="button"
                        onClick={() =>
                          setFeedsPerDayInput(String(routineInsights.todayBucket.feedCount))
                        }
                        className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Use {routineInsights.activeDateLabel.toLowerCase()}&apos;s{' '}
                        {routineInsights.todayBucket.feedCount} feeds
                      </button>
                    )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                      Target in Range <span className="font-mono text-stone-400">(z%)</span>
                    </label>
                    <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                      {routineInsights.effectiveTargetMlPerKg} mL/kg
                    </span>
                  </div>
                  <input
                    type="number"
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
              </div>

              {/* Full Formula Reference */}
              <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-2 text-xs">
                <div className="font-bold text-emerald-950 dark:text-emerald-200">
                  Formula Breakdown
                </div>
                <div className="space-y-1.5 font-mono text-[11px] text-stone-700 dark:text-stone-300">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>Daily Min = Weight × x</span>
                    <span className="font-bold text-stone-900 dark:text-white">
                      {currentWeightKg !== null && routineInsights.targetMinMl !== null
                        ? `${UnitConverter.formatKgValue(currentWeightKg)} × ${lowFormulaRate} = ${routineInsights.targetMinMl} mL`
                        : `${lowFormulaRate} mL/kg`}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>Daily Max = Weight × y</span>
                    <span className="font-bold text-stone-900 dark:text-white">
                      {currentWeightKg !== null && routineInsights.targetMaxMl !== null
                        ? `${UnitConverter.formatKgValue(currentWeightKg)} × ${highFormulaRate} = ${routineInsights.targetMaxMl} mL`
                        : `${highFormulaRate} mL/kg`}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>Daily Target = Weight × [x + z% × (y − x)]</span>
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">
                      {currentWeightKg !== null && routineInsights.estimatedTargetMl !== null
                        ? `${UnitConverter.formatKgValue(currentWeightKg)} × ${routineInsights.effectiveTargetMlPerKg} = ${routineInsights.estimatedTargetMl} mL`
                        : `${routineInsights.effectiveTargetMlPerKg} mL/kg`}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 pt-1.5 border-t border-emerald-200/70 dark:border-emerald-900/50">
                    <span>Per Feed Target = Daily Target ÷ Feeds/day</span>
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">
                      {routineInsights.estimatedTargetMl !== null &&
                      routineInsights.recommendedFeedMl !== null
                        ? `${routineInsights.estimatedTargetMl} ÷ ${milkFormulaConfig.feedsPerDay} = ${routineInsights.recommendedFeedMl} mL (${routineInsights.perFeedMinMl}–${routineInsights.perFeedMaxMl})`
                        : `÷ ${milkFormulaConfig.feedsPerDay} feeds`}
                    </span>
                  </div>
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
                      <div className="flex items-center justify-between text-[11px] font-bold text-stone-700 dark:text-stone-200">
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
                      <div className="flex justify-between text-[10px] font-mono text-stone-500 dark:text-stone-400">
                        <span>Min {routineInsights.perFeedMinMl} mL</span>
                        <span>Max {routineInsights.perFeedMaxMl} mL</span>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-stone-700 dark:text-stone-200">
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
                      <div className="flex justify-between text-[10px] font-mono text-stone-500 dark:text-stone-400">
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
            <div className="px-5 py-3.5 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70 dark:bg-stone-900/80">
              <button
                type="button"
                onClick={() => void resetMilkFormula()}
                disabled={!isFormulaCustomized || isSavingFormula}
                className="px-3 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveMilkFormula()}
                  disabled={isSavingFormula || (!hasUnsavedFormulaChanges && hasCustomMilkFormulaConfig)}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingFormula ? 'Saving...' : 'Save to DB'}</span>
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
    </div>
  );
};
