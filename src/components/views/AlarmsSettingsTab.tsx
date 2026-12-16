import { PushReminderToggle } from '../common/PushReminderToggle';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { CaregiverChips } from '../common/CaregiverChips';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import { isSupabaseConfigured } from '../../lib/supabase';
import type {
  AlarmCategoryType,
  AlarmPreferences,
  AlarmRecord,
  AlarmRepeatRule,
  AlarmSoundPreset,
  AlarmStatus,
  QuietHoursMode,
} from '../../types';
import {
  formatDateYYYYMMDD,
  formatTimeHHMM,
  getAlarmCategoryLabel,
  getAlarmSoundLabel,
  getRepeatRuleLabel,
  isAlarmEligibleForAutoCleanup,
  isWithinQuietHours,
  normalizeAlarmCategory,
  normalizeAlarmSound,
  normalizeRepeatRule,
  playAlarmChime,
  resolveAlarmRecordDate,
  resolveAlarmVolumePct,
  resolveUpcomingAlarmDate,
  unlockAlarmAudio,
} from '../../utils/alarmTrigger';
import { EditAuthModal } from '../modals/EditAuthModal';

type AlarmFilter = 'all' | 'active' | 'inactive';

function formatCountdownBadge(alarm: Pick<AlarmRecord, 'alarm_date' | 'alarm_time'>): string | null {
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

function formatAlarmDateChip(alarmDate: string | null): string | null {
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

function formatLastTriggeredShort(iso: string | null): string | null {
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

function getStatusBadgeStyle(statusRaw: string | null): { label: string; className: string } {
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

export const AlarmsSettingsTab: React.FC = () => {
  const {
    activeProfile,
    activeAlarms,
    alarmPreferences,
    addAlarmRecord,
    editAlarmRecord,
    removeAlarmRecord,
    cleanupExpiredAlarms,
    saveAlarmPreferences,
    resetAlarmPreferences,
    refreshCareTables,
    isCareTablesLoading,
    isEditUnlocked,
  } = useApp();

  const [isAlarmFormExpanded, setIsAlarmFormExpanded] = useState<boolean>(false);
  const { resetAutoFoldTimer: resetAlarmFormAutoFold } = useAutoFoldTimer(
    isAlarmFormExpanded,
    () => setIsAlarmFormExpanded(false)
  );

  const [isPrefsCardExpanded, setIsPrefsCardExpanded] = useState<boolean>(false);
  const { resetAutoFoldTimer: resetPrefsCardAutoFold } = useAutoFoldTimer(
    isPrefsCardExpanded,
    () => setIsPrefsCardExpanded(false)
  );

  const defaultTime = useMemo(() => {
    const dt = new Date(Date.now() + 60 * 60_000);
    dt.setMinutes(Math.ceil(dt.getMinutes() / 5) * 5, 0, 0);
    return formatTimeHHMM(dt);
  }, []);

  const defaultDate = useMemo(() => {
    const dt = resolveUpcomingAlarmDate(defaultTime);
    return formatDateYYYYMMDD(dt);
  }, [defaultTime]);

  // Add / Edit Alarm form state (mapped 1:1 to `public.alarms`)
  const [editingAlarmId, setEditingAlarmId] = useState<number | null>(null);
  const [alarmDate, setAlarmDate] = useState<string>(defaultDate);
  const [alarmTime, setAlarmTime] = useState<string>(defaultTime);
  const [alarmLabel, setAlarmLabel] = useState<string>('');
  const [alarmSound, setAlarmSound] = useState<AlarmSoundPreset>(alarmPreferences.defaultSound);
  const [alarmVolume, setAlarmVolume] = useState<number>(
    resolveAlarmVolumePct(alarmPreferences.defaultVolumePct, APP_CONFIG.alarms.defaultVolume)
  );
  const [alarmCategory, setAlarmCategory] = useState<AlarmCategoryType>(
    APP_CONFIG.alarms.defaultCategory
  );
  const [repeatRule, setRepeatRule] = useState<AlarmRepeatRule>(
    APP_CONFIG.alarms.defaultRepeatRule
  );
  const [snoozeMinutes, setSnoozeMinutes] = useState<number>(
    alarmPreferences.defaultSnoozeMinutes
  );
  const [alarmStatus, setAlarmStatus] = useState<AlarmStatus>(APP_CONFIG.alarms.defaultStatus);
  const [loggedBy, setLoggedBy] = useState<string>(APP_CONFIG.alarms.defaultLoggedBy);
  const [remark, setRemark] = useState<string>('');
  const [filterMode, setFilterMode] = useState<AlarmFilter>('active');
  const [volumeEditorAlarmId, setVolumeEditorAlarmId] = useState<number | null>(null);
  const [volumeEditorValue, setVolumeEditorValue] = useState<number>(APP_CONFIG.alarms.defaultVolume);
  const [isSavingInlineVolume, setIsSavingInlineVolume] = useState<boolean>(false);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Alarm Preferences draft state (Default Preferences + Quiet Hours + Auto-Cleanup)
  const [prefsDraft, setPrefsDraft] = useState<AlarmPreferences>(alarmPreferences);
  const [isSavingPrefs, setIsSavingPrefs] = useState<boolean>(false);
  const [prefsMessage, setPrefsMessage] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [isCleaningUp, setIsCleaningUp] = useState<boolean>(false);

  const [pendingProtectedAction, setPendingProtectedAction] = useState<(() => void) | null>(null);
  const [isEditAuthOpen, setIsEditAuthOpen] = useState<boolean>(false);

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  // Keep prefsDraft synced when remote Realtime updates arrive
  useEffect(() => {
    setPrefsDraft(alarmPreferences);
  }, [alarmPreferences]);

  // Keep new-alarm form defaults aligned when not editing an existing alarm
  useEffect(() => {
    if (editingAlarmId === null) {
      setAlarmSound(alarmPreferences.defaultSound);
      setAlarmVolume(
        resolveAlarmVolumePct(alarmPreferences.defaultVolumePct, APP_CONFIG.alarms.defaultVolume)
      );
      setSnoozeMinutes(alarmPreferences.defaultSnoozeMinutes);
    }
  }, [
    alarmPreferences.defaultSound,
    alarmPreferences.defaultVolumePct,
    alarmPreferences.defaultSnoozeMinutes,
    editingAlarmId,
  ]);

  const runProtectedAction = (action: () => void) => {
    if (isEditUnlocked) {
      action();
      return;
    }
    setPendingProtectedAction(() => action);
    setIsEditAuthOpen(true);
  };

  const resetForm = () => {
    setEditingAlarmId(null);
    setAlarmDate(defaultDate);
    setAlarmTime(defaultTime);
    setAlarmLabel('');
    setAlarmSound(alarmPreferences.defaultSound);
    setAlarmVolume(
      resolveAlarmVolumePct(alarmPreferences.defaultVolumePct, APP_CONFIG.alarms.defaultVolume)
    );
    setAlarmCategory(APP_CONFIG.alarms.defaultCategory);
    setRepeatRule(APP_CONFIG.alarms.defaultRepeatRule);
    setSnoozeMinutes(alarmPreferences.defaultSnoozeMinutes);
    setAlarmStatus(APP_CONFIG.alarms.defaultStatus);
    setLoggedBy(APP_CONFIG.alarms.defaultLoggedBy);
    setRemark('');
    setFormError(null);
  };

  const handleRequestNotifications = () => {
    unlockAlarmAudio();
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    void Notification.requestPermission()
      .then((perm) => setNotificationPermission(perm))
      .catch(() => {
        // Ignore browser permission rejection
      });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAlarmAudio();
    setFormError(null);
    setFormSuccess(null);

    if (!alarmTime.trim()) {
      setFormError('Please pick an alarm time.');
      return;
    }
    if (!alarmLabel.trim()) {
      setFormError('Please enter an alarm label.');
      return;
    }

    const resolvedDateStr =
      alarmDate.trim() || formatDateYYYYMMDD(resolveUpcomingAlarmDate(alarmTime.trim()));

    setIsSaving(true);
    try {
      if (editingAlarmId !== null) {
        const res = await editAlarmRecord(editingAlarmId, {
          alarm_date: resolvedDateStr,
          alarm_time: alarmTime.trim(),
          alarm_label: alarmLabel.trim(),
          alarm_sound: alarmSound,
          alarmVolume: resolveAlarmVolumePct(alarmVolume, alarmPreferences.defaultVolumePct),
          category: alarmCategory,
          repeat_rule: repeatRule,
          snooze_minutes: snoozeMinutes,
          status: alarmStatus,
          name: loggedBy.trim() || APP_CONFIG.alarms.defaultLoggedBy,
          remark: remark.trim() || null,
        });
        if (res.error) {
          setFormError(res.error);
          return;
        }
        setFormSuccess('Reminder updated.');
        resetForm();
        setIsAlarmFormExpanded(false);
      } else {
        const res = await addAlarmRecord({
          alarm_date: resolvedDateStr,
          alarm_time: alarmTime.trim(),
          alarm_label: alarmLabel.trim(),
          alarm_sound: alarmSound,
          alarmVolume: resolveAlarmVolumePct(alarmVolume, alarmPreferences.defaultVolumePct),
          category: alarmCategory,
          repeat_rule: repeatRule,
          snooze_minutes: snoozeMinutes,
          status: alarmStatus,
          name: loggedBy.trim() || APP_CONFIG.alarms.defaultLoggedBy,
          remark: remark.trim() || null,
        });
        if (res.error) {
          setFormError(res.error);
          return;
        }
        setFormSuccess('Reminder saved and on.');
        resetForm();
        setIsAlarmFormExpanded(false);
      }
      window.setTimeout(() => setFormSuccess(null), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEdit = (alarm: AlarmRecord) => {
    runProtectedAction(() => {
      setEditingAlarmId(alarm.id);
      setAlarmDate(alarm.alarm_date ?? defaultDate);
      setAlarmTime(alarm.alarm_time ?? defaultTime);
      setAlarmLabel(alarm.alarm_label ?? '');
      setAlarmSound(normalizeAlarmSound(alarm.alarm_sound));
      setAlarmVolume(
        resolveAlarmVolumePct(alarm.alarmVolume, alarmPreferences.defaultVolumePct)
      );
      setAlarmCategory(normalizeAlarmCategory(alarm.category));
      setRepeatRule(normalizeRepeatRule(alarm.repeat_rule));
      setSnoozeMinutes(alarm.snooze_minutes ?? alarmPreferences.defaultSnoozeMinutes);
      const rawStatus = (alarm.status ?? 'active').toLowerCase() as AlarmStatus;
      const validStatuses: AlarmStatus[] = ['active', 'paused', 'snoozed', 'triggered', 'dismissed'];
      setAlarmStatus(validStatuses.includes(rawStatus) ? rawStatus : 'active');
      setLoggedBy(alarm.name ?? APP_CONFIG.alarms.defaultLoggedBy);
      setRemark(alarm.remark ?? '');
      setFormError(null);
      setFormSuccess(null);
      setIsAlarmFormExpanded(true);
    });
  };

  const handleToggleAlarmActive = async (alarm: AlarmRecord) => {
    unlockAlarmAudio();
    const currentStatus = (alarm.status ?? 'active').toLowerCase();
    const isCurrentlyLive = currentStatus === 'active' || currentStatus === 'snoozed';
    const nextStatus: AlarmStatus = isCurrentlyLive ? 'paused' : 'active';
    const nextDate =
      !isCurrentlyLive && alarm.alarm_time
        ? formatDateYYYYMMDD(resolveUpcomingAlarmDate(alarm.alarm_time))
        : alarm.alarm_date;

    const res = await editAlarmRecord(alarm.id, {
      status: nextStatus,
      ...(nextDate ? { alarm_date: nextDate } : {}),
    });
    if (res.error) {
      setFormError(res.error);
    }
  };

  const handleDeleteAlarm = (alarm: AlarmRecord) => {
    runProtectedAction(async () => {
      const res = await removeAlarmRecord(alarm.id);
      if (res.error) {
        setFormError(res.error);
      } else if (editingAlarmId === alarm.id) {
        resetForm();
      }
    });
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAlarmAudio();
    setIsSavingPrefs(true);
    setPrefsMessage(null);
    try {
      const res = await saveAlarmPreferences(prefsDraft, loggedBy);
      if (res.error) {
        setPrefsMessage({ type: 'error', text: res.error });
      } else if (res.columnsMissing) {
        setPrefsMessage({
          type: 'info',
          text: 'Preferences saved & active now (synced via fallback). Add the 9 alarm columns to public."appConfig" to store directly in appConfig.',
        });
      } else {
        setPrefsMessage({
          type: 'success',
          text: 'Alarm preferences saved to Supabase appConfig.',
        });
        window.setTimeout(() => setPrefsMessage(null), 3000);
      }
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleResetPrefs = async () => {
    setIsSavingPrefs(true);
    setPrefsMessage(null);
    try {
      const res = await resetAlarmPreferences();
      if (res.error) {
        setPrefsMessage({ type: 'error', text: res.error });
      } else {
        setPrefsMessage({ type: 'success', text: 'Alarm preferences reset to defaults.' });
        window.setTimeout(() => setPrefsMessage(null), 2500);
      }
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleRunCleanupNow = async () => {
    setIsCleaningUp(true);
    setPrefsMessage(null);
    try {
      const res = await cleanupExpiredAlarms();
      if (res.error) {
        setPrefsMessage({ type: 'error', text: res.error });
      } else if (res.removedCount === 0) {
        setPrefsMessage({ type: 'info', text: 'No expired one-off alarms to clean up right now.' });
      } else {
        setPrefsMessage({
          type: 'success',
          text: `Cleaned up ${res.removedCount} expired alarm${res.removedCount === 1 ? '' : 's'}.`,
        });
      }
    } finally {
      setIsCleaningUp(false);
    }
  };

  const activeCount = activeAlarms.filter((a) => {
    const st = (a.status ?? 'active').toLowerCase();
    return st === 'active' || st === 'snoozed';
  }).length;

  const eligibleCleanupCount = useMemo(
    () => activeAlarms.filter((a) => isAlarmEligibleForAutoCleanup(a, prefsDraft)).length,
    [activeAlarms, prefsDraft]
  );

  const quietHoursActiveNow = useMemo(() => isWithinQuietHours(prefsDraft), [prefsDraft]);

  const filteredAlarms = useMemo(() => {
    return activeAlarms.filter((a) => {
      const st = (a.status ?? 'active').toLowerCase();
      const isLive = st === 'active' || st === 'snoozed';
      if (filterMode === 'active') return isLive;
      if (filterMode === 'inactive') return !isLive;
      return true;
    });
  }, [activeAlarms, filterMode]);

  const nextUp = useMemo(() => {
    let best: { alarm: AlarmRecord; at: Date } | null = null;
    for (const a of activeAlarms) {
      const st = (a.status ?? 'active').toLowerCase();
      if (st !== 'active' && st !== 'snoozed') continue;
      let at = resolveAlarmRecordDate(a);
      if (!at) continue;
      if (at.getTime() < Date.now() - 60_000) {
        if (normalizeRepeatRule(a.repeat_rule) === 'once' || !a.alarm_time) continue;
        at = resolveUpcomingAlarmDate(a.alarm_time);
      }
      if (!best || at.getTime() < best.at.getTime()) best = { alarm: a, at };
    }
    return best;
  }, [activeAlarms]);

  const openNewReminder = () => {
    unlockAlarmAudio();
    resetForm();
    setFormSuccess(null);
    setIsAlarmFormExpanded(true);
  };

  return (
    <div className="space-y-3">
      {/* Next reminder */}
      <section className="rounded-3xl bg-stone-900 dark:bg-stone-950 border border-stone-900 dark:border-stone-800 text-stone-50 p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-amber-300">Next reminder</span>
          {quietHoursActiveNow && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-900/70 text-xs font-bold text-indigo-200">
              <Moon className="w-3 h-3" />
              Quiet hours
            </span>
          )}
        </div>
        {nextUp ? (
          <>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="font-mono tabular-nums text-3xl font-black">
                {formatTimeHHMM(nextUp.at)}
              </span>
              <span className="text-sm text-stone-300">
                {formatAlarmDateChip(formatDateYYYYMMDD(nextUp.at)) ?? ''}
                {formatCountdownBadge({ alarm_date: formatDateYYYYMMDD(nextUp.at), alarm_time: formatTimeHHMM(nextUp.at) })
                  ? ` · ${formatCountdownBadge({ alarm_date: formatDateYYYYMMDD(nextUp.at), alarm_time: formatTimeHHMM(nextUp.at) })}`
                  : ''}
              </span>
            </div>
            <div className="text-base font-bold break-words">{nextUp.alarm.alarm_label || 'Reminder'}</div>
          </>
        ) : (
          <div className="text-base font-bold">No reminders are on</div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-stone-400">
            Notifications on this device:{' '}
            <span
              className={`font-bold ${
                notificationPermission === 'granted' ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {notificationPermission === 'granted'
                ? 'allowed'
                : notificationPermission === 'unsupported'
                  ? 'not supported'
                  : notificationPermission === 'denied'
                    ? 'blocked in browser settings'
                    : 'not allowed yet'}
            </span>
          </span>
          {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && notificationPermission !== 'denied' && (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="h-9 px-3 rounded-xl bg-amber-400 text-stone-900 text-xs font-bold hover:bg-amber-300 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Allow</span>
            </button>
          )}
        </div>
      </section>

      <PushReminderToggle />

      {formSuccess && !isAlarmFormExpanded && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" />
          <span>{formSuccess}</span>
        </div>
      )}
      {formError && !isAlarmFormExpanded && (
        <div className="px-4 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {formError}
        </div>
      )}

      {/* 3. Saved Alarms List */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white">
            Your reminders
          </h3>
          <div className="inline-flex items-center gap-1 bg-stone-100 dark:bg-stone-800 p-1 rounded-xl">
            {(
              [
                { id: 'active', label: `On (${activeCount})` },
                { id: 'all', label: 'All' },
                { id: 'inactive', label: 'Off & past' },
              ] as Array<{ id: AlarmFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[0.6875rem] font-semibold transition-colors cursor-pointer ${
                  filterMode === opt.id
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAlarms.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <AlarmClock className="w-8 h-8 text-stone-300 dark:text-stone-600 mx-auto" />
            <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
              No reminders here
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Tap <strong>New reminder</strong>, or use <strong>Add to Alarm</strong> on the Routine or Nursing tab.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {filteredAlarms.map((alarm) => {
              const statusInfo = getStatusBadgeStyle(alarm.status);
              const isLive =
                (alarm.status ?? 'active').toLowerCase() === 'active' ||
                (alarm.status ?? 'active').toLowerCase() === 'snoozed';
              const countdown = isLive ? formatCountdownBadge(alarm) : null;
              const dateChip = formatAlarmDateChip(alarm.alarm_date);
              const normalizedRepeat = normalizeRepeatRule(alarm.repeat_rule);
              const lastTriggeredLabel = formatLastTriggeredShort(alarm.last_triggered_at);

              const resolvedAlarmVol = resolveAlarmVolumePct(
                alarm.alarmVolume,
                alarmPreferences.defaultVolumePct
              );
              const isVolumeEditorOpen = volumeEditorAlarmId === alarm.id;

              return (
                <div
                  key={alarm.id}
                  className="px-5 py-3.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <div
                        className={`px-3 py-1.5 rounded-xl text-center shrink-0 border ${
                          isLive
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800/80'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        <div className="font-mono text-base font-black tabular-nums leading-tight">
                          {alarm.alarm_time || '--:--'}
                        </div>
                        {dateChip && (
                          <div className="text-[0.625rem] font-semibold opacity-80 flex items-center justify-center gap-0.5 mt-0.5">
                            <Calendar className="w-2.5 h-2.5" />
                            <span>{dateChip}</span>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-stone-900 dark:text-white break-words">
                            {alarm.alarm_label || 'Untitled Alarm'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[0.625rem] font-bold border ${statusInfo.className}`}
                          >
                            {statusInfo.label}
                          </span>
                          {alarm.category && (
                            <span className="px-1.5 py-0.5 rounded-md text-[0.625rem] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                              {getAlarmCategoryLabel(alarm.category)}
                            </span>
                          )}
                          {normalizedRepeat !== 'once' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[0.625rem] font-semibold bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/70">
                              <Repeat className="w-2.5 h-2.5" />
                              {getRepeatRuleLabel(normalizedRepeat)}
                            </span>
                          )}
                          {countdown && (
                            <span className="text-[0.6875rem] font-mono font-semibold text-sky-700 dark:text-sky-300">
                              · {countdown}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                          <span className="inline-flex items-center gap-1">
                            <Volume2 className="w-3 h-3 text-stone-400" />
                            {getAlarmSoundLabel(alarm.alarm_sound)} ·{' '}
                            <span className="font-mono">{resolvedAlarmVol}%</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-stone-400" />
                            Snooze {alarm.snooze_minutes ?? alarmPreferences.defaultSnoozeMinutes}m
                          </span>
                          {alarm.name && <span>· Caregiver: {alarm.name}</span>}
                          {lastTriggeredLabel && (
                            <span className="text-stone-400 dark:text-stone-500">
                              · Last rang {lastTriggeredLabel}
                            </span>
                          )}
                          {alarm.remark && (
                            <span className="text-stone-600 dark:text-stone-300 break-words [overflow-wrap:anywhere]">
                              · {alarm.remark}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isLive}
                        onClick={() => void handleToggleAlarmActive(alarm)}
                        aria-label={`${isLive ? 'Turn off' : 'Turn on'} ${alarm.alarm_label || 'reminder'}`}
                        title={isLive ? 'Turn off' : 'Turn on'}
                        className={`w-13 h-8 p-1 rounded-full flex items-center transition-colors cursor-pointer shrink-0 ${
                          isLive ? 'bg-emerald-600 justify-end' : 'bg-stone-300 dark:bg-stone-700 justify-start'
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full bg-white shadow-sm" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isVolumeEditorOpen) {
                            setVolumeEditorAlarmId(null);
                          } else {
                            setVolumeEditorAlarmId(alarm.id);
                            setVolumeEditorValue(resolvedAlarmVol);
                            unlockAlarmAudio();
                            playAlarmChime(alarm.alarm_sound, resolvedAlarmVol);
                          }
                        }}
                        title="Adjust alarm volume & test sound"
                        className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                          isVolumeEditorOpen
                            ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                            : 'border-stone-200 dark:border-stone-700 text-stone-500 hover:text-sky-700 dark:hover:text-sky-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEdit(alarm)}
                        title="Edit alarm"
                        className="p-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteAlarm(alarm)}
                        title="Delete alarm"
                        className="p-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isVolumeEditorOpen && (
                    <div className="mt-3 p-3 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/70 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-200 shrink-0">
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Alarm Volume</span>
                        <span className="font-mono w-9 text-right">{volumeEditorValue}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={volumeEditorValue}
                        onChange={(e) => setVolumeEditorValue(Number(e.target.value))}
                        onMouseUp={() => playAlarmChime(alarm.alarm_sound, volumeEditorValue)}
                        onTouchEnd={() => playAlarmChime(alarm.alarm_sound, volumeEditorValue)}
                        aria-label="Adjust alarm volume"
                        className="flex-1 min-w-[7.5rem] accent-sky-600 cursor-pointer"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            unlockAlarmAudio();
                            playAlarmChime(alarm.alarm_sound, volumeEditorValue);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-700 bg-white dark:bg-stone-900 text-[0.6875rem] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60 transition-colors cursor-pointer"
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          disabled={isSavingInlineVolume}
                          onClick={async () => {
                            setIsSavingInlineVolume(true);
                            try {
                              await editAlarmRecord(alarm.id, {
                                alarmVolume: Math.max(0, Math.min(100, Math.round(volumeEditorValue))),
                              });
                              setVolumeEditorAlarmId(null);
                            } finally {
                              setIsSavingInlineVolume(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[0.6875rem] font-bold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>{isSavingInlineVolume ? 'Saving...' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVolumeEditorAlarmId(null)}
                          aria-label="Close volume adjuster"
                          className="bae-close -my-2 p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          onClick={openNewReminder}
          className="h-12 rounded-2xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-bold hover:bg-stone-800 dark:hover:bg-white cursor-pointer inline-flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>New reminder</span>
        </button>
        <button
          type="button"
          onClick={() => void refreshCareTables()}
          disabled={isCareTablesLoading}
          aria-label="Sync reminders"
          title="Sync reminders"
          className="h-12 w-12 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-50 flex items-center justify-center"
        >
          <RefreshCw className={`w-4 h-4 ${isCareTablesLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* 2. Alarm Preferences: Default Preferences, Quiet Hours & Auto-Cleanup (Auto-Foldable) */}
      <section
        onInput={resetPrefsCardAutoFold}
        onFocusCapture={resetPrefsCardAutoFold}
        onPointerDownCapture={resetPrefsCardAutoFold}
        className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors"
      >
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isPrefsCardExpanded}
          title={
            isPrefsCardExpanded
              ? `Fold card (auto-folds after ${APP_CONFIG.ui.logFormAutoFoldMinutes} min)`
              : 'Expand card'
          }
          onClick={() => setIsPrefsCardExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsPrefsCardExpanded((prev) => !prev);
            }
          }}
          className={`px-5 py-4 flex items-center justify-between gap-3 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer select-none ${
            isPrefsCardExpanded ? 'border-b border-stone-100 dark:border-stone-800' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
              <span className="block">Sound, quiet hours, clean-up</span>
              <span className="block text-xs font-normal text-stone-500 dark:text-stone-400">
                {getAlarmSoundLabel(alarmPreferences.defaultSound)} · {alarmPreferences.defaultVolumePct}%
                {alarmPreferences.quietHoursEnabled
                  ? ` · quiet ${alarmPreferences.quietHoursStart}–${alarmPreferences.quietHoursEnd}`
                  : ''}
              </span>
            </h3>
          </div>

          <div
            className="flex items-center gap-2 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {isPrefsCardExpanded && (
              <button
                type="button"
                disabled={isSavingPrefs}
                onClick={() => void handleResetPrefs()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsPrefsCardExpanded((prev) => !prev)}
              aria-label={
                isPrefsCardExpanded
                  ? 'Fold Alarm Preferences, Quiet Hours & Auto-Cleanup'
                  : 'Expand Alarm Preferences, Quiet Hours & Auto-Cleanup'
              }
              className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              {isPrefsCardExpanded ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {isPrefsCardExpanded && (
        <form onSubmit={(e) => void handleSavePrefs(e)} className="p-5 space-y-5">
          {/* Default Preferences */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                Default Preferences
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Default Alarm Sound
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={prefsDraft.defaultSound}
                    onChange={(e) => {
                      const nextSound = normalizeAlarmSound(e.target.value);
                      setPrefsDraft((prev) => ({ ...prev, defaultSound: nextSound }));
                      playAlarmChime(nextSound, prefsDraft.defaultVolumePct);
                    }}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  >
                    {APP_CONFIG.alarms.soundOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      playAlarmChime(prefsDraft.defaultSound, prefsDraft.defaultVolumePct)
                    }
                    title="Test default sound at selected volume"
                    className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-sky-600 dark:text-sky-400 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Chime Volume
                  </label>
                  <span className="text-[0.6875rem] font-mono font-bold text-sky-700 dark:text-sky-300">
                    {prefsDraft.defaultVolumePct}%
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-1.5">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={prefsDraft.defaultVolumePct}
                    onChange={(e) =>
                      setPrefsDraft((prev) => ({
                        ...prev,
                        defaultVolumePct: Number(e.target.value),
                      }))
                    }
                    onMouseUp={() =>
                      playAlarmChime(prefsDraft.defaultSound, prefsDraft.defaultVolumePct)
                    }
                    onTouchEnd={() =>
                      playAlarmChime(prefsDraft.defaultSound, prefsDraft.defaultVolumePct)
                    }
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Default Snooze Duration
                </label>
                <select
                  value={prefsDraft.defaultSnoozeMinutes}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({
                      ...prev,
                      defaultSnoozeMinutes: Number(e.target.value) || 5,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                >
                  {APP_CONFIG.alarms.snoozePresetsMinutes.map((mins) => (
                    <option key={mins} value={mins}>
                      {mins} minutes
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <hr className="border-stone-100 dark:border-stone-800" />

          {/* Quiet Hours */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Moon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                    Quiet Hours
                  </h4>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Soften or mute alarm audio overnight while keeping the visual alert banner active.
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prefsDraft.quietHoursEnabled}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({ ...prev, quietHoursEnabled: e.target.checked }))
                  }
                  className="w-4 h-4 rounded border-stone-300 dark:border-stone-600 text-indigo-600 focus:ring-indigo-500/40"
                />
                <span>{prefsDraft.quietHoursEnabled ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            <div
              className={`grid grid-cols-1 md:grid-cols-3 gap-3.5 transition-opacity ${
                prefsDraft.quietHoursEnabled ? 'opacity-100' : 'opacity-50 pointer-events-none'
              }`}
            >
              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={prefsDraft.quietHoursStart}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({ ...prev, quietHoursStart: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 font-mono text-xs font-bold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  value={prefsDraft.quietHoursEnd}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({ ...prev, quietHoursEnd: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 font-mono text-xs font-bold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Alert Behavior
                </label>
                <select
                  value={prefsDraft.quietHoursMode}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({
                      ...prev,
                      quietHoursMode: e.target.value as QuietHoursMode,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {APP_CONFIG.alarms.quietHoursModeOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <hr className="border-stone-100 dark:border-stone-800" />

          {/* Auto-Cleanup */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                    Auto-Cleanup
                  </h4>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Automatically remove completed one-off alarms (Triggered / Dismissed). Recurring &amp; active alarms are never deleted.
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prefsDraft.autoCleanupEnabled}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({ ...prev, autoCleanupEnabled: e.target.checked }))
                  }
                  className="w-4 h-4 rounded border-stone-300 dark:border-stone-600 text-emerald-600 focus:ring-emerald-500/40"
                />
                <span>{prefsDraft.autoCleanupEnabled ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div
                className={`w-full sm:max-w-xs transition-opacity ${
                  prefsDraft.autoCleanupEnabled ? 'opacity-100' : 'opacity-50 pointer-events-none'
                }`}
              >
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Clean Up Completed One-Off Alarms
                </label>
                <select
                  value={prefsDraft.autoCleanupHours}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({
                      ...prev,
                      autoCleanupHours: Number(e.target.value) || 24,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                >
                  {APP_CONFIG.alarms.autoCleanupHoursOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={isCleaningUp || eligibleCleanupCount === 0}
                onClick={() => void handleRunCleanupNow()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {isCleaningUp
                    ? 'Cleaning...'
                    : eligibleCleanupCount > 0
                      ? `Run Cleanup Now (${eligibleCleanupCount})`
                      : 'Nothing to Clean Up'}
                </span>
              </button>
            </div>
          </div>

          {prefsMessage && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium ${
                prefsMessage.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  : prefsMessage.type === 'info'
                    ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {prefsMessage.text}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={isSavingPrefs}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSavingPrefs ? 'Saving...' : 'Save Alarm Preferences'}</span>
            </button>
          </div>
        </form>
        )}
      </section>

      {/* New / edit reminder sheet */}
      {isAlarmFormExpanded && (
        <div className="fixed inset-0 z-50 bae-overlay flex items-end sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-label={editingAlarmId !== null ? 'Edit reminder' : 'New reminder'}>
          <button
            type="button"
            aria-label="Close"
            onClick={() => {
              setIsAlarmFormExpanded(false);
              resetForm();
            }}
            className="absolute inset-0 bg-stone-950/45 cursor-default"
          />
          <div
            onInput={resetAlarmFormAutoFold}
            onFocusCapture={resetAlarmFormAutoFold}
            onPointerDownCapture={resetAlarmFormAutoFold}
            className="bae-panel relative w-full max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 sm:p-5"
          >
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {editingAlarmId !== null ? 'Edit reminder' : 'New reminder'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAlarmFormExpanded(false);
                  resetForm();
                }}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {!isSupabaseConfigured && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
              Supabase environment variables are not configured — connect Supabase to sync alarms across devices.
            </div>
          )}

          {/* Quick label presets (auto-fill label + category + repeat_rule) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {APP_CONFIG.alarms.labelPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setAlarmLabel(
                    activeProfile?.name ? `${preset.label} — ${activeProfile.name}` : preset.label
                  );
                  setAlarmCategory(preset.category);
                  setRepeatRule(preset.repeatRule);
                }}
                className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 hover:bg-sky-50 dark:hover:bg-sky-950/40 hover:border-sky-300 dark:hover:border-sky-800 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
              >
                + {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Alarm Date
              </label>
              <input
                type="date"
                value={alarmDate}
                onChange={(e) => setAlarmDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Alarm Time *
              </label>
              <input
                type="time"
                value={alarmTime}
                onChange={(e) => setAlarmTime(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 font-mono text-sm font-bold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Alarm Label *
              </label>
              <input
                type="text"
                value={alarmLabel}
                onChange={(e) => setAlarmLabel(e.target.value)}
                placeholder={activeProfile?.name ? `Next Feed — ${activeProfile.name}` : 'Next Feed'}
                required
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Alarm Sound
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  value={alarmSound}
                  onChange={(e) => {
                    const next = normalizeAlarmSound(e.target.value);
                    setAlarmSound(next);
                    playAlarmChime(next, alarmVolume);
                  }}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                >
                  {APP_CONFIG.alarms.soundOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => playAlarmChime(alarmSound, alarmVolume)}
                  title="Preview sound at selected volume"
                  className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-sky-600 dark:text-sky-400 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                  Alarm Volume
                </label>
                <span className="text-[0.6875rem] font-mono font-bold text-sky-700 dark:text-sky-300">
                  {alarmVolume}%
                </span>
              </div>
              <div className="flex items-center pt-1.5">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={alarmVolume}
                  onChange={(e) => setAlarmVolume(Number(e.target.value))}
                  onMouseUp={() => playAlarmChime(alarmSound, alarmVolume)}
                  onTouchEnd={() => playAlarmChime(alarmSound, alarmVolume)}
                  aria-label="Alarm volume"
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Category
              </label>
              <select
                value={alarmCategory}
                onChange={(e) => setAlarmCategory(normalizeAlarmCategory(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              >
                {APP_CONFIG.alarms.categoryOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Repeat
              </label>
              <select
                value={repeatRule}
                onChange={(e) => setRepeatRule(normalizeRepeatRule(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              >
                {APP_CONFIG.alarms.repeatRuleOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Snooze
              </label>
              <select
                value={snoozeMinutes}
                onChange={(e) => setSnoozeMinutes(Number(e.target.value) || 5)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              >
                {APP_CONFIG.alarms.snoozePresetsMinutes.map((mins) => (
                  <option key={mins} value={mins}>
                    {mins} min
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Status
              </label>
              <select
                value={alarmStatus}
                onChange={(e) => setAlarmStatus(e.target.value as AlarmStatus)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              >
                {APP_CONFIG.alarms.statusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Caregiver
              </label>
              <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
            </div>

            <div>
              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                Remark / Notes
              </label>
              <input
                type="text"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="e.g. 120 mL or right side"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-medium text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          {formSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="submit"
              disabled={isSaving || !isSupabaseConfigured}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {isSaving
                  ? 'Saving...'
                  : editingAlarmId !== null
                    ? 'Save changes'
                    : 'Save reminder'}
              </span>
            </button>
          </div>
          </form>
          </div>
        </div>
      )}

      <EditAuthModal
        isOpen={isEditAuthOpen}
        onClose={() => {
          setIsEditAuthOpen(false);
          setPendingProtectedAction(null);
        }}
        onAuthenticated={() => {
          const action = pendingProtectedAction;
          setIsEditAuthOpen(false);
          setPendingProtectedAction(null);
          action?.();
        }}
      />
    </div>
  );
};
