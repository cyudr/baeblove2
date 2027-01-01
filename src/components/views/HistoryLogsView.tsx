import { titleOfMilestone } from '../../utils/milestoneTitle';
import { RecentlyDeleted } from '../common/RecentlyDeleted';
import { stoolTextureOf, stoolWords } from '../../utils/stoolTexture';
import { OlderHistoryNote } from '../common/OlderHistoryNote';
import React, { useEffect, useMemo, useState } from 'react';
import { matchesCaregiverFilter } from '../../utils/caregiver';
import { CaregiverFilter } from '../common/CaregiverFilter';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { UnitConverter } from '../../data/growthStandards';
import {
  doesRecordMatchProfile,
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  getGrowthRecordDate,
  getRoutineRecordDate,
  normalizeRoutineTimeHHMM,
} from '../../utils/careInterpreter';
import {
  getLocalTodayDateStr,
} from '../../utils/ageCalculator';
import {
  Trash2,
  HeartPulse,
  Baby,
  Pencil,
  Droplets,
  Scale,
  Sparkles,
  Copy,
  AlertTriangle,
  CheckCircle2,
  X,
  Wand2,
  Activity,
  MoreHorizontal,
} from 'lucide-react';
import { AttachedPrenatalHistoryModal } from '../modals/AttachedPrenatalHistoryModal';
import { EditAuthModal } from '../modals/EditAuthModal';
import { SiteDiagnosticsModal } from './settings/SiteDiagnosticsModal';
import { EditCareRecordModal } from '../modals/EditCareRecordModal';
import { MassImportModal, type MassImportTable } from '../modals/MassImportModal';
import { OptimizeHistoryModal, type OptimizeScope } from '../modals/OptimizeHistoryModal';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { RECORD_EDIT_TAB, requestRecordEdit } from '../../lib/recordEditIntent';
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
import { withDeleteConfirm } from '../../lib/deleteConfirm';
import {
  type DuplicateEntryType,
  type DuplicateGroup,
  type DuplicateItem,
  type HistorySubTab,
  type PendingEditAction,
  RECORD_KIND_CHIPS,
  type RecordKindChip,
  formatDateTime,
  isRecordKindChip,
} from './history/historyShared';
import { HistoryRoutineTable } from './history/HistoryRoutineTable';
import { HistoryGrowthTable } from './history/HistoryGrowthTable';
import { HistoryClinicalTable } from './history/HistoryClinicalTable';
import { HistoryAttachedFetalTable } from './history/HistoryAttachedFetalTable';
import { HistoryTimeline } from './history/HistoryTimeline';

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
      if (stoolWords(row)) parts.push(`Stool: ${stoolWords(row)}`);
      if (row.remark?.trim()) parts.push(`"${row.remark.trim()}"`);

      const fingerprint = JSON.stringify([
        row.emb_mL ?? null,
        row.formula_mL ?? null,
        row.feed_duration_min ?? null,
        (row.feeding_method ?? '').trim().toLowerCase(),
        (row.diaper ?? '').trim().toLowerCase(),
        row['diaper load'] ?? null,
        (row.stool ?? '').trim().toLowerCase(),
        stoolTextureOf(row),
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

  const renderRoutineTable = () => (
    <HistoryRoutineTable
      displayedRoutine={displayedRoutine}
      duplicateRowKeys={duplicateRowKeys}
      foldedLogLimit={foldedLogLimit}
      isDuplicateScanOpen={isDuplicateScanOpen}
      isRoutineHistoryExpanded={isRoutineHistoryExpanded}
      onNavigateTab={onNavigateTab}
      removeRoutineRecord={removeRoutineRecord}
      setIsRoutineHistoryExpanded={setIsRoutineHistoryExpanded}
      setMassImportTable={setMassImportTable}
      setPendingEditAction={setPendingEditAction}
      showDuplicatesOnly={showDuplicatesOnly}
    />
  );

  const renderGrowthTable = () => (
    <HistoryGrowthTable
      activeProfile={activeProfile}
      displayedGrowth={displayedGrowth}
      duplicateRowKeys={duplicateRowKeys}
      foldedLogLimit={foldedLogLimit}
      isBaby={isBaby}
      isDuplicateScanOpen={isDuplicateScanOpen}
      isGrowthHistoryExpanded={isGrowthHistoryExpanded}
      onNavigateTab={onNavigateTab}
      removeGrowthRecord={removeGrowthRecord}
      setIsGrowthHistoryExpanded={setIsGrowthHistoryExpanded}
      setMassImportTable={setMassImportTable}
      setPendingEditAction={setPendingEditAction}
      showDuplicatesOnly={showDuplicatesOnly}
      unitSystem={unitSystem}
    />
  );

  const renderClinicalTable = () => (
    <HistoryClinicalTable
      activeProfile={activeProfile}
      deleteBabyMeasurement={deleteBabyMeasurement}
      deleteFetalMeasurement={deleteFetalMeasurement}
      displayedBabyMeasurements={displayedBabyMeasurements}
      displayedFetalMeasurements={displayedFetalMeasurements}
      duplicateRowKeys={duplicateRowKeys}
      foldedLogLimit={foldedLogLimit}
      isBaby={isBaby}
      isClinicalHistoryExpanded={isClinicalHistoryExpanded}
      isDuplicateScanOpen={isDuplicateScanOpen}
      onEditBabyMeasurement={onEditBabyMeasurement}
      onEditFetalMeasurement={onEditFetalMeasurement}
      onOpenLogModal={onOpenLogModal}
      setIsClinicalHistoryExpanded={setIsClinicalHistoryExpanded}
      setPendingEditAction={setPendingEditAction}
      showDuplicatesOnly={showDuplicatesOnly}
      unitSystem={unitSystem}
    />
  );

  const renderAttachedFetalTable = () => (
    <HistoryAttachedFetalTable
      attachedFetalScans={attachedFetalScans}
      foldedLogLimit={foldedLogLimit}
      isAttachedFetalExpanded={isAttachedFetalExpanded}
      setIsAttachedFetalExpanded={setIsAttachedFetalExpanded}
      setIsHistoryModalOpen={setIsHistoryModalOpen}
      unitSystem={unitSystem}
    />
  );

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
      if (stoolWords(row)) extra.push(`Stool ${stoolWords(row)}`);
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
    fussy: { icon: DATA_KINDS.fussy.icon, cls: `${DATA_KINDS.fussy.soft} ${DATA_KINDS.fussy.text}` },
    meal: { icon: DATA_KINDS.meal.icon, cls: `${DATA_KINDS.meal.soft} ${DATA_KINDS.meal.text}` },
    medicine: { icon: DATA_KINDS.medicine.icon, cls: `${DATA_KINDS.medicine.soft} ${DATA_KINDS.medicine.text}` },
    immunisation: { icon: DATA_KINDS.immunisation.icon, cls: `${DATA_KINDS.immunisation.soft} ${DATA_KINDS.immunisation.text}` },
    nursing: { icon: DATA_KINDS.latch.icon, cls: `${DATA_KINDS.latch.soft} ${DATA_KINDS.latch.text}` },
  };

  const renderTimeline = () => (
    <HistoryTimeline
      TIMELINE_KIND_STYLE={TIMELINE_KIND_STYLE}
      formatTimelineDay={formatTimelineDay}
      loggerFilter={loggerFilter}
      onOpenLogModal={onOpenLogModal}
      openTimelineDays={openTimelineDays}
      pickedKinds={pickedKinds}
      setPendingEditAction={setPendingEditAction}
      setTimelineDays={setTimelineDays}
      timelineDayGroups={timelineDayGroups}
      timelineDays={timelineDays}
      toggleTimelineDay={toggleTimelineDay}
    />
  );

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
      hint: 'Moves details out of remarks, fixes units and lists missing details; you approve each change',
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
                            <button
                              type="button"
                              onClick={() =>
                                withDeleteConfirm('duplicate entry', () => {
                                  item.onDelete();
                                })
                              }
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete duplicate entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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

      <OlderHistoryNote />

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

      <RecentlyDeleted milestoneTitle={titleOfMilestone} card />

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
