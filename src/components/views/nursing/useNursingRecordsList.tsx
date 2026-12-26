import { useMemo, useState } from 'react';
import { careDayOfDateTime, careToday } from '../../../lib/dayTimes';
import { matchesCaregiverFilter } from '../../../utils/caregiver';
import { APP_CONFIG } from '../../../appConfig';
import type {
  BreastfeedingSession,
  MilkStashItem,
} from '../../../types';
import { useIsPendingDelete } from '../../../lib/undoStore';
import { useDayFolds } from '../../common/RecordDayFold';
import {
  formatStorageLocationLabel,
  splitStamp,
  type SessionFilterMode,
  type StashEvent,
  type NursingRecord,
} from './nursingHelpers';

export interface UseNursingRecordsListInput {
  activeBreastfeedingSessions: BreastfeedingSession[];
  activeMilkStashItems: MilkStashItem[];
  sessionFilter: SessionFilterMode[];
}

/** Records list of the Nursing screen: filters, grouping by day and the rows shown. Moved unchanged from BreastfeedingView. */
export function useNursingRecordsList({
  activeBreastfeedingSessions,
  activeMilkStashItems,
  sessionFilter,
}: UseNursingRecordsListInput) {
  // History list (Growth-tab style): caregiver filter on top of the type filter, newest first
  const [historyLoggerFilter, setHistoryLoggerFilter] = useState<string[]>([]);
  const [isSessionTableExpanded, setIsSessionTableExpanded] = useState<boolean>(false);
  // Records card: the latest days are listed, each folded until tapped.
  const recordDayLimit = APP_CONFIG.ui.foldedRecordDaysCount;
  const recordDayFolds = useDayFolds(careToday());
  const loggerFilteredSessions = useMemo(
    () =>
      historyLoggerFilter.length === 0
        ? activeBreastfeedingSessions
        : activeBreastfeedingSessions.filter((s) => matchesCaregiverFilter(s.loggedBy, historyLoggerFilter)),
    [activeBreastfeedingSessions, historyLoggerFilter]
  );
  const historySessions = useMemo(
    () =>
      loggerFilteredSessions.filter((s) => {
        if (sessionFilter.length === 0) return true;
        if (s.sessionType === 'expression') return sessionFilter.includes('expression');
        if (s.sessionType === 'latch') return sessionFilter.includes('latch');
        return false;
      }),
    [loggerFilteredSessions, sessionFilter]
  );

  // Stash movements for Records: stored, moved between places, used or discarded.
  const stashEvents = useMemo<StashEvent[]>(() => {
    const out: StashEvent[] = [];
    const byCaregiver = (name?: string) =>
      historyLoggerFilter.length === 0 || matchesCaregiverFilter(name ?? null, historyLoggerFilter);
    for (const item of activeMilkStashItems) {
      const label = item.containerLabel?.trim() || `${item.initialVolumeMl} mL batch`;
      if (byCaregiver(item.loggedBy)) {
        out.push({
          key: `st-${item.id}`,
          item,
          kind: 'stored',
          date: item.expressedDate,
          time: (item.expressedTime || '').slice(0, 5),
          title: `Stored ${item.initialVolumeMl} mL`,
          detail: [label, (item.movementHistory?.[0]?.fromLocation ?? item.location) ? formatStorageLocationLabel(item.movementHistory?.[0]?.fromLocation ?? item.location) : null]
            .filter(Boolean)
            .join(' · '),
          loggedBy: item.loggedBy,
        });
      }
      for (const mv of item.movementHistory ?? []) {
        if (!byCaregiver(mv.loggedBy)) continue;
        const at = splitStamp(mv.movedAt);
        out.push({
          key: `mv-${item.id}-${mv.id}`,
          item,
          kind: 'moved',
          date: at.date,
          time: at.time,
          title: `Moved to ${formatStorageLocationLabel(mv.toLocation).toLowerCase()}`,
          detail: [label, `from ${formatStorageLocationLabel(mv.fromLocation).toLowerCase()}`].join(' · '),
          loggedBy: mv.loggedBy,
        });
      }
      if ((item.status === 'used' || item.status === 'discarded') && item.usedAt && byCaregiver(item.loggedBy)) {
        const at = splitStamp(item.usedAt);
        out.push({
          key: `us-${item.id}`,
          item,
          kind: item.status,
          date: at.date,
          time: at.time,
          title: item.status === 'used' ? 'Used' : `Discarded ${item.remainingVolumeMl > 0 ? `${item.remainingVolumeMl} mL` : ''}`.trim(),
          detail: label,
          loggedBy: item.loggedBy,
        });
      }
    }
    return out;
  }, [activeMilkStashItems, historyLoggerFilter]);

  // Sessions and stash events in one newest-first list. "All" leaves out a batch stored from a
  // logged expression, since the expression row already shows it.
  const isPendingDelete = useIsPendingDelete();
  const nursingRecords = useMemo<NursingRecord[]>(() => {
    const rows: NursingRecord[] = historySessions.map((s) => ({
      key: `s-${s.id}`,
      date: careDayOfDateTime(s.date, s.time),
      sortKey: `${s.date}T${(s.time || '00:00').slice(0, 5)}`,
      type: 'session' as const,
      s,
    }));
    if (sessionFilter.length === 0 || sessionFilter.includes('stash')) {
      // While expressions are listed too, a batch stored from a logged expression is already on that row.
      const expressionsShown = sessionFilter.length === 0 || sessionFilter.includes('expression');
      for (const e of stashEvents) {
        if (expressionsShown && e.kind === 'stored' && e.item.sourceSessionId) continue;
        rows.push({ key: e.key, date: careDayOfDateTime(e.date, e.time), sortKey: `${e.date}T${e.time || '00:00'}`, type: 'stash', e });
      }
    }
    return rows
      .filter((r) => r.type !== 'session' || !isPendingDelete(`nursing:${r.s.id}`))
      .sort((a, b) => b.date.localeCompare(a.date) || b.sortKey.localeCompare(a.sortKey));
  }, [historySessions, stashEvents, sessionFilter, isPendingDelete]);

  return {
    historyLoggerFilter,
    isPendingDelete,
    isSessionTableExpanded,
    loggerFilteredSessions,
    nursingRecords,
    recordDayFolds,
    recordDayLimit,
    setHistoryLoggerFilter,
    setIsSessionTableExpanded,
    stashEvents,
  };
}
