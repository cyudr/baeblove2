import { isDiaperAhead } from '../common/LinkedDiaperFields';
import { DATE_AHEAD_ERROR, DIAPER_AHEAD_ERROR, START_AHEAD_ERROR, isAhead } from '../../utils/timeChecks';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { requestQuickLog, useQuickLogIntent } from '../../lib/quickLogIntent';
import { ImmunisationCard } from './growth/ImmunisationCard';
import { DoctorQuestionsCard } from './growth/DoctorQuestionsCard';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import { APP_CONFIG } from '../../appConfig';
import { formatProfileAge } from '../../utils/stageTimeline';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import { getActiveGrowthStandard } from '../../data/growthStandards';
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
  formatAgeFromBirthDate,
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../utils/ageCalculator';
import {
  computeSmoothedWeightTimeline,
  computeWeightGain,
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
import {
  emptyLinkedDiaper,
  hasDiaper,
  useSaveLinkedDiaper,
  type LinkedDiaperDraft,
} from '../common/LinkedDiaperFields';
import { TabHeader } from '../common/TabHeader';
import type { BabyMeasurement, FetalMeasurement, GrowthRecord, ImmunisationRecord } from '../../types';
import { GrowthNowStrip } from './growth/GrowthNowStrip';
import { DATA_KINDS } from '../../lib/dataKinds';
import { RECORD_EDIT_TAB, requestRecordEdit } from '../../lib/recordEditIntent';
import { formatDayLabel } from '../../utils/dayLabel';
import { limitToDays, useDayFolds } from '../common/RecordDayFold';
import {
  Scale,
  Plus,
  Lock,
} from 'lucide-react';
import { useClothesWeight } from '../../hooks/useClothesWeight';
import { computeNetWeight } from '../../utils/growthScale';
import {
  type HistoryKind,
  type HistoryRow,
} from './growth/growthTabShared';
import { GrowthLogSheet } from './growth/GrowthLogSheet';
import { GrowthLatestCard } from './growth/GrowthLatestCard';
import { GrowthRecordsCard } from './growth/GrowthRecordsCard';
import { GrowthVisitLogsCard } from './growth/GrowthVisitLogsCard';
import { GrowthDailyTableCard } from './growth/GrowthDailyTableCard';
import { scrollAppToTop } from '../../utils/appScroll';

interface GrowthTabViewProps {
  /** Measures (charts and records) or Health (vaccines, questions for the doctor; baby profiles only). */
  section: 'measures' | 'health';
  /** The Growth tab's sub tabs, shown under the title. */
  subTabs?: React.ReactNode;
  onNavigateTab: (tab: string) => void;
  onAskGemini: () => void;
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
  section,
  subTabs,
  onNavigateTab,
  onAskGemini,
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
  const showMeasures = section === 'measures' || !isBaby;
  const showHealth = section === 'health' && isBaby;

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
  // Diaper changed with this measure: its own routine row, linked to the growth row (Dec 2026).
  const [diaper, setDiaper] = useState<LinkedDiaperDraft>(emptyLinkedDiaper);
  const saveLinkedDiaper = useSaveLinkedDiaper();
  // Length and temperature rows stay hidden behind chips until tapped or filled (compact form, Dec 2026).
  const [showLengthField, setShowLengthField] = useState(false);
  const [showTempField, setShowTempField] = useState(false);
  const [growthError, setGrowthError] = useState<string | null>(null);
  const [retrieveNotice, setRetrieveNotice] = useState<string | null>(null);
  const [isSavingGrowth, setIsSavingGrowth] = useState(false);

  const [pendingAuthEdit, setPendingAuthEdit] = useState<PendingAuthEdit | null>(null);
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

  // Quick log "Measure" or "Temperature" from any tab opens the daily log form.
  useQuickLogIntent(['weight', 'temperature'], (kind) => {
    if (kind === 'temperature') setShowTempField(true);
    openDailyLogForm();
  });
  // The Visit kind in the Growth log toggle opens the pediatrician visit form.
  useQuickLogIntent(['visit'], () => onOpenLogModal());

  /** The vaccine form lives in the Vaccines card on Health, which opens it once it is on screen. */
  const openVaccineForm = () => {
    onNavigateTab('growth-health');
    requestQuickLog('immunisation');
  };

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
    setDiaper(emptyLinkedDiaper());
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

  // The fitted weight and the gain describe the baby, so they do not follow the caregiver filter of Records.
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
  const weightGain = useMemo(
    () => computeWeightGain(smoothedWeightTimeline, activeGrowthFormulaConfig.velocityDays),
    [smoothedWeightTimeline, activeGrowthFormulaConfig.velocityDays]
  );

  const growthInsights = useMemo(
    () => interpretGrowthTable(filteredGrowth, activeProfile, weightGain),
    [filteredGrowth, activeProfile, weightGain]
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
    setDiaper(emptyLinkedDiaper());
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
    setDiaper(emptyLinkedDiaper());
    setGrowthError(null);
    setRetrieveNotice(null);
    setIsLogCardExpanded(true);
    window.requestAnimationFrame(() => {
      if (logFormRef.current) {
        logFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        scrollAppToTop({ behavior: 'smooth' });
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
      onNavigateTab(RECORD_EDIT_TAB[target.kind]);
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

    if (isAhead(growthDate, growthTime)) {
      setGrowthError(growthTime ? START_AHEAD_ERROR : DATE_AHEAD_ERROR);
      return;
    }
    if (isDiaperAhead(diaper, { startDate: growthDate, endDate: growthDate, endTime: growthTime })) {
      setGrowthError(DIAPER_AHEAD_ERROR);
      return;
    }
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
      setGrowthError(
        hasDiaper(diaper)
          ? 'Enter a measurement too (weight, length, temperature, or remark). To log only a diaper, use Diaper in Routine.'
          : 'Enter at least one measurement (weight, length, temperature, or remark).'
      );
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
        const recordId = editingGrowthId ?? res.record?.id ?? null;
        const diaperProblem =
          isBaby && recordId !== null
            ? await saveLinkedDiaper(
                diaper,
                { table: 'growth', id: recordId },
                { startDate: growthDate, endDate: growthDate, endTime: growthTime },
                loggedBy
              )
            : null;
        if (diaperProblem) {
          // The measure is saved: keep the form open on it, so a retry does not log it twice.
          setEditingGrowthId(recordId);
          setGrowthError(`The measure was saved. ${diaperProblem}`);
          return;
        }
        resetGrowthForm(editingGrowthId === null);
        if (isBaby) setIsLogCardExpanded(false);
      }
    } finally {
      setIsSavingGrowth(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact header; the log tiles under it open the measure, vaccine and visit forms */}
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
          onAskGemini={onAskGemini}
          subTabs={subTabs}
        />
      )}

      {/* Now: next vaccines (baby profiles); the next medicine dose is in Routine */}
      {isBaby && activeProfile && <GrowthNowStrip kinds={['immunisation']} onNavigate={onNavigateTab} />}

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
                  kind === 'growth' ? openDailyLogForm() : kind === 'visit' ? onOpenLogModal() : openVaccineForm()
                }
                className={`h-[4.5rem] min-w-0 rounded-2xl border flex flex-col items-center justify-center gap-1 text-sm font-bold shadow-xs transition-opacity hover:opacity-90 cursor-pointer ${style.solid}`}
              >
                <Icon className="w-5 h-5" />
                {style.label}
              </button>
            );
          })}
          {showMeasures && latestGrowthRecord && (
            <div className="col-span-3 flex justify-end px-1">
              <button
                type="button"
                onClick={() => requestEditGrowth(latestGrowthRecord)}
                className="min-h-9 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer"
                title="Edit the latest measure"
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
      <TabHeader
        title="Growth"
        subtitle={activeProfile ? `${activeProfile.name} · ${formatProfileAge(activeProfile) ?? ''}`.replace(/ · $/, '') : undefined}
        onAskGemini={onAskGemini}
        subTabs={subTabs}
      />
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
      <GrowthLogSheet
        activeProfile={activeProfile}
        closeDailySheet={closeDailySheet}
        onNavigateTab={onNavigateTab}
        clothes={clothes}
        dailyLength={dailyLength}
        dateCollision={dateCollision}
        diaper={diaper}
        editingGrowthId={editingGrowthId}
        growthDate={growthDate}
        growthError={growthError}
        growthRemark={growthRemark}
        growthTime={growthTime}
        handleRetrieveLastGrowth={handleRetrieveLastGrowth}
        handleSaveGrowth={handleSaveGrowth}
        isBaby={isBaby}
        isLogCardExpanded={isLogCardExpanded}
        isSavingGrowth={isSavingGrowth}
        lastClothesKg={lastClothesKg}
        lastDaily={lastDaily}
        latestGrowthRecord={latestGrowthRecord}
        liveTempPreview={liveTempPreview}
        logFormRef={logFormRef}
        loggedBy={loggedBy}
        netWeight={netWeight}
        rawWeight={rawWeight}
        requestEditGrowth={requestEditGrowth}
        resetGrowthAutoFold={resetGrowthAutoFold}
        resetGrowthForm={resetGrowthForm}
        retrieveNotice={retrieveNotice}
        scaleError={scaleError}
        setDailyLength={setDailyLength}
        setDiaper={setDiaper}
        setGrowthDate={setGrowthDate}
        setGrowthRemark={setGrowthRemark}
        setGrowthTime={setGrowthTime}
        setIsLogCardExpanded={setIsLogCardExpanded}
        setLoggedBy={setLoggedBy}
        setRawWeight={setRawWeight}
        setRetrieveNotice={setRetrieveNotice}
        setShowLengthField={setShowLengthField}
        setShowTempField={setShowTempField}
        setTemperature={setTemperature}
        showLengthField={showLengthField}
        showTempField={showTempField}
        temperature={temperature}
      />

      {showHealth && (
        <>
          <ImmunisationCard />
          <DoctorQuestionsCard />
        </>
      )}

      {showMeasures && (
<>
      {/* Latest tiles double as chart tabs (baby profiles) */}
      {isBaby && activeProfile && (
        <GrowthSummaryTiles
          profile={activeProfile}
          measurements={mergedBabyMeasurements}
          unitSystem={unitSystem}
          selected={chartMetric}
          onSelect={setChartMetric}
          latestFittedWeightKg={latestSmoothedWeightKg}
          weightGain={weightGain}
        />
      )}

      {/* Combined "Latest" Card (Weight, Length & Temperature on one row), fetal profiles */}
      <GrowthLatestCard
        growthInsights={growthInsights}
        isBaby={isBaby}
        latestSmoothedWeightKg={latestSmoothedWeightKg}
        unitSystem={unitSystem}
      />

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
            showVelocity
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
            weightGain={weightGain}
          />
          <MiniTemperatureCard growthRecords={filteredGrowth} isDark={isDark} />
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
      <GrowthRecordsCard
        activeBabyMeasurements={activeBabyMeasurements}
        activeProfile={activeProfile}
        availableLoggers={availableLoggers}
        deleteBabyMeasurement={deleteBabyMeasurement}
        filteredGrowth={filteredGrowth}
        historyDayFolds={historyDayFolds}
        historyDayGroups={historyDayGroups}
        historyFilter={historyFilter}
        historyImmunisations={historyImmunisations}
        historyRows={historyRows}
        immunisations={immunisations}
        isBaby={isBaby}
        isHistoryExpanded={isHistoryExpanded}
        loggerFilter={loggerFilter}
        onEditBabyMeasurement={onEditBabyMeasurement}
        recordDayLimit={recordDayLimit}
        removeGrowthRecord={removeGrowthRecord}
        requestEditBabyMeasurement={requestEditBabyMeasurement}
        requestEditCareRecord={requestEditCareRecord}
        requestEditGrowth={requestEditGrowth}
        setHistoryFilter={setHistoryFilter}
        setIsHistoryExpanded={setIsHistoryExpanded}
        setLoggerFilter={setLoggerFilter}
        unitSystem={unitSystem}
      />

      {!isBaby && (
<>
      {/* Clinical Measurement Logs & Visit History */}
      <GrowthVisitLogsCard
        activeProfile={activeProfile}
        deleteBabyMeasurement={deleteBabyMeasurement}
        deleteFetalMeasurement={deleteFetalMeasurement}
        foldedLogLimit={foldedLogLimit}
        isClinicalLogsExpanded={isClinicalLogsExpanded}
        onEditBabyMeasurement={onEditBabyMeasurement}
        onEditFetalMeasurement={onEditFetalMeasurement}
        onOpenLogModal={onOpenLogModal}
        requestEditBabyMeasurement={requestEditBabyMeasurement}
        requestEditFetalMeasurement={requestEditFetalMeasurement}
        setIsClinicalLogsExpanded={setIsClinicalLogsExpanded}
        sortedClinicalBabyMeasurements={sortedClinicalBabyMeasurements}
        sortedClinicalFetalMeasurements={sortedClinicalFetalMeasurements}
        unitSystem={unitSystem}
        visibleClinicalBabyMeasurements={visibleClinicalBabyMeasurements}
        visibleClinicalFetalMeasurements={visibleClinicalFetalMeasurements}
      />

      {/* Logged Daily Growth Table */}
      <GrowthDailyTableCard
        activeProfile={activeProfile}
        availableLoggers={availableLoggers}
        filteredGrowth={filteredGrowth}
        foldedLogLimit={foldedLogLimit}
        isDailyGrowthExpanded={isDailyGrowthExpanded}
        loggerFilter={loggerFilter}
        removeGrowthRecord={removeGrowthRecord}
        requestEditGrowth={requestEditGrowth}
        setIsDailyGrowthExpanded={setIsDailyGrowthExpanded}
        setLoggerFilter={setLoggerFilter}
        unitSystem={unitSystem}
        visibleFilteredGrowth={visibleFilteredGrowth}
      />

</>
      )}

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
            onNavigateTab(RECORD_EDIT_TAB[target.kind]);
            requestRecordEdit(target);
          }
        }}
      />

    </div>
  );
};
