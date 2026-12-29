import { type DataKind } from '../../../lib/dataKinds';
import { type RecordEditTarget } from '../../../lib/recordEditIntent';
import type {
  BabyMeasurement,
  FetalMeasurement,
  GrowthRecord,
  RoutineRecord,
} from '../../../types';

// Moved out of HistoryLogsView.tsx with the code unchanged.

export type HistorySubTab = 'all' | 'routine' | 'growth' | 'clinical' | 'fetal-history' | RecordKindChip;

/** Kinds kept in their own tables (sleep, bath and activities, meals, medicine, vaccines, nursing): shown in the timeline. */
export type RecordKindChip = 'sleep' | 'bath' | 'activity' | 'fussy' | 'meal' | 'medicine' | 'immunisation' | 'nursing';
export const RECORD_KIND_CHIPS: Array<{ id: RecordKindChip; label: string; kind: DataKind }> = [
  { id: 'sleep', label: 'Sleep', kind: 'sleep' },
  { id: 'bath', label: 'Baths', kind: 'bath' },
  { id: 'activity', label: 'Activities', kind: 'activity' },
  { id: 'fussy', label: 'Fussy', kind: 'fussy' },
  { id: 'meal', label: 'Meals', kind: 'meal' },
  { id: 'nursing', label: 'Nursing', kind: 'latch' },
  { id: 'medicine', label: 'Medicine', kind: 'medicine' },
  { id: 'immunisation', label: 'Immunisations', kind: 'immunisation' },
];
export const isRecordKindChip = (tab: string): tab is RecordKindChip =>
  RECORD_KIND_CHIPS.some((c) => c.id === tab);

export type PendingEditAction =
  | { kind: 'routine'; record: RoutineRecord }
  | { kind: 'growth'; record: GrowthRecord }
  | { kind: 'baby'; record: BabyMeasurement }
  | { kind: 'fetal'; record: FetalMeasurement }
  | { kind: 'record'; target: RecordEditTarget };

export type DuplicateEntryType = 'routine' | 'growth' | 'baby' | 'fetal';

export interface DuplicateItem {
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

export interface DuplicateGroup {
  groupKey: string;
  entryType: DuplicateEntryType;
  entryTypeLabel: string;
  date: string;
  time: string;
  isExactMatch: boolean;
  items: DuplicateItem[];
}

export function formatDateTime(iso: string): string {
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

export function tempBadgeClasses(severity: 'low' | 'normal' | 'elevated' | 'fever'): string {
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
