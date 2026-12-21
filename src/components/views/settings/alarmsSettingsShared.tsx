import type {
  AlarmRecord,
} from '../../../types';
import {
  formatDateYYYYMMDD,
  resolveAlarmRecordDate,
} from '../../../utils/alarmTrigger';

// Moved out of AlarmsSettingsTab.tsx with the code unchanged.

export type AlarmFilter = 'all' | 'active' | 'inactive';

export function formatCountdownBadge(alarm: Pick<AlarmRecord, 'alarm_date' | 'alarm_time'>): string | null {
  const dt = resolveAlarmRecordDate(alarm);
  if (!dt) return null;
  const diffMin = Math.round((dt.getTime() - Date.now()) / 60_000);
  if (diffMin < 0) return null;
  if (diffMin < 1) return '< 1m';
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return remHrs > 0 ? `in ${days}d ${remHrs} h` : `in ${days}d`;
  }
  if (hrs === 0) return `in ${mins} min`;
  if (mins === 0) return `in ${hrs} h`;
  return `in ${hrs} h ${mins} min`;
}

export function formatAlarmDateChip(alarmDate: string | null): string | null {
  if (!alarmDate) return null;
  const today = formatDateYYYYMMDD(new Date());
  const tomorrowDt = new Date();
  tomorrowDt.setDate(tomorrowDt.getDate() + 1);
  const tomorrow = formatDateYYYYMMDD(tomorrowDt);

  if (alarmDate === today) return 'Today';
  if (alarmDate === tomorrow) return 'Tomorrow';
  const parts = alarmDate.split('-').map((n) => parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return dt.toLocaleDateString('en-GB', { month: 'long', day: 'numeric' });
  }
  return alarmDate;
}

export function formatLastTriggeredShort(iso: string | null): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleString('en-GB', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getStatusBadgeStyle(statusRaw: string | null): { label: string; className: string } {
  const st = (statusRaw ?? 'active').toLowerCase();
  switch (st) {
    case 'active':
      return {
        label: 'Active',
        className:
          'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80',
      };
    case 'snoozed':
      return {
        label: 'Snoozed',
        className:
          'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/80',
      };
    case 'triggered':
      return {
        label: 'Triggered',
        className:
          'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/80',
      };
    case 'dismissed':
      return {
        label: 'Dismissed',
        className:
          'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700',
      };
    default:
      return {
        label: 'Paused',
        className:
          'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700',
      };
  }
}
