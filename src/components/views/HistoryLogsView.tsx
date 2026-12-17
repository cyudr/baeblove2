import React, { useEffect, useMemo, useState } from 'react';
import { caregiverFilterLabel, matchesCaregiverFilter } from '../../utils/caregiver';
import { CaregiverFilter } from '../common/CaregiverFilter';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { calculatePercentile, UnitConverter } from '../../data/growthStandards';
import {
  classifyTemperature,
  doesRecordMatchProfile,
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  getDiaperBadgeClass,
  getDiaperLoadBadgeClass,
  getFeedingMethodBadgeClass,
  getGrowthRecordDate,
  getRoutineRecordDate,
  getStoolBadgeClass,
  formatStoolWord,
  normalizeRoutineTimeHHMM,
} from '../../utils/careInterpreter';
import {
  DAYS_PER_MONTH,
  computeExactAgeFromBirth,
  formatAdaptiveAgeFromDays,
  formatAgeFromBirthDate,
  getLocalTodayDateStr,
} from '../../utils/ageCalculator';
import {
  ClipboardList,
  Plus,
  Trash2,
  FileText,
  History,
  HeartPulse,
  Baby,
  ArrowRight,
  Pencil,
  Droplets,
  Scale,
  Filter,
  Sparkles,
  Copy,
  AlertTriangle,
  CheckCircle2,
  X,
  Wand2,
  Activity,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';
import { AttachedPrenatalHistoryModal } from '../modals/AttachedPrenatalHistoryModal';
import { EditAuthModal } from '../modals/EditAuthModal';
import { SiteDiagnosticsModal } from './settings/SiteDiagnosticsModal';
import { EditCareRecordModal } from '../modals/EditCareRecordModal';
import { MassImportModal, type MassImportTable } from '../modals/MassImportModal';
import { OptimizeHistoryModal, type OptimizeScope } from '../modals/OptimizeHistoryModal';
import { RemarkTooltipCell } from '../common/RemarkTooltipCell';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { RECORD_EDIT_TAB, requestRecordEdit, type RecordEditTarget } from '../../lib/recordEditIntent';
import { formatSleepMinutes, sleepSpan } from '../../utils/sleepSummary';
import { activityKindOf, activityMinutes, activitySpan, activityTitle } from '../../utils/activitySummary';
import { formatDayLabel } from '../../utils/dayLabel';
import { useFeedDoseLinks } from './routine/FeedCourseDoses';
import type {
  BabyMeasurement,
  FetalMeasurement,
  GrowthRecord,
  RoutineRecord,
} from '../../types';
import { formatPercentile } from '../../utils/formatNumber';

type HistorySubTab = 'all' | 'routine' | 'growth' | 'clinical' | 'fetal-history' | RecordKindChip;

/** Kinds kept in their own tables (sleep, bath and activities, meals, medicine, vaccines, nursing): shown in the timeline. */
type RecordKindChip = 'sleep' | 'bath' | 'activity' | 'meal' | 'medicine' | 'immunisation' | 'nursing';
const RECORD_KIND_CHIPS: Array<{ id: RecordKindChip; label: string; kind: DataKind }> = [
  { id: 'sleep', label: 'Sleep', kind: 'sleep' },
  { id: 'bath', label: 'Baths', kind: 'bath' },
  { id: 'activity', label: 'Activities', kind: 'activity' },
  { id: 'meal', label: 'Meals', kind: 'meal' },
  { id: 'nursing', label: 'Nursing', kind: 'latch' },
  { id: 'medicine', label: 'Medicine', kind: 'medicine' },
  { id: 'immunisation', label: 'Immunisations', kind: 'immunisation' },
];
const isRecordKindChip = (tab: string): tab is RecordKindChip =>
  RECORD_KIND_CHIPS.some((c) => c.id === tab);

type PendingEditAction =
  | { kind: 'routine'; record: RoutineRecord }
  | { kind: 'growth'; record: GrowthRecord }
  | { kind: 'baby'; record: BabyMeasurement }
  | { kind: 'fetal'; record: FetalMeasurement }
  | { kind: 'record'; target: RecordEditTarget };

type DuplicateEntryType = 'routine' | 'growth' | 'baby' | 'fetal';

interface DuplicateItem {
  rowKey: string;
  entryType: DuplicateEntryType;
  date: string;
  time: string;
  fingerprint: string;
  summary: string;
  meta: string;
  editAction: PendingEditAction;
  onDelete: () => void;
}

interface DuplicateGroup {
  groupKey: string;
  entryType: DuplicateEntryType;
  entryTypeLabel: string;
  date: string;
  time: string;
  isExactMatch: boolean;
  items: DuplicateItem[];
}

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

interface HistoryLogsViewProps {
  onOpenLogModal: () => void;
  onEditBabyMeasurement?: (measurement: BabyMeasurement) => void;
  onEditFetalMeasurement?: (measurement: FetalMeasurement) => void;
  onEditRoutineRecord?: (record: RoutineRecord) => void;
  onEditGrowthRecord?: (record: GrowthRecord) => void;
  onNavigateTab?: (tab: string) => void;
  onOpenEditProfileModal?: () => void;
  /** Kept for callers; the report now lives in Settings → Reports & backup. */
  onOpenExportModal?: () => void;
}

export const HistoryLogsView: React.FC<HistoryLogsViewProps> = ({
  onOpenLogModal,
  onEditBabyMeasurement,
  onEditFetalMeasurement,
  onEditRoutineRecord,
  onEditGrowthRecord,
  onNavigateTab,
  onOpenEditProfileModal,
  onOpenExportModal,
}) => {
  const {
    activeProfile,
    activeBabyMeasurements,
    activeFetalMeasurements,
    growthRecords,
    routineRecords,
    removeGrowthRecord,
    removeRoutineRecord,
    getAttachedFetalMeasurements,
    deleteBabyMeasurement,
    deleteFetalMeasurement,
    unitSystem,
    isEditUnlocked,
    sleep,
    activities,
    meals,
    health,
    immunisations,
    activeBreastfeedingSessions,
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<HistorySubTab>('all');
  // Timeline kinds picked together (Sleep plus Meals, for example) while the timeline is open; empty shows all.
  const [pickedKinds, setPickedKinds] = useState<RecordKindChip[]>([]);
  const [loggerFilter, setLoggerFilter] = useState<string[]>([]);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [pendingDeleteKey, setPendingDeleteKey] = useState<string | null>(null);
  const [pendingEditAction, setPendingEditAction] = useState<PendingEditAction | null>(null);
  const [editingRoutineInHistory, setEditingRoutineInHistory] = useState<RoutineRecord | null>(null);
  const [editingGrowthInHistory, setEditingGrowthInHistory] = useState<GrowthRecord | null>(null);
  const [massImportTable, setMassImportTable] = useState<MassImportTable | null>(null);
  const [optimizeScope, setOptimizeScope] = useState<OptimizeScope | null>(null);
  const [isDuplicateScanOpen, setIsDuplicateScanOpen] = useState(false);
  const [showDuplicatesOnly, setShowDuplicatesOnly] = useState(false);
  const [isRoutineHistoryExpanded, setIsRoutineHistoryExpanded] = useState(false);
  const [isGrowthHistoryExpanded, setIsGrowthHistoryExpanded] = useState(false);
  const [isClinicalHistoryExpanded, setIsClinicalHistoryExpanded] = useState(false);
  const [isAttachedFetalExpanded, setIsAttachedFetalExpanded] = useState(false);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isDatabaseCheckOpen, setIsDatabaseCheckOpen] = useState(false);
  const [timelineDays, setTimelineDays] = useState<number>(APP_CONFIG.ui.historyTimelineDaysStep);
  /** Day cards are folded by default; this holds the dates the user unfolded. */
  const [openTimelineDays, setOpenTimelineDays] = useState<Set<string>>(() => new Set());
  const toggleTimelineDay = (date: string) =>
    setOpenTimelineDays((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });

  const foldedLogLimit = APP_CONFIG.ui.foldedLogPreviewCount;

  const executeEditAction = (action: PendingEditAction) => {
    if (action.kind === 'routine') {
      setEditingGrowthInHistory(null);
      setEditingRoutineInHistory(action.record);
    } else if (action.kind === 'growth') {
      setEditingRoutineInHistory(null);
      setEditingGrowthInHistory(action.record);
    } else if (action.kind === 'baby') {
      onEditBabyMeasurement?.(action.record);
    } else if (action.kind === 'fetal') {
      onEditFetalMeasurement?.(action.record);
    } else if (action.kind === 'record') {
      // The form lives in the tab that logs this kind: switch there, then open it.
      onNavigateTab?.(RECORD_EDIT_TAB[action.target.kind]);
      requestRecordEdit(action.target);
    }
  };

  useEffect(() => {
    if (pendingEditAction && isEditUnlocked) {
      const action = pendingEditAction;
      setPendingEditAction(null);
      executeEditAction(action);
    }
  }, [pendingEditAction, isEditUnlocked]);

  const isBaby = activeProfile?.type === 'baby';
  const hasAttachedFetal = Boolean(isBaby && activeProfile?.attachedFetalProfileId);
  const attachedFetalScans =
    hasAttachedFetal && activeProfile ? getAttachedFetalMeasurements(activeProfile.id) : [];

  useEffect(() => {
    setLoggerFilter([]);
    setIsRoutineHistoryExpanded(false);
    setIsGrowthHistoryExpanded(false);
    setIsClinicalHistoryExpanded(false);
    setIsAttachedFetalExpanded(false);
    setTimelineDays(APP_CONFIG.ui.historyTimelineDaysStep);
  }, [activeProfile?.id]);

  // Scope routine & growth history to the active profile loaded from "entries" via profile_id
  const profileRoutineRecords = useMemo(() => {
    if (!activeProfile) return routineRecords;
    return routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile));
  }, [routineRecords, activeProfile]);

  const profileGrowthRecords = useMemo(() => {
    if (!activeProfile) return growthRecords;
    return growthRecords.filter((g) => doesRecordMatchProfile(g, activeProfile));
  }, [growthRecords, activeProfile]);

  const availableLoggers = useMemo(() => {
    const set = new Set<string>();
    for (const r of profileRoutineRecords) {
      if (r.name?.trim()) set.add(r.name.trim());
    }
    for (const g of profileGrowthRecords) {
      if (g.name?.trim()) set.add(g.name.trim());
    }
    for (const m of activeBabyMeasurements) {
      if (m.loggedBy?.trim()) set.add(m.loggedBy.trim());
    }
    for (const m of activeFetalMeasurements) {
      if (m.loggedBy?.trim()) set.add(m.loggedBy.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [profileRoutineRecords, profileGrowthRecords, activeBabyMeasurements, activeFetalMeasurements]);

  const filteredRoutine = useMemo(() => {
    if (loggerFilter.length === 0) return profileRoutineRecords;
    return profileRoutineRecords.filter((r) => matchesCaregiverFilter(r.name, loggerFilter));
  }, [profileRoutineRecords, loggerFilter]);

  const filteredGrowth = useMemo(() => {
    if (loggerFilter.length === 0) return profileGrowthRecords;
    return profileGrowthRecords.filter((g) => matchesCaregiverFilter(g.name, loggerFilter));
  }, [profileGrowthRecords, loggerFilter]);

  const filteredBabyMeasurements = useMemo(() => {
    if (loggerFilter.length === 0) return activeBabyMeasurements;
    return activeBabyMeasurements.filter((m) => matchesCaregiverFilter(m.loggedBy, loggerFilter));
  }, [activeBabyMeasurements, loggerFilter]);

  const filteredFetalMeasurements = useMemo(() => {
    if (loggerFilter.length === 0) return activeFetalMeasurements;
    return activeFetalMeasurements.filter((m) => matchesCaregiverFilter(m.loggedBy, loggerFilter));
  }, [activeFetalMeasurements, loggerFilter]);

  const clinicalCount = activeProfile
    ? isBaby
      ? activeBabyMeasurements.length
      : activeFetalMeasurements.length
    : 0;

  // Detect duplicate entries grouped strictly by (entryType, date, time)
  const { duplicateGroups, duplicateRowKeys, totalDuplicateEntries } = useMemo(() => {
    const groupsMap = new Map<string, { entryType: DuplicateEntryType; entryTypeLabel: string; date: string; time: string; items: DuplicateItem[] }>();

    const pushItem = (
      entryType: DuplicateEntryType,
      entryTypeLabel: string,
      date: string,
      time: string,
      item: DuplicateItem
    ) => {
      if (!date || !time) return;
      const key = `${entryType}|${date}|${time}`;
      const existing = groupsMap.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groupsMap.set(key, {
          entryType,
          entryTypeLabel,
          date,
          time,
          items: [item],
        });
      }
    };

    for (const row of filteredRoutine) {
      const date = getRoutineRecordDate(row);
      const time = normalizeRoutineTimeHHMM(row.time);
      const parts: string[] = [];
      if (row.emb_mL !== null) parts.push(`EBM ${row.emb_mL} mL`);
      if (row.formula_mL !== null) parts.push(`Formula ${row.formula_mL} mL`);
      if (row.feed_duration_min !== null) parts.push(`${row.feed_duration_min} min`);
      const methodLabel = formatFeedingMethodLabel(row.feeding_method);
      if (methodLabel) parts.push(methodLabel);
      if (row.diaper) {
        const loadStr = row['diaper load'] !== null ? ` (${formatDiaperLoadText(row['diaper load'])})` : '';
        parts.push(`Diaper: ${row.diaper}${loadStr}`);
      }
      if (row.stool) parts.push(`Stool: ${row.stool}`);
      if (row.remark?.trim()) parts.push(`"${row.remark.trim()}"`);

      const fingerprint = JSON.stringify([
        row.emb_mL ?? null,
        row.formula_mL ?? null,
        row.feed_duration_min ?? null,
        (row.feeding_method ?? '').trim().toLowerCase(),
        (row.diaper ?? '').trim().toLowerCase(),
        row['diaper load'] ?? null,
        (row.stool ?? '').trim().toLowerCase(),
        (row.remark ?? '').trim().toLowerCase(),
      ]);

      pushItem('routine', 'Routine', date, time, {
        rowKey: `routine-${row.id}`,
        entryType: 'routine',
        date,
        time,
        fingerprint,
        summary: parts.length > 0 ? parts.join(' · ') : 'Empty routine entry',
        meta: `#${row.id}${row.name ? ` · ${row.name}` : ''} · Logged ${formatDateTime(row.created_at)}`,
        editAction: { kind: 'routine', record: row },
        onDelete: () => {
          void removeRoutineRecord(row.id);
        },
      });
    }

    for (const row of filteredGrowth) {
      const date = getGrowthRecordDate(row);
      const time = normalizeRoutineTimeHHMM(row.time);
      const parts: string[] = [];
      if (row.daily_weight !== null) {
        parts.push(`Weight ${UnitConverter.formatWeight(row.daily_weight, unitSystem)}`);
      }
      if (row.daily_length !== null) {
        parts.push(`Length ${UnitConverter.formatLength(row.daily_length, unitSystem)}`);
      }
      if (row.temperature !== null) parts.push(`Temp ${row.temperature.toFixed(1)}°C`);
      if (row.remark?.trim()) parts.push(`"${row.remark.trim()}"`);

      const fingerprint = JSON.stringify([
        row.daily_weight ?? null,
        row.daily_length ?? null,
        row.temperature ?? null,
        (row.remark ?? '').trim().toLowerCase(),
      ]);

      pushItem('growth', 'Daily Growth', date, time, {
        rowKey: `growth-${row.id}`,
        entryType: 'growth',
        date,
        time,
        fingerprint,
        summary: parts.length > 0 ? parts.join(' · ') : 'Empty growth entry',
        meta: `#${row.id}${row.name ? ` · ${row.name}` : ''} · Logged ${formatDateTime(row.created_at)}`,
        editAction: { kind: 'growth', record: row },
        onDelete: () => {
          void removeGrowthRecord(row.id);
        },
      });
    }

    if (activeProfile && isBaby) {
      for (const m of filteredBabyMeasurements) {
        const date = (m.date || '').slice(0, 10);
        const time = '';
        const parts: string[] = [];
        if (m.weightKg) parts.push(`Weight ${UnitConverter.formatWeight(m.weightKg, unitSystem)}`);
        if (m.lengthCm) parts.push(`Length ${UnitConverter.formatLength(m.lengthCm, unitSystem)}`);
        if (m.headCircumferenceCm) {
          parts.push(`HC ${UnitConverter.formatLength(m.headCircumferenceCm, unitSystem)}`);
        }
        if (m.notes?.trim()) parts.push(`"${m.notes.trim()}"`);

        const fingerprint = JSON.stringify([
          m.weightKg ?? null,
          m.lengthCm ?? null,
          m.headCircumferenceCm ?? null,
          Boolean(m.pediatricianVisit),
          (m.notes ?? '').trim().toLowerCase(),
        ]);

        pushItem('baby', 'Pediatric Checkup', date, time, {
          rowKey: `baby-m-${m.id}`,
          entryType: 'baby',
          date,
          time,
          fingerprint,
          summary: parts.length > 0 ? parts.join(' · ') : 'Pediatric checkup',
          meta: `${m.loggedBy ? `${m.loggedBy} · ` : ''}${m.pediatricianVisit ? 'Well-child check' : 'Measurement'}`,
          editAction: { kind: 'baby', record: m },
          onDelete: () => {
            deleteBabyMeasurement(m.id);
          },
        });
      }
    } else if (activeProfile && !isBaby) {
      for (const m of filteredFetalMeasurements) {
        const date = (m.date || '').slice(0, 10);
        const time = '';
        const parts: string[] = [`${m.gestationalWeeks}w ${m.gestationalDays}d`];
        if (m.efwGrams) parts.push(`EFW ${UnitConverter.formatFetalWeight(m.efwGrams, unitSystem)}`);
        if (m.bpdMm) parts.push(`BPD ${m.bpdMm}mm`);
        if (m.hcMm) parts.push(`HC ${m.hcMm}mm`);
        if (m.acMm) parts.push(`AC ${m.acMm}mm`);
        if (m.flMm) parts.push(`FL ${m.flMm}mm`);
        if (m.notes?.trim()) parts.push(`"${m.notes.trim()}"`);

        const fingerprint = JSON.stringify([
          m.gestationalWeeks,
          m.gestationalDays,
          m.efwGrams ?? null,
          m.bpdMm ?? null,
          m.hcMm ?? null,
          m.acMm ?? null,
          m.flMm ?? null,
          (m.notes ?? '').trim().toLowerCase(),
        ]);

        pushItem('fetal', 'Ultrasound Scan', date, time, {
          rowKey: `fetal-m-${m.id}`,
          entryType: 'fetal',
          date,
          time,
          fingerprint,
          summary: parts.join(' · '),
          meta: m.loggedBy || m.scanLocation || 'Ultrasound scan',
          editAction: { kind: 'fetal', record: m },
          onDelete: () => {
            deleteFetalMeasurement(m.id);
          },
        });
      }
    }

    const groups: DuplicateGroup[] = [];
    const keys = new Set<string>();
    let totalEntries = 0;

    for (const [groupKey, group] of groupsMap.entries()) {
      if (group.items.length < 2) continue;
      const uniqueFingerprints = new Set(group.items.map((item) => item.fingerprint));
      groups.push({
        groupKey,
        entryType: group.entryType,
        entryTypeLabel: group.entryTypeLabel,
        date: group.date,
        time: group.time,
        isExactMatch: uniqueFingerprints.size === 1,
        items: group.items,
      });
      for (const item of group.items) {
        keys.add(item.rowKey);
      }
      totalEntries += group.items.length;
    }

    groups.sort((a, b) => {
      const aSort = `${a.date}T${a.time || '00:00'}`;
      const bSort = `${b.date}T${b.time || '00:00'}`;
      return bSort.localeCompare(aSort);
    });

    return {
      duplicateGroups: groups,
      duplicateRowKeys: keys,
      totalDuplicateEntries: totalEntries,
    };
  }, [
    filteredRoutine,
    filteredGrowth,
    filteredBabyMeasurements,
    filteredFetalMeasurements,
    activeProfile,
    isBaby,
    unitSystem,
    removeRoutineRecord,
    removeGrowthRecord,
    deleteBabyMeasurement,
    deleteFetalMeasurement,
  ]);

  const displayedRoutine = useMemo(
    () =>
      isDuplicateScanOpen && showDuplicatesOnly
        ? filteredRoutine.filter((r) => duplicateRowKeys.has(`routine-${r.id}`))
        : filteredRoutine,
    [filteredRoutine, isDuplicateScanOpen, showDuplicatesOnly, duplicateRowKeys]
  );

  const displayedGrowth = useMemo(
    () =>
      isDuplicateScanOpen && showDuplicatesOnly
        ? filteredGrowth.filter((g) => duplicateRowKeys.has(`growth-${g.id}`))
        : filteredGrowth,
    [filteredGrowth, isDuplicateScanOpen, showDuplicatesOnly, duplicateRowKeys]
  );

  const displayedBabyMeasurements = useMemo(
    () =>
      isDuplicateScanOpen && showDuplicatesOnly
        ? filteredBabyMeasurements.filter((m) => duplicateRowKeys.has(`baby-m-${m.id}`))
        : filteredBabyMeasurements,
    [filteredBabyMeasurements, isDuplicateScanOpen, showDuplicatesOnly, duplicateRowKeys]
  );

  const displayedFetalMeasurements = useMemo(
    () =>
      isDuplicateScanOpen && showDuplicatesOnly
        ? filteredFetalMeasurements.filter((m) => duplicateRowKeys.has(`fetal-m-${m.id}`))
        : filteredFetalMeasurements,
    [filteredFetalMeasurements, isDuplicateScanOpen, showDuplicatesOnly, duplicateRowKeys]
  );

  const renderRoutineTable = () => {
    const canExpand = displayedRoutine.length > foldedLogLimit;
    const visibleRows = isRoutineHistoryExpanded
      ? displayedRoutine
      : displayedRoutine.slice(0, foldedLogLimit);
    return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Droplets className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Routine Data History ({displayedRoutine.length})
            </h3>
            {canExpand && !isRoutineHistoryExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {displayedRoutine.length} entries
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMassImportTable('routine')}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mass Import</span>
          </button>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('routine')}
              className="text-xs font-semibold text-stone-600 dark:text-stone-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Routine</span>
            </button>
          )}
          {canExpand && (
            <button
              type="button"
              onClick={() => setIsRoutineHistoryExpanded((prev) => !prev)}
              aria-expanded={isRoutineHistoryExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isRoutineHistoryExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isRoutineHistoryExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
      </div>

      {displayedRoutine.length === 0 ? (
        <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          {isDuplicateScanOpen && showDuplicatesOnly
            ? 'No duplicate routine entries found.'
            : 'No routine entries found in Supabase yet. Log feeds or diapers in the Routine tab.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Caregiver</th>
                <th className="py-3 px-4">EBM (mL)</th>
                <th className="py-3 px-4">Formula (mL)</th>
                <th className="py-3 px-4">Total (mL)</th>
                <th className="py-3 px-4">Duration</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Diaper</th>
                <th className="py-3 px-4">Diaper Load</th>
                <th className="py-3 px-4">Stool</th>
                <th className="py-3 px-4">Remark</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
              {visibleRows.map((row) => {
                const totalVol = (row.emb_mL ?? 0) + (row.formula_mL ?? 0);
                const methodLabel = formatFeedingMethodLabel(row.feeding_method);
                const deleteKey = `routine-${row.id}`;
                const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      isDup
                        ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                        : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap font-bold text-stone-900 dark:text-white">
                      <span>{getRoutineRecordDate(row)}</span>
                      {row.time && (
                        <span className="ml-1.5 font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400 font-normal">
                          {row.time.slice(0, 5)}
                        </span>
                      )}
                      {isDup && (
                        <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                          · Duplicate
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">{row.name || '—'}</td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap text-emerald-700 dark:text-emerald-400 font-semibold">
                      {row.emb_mL !== null ? `${row.emb_mL} mL` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap text-amber-700 dark:text-amber-400 font-semibold">
                      {row.formula_mL !== null ? `${row.formula_mL} mL` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                      {totalVol > 0 ? `${totalVol} mL` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {row.feed_duration_min !== null
                        ? `${row.feed_duration_min} min`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {methodLabel ? (
                        <span
                          className={`inline-block font-semibold ${getFeedingMethodBadgeClass(row.feeding_method)}`}
                        >
                          {methodLabel}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.diaper ? (
                        <span
                          className={`inline-block font-semibold ${getDiaperBadgeClass(row.diaper)}`}
                        >
                          {row.diaper}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row['diaper load'] !== null ? (
                        <span
                          className={`inline-block font-mono font-bold ${getDiaperLoadBadgeClass(row['diaper load'])}`}
                        >
                          {formatDiaperLoadText(row['diaper load'])}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.stool ? (
                        <span
                          className={`inline-block font-bold ${getStoolBadgeClass(row.stool)}`}
                        >
                          {formatStoolWord(row.stool)}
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
                          onClick={() => setPendingEditAction({ kind: 'routine', record: row })}
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Confirm to edit routine entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {pendingDeleteKey === deleteKey ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDeleteKey(null);
                              void removeRoutineRecord(row.id);
                            }}
                            className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteKey(deleteKey)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete routine entry"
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
      {canExpand && (
        <button
          type="button"
          onClick={() => setIsRoutineHistoryExpanded((prev) => !prev)}
          className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>
            {isRoutineHistoryExpanded
              ? `Fold to last ${foldedLogLimit} entries`
              : `Expand all ${displayedRoutine.length} entries (+${displayedRoutine.length - foldedLogLimit} more)`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isRoutineHistoryExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
    );
  };

  const renderGrowthTable = () => {
    const canExpand = displayedGrowth.length > foldedLogLimit;
    const visibleRows = isGrowthHistoryExpanded
      ? displayedGrowth
      : displayedGrowth.slice(0, foldedLogLimit);
    return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Growth Data History ({displayedGrowth.length})
            </h3>
            {canExpand && !isGrowthHistoryExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {displayedGrowth.length} entries
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMassImportTable('growth')}
            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mass Import</span>
          </button>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('charts')}
              className="text-xs font-semibold text-stone-600 dark:text-stone-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Growth</span>
            </button>
          )}
          {canExpand && (
            <button
              type="button"
              onClick={() => setIsGrowthHistoryExpanded((prev) => !prev)}
              aria-expanded={isGrowthHistoryExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isGrowthHistoryExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isGrowthHistoryExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
      </div>

      {displayedGrowth.length === 0 ? (
        <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          {isDuplicateScanOpen && showDuplicatesOnly
            ? 'No duplicate daily growth entries found.'
            : 'No daily growth entries found in Supabase yet. Log weight, length, or temperature in the Growth tab.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                <th className="py-3 px-4">Date &amp; Time</th>
                {isBaby && <th className="py-3 px-4">Age</th>}
                <th className="py-3 px-4">Caregiver</th>
                <th className="py-3 px-4">Daily Weight</th>
                <th className="py-3 px-4">Daily Length</th>
                <th className="py-3 px-4">Temperature</th>
                <th className="py-3 px-4">Remark</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
              {visibleRows.map((row) => {
                const tempInfo =
                  row.temperature !== null ? classifyTemperature(row.temperature) : null;
                const deleteKey = `growth-${row.id}`;
                const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);
                const recordDateStr = getGrowthRecordDate(row);
                const autoAgeLabel =
                  isBaby && activeProfile
                    ? formatAgeFromBirthDate(activeProfile.dateOfEvent, recordDateStr)
                    : null;
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      isDup
                        ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                        : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap font-bold text-stone-900 dark:text-white">
                      <div>
                        <span>{recordDateStr}</span>
                        {row.time && (
                          <span className="ml-1.5 font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400 font-normal">
                            {row.time.slice(0, 5)}
                          </span>
                        )}
                        {isDup && (
                          <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                            · Duplicate
                          </span>
                        )}
                      </div>
                      <div className="text-[0.625rem] font-normal text-stone-500 dark:text-stone-400">
                        {formatDateTime(row.created_at)}
                      </div>
                    </td>
                    {isBaby && (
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
                          onClick={() => setPendingEditAction({ kind: 'growth', record: row })}
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Confirm to edit growth entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {pendingDeleteKey === deleteKey ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDeleteKey(null);
                              void removeGrowthRecord(row.id);
                            }}
                            className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteKey(deleteKey)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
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
      {canExpand && (
        <button
          type="button"
          onClick={() => setIsGrowthHistoryExpanded((prev) => !prev)}
          className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>
            {isGrowthHistoryExpanded
              ? `Fold to last ${foldedLogLimit} entries`
              : `Expand all ${displayedGrowth.length} entries (+${displayedGrowth.length - foldedLogLimit} more)`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isGrowthHistoryExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
    );
  };

  const renderClinicalTable = () => {
    if (!activeProfile) {
      return (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          Add a child or pregnancy profile to record pediatric checkups or ultrasound scans.
        </div>
      );
    }

    const newestBabyRows = [...displayedBabyMeasurements].reverse();
    const newestFetalRows = [...displayedFetalMeasurements].reverse();
    const clinicalTotal = isBaby ? newestBabyRows.length : newestFetalRows.length;
    const canExpand = clinicalTotal > foldedLogLimit;
    const visibleBabyRows = isClinicalHistoryExpanded
      ? newestBabyRows
      : newestBabyRows.slice(0, foldedLogLimit);
    const visibleFetalRows = isClinicalHistoryExpanded
      ? newestFetalRows
      : newestFetalRows.slice(0, foldedLogLimit);

    return (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isBaby ? (
              <Baby className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
                {isBaby
                  ? `Pediatric Checkups (${newestBabyRows.length})`
                  : `Ultrasound Scans (${newestFetalRows.length})`}
              </h3>
              {canExpand && !isClinicalHistoryExpanded && (
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Showing last {foldedLogLimit} of {clinicalTotal} entries
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenLogModal}
              className="text-xs font-semibold text-stone-700 dark:text-stone-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isBaby ? 'Add Checkup' : 'Add Ultrasound'}</span>
            </button>
            {canExpand && (
              <button
                type="button"
                onClick={() => setIsClinicalHistoryExpanded((prev) => !prev)}
                aria-expanded={isClinicalHistoryExpanded}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                <span>{isClinicalHistoryExpanded ? 'Fold' : 'Expand'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isClinicalHistoryExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>
        </div>

        {isBaby ? (
          newestBabyRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
              {isDuplicateScanOpen && showDuplicatesOnly
                ? 'No duplicate pediatric checkups found.'
                : `No pediatric checkups recorded yet for ${activeProfile.name}.`}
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
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                  {visibleBabyRows.map((m) => {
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
                    const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);

                    return (
                      <tr
                        key={m.id}
                        className={`transition-colors ${
                          isDup
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                            : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                        }`}
                      >
                        <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                          {m.date}
                          {isDup && (
                            <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                              · Duplicate
                            </span>
                          )}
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
                                onClick={() => setPendingEditAction({ kind: 'baby', record: m })}
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                title="Confirm to edit measurement"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {pendingDeleteKey === deleteKey ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingDeleteKey(null);
                                  deleteBabyMeasurement(m.id);
                                }}
                                className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteKey(deleteKey)}
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete"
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
        ) : newestFetalRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
            {isDuplicateScanOpen && showDuplicatesOnly
              ? 'No duplicate ultrasound scans found.'
              : `No ultrasound scans logged yet for ${activeProfile.name}.`}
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
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {visibleFetalRows.map((m) => {
                  const deleteKey = `fetal-m-${m.id}`;
                  const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);
                  return (
                    <tr
                      key={m.id}
                      className={`transition-colors ${
                        isDup
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                          : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                        {m.date}
                        {isDup && (
                          <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                            · Duplicate
                          </span>
                        )}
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
                              onClick={() => setPendingEditAction({ kind: 'fetal', record: m })}
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                              title="Confirm to edit ultrasound record"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {pendingDeleteKey === deleteKey ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingDeleteKey(null);
                                deleteFetalMeasurement(m.id);
                              }}
                              className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteKey(deleteKey)}
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete"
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
        {canExpand && (
          <button
            type="button"
            onClick={() => setIsClinicalHistoryExpanded((prev) => !prev)}
            className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              {isClinicalHistoryExpanded
                ? `Fold to last ${foldedLogLimit} entries`
                : `Expand all ${clinicalTotal} entries (+${clinicalTotal - foldedLogLimit} more)`}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isClinicalHistoryExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>
    );
  };

  const renderAttachedFetalTable = () => {
    const newestAttached = [...attachedFetalScans].reverse();
    const canExpand = newestAttached.length > foldedLogLimit;
    const visibleAttached = isAttachedFetalExpanded
      ? newestAttached
      : newestAttached.slice(0, foldedLogLimit);
    return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Attached Ultrasound Scans ({newestAttached.length})
            </h3>
            {canExpand && !isAttachedFetalExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {newestAttached.length} entries
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsHistoryModalOpen(true)}
            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Review Full Prenatal Journey</span>
            <ArrowRight className="w-3 h-3" />
          </button>
          {canExpand && (
            <button
              type="button"
              onClick={() => setIsAttachedFetalExpanded((prev) => !prev)}
              aria-expanded={isAttachedFetalExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isAttachedFetalExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isAttachedFetalExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
      </div>
      {newestAttached.length === 0 ? (
        <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          No attached ultrasound scans found for this baby profile.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-amber-50/60 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-stone-600 dark:text-stone-300 text-[0.6875rem] font-semibold">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Gestational Age</th>
                <th className="py-3 px-4">EFW</th>
                <th className="py-3 px-4">BPD</th>
                <th className="py-3 px-4">HC</th>
                <th className="py-3 px-4">AC</th>
                <th className="py-3 px-4">FL</th>
                <th className="py-3 px-4">Fundal Ht.</th>
                <th className="py-3 px-4">Clinic / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300 font-mono">
              {visibleAttached.map((m) => (
                <tr key={m.id} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors">
                  <td className="py-3.5 px-4 font-sans font-bold text-stone-900 dark:text-white whitespace-nowrap">
                    {m.date}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap font-bold text-amber-900 dark:text-amber-400">
                    {m.gestationalWeeks}w {m.gestationalDays}d
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
                    {m.efwGrams ? UnitConverter.formatFetalWeight(m.efwGrams, unitSystem) : '—'}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.bpdMm ? `${m.bpdMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.hcMm ? `${m.hcMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.acMm ? `${m.acMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.flMm ? `${m.flMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {m.fundalHeightCm ? `${m.fundalHeightCm} cm` : '—'}
                  </td>
                  <td className="py-3.5 px-4 font-sans whitespace-nowrap">
                    <RemarkTooltipCell remark={m.notes || m.scanLocation} label="Clinic / Notes" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canExpand && (
        <button
          type="button"
          onClick={() => setIsAttachedFetalExpanded((prev) => !prev)}
          className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>
            {isAttachedFetalExpanded
              ? `Fold to last ${foldedLogLimit} entries`
              : `Expand all ${newestAttached.length} entries (+${newestAttached.length - foldedLogLimit} more)`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isAttachedFetalExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
    );
  };

  type TimelineEntry = {
    key: string;
    date: string;
    time: string;
    kind: 'routine' | 'growth' | 'baby' | 'fetal' | RecordKindChip;
    /** Shared kind whose icon and colour the row uses, when it differs from `kind` (pump vs latch). */
    iconKind?: DataKind;
    title: string;
    sub: string;
    who: string;
    editAction: PendingEditAction;
  };

  // "With the 08:30 feed" on medicine given with a feed (Routine feed form).
  const feedDoseLinks = useFeedDoseLinks();
  const feedLabelOfDose = (doseId: number): string => {
    const ref = feedDoseLinks.links.get(doseId);
    if (!ref) return '';
    const feed =
      ref.table === 'meals'
        ? meals.activeRecords.find((m) => m.id === ref.id)
        : routineRecords.find((r) => r.id === ref.id);
    const t = (feed?.time ?? '').slice(0, 5);
    return t ? `With the ${t} ${ref.table === 'meals' ? 'meal' : 'feed'}` : 'With a feed';
  };

  const timelineEntries = useMemo<TimelineEntry[]>(() => {
    const out: TimelineEntry[] = [];
    for (const row of displayedRoutine) {
      const feed: string[] = [];
      if (row.formula_mL !== null) feed.push(`Formula ${row.formula_mL} mL`);
      if (row.emb_mL !== null) feed.push(`EBM ${row.emb_mL} mL`);
      const extra: string[] = [];
      const methodLabel = formatFeedingMethodLabel(row.feeding_method);
      if (methodLabel) extra.push(methodLabel);
      if (row.feed_duration_min !== null) extra.push(`${row.feed_duration_min} min`);
      const diaper = row.diaper
        ? `Diaper ${row.diaper}${row['diaper load'] !== null ? ` (${formatDiaperLoadText(row['diaper load'])})` : ''}`
        : '';
      if (row.stool) extra.push(`Stool ${row.stool}`);
      const title = feed.length > 0 ? feed.join(' + ') : diaper || 'Routine entry';
      if (feed.length > 0 && diaper) extra.unshift(diaper);
      if (row.remark?.trim()) extra.push(row.remark.trim());
      out.push({
        key: `routine-${row.id}`,
        date: getRoutineRecordDate(row),
        time: normalizeRoutineTimeHHMM(row.time),
        kind: 'routine',
        title,
        sub: extra.join(' · '),
        who: row.name?.trim() ?? '',
        editAction: { kind: 'routine', record: row },
      });
    }
    for (const row of displayedGrowth) {
      const parts: string[] = [];
      if (row.daily_weight !== null) parts.push(UnitConverter.formatWeight(row.daily_weight, unitSystem));
      if (row.daily_length !== null) parts.push(UnitConverter.formatLength(row.daily_length, unitSystem));
      const extra: string[] = [];
      if (row.temperature !== null) extra.push(`Temp ${row.temperature.toFixed(1)}°C`);
      if (row.remark?.trim()) extra.push(row.remark.trim());
      out.push({
        key: `growth-${row.id}`,
        date: getGrowthRecordDate(row),
        time: normalizeRoutineTimeHHMM(row.time),
        kind: 'growth',
        title: parts.length > 0 ? parts.join(' · ') : extra.length > 0 ? 'Temperature' : 'Growth entry',
        sub: extra.join(' · '),
        who: row.name?.trim() ?? '',
        editAction: { kind: 'growth', record: row },
      });
    }
    if (activeProfile && isBaby) {
      for (const m of displayedBabyMeasurements) {
        const parts: string[] = [];
        if (m.weightKg) parts.push(UnitConverter.formatWeight(m.weightKg, unitSystem));
        if (m.lengthCm) parts.push(UnitConverter.formatLength(m.lengthCm, unitSystem));
        if (m.headCircumferenceCm) parts.push(`HC ${UnitConverter.formatLength(m.headCircumferenceCm, unitSystem)}`);
        out.push({
          key: `baby-m-${m.id}`,
          date: (m.date || '').slice(0, 10),
          time: '',
          kind: 'baby',
          title: m.pediatricianVisit ? 'Pediatrician checkup' : 'Measurement',
          sub: [parts.join(' · '), m.notes?.trim() ?? ''].filter(Boolean).join(' · '),
          who: m.loggedBy?.trim() ?? '',
          editAction: { kind: 'baby', record: m },
        });
      }
    } else if (activeProfile) {
      for (const m of displayedFetalMeasurements) {
        const parts: string[] = [];
        if (m.efwGrams) parts.push(`EFW ${UnitConverter.formatFetalWeight(m.efwGrams, unitSystem)}`);
        if (m.notes?.trim()) parts.push(m.notes.trim());
        out.push({
          key: `fetal-m-${m.id}`,
          date: (m.date || '').slice(0, 10),
          time: '',
          kind: 'fetal',
          title: `Scan · ${m.gestationalWeeks}w ${m.gestationalDays}d`,
          sub: parts.join(' · '),
          who: m.loggedBy?.trim() ?? '',
          editAction: { kind: 'fetal', record: m },
        });
      }
    }
    if (activeProfile && isBaby) {
      const byWho = (name: string | null | undefined) =>
        loggerFilter.length === 0 || matchesCaregiverFilter(name ?? null, loggerFilter);
      for (const r of sleep.activeRecords) {
        if (!r.date || !byWho(r.name)) continue;
        const span = sleepSpan(r);
        out.push({
          key: `sleep-${r.id}`,
          date: r.date,
          time: (r.time ?? '').slice(0, 5),
          kind: 'sleep',
          title: `${r.sleep_type === 'night' ? 'Night sleep' : 'Nap'}${span ? ` · ${formatSleepMinutes((span.end - span.start) / 60_000)}` : ''}`,
          sub: [r.end_time ? `Until ${r.end_time.slice(0, 5)}` : '', r.place ?? '', r.remark?.trim() ?? ''].filter(Boolean).join(' · '),
          who: r.name?.trim() ?? '',
          editAction: { kind: 'record', target: { kind: 'sleep', record: r } },
        });
      }
      for (const r of activities.activeRecords) {
        if (!r.date || !byWho(r.name)) continue;
        const minutes = activityMinutes(r);
        const span = activitySpan(r);
        const endText = span
          ? `${String(new Date(span.end).getHours()).padStart(2, '0')}:${String(new Date(span.end).getMinutes()).padStart(2, '0')}`
          : '';
        out.push({
          key: `activity-${r.id}`,
          date: r.date,
          time: (r.time ?? '').slice(0, 5),
          kind: activityKindOf(r),
          title: `${activityTitle(r)}${minutes ? ` · ${formatSleepMinutes(minutes)}` : ''}`,
          sub: [endText ? `Until ${endText}` : '', r.remark?.trim() ?? ''].filter(Boolean).join(' · '),
          who: r.name?.trim() ?? '',
          editAction: { kind: 'record', target: { kind: 'activity', record: r } },
        });
      }
      for (const r of meals.activeRecords) {
        if (!r.date || !byWho(r.name)) continue;
        out.push({
          key: `meal-${r.id}`,
          date: r.date,
          time: (r.time ?? '').slice(0, 5),
          kind: 'meal',
          title: r.food || 'Meal',
          sub: [r.amount ?? '', r.first_time ? 'First time' : '', r.reaction && r.reaction !== APP_CONFIG.meals.noReaction ? `Reaction: ${r.reaction}` : '', r.remark?.trim() ?? '']
            .filter(Boolean)
            .join(' · '),
          who: r.name?.trim() ?? '',
          editAction: { kind: 'record', target: { kind: 'meal', record: r } },
        });
      }
      for (const r of health.activeRecords) {
        if (!r.date || (r.kind ?? 'medicine') !== 'medicine' || !(r.medicine ?? '').trim() || !byWho(r.name)) continue;
        out.push({
          key: `medicine-${r.id}`,
          date: r.date,
          time: (r.time ?? '').slice(0, 5),
          kind: 'medicine',
          title: `${r.medicine}${r.dose !== null && r.dose !== undefined ? ` · ${r.dose} ${r.dose_unit ?? ''}`.trimEnd() : ''}`,
          sub: [feedLabelOfDose(r.id), r.interval_hours ? `Wait ${r.interval_hours} hours` : '', r.remark?.trim() ?? '']
            .filter(Boolean)
            .join(' · '),
          who: r.name?.trim() ?? '',
          editAction: { kind: 'record', target: { kind: 'medicine', record: r } },
        });
      }
      for (const r of immunisations.activeRecords) {
        if (!r.given_date || !byWho(r.name)) continue;
        out.push({
          key: `immunisation-${r.id}`,
          date: r.given_date,
          time: '',
          kind: 'immunisation',
          title: `${r.vaccine ?? 'Vaccine'}${r.dose_label ? ` · ${r.dose_label}` : ''}`,
          sub: [r.place ?? '', r.batch ? `Batch ${r.batch}` : '', r.remark?.trim() ?? ''].filter(Boolean).join(' · '),
          who: r.name?.trim() ?? '',
          editAction: { kind: 'record', target: { kind: 'immunisation', record: r } },
        });
      }
      for (const s of activeBreastfeedingSessions) {
        if (!byWho(s.loggedBy)) continue;
        const latch = s.sessionType === 'latch';
        out.push({
          key: `nursing-${s.id}`,
          date: s.date,
          time: (s.time || '').slice(0, 5),
          kind: 'nursing',
          iconKind: latch ? 'latch' : 'pump',
          title: latch
            ? `Latch · ${s.durationMin} min`
            : `${s.method === 'hand' ? 'Hand expression' : 'Pump'}${s.volumeMl ? ` · ${s.volumeMl} mL` : ''}`,
          sub: s.notes?.trim() ?? '',
          who: s.loggedBy?.trim() ?? '',
          editAction: { kind: 'record', target: { kind: 'nursing', record: s } },
        });
      }
    }
    out.sort((a, b) => `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`));
    return out;
  }, [
    sleep.activeRecords,
    activities.activeRecords,
    meals.activeRecords,
    health.activeRecords,
    immunisations.activeRecords,
    activeBreastfeedingSessions,
    loggerFilter,
    displayedRoutine,
    displayedGrowth,
    displayedBabyMeasurements,
    displayedFetalMeasurements,
    activeProfile,
    isBaby,
    unitSystem,
    feedDoseLinks,
    routineRecords,
  ]);

  const timelineDayGroups = useMemo(() => {
    const groups: Array<{ date: string; entries: TimelineEntry[] }> = [];
    const kindFilter = activeSubTab === 'all' && pickedKinds.length > 0 ? pickedKinds : null;
    for (const entry of timelineEntries) {
      if (kindFilter && !kindFilter.some((k) => k === entry.kind)) continue;
      const last = groups[groups.length - 1];
      if (last && last.date === entry.date) last.entries.push(entry);
      else groups.push({ date: entry.date, entries: [entry] });
    }
    return groups;
  }, [timelineEntries, activeSubTab, pickedKinds]);

  const formatTimelineDay = (date: string): string => {
    if (!date) return 'No date';
    const today = getLocalTodayDateStr();
    const label = formatDayLabel(date, today);
    if (label !== 'Today' && label !== 'Yesterday') return label;
    const full = new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${label} · ${full}`;
  };

  const TIMELINE_KIND_STYLE: Record<TimelineEntry['kind'], { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
    routine: { icon: Droplets, cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' },
    growth: { icon: Scale, cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300' },
    baby: { icon: Baby, cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300' },
    fetal: { icon: HeartPulse, cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300' },
    sleep: { icon: DATA_KINDS.sleep.icon, cls: `${DATA_KINDS.sleep.soft} ${DATA_KINDS.sleep.text}` },
    bath: { icon: DATA_KINDS.bath.icon, cls: `${DATA_KINDS.bath.soft} ${DATA_KINDS.bath.text}` },
    activity: { icon: DATA_KINDS.activity.icon, cls: `${DATA_KINDS.activity.soft} ${DATA_KINDS.activity.text}` },
    meal: { icon: DATA_KINDS.meal.icon, cls: `${DATA_KINDS.meal.soft} ${DATA_KINDS.meal.text}` },
    medicine: { icon: DATA_KINDS.medicine.icon, cls: `${DATA_KINDS.medicine.soft} ${DATA_KINDS.medicine.text}` },
    immunisation: { icon: DATA_KINDS.immunisation.icon, cls: `${DATA_KINDS.immunisation.soft} ${DATA_KINDS.immunisation.text}` },
    nursing: { icon: DATA_KINDS.latch.icon, cls: `${DATA_KINDS.latch.soft} ${DATA_KINDS.latch.text}` },
  };

  const renderTimeline = () => {
    if (timelineDayGroups.length === 0) {
      return (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-8 text-center space-y-3">
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {pickedKinds.length > 0
              ? `No ${pickedKinds.length > 1 ? 'records of these kinds' : `${RECORD_KIND_CHIPS.find((c) => c.id === pickedKinds[0])!.label.toLowerCase()} records`}${loggerFilter.length === 0 ? '' : ` by ${caregiverFilterLabel(loggerFilter)}`} yet.`
              : loggerFilter.length === 0
                ? 'Nothing logged yet. Everything you log shows up here, newest first.'
                : `Nothing logged by ${caregiverFilterLabel(loggerFilter)}.`}
          </p>
          <button
            type="button"
            onClick={onOpenLogModal}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 rounded-xl cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log a measurement</span>
          </button>
        </div>
      );
    }
    const visible = timelineDayGroups.slice(0, timelineDays);
    const todayDate = getLocalTodayDateStr();
    const previewCount = APP_CONFIG.ui.historyTodayPreviewCount;
    return (
      <div className="space-y-3">
        {visible.map((group) => {
          const isOpen = openTimelineDays.has(group.date);
          // Folded: only today shows its latest few entries; other days show the header alone.
          const shown = isOpen ? group.entries : group.date === todayDate ? group.entries.slice(0, previewCount) : [];
          const hidden = group.entries.length - shown.length;
          return (
          <section
            key={group.date || 'none'}
            className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 px-4 py-1.5"
          >
            <button
              type="button"
              onClick={() => toggleTimelineDay(group.date)}
              aria-expanded={isOpen}
              className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">{formatTimelineDay(group.date)}</h3>
              <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {group.entries.length} {group.entries.length === 1 ? 'entry' : 'entries'}
                <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {shown.map((entry) => {
              const style = entry.iconKind
                ? { icon: DATA_KINDS[entry.iconKind].icon, cls: `${DATA_KINDS[entry.iconKind].soft} ${DATA_KINDS[entry.iconKind].text}` }
                : TIMELINE_KIND_STYLE[entry.kind];
              const Icon = style.icon;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => setPendingEditAction(entry.editAction)}
                  title="Tap to edit"
                  className="w-full min-h-13 py-2 border-t border-stone-100 dark:border-stone-800 flex items-center gap-2.5 text-left cursor-pointer hover:bg-stone-50/80 dark:hover:bg-stone-800/40"
                >
                  <span className="w-11 shrink-0 font-mono tabular-nums text-xs text-stone-500 dark:text-stone-400">
                    {entry.time || '—'}
                  </span>
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.cls}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-stone-900 dark:text-white break-words">{entry.title}</span>
                    {entry.sub && (
                      <span className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 break-words">{entry.sub}</span>
                    )}
                    {entry.who && (
                      <span className="block text-xs font-semibold text-stone-600 dark:text-stone-300 truncate">{entry.who}</span>
                    )}
                  </span>
                </button>
              );
            })}
            {!isOpen && shown.length > 0 && hidden > 0 && (
              <button
                type="button"
                onClick={() => toggleTimelineDay(group.date)}
                className="w-full min-h-11 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
              >
                Show all {group.entries.length} entries
              </button>
            )}
          </section>
          );
        })}
        {timelineDayGroups.length > timelineDays ? (
          <button
            type="button"
            onClick={() => setTimelineDays((n) => n + APP_CONFIG.ui.historyTimelineDaysStep)}
            className="w-full h-11 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
          >
            Show older days ({timelineDayGroups.length - timelineDays} more)
          </button>
        ) : (
          <p className="text-center text-xs text-stone-500 dark:text-stone-400">
            Tap a day to unfold it, and an entry to edit it. Use the Feeds &amp; diapers or Growth chips to delete.
          </p>
        )}
      </div>
    );
  };

  const typeChips: Array<{ id: HistorySubTab; label: string; count: number }> = [
    {
      id: 'all',
      label: 'All',
      count:
        filteredRoutine.length +
        filteredGrowth.length +
        (activeProfile ? (isBaby ? filteredBabyMeasurements.length : filteredFetalMeasurements.length) : 0) +
        timelineEntries.filter((e) => isRecordKindChip(e.kind)).length,
    },
    { id: 'routine', label: 'Feeds & diapers', count: filteredRoutine.length },
    { id: 'growth', label: 'Growth', count: filteredGrowth.length },
    ...(activeProfile
      ? [{ id: 'clinical' as HistorySubTab, label: isBaby ? 'Checkups' : 'Scans', count: clinicalCount }]
      : []),
    // Kinds with their own tables, listed once something of that kind is logged (or the chip is open).
    ...RECORD_KIND_CHIPS.map((c) => ({
      id: c.id as HistorySubTab,
      label: c.label,
      count: timelineEntries.filter((e) => e.kind === c.id).length,
    })).filter((c) => c.count > 0 || pickedKinds.some((k) => k === c.id)),
    ...(hasAttachedFetal
      ? [{ id: 'fetal-history' as HistorySubTab, label: 'In-womb', count: attachedFetalScans.length }]
      : []),
  ];

  const historyTools: Array<{
    key: string;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      key: 'import',
      label: 'Import many logs',
      hint: 'Paste a list or a photo of a written log',
      icon: Sparkles,
      onClick: () =>
        setMassImportTable(
          activeSubTab === 'growth' ? 'growth' : activeSubTab === 'routine' ? 'routine' : 'auto'
        ),
    },
    {
      key: 'duplicates',
      label: isDuplicateScanOpen ? 'Hide duplicate check' : 'Find duplicates',
      hint:
        duplicateGroups.length > 0
          ? `${duplicateGroups.length} group${duplicateGroups.length === 1 ? '' : 's'} share the same date and time`
          : 'Entries with the same date, time and type',
      icon: Copy,
      onClick: () =>
        setIsDuplicateScanOpen((prev) => {
          if (prev) setShowDuplicatesOnly(false);
          return !prev;
        }),
    },
    {
      key: 'optimise',
      label: 'Tidy up with Gemini',
      hint: 'Suggests fixes and moves details out of remarks; you approve each one',
      icon: Wand2,
      onClick: () =>
        setOptimizeScope(
          activeSubTab === 'growth' ? 'growth' : activeSubTab === 'routine' ? 'routine' : 'both'
        ),
    },
    {
      key: 'database',
      label: 'Site diagnostics',
      hint: 'Site services, settings keys and database. Needs the site password',
      icon: Activity,
      onClick: () => setIsDatabaseCheckOpen(true),
    },
    ...(activeProfile && onOpenEditProfileModal
      ? [
          {
            key: 'birth',
            label: isBaby ? 'Birth details' : 'Pregnancy details',
            hint: isBaby ? 'Birth date, weight, length and head' : 'Due date and profile details',
            icon: Pencil,
            onClick: onOpenEditProfileModal,
          },
        ]
      : []),
    ...(hasAttachedFetal
      ? [
          {
            key: 'womb',
            label: 'In-womb history',
            hint: 'Scans from the pregnancy profile',
            icon: HeartPulse,
            onClick: () => setIsHistoryModalOpen(true),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-3">
      {/* Filters: entry type chips, caregiver and Tools */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show entry type">
          {typeChips.map((chip) => {
            const kindChip = isRecordKindChip(chip.id) ? chip.id : null;
            const on = kindChip
              ? activeSubTab === 'all' && pickedKinds.includes(kindChip)
              : chip.id === 'all'
                ? activeSubTab === 'all' && pickedKinds.length === 0
                : activeSubTab === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  // Timeline kinds combine (tap again to drop one); All and the tables show on their own.
                  if (kindChip) {
                    const base = activeSubTab === 'all' ? pickedKinds : [];
                    const next = base.includes(kindChip) ? base.filter((k) => k !== kindChip) : [...base, kindChip];
                    setPickedKinds(RECORD_KIND_CHIPS.map((c) => c.id).filter((id) => next.includes(id)));
                    setActiveSubTab('all');
                  } else {
                    setPickedKinds([]);
                    setActiveSubTab(chip.id);
                  }
                }}
                aria-pressed={on}
                className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  on
                    ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                    : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800'
                }`}
              >
                <span>{chip.label}</span>
                <span className={`font-mono tabular-nums ${on ? 'opacity-80' : 'text-stone-500 dark:text-stone-400'}`}>
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <CaregiverFilter
            variant="segmented"
            allLabel="Everyone"
            loggers={availableLoggers}
            value={loggerFilter}
            onChange={setLoggerFilter}
            label="Filter history by caregiver"
          />
          <button
            type="button"
            onClick={() => setIsToolsOpen(true)}
            className="h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span>Tools</span>
            {duplicateGroups.length > 0 && isDuplicateScanOpen && (
              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300">
                {duplicateGroups.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <SiteDiagnosticsModal isOpen={isDatabaseCheckOpen} onClose={() => setIsDatabaseCheckOpen(false)} />

      {/* Tools sheet */}
      {isToolsOpen && (
        <div className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="History tools">
          <button
            type="button"
            aria-label="Close history tools"
            onClick={() => setIsToolsOpen(false)}
            className="absolute inset-0 bg-stone-950/45 cursor-default"
          />
          <div className="bae-panel relative w-full max-w-md bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 space-y-1">
            <div className="flex items-center justify-between pb-1">
              <h3 className="text-base font-bold text-stone-900 dark:text-white">History tools</h3>
              <button
                type="button"
                onClick={() => setIsToolsOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {historyTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.key}
                  type="button"
                  onClick={() => {
                    setIsToolsOpen(false);
                    tool.onClick();
                  }}
                  className="w-full min-h-14 px-1 py-2 border-t border-stone-100 dark:border-stone-800 first:border-t-0 flex items-center gap-3 text-left cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800/60 rounded-xl"
                >
                  <span className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-stone-900 dark:text-white">{tool.label}</span>
                    <span className="block text-xs text-stone-500 dark:text-stone-400">{tool.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Duplicate Detection Results Panel */}
      {isDuplicateScanOpen && (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-amber-200 dark:border-amber-800/70 shadow-xs overflow-hidden transition-colors">
          <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 bg-amber-50/50 dark:bg-amber-950/20">
            <div className="flex items-center gap-2.5 min-w-0">
              {duplicateGroups.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-stone-900 dark:text-white">
                  {duplicateGroups.length > 0
                    ? `${duplicateGroups.length} duplicate group${duplicateGroups.length === 1 ? '' : 's'} detected (${totalDuplicateEntries} entries)`
                    : 'No duplicates detected'}
                </h3>
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Checked entries with matching date, time, and entry type (entries without a time are skipped).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {duplicateGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDuplicatesOnly((prev) => !prev)}
                  className={`px-2.5 py-1.5 text-[0.6875rem] font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                    showDuplicatesOnly
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 border-stone-900 dark:border-stone-100'
                      : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-700'
                  }`}
                >
                  {showDuplicatesOnly ? 'Showing Duplicates Only' : 'Filter Tables to Duplicates'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsDuplicateScanOpen(false);
                  setShowDuplicatesOnly(false);
                }}
                aria-label="Close duplicate detector"
                className="bae-close p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {duplicateGroups.length > 0 && (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 max-h-[23.75rem] overflow-y-auto">
              {duplicateGroups.map((group) => (
                <div key={group.groupKey} className="px-5 py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                      <span className="font-sans font-bold text-stone-900 dark:text-white">
                        {group.entryTypeLabel}
                      </span>
                      <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                        ·
                      </span>
                      <span className="font-semibold text-stone-800 dark:text-stone-200">
                        {group.date}
                      </span>
                      {group.time && (
                        <>
                          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                            ·
                          </span>
                          <span className="font-semibold text-stone-800 dark:text-stone-200">
                            {group.time}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                        ·
                      </span>
                      <span className="font-sans text-[0.6875rem] text-stone-500 dark:text-stone-400">
                        {group.items.length} entries
                      </span>
                    </div>

                    <span
                      className={`text-[0.6875rem] font-semibold ${
                        group.isExactMatch
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {group.isExactMatch ? 'Exact duplicate' : 'Same date & time (values differ)'}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {group.items.map((item) => {
                      const confirmKey = `dup-${item.rowKey}`;
                      return (
                        <div
                          key={item.rowKey}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50/90 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-stone-800 dark:text-stone-100 break-words">
                              {item.summary}
                            </div>
                            <div className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-0.5">
                              {item.meta}
                            </div>
                          </div>

                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPendingEditAction(item.editAction)}
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-200/60 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                              title="Confirm to edit entry"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {pendingDeleteKey === confirmKey ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingDeleteKey(null);
                                  item.onDelete();
                                }}
                                className="px-2 py-1 text-[0.625rem] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteKey(confirmKey)}
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete duplicate entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rendered Tables */}
      {activeSubTab === 'all' && renderTimeline()}

      {activeSubTab === 'routine' && renderRoutineTable()}
      {activeSubTab === 'growth' && renderGrowthTable()}
      {activeSubTab === 'clinical' && renderClinicalTable()}
      {activeSubTab === 'fetal-history' && hasAttachedFetal && renderAttachedFetalTable()}

      {/* Attached Prenatal History Modal */}
      {hasAttachedFetal && activeProfile && (
        <AttachedPrenatalHistoryModal
          isOpen={isHistoryModalOpen}
          onClose={() => setIsHistoryModalOpen(false)}
          babyProfile={activeProfile}
        />
      )}

      {/* Confirmation Modal before editing any History entry */}
      <EditAuthModal
        isOpen={Boolean(pendingEditAction) && !isEditUnlocked}
        title="Confirm Edit History"
        description={
          pendingEditAction?.kind === 'routine'
            ? `Check the box below to edit routine record #${pendingEditAction.record.id}.`
            : pendingEditAction?.kind === 'growth'
              ? `Check the box below to edit growth record #${pendingEditAction.record.id}.`
              : pendingEditAction?.kind === 'baby'
                ? `Check the box below to edit paediatric checkup (${pendingEditAction.record.date}).`
                : pendingEditAction?.kind === 'fetal'
                  ? `Check the box below to edit ultrasound scan (${pendingEditAction.record.date}).`
                  : pendingEditAction?.kind === 'record'
                    ? 'Check the box below to edit this entry. Its form opens in the tab that logs it.'
                    : undefined
        }
        onClose={() => setPendingEditAction(null)}
        onAuthenticated={() => {
          if (!pendingEditAction) return;
          const action = pendingEditAction;
          setPendingEditAction(null);
          executeEditAction(action);
        }}
      />

      {/* Direct In-History Record Editor for Growth & Routine rows */}
      <EditCareRecordModal
        growthRecord={editingGrowthInHistory}
        routineRecord={editingRoutineInHistory}
        onClose={() => {
          setEditingGrowthInHistory(null);
          setEditingRoutineInHistory(null);
        }}
      />

      {/* Gemini-Enabled Mass Import Modal for Routine & Growth tables */}
      <MassImportModal
        isOpen={massImportTable !== null}
        initialTable={massImportTable ?? 'routine'}
        onClose={() => setMassImportTable(null)}
      />

      {/* Gemini Data Consistency & Remark Extraction Optimiser Modal */}
      <OptimizeHistoryModal
        isOpen={optimizeScope !== null}
        initialScope={optimizeScope ?? 'both'}
        routineRecords={filteredRoutine}
        growthRecords={filteredGrowth}
        onClose={() => setOptimizeScope(null)}
      />
    </div>
  );
};
