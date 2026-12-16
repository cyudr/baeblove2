import React, { useState, useMemo, useEffect, useRef } from 'react';
import { requestQuickLog, useQuickLogIntent } from '../../lib/quickLogIntent';
import { MedicineCard } from './growth/MedicineCard';
import { ImmunisationCard } from './growth/ImmunisationCard';
import { matchesCaregiverFilter } from '../../utils/caregiver';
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
import { RemarkTooltipCell } from '../common/RemarkTooltipCell';
import type { BabyMeasurement, FetalMeasurement, GrowthRecord, HealthRecord, ImmunisationRecord } from '../../types';
import { GrowthNowStrip } from './growth/GrowthNowStrip';
import { KindToggle } from '../common/KindToggle';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { requestRecordEdit } from '../../lib/recordEditIntent';
import { formatDayLabel } from '../../utils/dayLabel';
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
  Filter,
  RotateCcw,
  Lock,
  ChevronDown,
  AlertTriangle,
  Baby,
  HeartPulse,
  Stethoscope,
} from 'lucide-react';
import { CaregiverChips } from '../common/CaregiverChips';

type HistoryFilter = 'all' | 'daily' | 'visits' | 'medicine' | 'immunisation';

type HistoryRow =
  | { kind: 'daily'; key: string; sortKey: string; row: GrowthRecord }
  | { kind: 'visit'; key: string; sortKey: string; m: BabyMeasurement }
  | { kind: 'medicine'; key: string; sortKey: string; record: HealthRecord }
  | { kind: 'immunisation'; key: string; sortKey: string; record: ImmunisationRecord };

/** Records toggle: each filter shown with its data kind's name, icon and colour. */
const HISTORY_TOGGLE: Array<{ id: Exclude<HistoryFilter, 'all'>; kind: DataKind; label: string }> = [
  { id: 'daily', kind: 'growth', label: 'Measurements' },
  { id: 'visits', kind: 'visit', label: 'Visits' },
  { id: 'medicine', kind: 'medicine', label: 'Medicine' },
  { id: 'immunisation', kind: 'immunisation', label: 'Immunisations' },
];

const KindTileLarge: React.FC<{ kind: DataKind }> = ({ kind }) => {
  const style = DATA_KINDS[kind];
  const Icon = style.icon;
  return (
    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${style.soft} ${style.text}`} aria-hidden="true">
      <Icon className="w-5 h-5" />
    </span>
  );
};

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
  return d.toLocaleString(undefined, {
    month: 'short',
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
  | { kind: 'medicine'; record: HealthRecord }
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
    health,
    immunisations,
  } = useApp();
  const isDark = theme === 'dark';
  const isBaby = activeProfile?.type === 'baby';

  // Redesigned baby layout: tiles pick the chart metric; one Log menu; merged history list
  const [chartMetric, setChartMetric] = useState<GrowthTileMetric>('weight');
  const [isLogMenuOpen, setIsLogMenuOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const logFormRef = useRef<HTMLFormElement | null>(null);
  const logMenuRef = useRef<HTMLDivElement | null>(null);

  const [loggerFilter, setLoggerFilter] = useState<string>('all');

  // Growth form state (`name` column = person logging the info; `profile_id` = active profile from entries)
  const [editingGrowthId, setEditingGrowthId] = useState<number | null>(null);
  const [growthDate, setGrowthDate] = useState<string>(getCurrentDateStr);
  const [growthTime, setGrowthTime] = useState<string>(getCurrentTimeStr);
  const [loggedBy, setLoggedBy] = useState<string>('');
  const [dailyWeight, setDailyWeight] = useState<string>('');
  const [dailyLength, setDailyLength] = useState<string>('');
  const [temperature, setTemperature] = useState<string>('');
  const [growthRemark, setGrowthRemark] = useState<string>('');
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

  useEffect(() => {
    setLoggerFilter('all');
    setIsClinicalLogsExpanded(false);
    setIsDailyGrowthExpanded(false);
    setIsHistoryExpanded(false);
    setHistoryFilter('all');
  }, [activeProfile?.id]);

  // Close the Log menu on outside tap or Escape
  useEffect(() => {
    if (!isLogMenuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (logMenuRef.current && !logMenuRef.current.contains(e.target as Node)) {
        setIsLogMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLogMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isLogMenuOpen]);

  const openDailyLogForm = () => {
    setIsLogMenuOpen(false);
    setIsLogCardExpanded(true);
    window.requestAnimationFrame(() => {
      logFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // Quick log "Weight" or "Temperature" from any tab opens the daily log form.
  useQuickLogIntent(['weight', 'temperature'], () => openDailyLogForm());

  useEffect(() => {
    if (!initialEditRecord) return;
    setEditingGrowthId(initialEditRecord.id);
    setGrowthDate(getGrowthRecordDate(initialEditRecord));
    setGrowthTime(initialEditRecord.time ? initialEditRecord.time.slice(0, 5) : '');
    setLoggedBy(initialEditRecord.name ?? '');
    setDailyWeight(
      initialEditRecord.daily_weight !== null ? String(initialEditRecord.daily_weight) : ''
    );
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

  const availableLoggers = useMemo(() => {
    const set = new Set<string>();
    for (const g of profileGrowthRecords) {
      if (g.name?.trim()) set.add(g.name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [profileGrowthRecords]);

  const filteredGrowth = useMemo(() => {
    if (loggerFilter === 'all') return profileGrowthRecords;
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

  // Medicine doses and given vaccines for Records, following the caregiver filter.
  const historyMedicine = useMemo(
    () =>
      health.activeRecords.filter(
        (r) =>
          (r.kind ?? 'medicine') === 'medicine' &&
          r.date &&
          (r.medicine ?? '').trim() &&
          (loggerFilter === 'all' || matchesCaregiverFilter(r.name, loggerFilter))
      ),
    [health.activeRecords, loggerFilter]
  );
  const historyImmunisations = useMemo(
    () =>
      immunisations.activeRecords.filter(
        (r) => r.given_date && (loggerFilter === 'all' || matchesCaregiverFilter(r.name, loggerFilter))
      ),
    [immunisations.activeRecords, loggerFilter]
  );

  // Daily growth rows, pediatrician visits, medicine and vaccines in one newest-first list (baby profiles)
  const historyRows = useMemo<HistoryRow[]>(() => {
    if (!isBaby) return [];
    const rows: HistoryRow[] = [];
    if (historyFilter !== 'visits') {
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
    if (historyFilter === 'all' || historyFilter === 'visits') {
      for (const m of activeBabyMeasurements) {
        rows.push({ kind: 'visit', key: `v-${m.id}`, sortKey: `${(m.date ?? '').slice(0, 10)}T00:00`, m });
      }
    }
    if (historyFilter === 'all' || historyFilter === 'medicine') {
      for (const record of historyMedicine) {
        rows.push({ kind: 'medicine', key: `h-${record.id}`, sortKey: `${record.date}T${(record.time ?? '').slice(0, 5) || '00:00'}`, record });
      }
    }
    if (historyFilter === 'all' || historyFilter === 'immunisation') {
      for (const record of historyImmunisations) {
        rows.push({ kind: 'immunisation', key: `i-${record.id}`, sortKey: `${record.given_date}T00:00`, record });
      }
    }
    return rows.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [isBaby, historyFilter, filteredGrowth, activeBabyMeasurements, historyMedicine, historyImmunisations]);

  const visibleHistoryRows = useMemo(
    () => (isHistoryExpanded ? historyRows : historyRows.slice(0, foldedLogLimit)),
    [historyRows, isHistoryExpanded, foldedLogLimit]
  );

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
    setDailyWeight('');
    setDailyLength('');
    setTemperature('');
    setGrowthRemark('');
    setGrowthError(null);
    setRetrieveNotice(null);
  };

  const handleRetrieveLastGrowth = () => {
    if (!latestGrowthRecord) return;
    setEditingGrowthId(null);
    setGrowthDate(getCurrentDateStr());
    setGrowthTime(getCurrentTimeStr());
    setLoggedBy(latestGrowthRecord.name ?? '');
    setDailyWeight(
      latestGrowthRecord.daily_weight !== null ? String(latestGrowthRecord.daily_weight) : ''
    );
    setDailyLength(
      latestGrowthRecord.daily_length !== null ? String(latestGrowthRecord.daily_length) : ''
    );
    setTemperature(
      latestGrowthRecord.temperature !== null ? String(latestGrowthRecord.temperature) : ''
    );
    setGrowthRemark(latestGrowthRecord.remark ?? '');
    setGrowthError(null);
    setRetrieveNotice(
      `Loaded values from last entry (${getGrowthRecordDate(latestGrowthRecord)}) as a new log.`
    );
  };

  const applyEditGrowth = (row: GrowthRecord) => {
    setEditingGrowthId(row.id);
    setGrowthDate(getGrowthRecordDate(row));
    setGrowthTime(row.time ? row.time.slice(0, 5) : '');
    setLoggedBy(row.name ?? '');
    setDailyWeight(row.daily_weight !== null ? String(row.daily_weight) : '');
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

  /** Medicine and vaccine rows open the form of the card that logged them. */
  const requestEditCareRecord = (
    target: { kind: 'medicine'; record: HealthRecord } | { kind: 'immunisation'; record: ImmunisationRecord }
  ) => {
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

    const parsedWeight = dailyWeight.trim() !== '' ? parseFloat(dailyWeight) : null;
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
      }
    } finally {
      setIsSavingGrowth(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact header with one Log menu (baby profiles) */}
      {isBaby && activeProfile && (
        <div className="flex items-center gap-2.5 px-1 pt-1">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold text-stone-900 dark:text-white">Growth</h2>
            <p className="text-[0.8125rem] text-stone-500 dark:text-stone-400 break-words">
              {activeProfile.name}
              {(() => {
                const age = formatProfileAge(activeProfile);
                return age ? <span className="font-mono">{` · ${age}`}</span> : '';
              })()}
              {` · ${getActiveGrowthStandard().short} `}
              {activeProfile.gender === 'boy' ? 'boys' : 'girls'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAskGeminiOpen(true)}
            aria-label="Ask Gemini about growth"
            title="Ask Gemini"
            className="ml-auto w-11 h-11 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Sparkles className="w-4.5 h-4.5" />
          </button>
          <div ref={logMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsLogMenuOpen((prev) => !prev)}
              aria-expanded={isLogMenuOpen}
              aria-haspopup="menu"
              className="h-11 px-4 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Log</span>
            </button>
            {isLogMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] z-30 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-2xl shadow-xl p-1.5 flex flex-col gap-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={openDailyLogForm}
                  className="text-left rounded-xl p-2.5 flex items-center gap-3 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Scale className="w-5 h-5" />
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm font-bold text-stone-900 dark:text-white">Daily weigh-in</span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">Weight, length, temperature at home</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsLogMenuOpen(false);
                    onOpenLogModal();
                  }}
                  className="text-left rounded-xl p-2.5 flex items-center gap-3 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center shrink-0">
                    <Stethoscope className="w-5 h-5" />
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm font-bold text-stone-900 dark:text-white">Pediatrician visit</span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      Clinic weight, length, head. Shown in black, not smoothed
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsLogMenuOpen(false);
                    requestQuickLog('medicine');
                  }}
                  className="text-left rounded-xl p-2.5 flex items-center gap-3 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  <KindTileLarge kind="medicine" />
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm font-bold text-stone-900 dark:text-white">Medicine dose</span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">Dose, waiting time until the next one</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsLogMenuOpen(false);
                    requestQuickLog('immunisation');
                  }}
                  className="text-left rounded-xl p-2.5 flex items-center gap-3 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  <KindTileLarge kind="immunisation" />
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm font-bold text-stone-900 dark:text-white">Immunisation</span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">Mark vaccines as given, or add another vaccine</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Now: next medicine dose and next vaccines (baby profiles) */}
      {isBaby && activeProfile && <GrowthNowStrip />}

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
      <form
        ref={logFormRef}
        onSubmit={handleSaveGrowth}
        onInput={resetGrowthAutoFold}
        onFocusCapture={resetGrowthAutoFold}
        onPointerDownCapture={resetGrowthAutoFold}
        className="scroll-mt-20 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
      >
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

        {isLogCardExpanded && (
          <div className="p-5 md:p-6 space-y-4">
            {(latestGrowthRecord || editingGrowthId !== null) && (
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
          <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-6">
            <div className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Caregiver
            </div>
            <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
          </div>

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

          <div className="min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Daily Weight (kg)
            </label>
            <input
              type="number"
              step="0.001"
              min="0"
              value={dailyWeight}
              onChange={(e) => setDailyWeight(e.target.value)}
              placeholder="e.g. 6.455"
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Daily Length (cm)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={dailyLength}
              onChange={(e) => setDailyLength(e.target.value)}
              placeholder="e.g. 62.5"
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Temperature (°C)
              </label>
              {liveTempPreview && (
                <span
                  className={`text-[0.625rem] font-bold px-1.5 py-0.2 rounded-full border ${tempBadgeClasses(
                    liveTempPreview.severity
                  )}`}
                >
                  {liveTempPreview.label}
                </span>
              )}
            </div>
            <input
              type="number"
              step="0.1"
              min="30"
              max="45"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              placeholder="e.g. 36.8"
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>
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
                    ? 'Duplicate entry detected (same date & time): '
                    : 'Conflicting entry at same date & time: '}
                </span>
                <span className="break-words">{dateCollision.summary}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => requestEditGrowth(dateCollision.existing)}
              className="px-2.5 py-1 text-[0.6875rem] font-bold bg-white dark:bg-stone-900 border border-current/25 rounded-lg hover:opacity-85 transition-opacity cursor-pointer shrink-0"
            >
              Edit Existing
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-end">
          <div className="flex-1 min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Remark
            </label>
            <input
              type="text"
              value={growthRemark}
              onChange={(e) => setGrowthRemark(e.target.value)}
              placeholder="Optional notes (e.g. morning weigh-in before feed, post-vaccine check)"
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <button
            type="submit"
            disabled={isSavingGrowth}
            className="px-5 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {editingGrowthId !== null ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>
              {isSavingGrowth
                ? 'Saving...'
                : editingGrowthId !== null
                  ? 'Update Entry'
                  : 'Save Growth'}
            </span>
          </button>
        </div>

            {growthError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{growthError}</p>
            )}
          </div>
        )}
      </form>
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
                    {growthInsights.weightPercentile}th %ile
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
                <div className="text-[0.625rem] text-stone-400 dark:text-stone-500 mt-0.5 break-words">
                  {growthInsights.latestWeightDate}
                </div>
              )}
              {growthInsights.weightPercentile !== null && (
                <div className="sm:hidden text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {getActiveGrowthStandard().short} {growthInsights.weightPercentile}th %ile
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
                    {growthInsights.lengthPercentile}th %ile
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestLengthCm !== null
                  ? UnitConverter.formatLength(growthInsights.latestLengthCm, unitSystem)
                  : '—'}
              </div>
              {(growthInsights.latestLengthDate || growthInsights.lengthIsFromBirth) && (
                <div className="text-[0.625rem] text-stone-400 dark:text-stone-500 mt-0.5 break-words">
                  {growthInsights.lengthIsFromBirth
                    ? growthInsights.latestLengthDate
                      ? `Birth · ${growthInsights.latestLengthDate}`
                      : 'Birth length'
                    : growthInsights.latestLengthDate}
                </div>
              )}
              {growthInsights.lengthPercentile !== null && (
                <div className="sm:hidden text-[0.625rem] font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                  {getActiveGrowthStandard().short} {growthInsights.lengthPercentile}th %ile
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
                <div className="text-[0.625rem] text-stone-400 dark:text-stone-500 mt-0.5 break-words">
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
          <MedicineCard />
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
        const counts: Record<Exclude<HistoryFilter, 'all'>, number> = {
          daily: filteredGrowth.length,
          visits: activeBabyMeasurements.length,
          medicine: historyMedicine.length,
          immunisation: historyImmunisations.length,
        };
        const total = historyRows.length;
        const canExpand = total > foldedLogLimit;
        const pickFilter = (id: HistoryFilter) => {
          setHistoryFilter(id);
          setIsHistoryExpanded(false);
        };
        return (
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-4 pt-4 pb-3 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
                {availableLoggers.length > 1 && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs">
                    <Filter className="w-3.5 h-3.5 text-stone-400" />
                    <select
                      aria-label="Filter records by caregiver"
                      value={loggerFilter}
                      onChange={(e) => setLoggerFilter(e.target.value)}
                      className="bg-transparent text-stone-700 dark:text-stone-200 font-semibold focus:outline-hidden cursor-pointer max-w-[9rem]"
                    >
                      <option value="all" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100">All caregivers</option>
                      {availableLoggers.map((n) => (
                        <option key={n} value={n} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100">
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <KindToggle
                label="Show records of"
                className="flex-wrap"
                items={HISTORY_TOGGLE.map((t) => ({ kind: t.kind, label: t.label, count: counts[t.id] }))}
                selected={historyFilter === 'all' ? [] : [HISTORY_TOGGLE.find((t) => t.id === historyFilter)!.kind]}
                onToggle={(kind) => pickFilter(HISTORY_TOGGLE.find((t) => t.kind === kind)!.id)}
                all={{
                  selected: historyFilter === 'all',
                  onSelect: () => pickFilter('all'),
                  count: counts.daily + counts.visits + counts.medicine + counts.immunisation,
                }}
              />
            </div>

            {total === 0 ? (
              <div className="px-6 pb-8 pt-4 text-center text-xs text-stone-500 dark:text-stone-400">
                {historyFilter === 'visits'
                  ? `No pediatrician visits logged yet for ${activeProfile.name}.`
                  : historyFilter === 'daily'
                    ? 'No daily growth logs yet. Tap Log to add one.'
                    : historyFilter === 'medicine'
                      ? 'No medicine doses logged yet. Tap Log, then Medicine dose.'
                      : historyFilter === 'immunisation'
                        ? 'No vaccines recorded as given yet. Tap Log, then Immunisation.'
                        : 'Nothing logged yet. Tap Log to add a weigh-in, a visit, a medicine dose or a vaccine.'}
              </div>
            ) : (
              <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
                {visibleHistoryRows.map((item) => {
                  if (item.kind === 'daily') {
                    const row = item.row;
                    const recordDateStr = getGrowthRecordDate(row);
                    const tempInfo =
                      row.temperature !== null
                        ? classifyTemperature(row.temperature, getAgeDaysOnDate(recordDateStr, activeProfile.dateOfEvent))
                        : null;
                    const ageLabel = formatAgeFromBirthDate(activeProfile.dateOfEvent, recordDateStr);
                    return (
                      <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                        <KindTile kind="growth" />
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[0.8125rem] font-bold text-stone-900 dark:text-white">{formatDayLabel(recordDateStr)}</span>
                            {row.time && (
                              <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{row.time.slice(0, 5)}</span>
                            )}
                            {ageLabel && <span className="text-[0.6875rem] text-emerald-800 dark:text-emerald-300 font-semibold">{ageLabel}</span>}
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
                            className="p-2 text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit growth entry"
                            aria-label={`Edit growth entry ${recordDateStr}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {pendingDeleteId === row.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingDeleteId(null);
                                void removeGrowthRecord(row.id);
                              }}
                              className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(row.id)}
                              className="p-2 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete growth entry"
                              aria-label={`Delete growth entry ${recordDateStr}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  }

                  if (item.kind === 'medicine' || item.kind === 'immunisation') {
                    const isDose = item.kind === 'medicine';
                    const date = isDose ? item.record.date ?? '' : (item as { record: ImmunisationRecord }).record.given_date ?? '';
                    const time = isDose ? (item.record as HealthRecord).time?.slice(0, 5) ?? '' : '';
                    const ageLabel = formatAgeFromBirthDate(activeProfile.dateOfEvent, date);
                    const dose = isDose ? (item.record as HealthRecord) : null;
                    const vaccine = isDose ? null : (item.record as ImmunisationRecord);
                    const title = dose ? dose.medicine ?? 'Medicine' : `${vaccine!.vaccine ?? 'Vaccine'}${vaccine!.dose_label ? ` · ${vaccine!.dose_label}` : ''}`;
                    const detail = (dose ? [dose.name] : [vaccine!.place, vaccine!.batch ? `Batch ${vaccine!.batch}` : null, vaccine!.name])
                      .filter(Boolean)
                      .join(' · ');
                    const doseText =
                      dose && dose.dose !== null && dose.dose !== undefined
                        ? `${dose.dose} ${dose.dose === 1 && dose.dose_unit === 'drops' ? 'drop' : dose.dose_unit ?? ''}`.trim()
                        : '';
                    const what = isDose ? 'medicine dose' : 'vaccine';
                    return (
                      <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                        <KindTile kind={item.kind} />
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[0.8125rem] font-bold text-stone-900 dark:text-white">{formatDayLabel(date)}</span>
                            {time && <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{time}</span>}
                            {ageLabel && <span className="text-[0.6875rem] text-emerald-800 dark:text-emerald-300 font-semibold">{ageLabel}</span>}
                          </div>
                          <div className="text-xs font-semibold text-stone-800 dark:text-stone-100 break-words">{title}</div>
                          {(detail || item.record.remark) && (
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                              <span className="min-w-0 break-words">{detail}</span>
                              {item.record.remark && <RemarkTooltipCell remark={item.record.remark} />}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">{isDose ? doseText || '—' : 'Given'}</span>
                        </div>
                        <div className="flex items-center shrink-0 -mr-1.5">
                          <button
                            type="button"
                            onClick={() => requestEditCareRecord(dose ? { kind: 'medicine', record: dose } : { kind: 'immunisation', record: vaccine! })}
                            className="p-2 text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title={`Edit ${what}`}
                            aria-label={`Edit ${what} ${title} ${formatDayLabel(date)}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {pendingClinicalDeleteKey === item.key ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingClinicalDeleteKey(null);
                                if (dose) void health.remove(dose.id);
                                else void immunisations.remove(vaccine!.id);
                              }}
                              className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingClinicalDeleteKey(item.key)}
                              className="p-2 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title={`Delete ${what}`}
                              aria-label={`Delete ${what} ${title} ${formatDayLabel(date)}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  }

                  const m = item.m;
                  const exactAge = computeExactAgeFromBirth(activeProfile.dateOfEvent, m.date);
                  const exactDays = exactAge ? exactAge.totalDays : m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH;
                  const ageLabel = formatAdaptiveAgeFromDays(exactDays, {
                    birthDateStr: activeProfile.dateOfEvent,
                    recordDateStr: m.date,
                  });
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
                          <span className="text-[0.8125rem] font-bold text-stone-900 dark:text-white">{formatDayLabel(m.date.slice(0, 10))}</span>
                          <span className="text-[0.6875rem] text-emerald-800 dark:text-emerald-300 font-semibold">{ageLabel}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                          <span className="shrink-0 text-[0.625rem] font-bold text-white dark:text-stone-900 bg-stone-900 dark:bg-stone-100 px-1.5 py-0.5 rounded-full">
                            {m.pediatricianVisit ? 'Visit' : 'Checkup'}
                          </span>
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
                            className="p-2 text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit pediatric checkup"
                            aria-label={`Edit pediatric checkup ${m.date}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {pendingClinicalDeleteKey === deleteKey ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingClinicalDeleteKey(null);
                              deleteBabyMeasurement(m.id);
                            }}
                            className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingClinicalDeleteKey(deleteKey)}
                            className="p-2 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete pediatric checkup"
                            aria-label={`Delete pediatric checkup ${m.date}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {canExpand && (
              <button
                type="button"
                onClick={() => setIsHistoryExpanded((prev) => !prev)}
                aria-expanded={isHistoryExpanded}
                className="w-full px-5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isHistoryExpanded ? `Show latest ${foldedLogLimit}` : `Show all ${total}`}</span>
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
                      <th className="py-3 px-4">Weight %ile</th>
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
                                {weightPct.percentile}th %ile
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
                                  className="p-1.5 text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                  title="Confirm to edit measurement"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {pendingClinicalDeleteKey === deleteKey ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingClinicalDeleteKey(null);
                                    deleteBabyMeasurement(m.id);
                                  }}
                                  className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingClinicalDeleteKey(deleteKey)}
                                  className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                  title="Delete pediatric checkup"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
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
                                className="p-1.5 text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                title="Confirm to edit ultrasound record"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {pendingClinicalDeleteKey === deleteKey ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingClinicalDeleteKey(null);
                                  deleteFetalMeasurement(m.id);
                                }}
                                className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingClinicalDeleteKey(deleteKey)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete ultrasound scan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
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
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs transition-colors">
              <Filter className="w-3.5 h-3.5 text-stone-400" />
              <select
                aria-label="Filter growth records by caregiver"
                value={loggerFilter}
                onChange={(e) => setLoggerFilter(e.target.value)}
                className="bg-transparent text-stone-700 dark:text-stone-200 font-semibold focus:outline-hidden cursor-pointer"
              >
                <option value="all" className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100">All Caregivers</option>
                {availableLoggers.map((n) => (
                  <option key={n} value={n} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100">
                    {n}
                  </option>
                ))}
              </select>
            </div>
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
                        <div className="text-[0.625rem] font-normal text-stone-400 dark:text-stone-500">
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
                            className="p-1.5 text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Confirm to edit growth entry"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {pendingDeleteId === row.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingDeleteId(null);
                                void removeGrowthRecord(row.id);
                              }}
                              className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(row.id)}
                              className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete growth entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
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
              : pendingAuthEdit?.kind === 'medicine'
                ? 'Confirm Edit Dose'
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
                : pendingAuthEdit?.kind === 'medicine'
                  ? `Check the box below to edit the ${pendingAuthEdit.record.medicine ?? 'medicine'} dose from ${pendingAuthEdit.record.date ?? ''} ${(pendingAuthEdit.record.time ?? '').slice(0, 5)}.`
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
