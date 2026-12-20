import React, { useState, useMemo, useEffect, useRef } from 'react';
import { requestQuickLog, useQuickLogIntent } from '../../lib/quickLogIntent';
import { GrowthLogToggle } from './growth/GrowthLogToggle';
import { ImmunisationCard } from './growth/ImmunisationCard';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import { CaregiverFilter } from '../common/CaregiverFilter';
import { APP_CONFIG } from '../../appConfig';
import { formatProfileAge } from '../../utils/stageTimeline';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import { calculatePercentile, UnitConverter, getActiveGrowthStandard } from '../../data/growthStandards';
import {
  classifyTemperature,
  getAgeDaysOnDate,
  doesRecordMatchProfile,
  getGrowthRecordDate,
  interpretGrowthTable,
  mergeProfileGrowthMeasurements,
  normalizeRoutineTimeHHMM,
} from '../../utils/careInterpreter';
import {
  DAYS_PER_MONTH,
  computeExactAgeFromBirth,
  formatAdaptiveAgeFromDays,
  formatAgeFromBirthDate,
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../utils/ageCalculator';
import {
  computeSmoothedWeightTimeline,
  FITTED_VALUE_CARD_LABEL,
} from '../../utils/growthSmoothing';
import { InteractiveGrowthChart } from '../charts/InteractiveGrowthChart';
import { FetalBiometricsChart } from '../charts/FetalBiometricsChart';
import {
  GrowthSecondaryCharts,
  MiniBmiCard,
  MiniTemperatureCard,
} from '../charts/GrowthSecondaryCharts';
import { GrowthSummaryTiles, GrowthTileMetric } from '../charts/GrowthSummaryTiles';
import { GrowthTrendCard } from '../charts/GrowthTrendCard';
import { EditAuthModal } from '../modals/EditAuthModal';
import { AskGeminiModal } from '../modals/AskGeminiModal';
import { TabHeader } from '../common/TabHeader';
import { RemarkTooltipCell } from '../common/RemarkTooltipCell';
import type { BabyMeasurement, FetalMeasurement, GrowthRecord, ImmunisationRecord } from '../../types';
import { GrowthNowStrip } from './growth/GrowthNowStrip';
import { KindToggle } from '../common/KindToggle';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { requestRecordEdit } from '../../lib/recordEditIntent';
import { formatDayLabel } from '../../utils/dayLabel';
import { DayFoldHeading, TodayShowAllButton, UnfoldAllButton, countDays, limitToDays, useDayFolds } from '../common/RecordDayFold';
import {
  Scale,
  Ruler,
  Thermometer,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Sparkles,
  RotateCcw,
  Lock,
  ChevronDown,
  AlertTriangle,
  Baby,
  HeartPulse,
  Stethoscope,
} from 'lucide-react';
import { CaregiverChips } from '../common/CaregiverChips';
import { SliderNumberField } from '../common/SliderNumberField';
import { StepperNumberField } from '../common/StepperNumberField';
import { useClothesWeight } from '../../hooks/useClothesWeight';
import { computeNetWeight } from '../../utils/growthScale';
import { formatPercentile } from '../../utils/formatNumber';
import { withDeleteConfirm } from '../../lib/deleteConfirm';

/** Kinds in the Growth Records toggle; several can be picked at once. */
type HistoryKind = 'daily' | 'visits' | 'immunisation';

type HistoryRow =
  | { kind: 'daily'; key: string; sortKey: string; row: GrowthRecord }
  | { kind: 'visit'; key: string; sortKey: string; m: BabyMeasurement }
  | { kind: 'immunisation'; key: string; sortKey: string; record: ImmunisationRecord };

/** Records toggle: each filter shown with its data kind's name, icon and colour. */
const HISTORY_TOGGLE: Array<{ id: HistoryKind; kind: DataKind; label: string }> = [
  { id: 'daily', kind: 'growth', label: 'Weights' },
  { id: 'visits', kind: 'visit', label: 'Visits' },
  { id: 'immunisation', kind: 'immunisation', label: 'Vaccines' },
];

/** On baby profiles the weigh-in form is a bottom sheet like the other Growth forms; fetal profiles keep the card. */
const GrowthSheetFrame: React.FC<{ sheet: boolean; onClose: () => void; children: React.ReactNode }> = ({
  sheet,
  onClose,
  children,
}) =>
  sheet ? (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Log weight"
    >
      {children}
    </div>
  ) : (
    <>{children}</>
  );

const KindTile: React.FC<{ kind: DataKind }> = ({ kind }) => {
  const style = DATA_KINDS[kind];
  const Icon = style.icon;
  return (
    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
      <Icon className={`w-4 h-4 ${style.text}`} />
    </span>
  );
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function tempBadgeClasses(severity: 'low' | 'normal' | 'elevated' | 'fever'): string {
  switch (severity) {
    case 'normal':
      return 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'elevated':
      return 'bg-amber-100/80 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'fever':
      return 'bg-rose-100/80 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'low':
      return 'bg-sky-100/80 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
  }
}

interface GrowthTabViewProps {
  onOpenLogModal: () => void;
  onOpenFormulaModal: () => void;
  onOpenProfileModal?: () => void;
  onEditBabyMeasurement?: (measurement: BabyMeasurement) => void;
  onEditFetalMeasurement?: (measurement: FetalMeasurement) => void;
  initialEditRecord?: GrowthRecord | null;
  onClearInitialEdit?: () => void;
}

type PendingAuthEdit =
  | { kind: 'growth'; record: GrowthRecord }
  | { kind: 'baby'; record: BabyMeasurement }
  | { kind: 'fetal'; record: FetalMeasurement }
  | { kind: 'immunisation'; record: ImmunisationRecord };

export const GrowthTabView: React.FC<GrowthTabViewProps> = ({
  onOpenLogModal,
  onOpenFormulaModal,
  onOpenProfileModal,
  onEditBabyMeasurement,
  onEditFetalMeasurement,
  initialEditRecord = null,
  onClearInitialEdit,
}) => {
  const {
    activeProfile,
    activeBabyMeasurements,
    activeFetalMeasurements,
    unitSystem,
    growthRecords,
    addGrowthRecord,
    editGrowthRecord,
    removeGrowthRecord,
    deleteBabyMeasurement,
    deleteFetalMeasurement,
    activeGrowthFormulaConfig,
    isEditUnlocked,
    theme,
    immunisations,
  } = useApp();
  const isDark = theme === 'dark';
  const isBaby = activeProfile?.type === 'baby';

  // Redesigned baby layout: tiles pick the chart metric; one Log menu; merged history list
  const [chartMetric, setChartMetric] = useState<GrowthTileMetric>('weight');
  const [historyFilter, setHistoryFilter] = useState<HistoryKind[]>([]);
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const logFormRef = useRef<HTMLFormElement | null>(null);

  const [loggerFilter, setLoggerFilter] = useState<string[]>([]);

  // Growth form state (`name` column = person logging the info; `profile_id` = active profile from entries)
  const [editingGrowthId, setEditingGrowthId] = useState<number | null>(null);
  const [growthDate, setGrowthDate] = useState<string>(getCurrentDateStr);
  const [growthTime, setGrowthTime] = useState<string>(getCurrentTimeStr);
  const [loggedBy, setLoggedBy] = useState<string>('');
  // Weigh-in: scale reading and clothes weight; the saved weight is scale − clothes (Dec 2026).
  const [rawWeight, setRawWeight] = useState<string>('');
  // Clothes typed in grams by default (kg on request); clothesWeight is always kg text.
  const clothes = useClothesWeight();
  const clothesWeight = clothes.kgText;
  const { netWeight, scaleError } = useMemo(
    () => computeNetWeight(rawWeight, clothesWeight),
    [rawWeight, clothesWeight]
  );
  const dailyWeight = netWeight !== null ? String(netWeight) : '';
  /** Fills the scale and clothes fields from a saved row (older rows only have the weight). */
  const setScaleFromRecord = (row: GrowthRecord | null) => {
    const raw = row?.raw_weight ?? row?.daily_weight ?? null;
    setRawWeight(raw !== null ? String(raw) : '');
    clothes.setFromKg(row && row.raw_weight !== null && row.clothes_weight !== null ? row.clothes_weight : null);
  };
  const [dailyLength, setDailyLength] = useState<string>('');
  const [temperature, setTemperature] = useState<string>('');
  const [growthRemark, setGrowthRemark] = useState<string>('');
  // Length and temperature rows stay hidden behind chips until tapped or filled (compact form, Dec 2026).
  const [showLengthField, setShowLengthField] = useState(false);
  const [showTempField, setShowTempField] = useState(false);
  const [growthError, setGrowthError] = useState<string | null>(null);
  const [retrieveNotice, setRetrieveNotice] = useState<string | null>(null);
  const [isSavingGrowth, setIsSavingGrowth] = useState(false);

  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [pendingClinicalDeleteKey, setPendingClinicalDeleteKey] = useState<string | null>(null);
  const [pendingAuthEdit, setPendingAuthEdit] = useState<PendingAuthEdit | null>(null);
  const [isAskGeminiOpen, setIsAskGeminiOpen] = useState(false);
  const [isLogCardExpanded, setIsLogCardExpanded] = useState(false);
  const { resetAutoFoldTimer: resetGrowthAutoFold } = useAutoFoldTimer(
    isLogCardExpanded,
    () => setIsLogCardExpanded(false)
  );
  const [isClinicalLogsExpanded, setIsClinicalLogsExpanded] = useState(false);
  const [isDailyGrowthExpanded, setIsDailyGrowthExpanded] = useState(false);

  const foldedLogLimit = APP_CONFIG.ui.foldedLogPreviewCount;
  // Records card: the latest days are listed, each folded until tapped.
  const recordDayLimit = APP_CONFIG.ui.foldedRecordDaysCount;
  const historyDayFolds = useDayFolds();

  useEffect(() => {
    setLoggerFilter([]);
    setIsClinicalLogsExpanded(false);
    setIsDailyGrowthExpanded(false);
    setIsHistoryExpanded(false);
    setHistoryFilter([]);
  }, [activeProfile?.id]);

  const openDailyLogForm = () => {
    if (isBaby && editingGrowthId === null) {
      setGrowthDate(getCurrentDateStr());
      setGrowthTime(getCurrentTimeStr());
      // Start with the caregiver of the last entry (round 3 review, P2).
      if (!loggedBy.trim() && latestGrowthRecord?.name) setLoggedBy(latestGrowthRecord.name);
    }
    setIsLogCardExpanded(true);
    window.requestAnimationFrame(() => {
      logFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // Quick log "Weight" or "Temperature" from any tab opens the daily log form.
  useQuickLogIntent(['weight', 'temperature'], (kind) => {
    if (kind === 'temperature') setShowTempField(true);
    openDailyLogForm();
  });
  // The Visit kind in the Growth log toggle opens the pediatrician visit form.
  useQuickLogIntent(['visit'], () => onOpenLogModal());

  /** Closes the weigh-in sheet (baby profiles); an unsaved edit is dropped. */
  const closeDailySheet = () => {
    setIsLogCardExpanded(false);
    if (editingGrowthId !== null) resetGrowthForm(true);
  };

  useEffect(() => {
    if (!initialEditRecord) return;
    setEditingGrowthId(initialEditRecord.id);
    setGrowthDate(getGrowthRecordDate(initialEditRecord));
    setGrowthTime(initialEditRecord.time ? initialEditRecord.time.slice(0, 5) : '');
    setLoggedBy(initialEditRecord.name ?? '');
    setScaleFromRecord(initialEditRecord);
    setDailyLength(
      initialEditRecord.daily_length !== null ? String(initialEditRecord.daily_length) : ''
    );
    setTemperature(
      initialEditRecord.temperature !== null ? String(initialEditRecord.temperature) : ''
    );
    setGrowthRemark(initialEditRecord.remark ?? '');
    setGrowthError(null);
    setRetrieveNotice(null);
    setIsLogCardExpanded(true);
    onClearInitialEdit?.();
  }, [initialEditRecord, onClearInitialEdit]);

  // Scope growth records to the active profile loaded from "entries" via profile_id
  const profileGrowthRecords = useMemo(() => {
    if (!activeProfile) return growthRecords;
    return growthRecords.filter((g) => doesRecordMatchProfile(g, activeProfile));
  }, [growthRecords, activeProfile]);

  const latestGrowthRecord = profileGrowthRecords[0] ?? null;

  // Latest weight, length and temperature (daily weigh-ins and checkups, newest first by date):
  // the log sliders wait there ("last ..., tap to use").
  // Last clothes weight logged, to centre the clothes slider (same outfit is common).
  const lastClothesKg = useMemo(() => {
    for (const g of profileGrowthRecords) {
      if (g.raw_weight !== null && g.clothes_weight !== null && g.clothes_weight > 0) return g.clothes_weight;
    }
    return null;
  }, [profileGrowthRecords]);

  const lastDaily = useMemo(() => {
    type Row = { at: string; weight?: number | null; length?: number | null; temp?: number | null };
    const rows: Row[] = [
      ...profileGrowthRecords.map((g) => ({
        at: `${g.date ?? g.created_at?.slice(0, 10) ?? ''} ${g.time ?? ''}`,
        weight: g.daily_weight,
        length: g.daily_length,
        temp: g.temperature,
      })),
      ...activeBabyMeasurements.map((m) => ({ at: `${m.date} `, weight: m.weightKg, length: m.lengthCm })),
    ].sort((x, y) => y.at.localeCompare(x.at));
    const pick = (f: (r: Row) => number | null | undefined) => {
      for (const r of rows) {
        const v = f(r);
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
      }
      return null;
    };
    return { weight: pick((r) => r.weight), length: pick((r) => r.length), temp: pick((r) => r.temp) };
  }, [profileGrowthRecords, activeBabyMeasurements]);

  const availableLoggers = useMemo(() => {
    const set = new Set<string>();
    for (const g of profileGrowthRecords) {
      if (g.name?.trim()) set.add(g.name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [profileGrowthRecords]);

  const filteredGrowth = useMemo(() => {
    if (loggerFilter.length === 0) return profileGrowthRecords;
    return profileGrowthRecords.filter((g) => matchesCaregiverFilter(g.name, loggerFilter));
  }, [profileGrowthRecords, loggerFilter]);

  const sortedClinicalBabyMeasurements = useMemo(
    () => [...activeBabyMeasurements].reverse(),
    [activeBabyMeasurements]
  );

  const sortedClinicalFetalMeasurements = useMemo(
    () => [...activeFetalMeasurements].reverse(),
    [activeFetalMeasurements]
  );

  const visibleClinicalBabyMeasurements = useMemo(
    () =>
      isClinicalLogsExpanded
        ? sortedClinicalBabyMeasurements
        : sortedClinicalBabyMeasurements.slice(0, foldedLogLimit),
    [sortedClinicalBabyMeasurements, isClinicalLogsExpanded, foldedLogLimit]
  );

  const visibleClinicalFetalMeasurements = useMemo(
    () =>
      isClinicalLogsExpanded
        ? sortedClinicalFetalMeasurements
        : sortedClinicalFetalMeasurements.slice(0, foldedLogLimit),
    [sortedClinicalFetalMeasurements, isClinicalLogsExpanded, foldedLogLimit]
  );

  const visibleFilteredGrowth = useMemo(
    () =>
      isDailyGrowthExpanded ? filteredGrowth : filteredGrowth.slice(0, foldedLogLimit),
    [filteredGrowth, isDailyGrowthExpanded, foldedLogLimit]
  );

  // Given vaccines for Records, following the caregiver filter (medicine doses are in Routine).
  const historyImmunisations = useMemo(
    () =>
      immunisations.activeRecords.filter(
        (r) => r.given_date && (loggerFilter.length === 0 || matchesCaregiverFilter(r.name, loggerFilter))
      ),
    [immunisations.activeRecords, loggerFilter]
  );

  // Daily growth rows, pediatrician visits and vaccines in one newest-first list (baby profiles)
  const historyRows = useMemo<HistoryRow[]>(() => {
    if (!isBaby) return [];
    const rows: HistoryRow[] = [];
    if (historyFilter.length === 0 || historyFilter.includes('daily')) {
      for (const row of filteredGrowth) {
        const time = row.time ? row.time.slice(0, 5) : (row.created_at ?? '').slice(11, 16);
        rows.push({
          kind: 'daily',
          key: `g-${row.id}`,
          sortKey: `${getGrowthRecordDate(row)}T${time || '00:00'}`,
          row,
        });
      }
    }
    if (historyFilter.length === 0 || historyFilter.includes('visits')) {
      for (const m of activeBabyMeasurements) {
        rows.push({ kind: 'visit', key: `v-${m.id}`, sortKey: `${(m.date ?? '').slice(0, 10)}T00:00`, m });
      }
    }
    if (historyFilter.length === 0 || historyFilter.includes('immunisation')) {
      for (const record of historyImmunisations) {
        rows.push({ kind: 'immunisation', key: `i-${record.id}`, sortKey: `${record.given_date}T00:00`, record });
      }
    }
    return rows.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [isBaby, historyFilter, filteredGrowth, activeBabyMeasurements, historyImmunisations]);

  const visibleHistoryRows = useMemo(
    () => (isHistoryExpanded ? historyRows : limitToDays(historyRows, (r) => r.sortKey.slice(0, 10), recordDayLimit)),
    [historyRows, isHistoryExpanded, recordDayLimit]
  );

  // Records grouped by day like Routine (harmonisation H7): the day and age sit in the band above the rows.
  const historyDayGroups = useMemo(() => {
    const groups: Array<{ date: string; ageLabel: string | null; rows: HistoryRow[] }> = [];
    for (const item of visibleHistoryRows) {
      const date = item.sortKey.slice(0, 10);
      const last = groups[groups.length - 1];
      if (last && last.date === date) last.rows.push(item);
      else
        groups.push({
          date,
          ageLabel: activeProfile?.type === 'baby' ? formatAgeFromBirthDate(activeProfile.dateOfEvent, date) : null,
          rows: [item],
        });
    }
    return groups;
  }, [visibleHistoryRows, activeProfile]);

  const growthInsights = useMemo(
    () =>
      interpretGrowthTable(
        filteredGrowth,
        activeProfile,
        activeGrowthFormulaConfig.velocityDays
      ),
    [filteredGrowth, activeProfile, activeGrowthFormulaConfig.velocityDays]
  );

  const smoothedWeightTimeline = useMemo(
    () =>
      computeSmoothedWeightTimeline(
        filteredGrowth,
        activeBabyMeasurements,
        activeProfile,
        activeGrowthFormulaConfig
      ),
    [filteredGrowth, activeBabyMeasurements, activeProfile, activeGrowthFormulaConfig]
  );

  const latestSmoothedWeightKg =
    activeGrowthFormulaConfig.growthSmooth !== 'none'
      ? (smoothedWeightTimeline.latest?.smoothedWeightKg ?? null)
      : null;

  // Merge Supabase `growth` table weight/length readings for the active baby profile into the WHO chart
  const mergedBabyMeasurements = useMemo<BabyMeasurement[]>(
    () => mergeProfileGrowthMeasurements(activeProfile, activeBabyMeasurements, growthRecords),
    [activeProfile, activeBabyMeasurements, growthRecords]
  );

  const liveTempPreview = useMemo(() => {
    const parsed = parseFloat(temperature);
    if (!temperature || Number.isNaN(parsed) || parsed < 30 || parsed > 45) return null;
    return classifyTemperature(parsed, getAgeDaysOnDate(growthDate, activeProfile?.dateOfEvent));
  }, [temperature, growthDate, activeProfile?.dateOfEvent]);

  // Detect potentially duplicated or conflicting growth entry strictly when BOTH Date and Time match
  const dateCollision = useMemo<{
    level: 'duplicate' | 'conflict';
    existing: GrowthRecord;
    summary: string;
  } | null>(() => {
    const cleanDate = growthDate.trim().slice(0, 10);
    const cleanTime = normalizeRoutineTimeHHMM(growthTime);
    if (!cleanDate || !cleanTime) return null;

    const parsedWeight = dailyWeight.trim() !== '' ? parseFloat(dailyWeight) : null;
    const parsedLength = dailyLength.trim() !== '' ? parseFloat(dailyLength) : null;
    const parsedTemp = temperature.trim() !== '' ? parseFloat(temperature) : null;
    const cleanRemark = growthRemark.trim().toLowerCase();

    const hasEnteredData =
      (parsedWeight !== null && Number.isFinite(parsedWeight)) ||
      (parsedLength !== null && Number.isFinite(parsedLength)) ||
      (parsedTemp !== null && Number.isFinite(parsedTemp)) ||
      cleanRemark !== '';

    for (const rec of profileGrowthRecords) {
      if (editingGrowthId !== null && rec.id === editingGrowthId) continue;
      const recDate = getGrowthRecordDate(rec);
      const recTime = normalizeRoutineTimeHHMM(rec.time);
      if (recDate !== cleanDate || !recTime || recTime !== cleanTime) continue;

      const summaryParts: string[] = [`${recDate} ${recTime}`];
      if (rec.daily_weight !== null) summaryParts.push(`${rec.daily_weight} kg`);
      if (rec.daily_length !== null) summaryParts.push(`${rec.daily_length} cm`);
      if (rec.temperature !== null) summaryParts.push(`${rec.temperature}°C`);

      const sameWeight =
        parsedWeight === null
          ? rec.daily_weight === null
          : rec.daily_weight !== null && Math.abs(rec.daily_weight - parsedWeight) < 0.0005;
      const sameLength =
        parsedLength === null
          ? rec.daily_length === null
          : rec.daily_length !== null && Math.abs(rec.daily_length - parsedLength) <= 0.1;
      const sameTemp =
        parsedTemp === null
          ? rec.temperature === null
          : rec.temperature !== null && Math.abs(rec.temperature - parsedTemp) <= 0.1;
      const sameRemark = cleanRemark === (rec.remark || '').trim().toLowerCase();

      const allMatch = hasEnteredData && sameWeight && sameLength && sameTemp && sameRemark;

      return {
        level: allMatch ? 'duplicate' : 'conflict',
        existing: rec,
        summary: summaryParts.join(' · '),
      };
    }

    return null;
  }, [
    growthDate,
    growthTime,
    dailyWeight,
    dailyLength,
    temperature,
    growthRemark,
    profileGrowthRecords,
    editingGrowthId,
  ]);

  const resetGrowthForm = (preserveLogger = false) => {
    setEditingGrowthId(null);
    setGrowthDate(getCurrentDateStr());
    setGrowthTime(getCurrentTimeStr());
    if (!preserveLogger) setLoggedBy('');
    setRawWeight('');
    clothes.setFromKg(null);
    setDailyLength('');
    setTemperature('');
    setGrowthRemark('');
    setShowLengthField(false);
    setShowTempField(false);
    setGrowthError(null);
    setRetrieveNotice(null);
  };

  const handleRetrieveLastGrowth = () => {
    if (!latestGrowthRecord) return;
    setEditingGrowthId(null);
    setGrowthDate(getCurrentDateStr());
    setGrowthTime(getCurrentTimeStr());
    setLoggedBy(latestGrowthRecord.name ?? '');
    setScaleFromRecord(latestGrowthRecord);
    setDailyLength(
      latestGrowthRecord.daily_length !== null ? String(latestGrowthRecord.daily_length) : ''
    );
    setTemperature(
      latestGrowthRecord.temperature !== null ? String(latestGrowthRecord.temperature) : ''
    );
    setGrowthRemark(latestGrowthRecord.remark ?? '');
    setGrowthError(null);
    setRetrieveNotice(
      `Filled in from the last entry (${formatDayLabel(getGrowthRecordDate(latestGrowthRecord) ?? '')}). Check the date, then save.`
    );
  };

  const applyEditGrowth = (row: GrowthRecord) => {
    setEditingGrowthId(row.id);
    setGrowthDate(getGrowthRecordDate(row));
    setGrowthTime(row.time ? row.time.slice(0, 5) : '');
    setLoggedBy(row.name ?? '');
    setScaleFromRecord(row);
    setDailyLength(row.daily_length !== null ? String(row.daily_length) : '');
    setTemperature(row.temperature !== null ? String(row.temperature) : '');
    setGrowthRemark(row.remark ?? '');
    setGrowthError(null);
    setRetrieveNotice(null);
    setIsLogCardExpanded(true);
    window.requestAnimationFrame(() => {
      if (logFormRef.current) {
        logFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  };

  const requestEditGrowth = (row: GrowthRecord) => {
    if (isEditUnlocked) {
      applyEditGrowth(row);
      return;
    }
    setPendingAuthEdit({ kind: 'growth', record: row });
  };

  /** Vaccine rows open the form of the card that logged them. */
  const requestEditCareRecord = (target: { kind: 'immunisation'; record: ImmunisationRecord }) => {
    if (isEditUnlocked) {
      requestRecordEdit(target);
      return;
    }
    setPendingAuthEdit(target);
  };

  const requestEditBabyMeasurement = (m: BabyMeasurement) => {
    if (isEditUnlocked) {
      onEditBabyMeasurement?.(m);
      return;
    }
    setPendingAuthEdit({ kind: 'baby', record: m });
  };

  const requestEditFetalMeasurement = (m: FetalMeasurement) => {
    if (isEditUnlocked) {
      onEditFetalMeasurement?.(m);
      return;
    }
    setPendingAuthEdit({ kind: 'fetal', record: m });
  };

  const handleSaveGrowth = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrowthError(null);

    if (scaleError) {
      setGrowthError(scaleError);
      return;
    }
    const parsedWeight = netWeight;
    const parsedRaw = rawWeight.trim() !== '' ? parseFloat(rawWeight) : null;
    const parsedClothes = clothesWeight.trim() !== '' ? parseFloat(clothesWeight) : null;
    const parsedLength = dailyLength.trim() !== '' ? parseFloat(dailyLength) : null;
    const parsedTemp = temperature.trim() !== '' ? parseFloat(temperature) : null;

    if (
      parsedWeight === null &&
      parsedLength === null &&
      parsedTemp === null &&
      !growthRemark.trim()
    ) {
      setGrowthError('Enter at least one measurement (weight, length, temperature, or remark).');
      return;
    }

    setIsSavingGrowth(true);
    try {
      const payload = {
        profile_id: activeProfile?.id ?? null,
        date: growthDate || null,
        time: growthTime || null,
        daily_weight: parsedWeight,
        raw_weight: parsedRaw,
        // Clothes left empty = weighed bare (0 kg), so the saved row always explains the weight.
        clothes_weight: parsedRaw !== null ? (parsedClothes ?? 0) : null,
        daily_length: parsedLength,
        temperature: parsedTemp,
        remark: growthRemark.trim() || null,
        name: loggedBy.trim() || null,
      };

      const res =
        editingGrowthId !== null
          ? await editGrowthRecord(editingGrowthId, payload)
          : await addGrowthRecord(payload);

      if (res.error) {
        setGrowthError(res.error);
      } else {
        resetGrowthForm(editingGrowthId === null);
        if (isBaby) setIsLogCardExpanded(false);
      }
    } finally {
      setIsSavingGrowth(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact header; the log tiles under it open the weight, vaccine and visit forms */}
      {isBaby && activeProfile && (
        <TabHeader
          title="Growth"
          subtitle={
            <>
              {activeProfile.name}
              {(() => {
                const age = formatProfileAge(activeProfile);
                return age ? <span className="font-mono">{` · ${age}`}</span> : '';
              })()}
              {` · ${getActiveGrowthStandard().short} `}
              {activeProfile.gender === 'boy' ? 'boys' : 'girls'}
            </>
          }
          onAskGemini={() => setIsAskGeminiOpen(true)}
        />
      )}

      {/* Now: next vaccines (baby profiles); the next medicine dose is in Routine */}
      {isBaby && activeProfile && <GrowthNowStrip kinds={['immunisation']} />}

      {/* Log tiles, same as Routine and Nursing (harmonisation H3): each opens its own form */}
      {isBaby && activeProfile && (
        <div data-log-tiles className="grid grid-cols-3 gap-2">
          {(['growth', 'immunisation', 'visit'] as const).map((kind) => {
            const style = DATA_KINDS[kind];
            const Icon = style.icon;
            return (
              <button
                key={kind}
                type="button"
                onClick={() =>
                  kind === 'growth' ? openDailyLogForm() : kind === 'visit' ? onOpenLogModal() : requestQuickLog('immunisation')
                }
                className={`h-[4.5rem] min-w-0 rounded-2xl border flex flex-col items-center justify-center gap-1 text-sm font-bold shadow-xs transition-opacity hover:opacity-90 cursor-pointer ${style.solid}`}
              >
                <Icon className="w-5 h-5" />
                {style.label}
              </button>
            );
          })}
          {latestGrowthRecord && (
            <div className="col-span-3 flex justify-end px-1">
              <button
                type="button"
                onClick={() => requestEditGrowth(latestGrowthRecord)}
                className="min-h-9 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer"
                title="Edit the latest weight"
              >
                <Lock className="w-3 h-3" />
                Edit last
              </button>
            </div>
          )}
        </div>
      )}

      {!isBaby && (
<>
      {/* Header Card */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs space-y-4 transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shadow-2xs shrink-0">
              <Scale className="w-4 h-4" />
            </div>
            <h2 className="text-xl font-bold text-stone-900 dark:text-white min-w-0">
              {activeProfile?.type === 'fetal'
                ? 'Fetal Growth & Biometric Curves'
                : 'Growth Tracking'}
            </h2>
            <button
              type="button"
              onClick={() => setIsAskGeminiOpen(true)}
              aria-label="Ask Gemini"
              className="ml-0.5 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-xs font-bold text-emerald-900 dark:text-emerald-200 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Ask Gemini</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeProfile ? (
              <button
                type="button"
                onClick={onOpenLogModal}
                className="px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {activeProfile.type === 'baby'
                    ? 'Log Paediatric Checkup (or Upcoming)'
                    : 'Log Ultrasound'}
                </span>
              </button>
            ) : (
              onOpenProfileModal && (
                <button
                  type="button"
                  onClick={onOpenProfileModal}
                  className="px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Add Profile</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>
</>
      )}

      {/* Record / Edit Daily Growth Form (Supabase "growth" table) */}
      {(!isBaby || isLogCardExpanded) && (
      <GrowthSheetFrame sheet={isBaby} onClose={closeDailySheet}>
      <form
        ref={logFormRef}
        onSubmit={handleSaveGrowth}
        onClick={isBaby ? (e) => e.stopPropagation() : undefined}
        onInput={resetGrowthAutoFold}
        onFocusCapture={resetGrowthAutoFold}
        onPointerDownCapture={resetGrowthAutoFold}
        className={
          isBaby
            ? 'bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5'
            : 'scroll-mt-20 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors'
        }
      >
        {isBaby && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {editingGrowthId !== null ? 'Edit weight' : 'Log weight'}
              </h3>
              <button
                type="button"
                onClick={closeDailySheet}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {editingGrowthId === null && (
              <GrowthLogToggle current="growth" onLeave={closeDailySheet} />
            )}
          </>
        )}
        {!isBaby && (
        <button
          type="button"
          onClick={() => setIsLogCardExpanded((prev) => !prev)}
          aria-expanded={isLogCardExpanded}
          title={
            isLogCardExpanded
              ? `Fold card (auto-folds after ${APP_CONFIG.ui.logFormAutoFoldMinutes} min)`
              : 'Expand card'
          }
          className={`w-full p-5 md:p-6 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer ${
            isLogCardExpanded ? 'border-b border-stone-100 dark:border-stone-800' : ''
          }`}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
              <Plus className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {editingGrowthId !== null
                  ? `Edit Growth Entry #${editingGrowthId}`
                  : 'Log Daily Growth & Vitals'}
              </span>
            </h3>
            {activeProfile && (
              <span className="text-[0.6875rem] font-semibold px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                Profile: {activeProfile.name}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 shrink-0">
            <span className="hidden sm:inline">{isLogCardExpanded ? 'Fold' : 'Expand'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isLogCardExpanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
        )}

        {isLogCardExpanded && (
          <div className={isBaby ? 'space-y-4' : 'p-5 md:p-6 space-y-4'}>
            {/* Baby sheet: Edit last sits under the log tiles, like Routine; closing the sheet ends an edit */}
            {!isBaby && (latestGrowthRecord || editingGrowthId !== null) && (
              <div className="flex flex-wrap items-center gap-2">
                {latestGrowthRecord && (
                  <>
                    <button
                      type="button"
                      onClick={handleRetrieveLastGrowth}
                      className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      title="Copy values from the latest growth entry into a new log"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retrieve Last</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestEditGrowth(latestGrowthRecord)}
                      className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 border border-amber-200 dark:border-amber-800 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      title="Confirm to edit the latest growth entry"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Edit Last</span>
                    </button>
                  </>
                )}
                {editingGrowthId !== null && (
                  <button
                    type="button"
                    onClick={() => resetGrowthForm(false)}
                    className="px-2 py-1.5 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel edit</span>
                  </button>
                )}
              </div>
            )}

        {retrieveNotice && (
          <div className="px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>{retrieveNotice}</span>
            <button
              type="button"
              onClick={() => setRetrieveNotice(null)}
              aria-label="Dismiss"
              className="bae-close -my-3 -mr-3 text-amber-700 dark:text-amber-300 hover:opacity-80 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Date
            </label>
            <input
              type="date"
              value={growthDate}
              onChange={(e) => setGrowthDate(e.target.value)}
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Time
            </label>
            <input
              type="time"
              value={growthTime}
              onChange={(e) => setGrowthTime(e.target.value)}
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-6">
            <div className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Caregiver
            </div>
            <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
          </div>

          {/* Weight: raw slider + one-row clothes stepper; the saved weight shows on that row (Dec 2026). */}
          <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-3 space-y-2">
            <SliderNumberField
              label="Raw weight"
              unit="kg"
              value={rawWeight}
              onChange={setRawWeight}
              range={{
                ...APP_CONFIG.growthLogSliders.daily.weightKg,
                centre: lastDaily.weight !== null ? lastDaily.weight + (lastClothesKg ?? 0) : null,
              }}
              accentClassName="accent-amber-600"
              compact
            />
            <StepperNumberField
              label="Clothes"
              unit={clothes.unit}
              value={clothes.input}
              onChange={clothes.setInput}
              step={clothes.step}
              start={clothes.toUnit(lastClothesKg)}
              onUnitToggle={clothes.toggleUnit}
              otherUnit={clothes.unit === 'g' ? 'kg' : 'g'}
              trailing={
                netWeight !== null && !scaleError ? (
                  <span
                    className="text-[0.6875rem] text-stone-500 dark:text-stone-400 whitespace-nowrap"
                    aria-label={`Weight saved ${netWeight.toFixed(3)} kg`}
                  >
                    ={' '}
                    <span className="font-bold font-mono text-stone-900 dark:text-white">{netWeight.toFixed(3)}</span>{' '}
                    kg
                  </span>
                ) : null
              }
            />
            {scaleError && (
              <p className="text-[0.6875rem] text-rose-600 dark:text-rose-400" aria-live="polite">
                {scaleError}
              </p>
            )}
          </div>

          {(showLengthField || dailyLength.trim() !== '') && (
            <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-3">
              <SliderNumberField
                label="Length"
                unit="cm"
                value={dailyLength}
                onChange={setDailyLength}
                range={{ ...APP_CONFIG.growthLogSliders.metric.lengthCm, centre: lastDaily.length }}
                accentClassName="accent-amber-600"
                compact
              />
            </div>
          )}

          {(showTempField || temperature.trim() !== '') && (
            <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-3">
              <SliderNumberField
                label="Temperature"
                unit="°C"
                value={temperature}
                onChange={setTemperature}
                range={{ ...APP_CONFIG.growthLogSliders.temperatureC, centre: lastDaily.temp }}
                accentClassName="accent-amber-600"
                compact
                labelExtra={
                  liveTempPreview ? (
                    <span
                      className={`text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full border ${tempBadgeClasses(
                        liveTempPreview.severity
                      )}`}
                    >
                      {liveTempPreview.label}
                    </span>
                  ) : null
                }
              />
            </div>
          )}

          {!(showLengthField || dailyLength.trim() !== '') || !(showTempField || temperature.trim() !== '') ? (
            <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-6 flex flex-wrap gap-2">
              {!(showLengthField || dailyLength.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => setShowLengthField(true)}
                  className="min-h-8 px-3 rounded-full border border-dashed border-stone-300 dark:border-stone-600 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Length
                </button>
              )}
              {!(showTempField || temperature.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => setShowTempField(true)}
                  className="min-h-8 px-3 rounded-full border border-dashed border-stone-300 dark:border-stone-600 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Temperature
                </button>
              )}
            </div>
          ) : null}
        </div>

        {liveTempPreview && liveTempPreview.severity === 'fever' && isBaby && (
          <div
            className={`px-3 py-2.5 rounded-xl border text-xs leading-relaxed ${
              liveTempPreview.urgent
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-900/70 text-rose-900 dark:text-rose-200 font-semibold'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
            }`}
          >
            {liveTempPreview.guidance}{' '}
            <a
              href={APP_CONFIG.clinical.temperatureC.urgentSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 font-normal"
            >
              {APP_CONFIG.clinical.temperatureC.urgentSourceLabel}
            </a>
          </div>
        )}

        {dateCollision && (
          <div
            className={`px-3 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              dateCollision.level === 'duplicate'
                ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200'
                : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-bold">
                  {dateCollision.level === 'duplicate'
                    ? 'Already logged at this date and time: '
                    : 'Another entry at this date and time: '}
                </span>
                <span className="break-words">{dateCollision.summary}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => requestEditGrowth(dateCollision.existing)}
              className="px-2.5 py-1 text-[0.6875rem] font-bold bg-white dark:bg-stone-900 border border-current/25 rounded-lg hover:opacity-85 transition-opacity cursor-pointer shrink-0"
            >
              Edit existing
            </button>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={growthRemark}
              onChange={(e) => setGrowthRemark(e.target.value)}
              aria-label="Remark"
              placeholder="Remark (optional), for example before feed"
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <button
            type="submit"
            disabled={isSavingGrowth}
            className="w-full h-12 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {editingGrowthId !== null ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isSavingGrowth ? 'Saving…' : 'Save'}</span>
          </button>
        </div>

            {growthError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{growthError}</p>
            )}
          </div>
        )}
      </form>
      </GrowthSheetFrame>
      )}

      {/* Latest tiles double as chart tabs (baby profiles) */}
      {isBaby && activeProfile && (
        <GrowthSummaryTiles
          profile={activeProfile}
          measurements={mergedBabyMeasurements}
          unitSystem={unitSystem}
          selected={chartMetric}
          onSelect={setChartMetric}
          latestFittedWeightKg={latestSmoothedWeightKg}
          weightVelocityGramsPerDay={growthInsights.weightVelocityGramsPerDay}
        />
      )}

      {/* Combined "Latest" Card (Weight, Length & Temperature on one row), fetal profiles */}
      {!isBaby && (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
          <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
            Latest
          </h3>
        </div>
        <div className="grid grid-cols-3 divide-x divide-stone-100 dark:divide-stone-800">
          {/* Weight */}
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[0.6875rem] sm:text-xs font-bold text-stone-700 dark:text-stone-200">
                <span className="flex items-center gap-1.5 break-words">
                  <Scale className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="break-words">Weight</span>
                </span>
                {growthInsights.weightPercentile !== null && (
                  <span className="hidden sm:inline-flex text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 shrink-0">
                    {formatPercentile(growthInsights.weightPercentile)}
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestWeightKg !== null
                  ? UnitConverter.formatWeight(growthInsights.latestWeightKg, unitSystem)
                  : '—'}
              </div>
              {latestSmoothedWeightKg !== null && (
                <div className="text-[0.5625rem] sm:text-[0.625rem] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-0.5 break-words">
                  {FITTED_VALUE_CARD_LABEL}: {UnitConverter.formatWeight(latestSmoothedWeightKg, unitSystem)}
                </div>
              )}
              {growthInsights.latestWeightDate && (
                <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                  {growthInsights.latestWeightDate}
                </div>
              )}
              {growthInsights.weightPercentile !== null && (
                <div className="sm:hidden text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {getActiveGrowthStandard().short} {formatPercentile(growthInsights.weightPercentile)}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[0.625rem] sm:text-[0.6875rem] text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="break-words">
                Δ{' '}
                <strong className="text-stone-800 dark:text-stone-200">
                  {growthInsights.weightDeltaGrams !== null
                    ? `${growthInsights.weightDeltaGrams >= 0 ? '+' : ''}${growthInsights.weightDeltaGrams} g`
                    : '—'}
                </strong>
              </span>
              {growthInsights.weightVelocityGramsPerDay !== null && (
                <span
                  title={`Weight velocity (${growthInsights.weightVelocityLookbackDays}d lookback${growthInsights.weightVelocityActualDays ? ` · ${growthInsights.weightVelocityActualDays}d span` : ''})`}
                  className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 break-words"
                >
                  {growthInsights.weightVelocityGramsPerDay >= 0 ? '+' : ''}
                  {growthInsights.weightVelocityGramsPerDay} g/d
                </span>
              )}
            </div>
          </div>

          {/* Length */}
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[0.6875rem] sm:text-xs font-bold text-stone-700 dark:text-stone-200">
                <span className="flex items-center gap-1.5 break-words">
                  <Ruler className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="break-words">Length</span>
                </span>
                {growthInsights.lengthPercentile !== null && (
                  <span className="hidden sm:inline-flex text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full bg-teal-100/80 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 shrink-0">
                    {formatPercentile(growthInsights.lengthPercentile)}
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestLengthCm !== null
                  ? UnitConverter.formatLength(growthInsights.latestLengthCm, unitSystem)
                  : '—'}
              </div>
              {(growthInsights.latestLengthDate || growthInsights.lengthIsFromBirth) && (
                <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                  {growthInsights.lengthIsFromBirth
                    ? growthInsights.latestLengthDate
                      ? `Birth · ${growthInsights.latestLengthDate}`
                      : 'Birth length'
                    : growthInsights.latestLengthDate}
                </div>
              )}
              {growthInsights.lengthPercentile !== null && (
                <div className="sm:hidden text-[0.625rem] font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                  {getActiveGrowthStandard().short} {formatPercentile(growthInsights.lengthPercentile)}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[0.625rem] sm:text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">
              {growthInsights.lengthIsFromBirth ? (
                <span className="text-stone-500 dark:text-stone-400">From birth data</span>
              ) : (
                <>
                  Δ{' '}
                  <strong className="text-stone-800 dark:text-stone-200">
                    {growthInsights.lengthDeltaCm !== null
                      ? `${growthInsights.lengthDeltaCm >= 0 ? '+' : ''}${growthInsights.lengthDeltaCm} cm`
                      : '—'}
                  </strong>
                </>
              )}
            </div>
          </div>

          {/* Temperature */}
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[0.6875rem] sm:text-xs font-bold text-stone-700 dark:text-stone-200">
                <span className="flex items-center gap-1.5 break-words">
                  <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="break-words">Temp</span>
                </span>
                {growthInsights.tempClass && (
                  <span
                    className={`hidden sm:inline-flex text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${tempBadgeClasses(
                      growthInsights.tempClass.severity
                    )}`}
                  >
                    {growthInsights.tempClass.label}
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestTempC !== null
                  ? `${growthInsights.latestTempC.toFixed(1)}°C`
                  : '—'}
                {growthInsights.tempClass && (
                  <span className="hidden sm:inline text-xs font-semibold text-stone-400 ml-1.5">
                    ({growthInsights.tempClass.fahrenheit}°F)
                  </span>
                )}
              </div>
              {growthInsights.latestTempDate && (
                <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                  {growthInsights.latestTempDate}
                </div>
              )}
              {growthInsights.tempClass && (
                <div className="sm:hidden text-[0.625rem] font-bold text-amber-700 dark:text-amber-400 mt-0.5 break-words">
                  {growthInsights.tempClass.label}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[0.625rem] sm:text-[0.6875rem] text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="break-words">
                <strong className="text-stone-800 dark:text-stone-200">
                  {growthInsights.minTempC !== null && growthInsights.maxTempC !== null
                    ? `${growthInsights.minTempC.toFixed(1)}–${growthInsights.maxTempC.toFixed(1)}°C`
                    : '—'}
                </strong>
              </span>
              {growthInsights.feverEpisodes > 0 && (
                <span className="font-semibold text-rose-600 dark:text-rose-400 break-words">
                  {growthInsights.feverEpisodes} fever
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Clinical Reference Chart */}
      {activeProfile?.type === 'baby' ? (
        chartMetric === 'bmi' ? (
          <MiniBmiCard
            profile={activeProfile}
            pediatricMeasurements={activeBabyMeasurements}
            allGrowthRecords={profileGrowthRecords}
            isDark={isDark}
            onOpenLogModal={onOpenLogModal}
          />
        ) : (
          <InteractiveGrowthChart
            profile={activeProfile}
            measurements={mergedBabyMeasurements}
            unitSystem={unitSystem}
            onOpenFormulaModal={onOpenFormulaModal}
            metric={chartMetric}
          />
        )
      ) : activeProfile ? (
        <FetalBiometricsChart
          profile={activeProfile}
          measurements={activeFetalMeasurements}
          unitSystem={unitSystem}
          onOpenFormulaModal={onOpenFormulaModal}
        />
      ) : (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
          <div>
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">
              Add a Profile to Plot WHO / Fetal Percentile Curves
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              Your daily Supabase growth records above are saved and tracked automatically. Add a child or pregnancy profile with date of birth and gender to compute age-calibrated percentile curves.
            </p>
          </div>
          {onOpenProfileModal && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="self-start sm:self-auto px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Profile</span>
            </button>
          )}
        </div>
      )}

      {/* Weight trend insight + temperature (baby profiles) */}
      {isBaby && activeProfile && (
        <>
          <GrowthTrendCard
            profile={activeProfile}
            measurements={mergedBabyMeasurements}
            weightVelocityGramsPerDay={growthInsights.weightVelocityGramsPerDay}
            weightVelocityLookbackDays={growthInsights.weightVelocityLookbackDays}
          />
          <MiniTemperatureCard growthRecords={filteredGrowth} isDark={isDark} />
          <ImmunisationCard />
        </>
      )}

      {!isBaby && (
<>
      {/* Secondary Compact Charts: Length, BMI, Temperature & Cranial */}
      <GrowthSecondaryCharts
        profile={activeProfile}
        babyMeasurements={mergedBabyMeasurements}
        pediatricMeasurements={activeBabyMeasurements}
        fetalMeasurements={activeFetalMeasurements}
        growthRecords={filteredGrowth}
        allGrowthRecords={profileGrowthRecords}
        unitSystem={unitSystem}
        onOpenLogModal={activeProfile ? onOpenLogModal : undefined}
      />
</>
      )}

      {/* History: daily logs and pediatrician visits in one list (baby profiles) */}
      {isBaby && activeProfile && (() => {
        const counts: Record<HistoryKind, number> = {
          daily: filteredGrowth.length,
          visits: activeBabyMeasurements.length,
          immunisation: historyImmunisations.length,
        };
        const total = historyRows.length;
        const totalDays = countDays(historyRows, (r) => r.sortKey.slice(0, 10));
        const canExpand = totalDays > recordDayLimit;
        // Several kinds can be picked; kept in the toggle's order. Empty shows all.
        const pickFilter = (next: HistoryKind[]) => {
          setHistoryFilter(HISTORY_TOGGLE.map((t) => t.id).filter((id) => next.includes(id)));
          setIsHistoryExpanded(false);
        };
        return (
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-4 pt-4 pb-3 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
                <div className="flex items-center gap-1.5">
                  {total > 0 && <UnfoldAllButton folds={historyDayFolds} />}
                  {availableLoggers.length > 1 && (
                    <CaregiverFilter loggers={availableLoggers} value={loggerFilter} onChange={setLoggerFilter} label="Filter records by caregiver" />
                  )}
                </div>
              </div>
              <KindToggle
                label="Show records of"
                className="flex-wrap"
                items={HISTORY_TOGGLE.map((t) => ({ kind: t.kind, label: t.label, count: counts[t.id] }))}
                selected={HISTORY_TOGGLE.filter((t) => historyFilter.includes(t.id)).map((t) => t.kind)}
                onToggle={(kind) => {
                  const id = HISTORY_TOGGLE.find((t) => t.kind === kind)!.id;
                  pickFilter(historyFilter.includes(id) ? historyFilter.filter((f) => f !== id) : [...historyFilter, id]);
                }}
                all={{
                  selected: historyFilter.length === 0,
                  onSelect: () => pickFilter([]),
                  count: counts.daily + counts.visits + counts.immunisation,
                }}
              />
            </div>

            {total === 0 ? (
              <div className="px-6 pb-8 pt-4 text-center text-xs text-stone-500 dark:text-stone-400">
                {historyFilter.length > 1
                  ? 'Nothing of these kinds logged yet.'
                  : historyFilter[0] === 'visits'
                  ? `No pediatrician visits logged yet for ${activeProfile.name}.`
                  : historyFilter[0] === 'daily'
                    ? 'No weights logged yet. Tap Weight to add one.'
                    : historyFilter[0] === 'immunisation'
                      ? 'No vaccines recorded as given yet. Tap Vaccine to add one.'
                      : 'Nothing logged yet. Tap Weight, Vaccine or Visit to add an entry.'}
              </div>
            ) : (
              <div className="border-t border-stone-100 dark:border-stone-800">
                {historyDayGroups.map((g) => (
                  <section key={g.date} aria-label={formatDayLabel(g.date)}>
                    <DayFoldHeading
                      label={formatDayLabel(g.date)}
                      ageLabel={g.ageLabel}
                      count={g.rows.length}
                      open={historyDayFolds.isOpen(g.date)}
                      onToggle={() => historyDayFolds.toggle(g.date)}
                    />
                    {historyDayFolds.isOpen(g.date) && (
                    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {g.rows.slice(0, historyDayFolds.rowLimit(g.date)).map((item) => {
                  if (item.kind === 'daily') {
                    const row = item.row;
                    const recordDateStr = getGrowthRecordDate(row);
                    const tempInfo =
                      row.temperature !== null
                        ? classifyTemperature(row.temperature, getAgeDaysOnDate(recordDateStr, activeProfile.dateOfEvent))
                        : null;
                    return (
                      <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                        <KindTile kind="growth" />
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white">Weight</span>
                            {row.time && (
                              <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{row.time.slice(0, 5)}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                            <span className="truncate">{row.name || 'Daily log'}</span>
                            {row.remark && <RemarkTooltipCell remark={row.remark} />}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">
                            {row.daily_weight !== null ? UnitConverter.formatWeight(row.daily_weight, unitSystem) : '—'}
                          </span>
                          <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">
                            {row.daily_length !== null ? UnitConverter.formatLength(row.daily_length, unitSystem) : ''}
                          </span>
                          {row.temperature !== null && tempInfo && (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-full border font-mono font-bold text-[0.625rem] ${tempBadgeClasses(tempInfo.severity)}`}
                              title={tempInfo.label}
                            >
                              {row.temperature.toFixed(1)}°C
                            </span>
                          )}
                        </div>
                        <div className="flex items-center shrink-0 -mr-1.5">
                          <button
                            type="button"
                            onClick={() => requestEditGrowth(row)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit growth entry"
                            aria-label={`Edit growth entry ${recordDateStr}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              withDeleteConfirm(`growth entry ${recordDateStr}`, () => {
                                void removeGrowthRecord(row.id);
                              })
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete growth entry"
                            aria-label={`Delete growth entry ${recordDateStr}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  }

                  if (item.kind === 'immunisation') {
                    const vaccine = item.record;
                    const date = vaccine.given_date ?? '';
                    const time = '';
                    const title = `${vaccine.vaccine ?? 'Vaccine'}${vaccine.dose_label ? ` · ${vaccine.dose_label}` : ''}`;
                    const detail = [vaccine.place, vaccine.batch ? `Batch ${vaccine.batch}` : null, vaccine.name]
                      .filter(Boolean)
                      .join(' · ');
                    const what = 'vaccine';
                    return (
                      <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                        <KindTile kind={item.kind} />
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white break-words">{title}</span>
                            {time && <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{time}</span>}
                          </div>
                          {(detail || item.record.remark) && (
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                              <span className="min-w-0 break-words">{detail}</span>
                              {item.record.remark && <RemarkTooltipCell remark={item.record.remark} />}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">Given</span>
                        </div>
                        <div className="flex items-center shrink-0 -mr-1.5">
                          <button
                            type="button"
                            onClick={() => requestEditCareRecord({ kind: 'immunisation', record: vaccine })}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title={`Edit ${what}`}
                            aria-label={`Edit ${what} ${title} ${formatDayLabel(date)}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              withDeleteConfirm(`${what} ${title}`, () => {
                                void immunisations.remove(vaccine.id);
                              })
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title={`Delete ${what}`}
                            aria-label={`Delete ${what} ${title} ${formatDayLabel(date)}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  }

                  const m = item.m;
                  const deleteKey = `baby-m-${m.id}`;
                  const extras = [
                    m.lengthCm ? UnitConverter.formatLength(m.lengthCm, unitSystem) : null,
                    m.headCircumferenceCm ? `HC ${UnitConverter.formatLength(m.headCircumferenceCm, unitSystem)}` : null,
                  ].filter(Boolean);
                  return (
                    <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                      <KindTile kind="visit" />
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white">{m.pediatricianVisit ? 'Visit' : 'Checkup'}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                          <span className="truncate">{m.loggedBy || ''}</span>
                          {m.notes && <RemarkTooltipCell remark={m.notes} label="Notes" />}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                        <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">
                          {m.weightKg ? UnitConverter.formatWeight(m.weightKg, unitSystem) : '—'}
                        </span>
                        {extras.length > 0 && (
                          <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{extras.join(' · ')}</span>
                        )}
                      </div>
                      <div className="flex items-center shrink-0 -mr-1.5">
                        {onEditBabyMeasurement && (
                          <button
                            type="button"
                            onClick={() => requestEditBabyMeasurement(m)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit pediatric checkup"
                            aria-label={`Edit pediatric checkup ${m.date}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            withDeleteConfirm(`pediatric checkup ${m.date}`, () => {
                              deleteBabyMeasurement(m.id);
                            })
                          }
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title="Delete pediatric checkup"
                          aria-label={`Delete pediatric checkup ${m.date}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}

                    </ul>
                    )}
                    {historyDayFolds.isOpen(g.date) && <TodayShowAllButton folds={historyDayFolds} date={g.date} count={g.rows.length} />}
                  </section>
                ))}
              </div>
            )}

            {canExpand && (
              <button
                type="button"
                onClick={() => setIsHistoryExpanded((prev) => !prev)}
                aria-expanded={isHistoryExpanded}
                className="w-full px-5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isHistoryExpanded ? `Show latest ${recordDayLimit} days` : `Show all ${totalDays} days`}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isHistoryExpanded ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
        );
      })()}

      {!isBaby && (
<>
      {/* Clinical Measurement Logs & Visit History */}
      {activeProfile && (() => {
        const clinicalTotal =
          activeProfile.type === 'baby'
            ? sortedClinicalBabyMeasurements.length
            : sortedClinicalFetalMeasurements.length;
        const canExpandClinical = clinicalTotal > foldedLogLimit;
        const hiddenClinicalCount = Math.max(0, clinicalTotal - foldedLogLimit);
        return (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
          <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {activeProfile.type === 'baby' ? (
                <Baby className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider break-words">
                  Clinical Measurement Logs &amp; Visit History ({clinicalTotal})
                </h3>
                {canExpandClinical && !isClinicalLogsExpanded && (
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Showing last {foldedLogLimit} of {clinicalTotal} entries
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onOpenLogModal}
                className="text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{activeProfile.type === 'baby' ? 'Add Checkup' : 'Add Ultrasound'}</span>
              </button>
              {canExpandClinical && (
                <button
                  type="button"
                  onClick={() => setIsClinicalLogsExpanded((prev) => !prev)}
                  aria-expanded={isClinicalLogsExpanded}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                >
                  <span>{isClinicalLogsExpanded ? 'Fold' : 'Expand'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isClinicalLogsExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}
            </div>
          </div>

          {activeProfile.type === 'baby' ? (
            sortedClinicalBabyMeasurements.length === 0 ? (
              <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
                No pediatric checkups recorded yet for {activeProfile.name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Caregiver</th>
                      <th className="py-3 px-4">Age</th>
                      <th className="py-3 px-4">Weight</th>
                      <th className="py-3 px-4">Weight percentile</th>
                      <th className="py-3 px-4">Length</th>
                      <th className="py-3 px-4">Head Circ.</th>
                      <th className="py-3 px-4">Notes &amp; Observations</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                    {visibleClinicalBabyMeasurements.map((m) => {
                      const exactAge = computeExactAgeFromBirth(activeProfile.dateOfEvent, m.date);
                      const exactMonths = exactAge ? exactAge.exactMonths : m.ageInMonths;
                      const exactDays = exactAge
                        ? exactAge.totalDays
                        : m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH;
                      const ageLabel = formatAdaptiveAgeFromDays(exactDays, {
                        birthDateStr: activeProfile.dateOfEvent,
                        recordDateStr: m.date,
                      });
                      const weightPct = m.weightKg
                        ? calculatePercentile(m.weightKg, exactMonths, 'weight', activeProfile.gender)
                        : null;
                      const deleteKey = `baby-m-${m.id}`;

                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                        >
                          <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                            {m.date}
                            {m.pediatricianVisit && (
                              <span className="block text-[0.625rem] text-emerald-700 dark:text-emerald-400 font-semibold">
                                Well-child check
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">{m.loggedBy || '—'}</td>
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono">{ageLabel}</td>
                          <td className="py-3.5 px-4 font-mono font-bold whitespace-nowrap">
                            {m.weightKg ? UnitConverter.formatWeight(m.weightKg, unitSystem) : '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {weightPct ? (
                              <span className="font-bold text-emerald-800 dark:text-emerald-400 px-2 py-0.5 rounded-full bg-emerald-100/70 dark:bg-emerald-950/70 border border-emerald-200/60 dark:border-emerald-800/60">
                                {formatPercentile(weightPct.percentile)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                            {m.lengthCm ? UnitConverter.formatLength(m.lengthCm, unitSystem) : '—'}
                          </td>
                          <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                            {m.headCircumferenceCm
                              ? UnitConverter.formatLength(m.headCircumferenceCm, unitSystem)
                              : '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <RemarkTooltipCell remark={m.notes} label="Notes" />
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {onEditBabyMeasurement && (
                                <button
                                  type="button"
                                  onClick={() => requestEditBabyMeasurement(m)}
                                  className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                  title="Confirm to edit measurement"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  withDeleteConfirm('pediatric checkup', () => {
                                    deleteBabyMeasurement(m.id);
                                  })
                                }
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete pediatric checkup"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : sortedClinicalFetalMeasurements.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
              No ultrasound scans logged yet for {activeProfile.name}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Caregiver</th>
                    <th className="py-3 px-4">Gestational Age</th>
                    <th className="py-3 px-4">EFW (Weight)</th>
                    <th className="py-3 px-4">BPD</th>
                    <th className="py-3 px-4">HC</th>
                    <th className="py-3 px-4">AC</th>
                    <th className="py-3 px-4">FL</th>
                    <th className="py-3 px-4">Fundal Ht.</th>
                    <th className="py-3 px-4">Maternal Wt.</th>
                    <th className="py-3 px-4">Clinic / Notes</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                  {visibleClinicalFetalMeasurements.map((m) => {
                    const deleteKey = `fetal-m-${m.id}`;
                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                          {m.date}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">{m.loggedBy || '—'}</td>
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold text-amber-900 dark:text-amber-400">
                          {m.gestationalWeeks}w {m.gestationalDays}d
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
                          {m.efwGrams ? UnitConverter.formatFetalWeight(m.efwGrams, unitSystem) : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.bpdMm ? `${m.bpdMm} mm` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.hcMm ? `${m.hcMm} mm` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.acMm ? `${m.acMm} mm` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.flMm ? `${m.flMm} mm` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.fundalHeightCm ? `${m.fundalHeightCm} cm` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.maternalWeightKg
                            ? unitSystem === 'metric'
                              ? `${m.maternalWeightKg} kg`
                              : `${(m.maternalWeightKg * 2.20462).toFixed(1)} lb`
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <RemarkTooltipCell remark={m.notes || m.scanLocation} label="Clinic / Notes" />
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {onEditFetalMeasurement && (
                              <button
                                type="button"
                                onClick={() => requestEditFetalMeasurement(m)}
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                title="Confirm to edit ultrasound record"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                withDeleteConfirm('ultrasound scan', () => {
                                  deleteFetalMeasurement(m.id);
                                })
                              }
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete ultrasound scan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {canExpandClinical && (
            <button
              type="button"
              onClick={() => setIsClinicalLogsExpanded((prev) => !prev)}
              className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>
                {isClinicalLogsExpanded
                  ? `Fold to last ${foldedLogLimit} entries`
                  : `Expand all ${clinicalTotal} entries (+${hiddenClinicalCount} more)`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isClinicalLogsExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
        );
      })()}

      {/* Logged Daily Growth Table */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Logged Daily Growth Entries ({filteredGrowth.length})
            </h3>
            {filteredGrowth.length > foldedLogLimit && !isDailyGrowthExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {filteredGrowth.length} entries
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CaregiverFilter loggers={availableLoggers} value={loggerFilter} onChange={setLoggerFilter} label="Filter growth records by caregiver" />
            {filteredGrowth.length > foldedLogLimit && (
              <button
                type="button"
                onClick={() => setIsDailyGrowthExpanded((prev) => !prev)}
                aria-expanded={isDailyGrowthExpanded}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                <span>{isDailyGrowthExpanded ? 'Fold' : 'Expand'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isDailyGrowthExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>
        </div>
        {filteredGrowth.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
            No daily growth records logged yet. Use the form above or click Refresh to load from Supabase.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  {activeProfile?.type === 'baby' && <th className="py-3 px-4">Age</th>}
                  <th className="py-3 px-4">Caregiver</th>
                  <th className="py-3 px-4">Daily Weight</th>
                  <th className="py-3 px-4">Daily Length</th>
                  <th className="py-3 px-4">Temperature</th>
                  <th className="py-3 px-4">Remark</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {visibleFilteredGrowth.map((row) => {
                  const tempInfo =
                    row.temperature !== null ? classifyTemperature(row.temperature) : null;
                  const recordDateStr = getGrowthRecordDate(row);
                  const autoAgeLabel =
                    activeProfile?.type === 'baby'
                      ? formatAgeFromBirthDate(activeProfile.dateOfEvent, recordDateStr)
                      : null;
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap font-bold text-stone-900 dark:text-white">
                        <div>
                          <span>{recordDateStr}</span>
                          {row.time && (
                            <span className="ml-1.5 font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400 font-normal">
                              {row.time.slice(0, 5)}
                            </span>
                          )}
                        </div>
                        <div className="text-[0.625rem] font-normal text-stone-500 dark:text-stone-400">
                          {formatDateTime(row.created_at)}
                        </div>
                      </td>
                      {activeProfile?.type === 'baby' && (
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-[0.6875rem] font-semibold text-emerald-800 dark:text-emerald-300">
                          {autoAgeLabel ?? '—'}
                        </td>
                      )}
                      <td className="py-3 px-4 whitespace-nowrap">{row.name || '—'}</td>
                      <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                        {row.daily_weight !== null
                          ? UnitConverter.formatWeight(row.daily_weight, unitSystem)
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {row.daily_length !== null
                          ? UnitConverter.formatLength(row.daily_length, unitSystem)
                          : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {row.temperature !== null && tempInfo ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border font-mono font-bold text-[0.6875rem] ${tempBadgeClasses(
                              tempInfo.severity
                            )}`}
                          >
                            <span>{row.temperature.toFixed(1)}°C</span>
                            <span className="font-sans font-semibold text-[0.625rem]">
                              {tempInfo.label}
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <RemarkTooltipCell remark={row.remark} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => requestEditGrowth(row)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Confirm to edit growth entry"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              withDeleteConfirm('growth entry', () => {
                                void removeGrowthRecord(row.id);
                              })
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete growth entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {filteredGrowth.length > foldedLogLimit && (
          <button
            type="button"
            onClick={() => setIsDailyGrowthExpanded((prev) => !prev)}
            className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              {isDailyGrowthExpanded
                ? `Fold to last ${foldedLogLimit} entries`
                : `Expand all ${filteredGrowth.length} entries (+${filteredGrowth.length - foldedLogLimit} more)`}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isDailyGrowthExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>
</>
      )}

      {/* Confirmation Modal for Editing Growth & Clinical Entries */}
      <EditAuthModal
        isOpen={Boolean(pendingAuthEdit)}
        title={
          pendingAuthEdit?.kind === 'baby'
            ? 'Confirm Edit Paediatric Checkup'
            : pendingAuthEdit?.kind === 'fetal'
              ? 'Confirm Edit Ultrasound Scan'
              : pendingAuthEdit?.kind === 'immunisation'
                ? 'Confirm Edit Vaccine'
                : 'Confirm Edit Growth Entry'
        }
        description={
          pendingAuthEdit?.kind === 'growth'
            ? `Check the box below to edit growth record #${pendingAuthEdit.record.id} (${getGrowthRecordDate(pendingAuthEdit.record)}).`
            : pendingAuthEdit?.kind === 'baby'
              ? `Check the box below to edit paediatric checkup on ${pendingAuthEdit.record.date}.`
              : pendingAuthEdit?.kind === 'fetal'
                ? `Check the box below to edit ultrasound scan on ${pendingAuthEdit.record.date}.`
                : pendingAuthEdit?.kind === 'immunisation'
                  ? `Check the box below to edit ${pendingAuthEdit.record.vaccine ?? 'the vaccine'} given on ${pendingAuthEdit.record.given_date ?? ''}.`
                  : undefined
        }
        onClose={() => setPendingAuthEdit(null)}
        onAuthenticated={() => {
          if (!pendingAuthEdit) return;
          const target = pendingAuthEdit;
          setPendingAuthEdit(null);
          if (target.kind === 'growth') {
            applyEditGrowth(target.record);
          } else if (target.kind === 'baby') {
            onEditBabyMeasurement?.(target.record);
          } else if (target.kind === 'fetal') {
            onEditFetalMeasurement?.(target.record);
          } else {
            requestRecordEdit(target);
          }
        }}
      />

      <AskGeminiModal
        isOpen={isAskGeminiOpen}
        onClose={() => setIsAskGeminiOpen(false)}
        focus="growth"
      />
    </div>
  );
};
