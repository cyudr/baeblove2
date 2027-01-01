import { RecentlyDeleted } from '../common/RecentlyDeleted';
import { PushReminderToggle } from '../common/PushReminderToggle';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Moon,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import type {
  AlarmCategoryType,
  AlarmPreferences,
  AlarmRecord,
  AlarmRepeatRule,
  AlarmSoundPreset,
  AlarmStatus,
} from '../../types';
import {
  formatDateYYYYMMDD,
  formatTimeHHMM,
  isAlarmEligibleForAutoCleanup,
  isWithinQuietHours,
  normalizeAlarmCategory,
  normalizeAlarmSound,
  normalizeRepeatRule,
  resolveAlarmRecordDate,
  resolveAlarmVolumePct,
  resolveUpcomingAlarmDate,
  unlockAlarmAudio,
} from '../../utils/alarmTrigger';
import { EditAuthModal } from '../modals/EditAuthModal';
import {
  type AlarmFilter,
  formatAlarmDateChip,
  formatCountdownBadge,
} from './settings/alarmsSettingsShared';
import { AlarmReminderSheet } from './settings/AlarmReminderSheet';
import { AlarmPreferencesCard } from './settings/AlarmPreferencesCard';
import { AlarmsSavedList } from './settings/AlarmsSavedList';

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
      <AlarmsSavedList
        activeCount={activeCount}
        alarmPreferences={alarmPreferences}
        editAlarmRecord={editAlarmRecord}
        filterMode={filterMode}
        filteredAlarms={filteredAlarms}
        handleDeleteAlarm={handleDeleteAlarm}
        handleStartEdit={handleStartEdit}
        handleToggleAlarmActive={handleToggleAlarmActive}
        isSavingInlineVolume={isSavingInlineVolume}
        setFilterMode={setFilterMode}
        setIsSavingInlineVolume={setIsSavingInlineVolume}
        setVolumeEditorAlarmId={setVolumeEditorAlarmId}
        setVolumeEditorValue={setVolumeEditorValue}
        volumeEditorAlarmId={volumeEditorAlarmId}
        volumeEditorValue={volumeEditorValue}
      />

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
      <AlarmPreferencesCard
        alarmPreferences={alarmPreferences}
        eligibleCleanupCount={eligibleCleanupCount}
        handleResetPrefs={handleResetPrefs}
        handleRunCleanupNow={handleRunCleanupNow}
        handleSavePrefs={handleSavePrefs}
        isCleaningUp={isCleaningUp}
        isPrefsCardExpanded={isPrefsCardExpanded}
        isSavingPrefs={isSavingPrefs}
        prefsDraft={prefsDraft}
        prefsMessage={prefsMessage}
        resetPrefsCardAutoFold={resetPrefsCardAutoFold}
        setIsPrefsCardExpanded={setIsPrefsCardExpanded}
        setPrefsDraft={setPrefsDraft}
      />

      {/* New / edit reminder sheet */}
      <AlarmReminderSheet
        activeProfile={activeProfile}
        alarmCategory={alarmCategory}
        alarmDate={alarmDate}
        alarmLabel={alarmLabel}
        alarmSound={alarmSound}
        alarmStatus={alarmStatus}
        alarmTime={alarmTime}
        alarmVolume={alarmVolume}
        editingAlarmId={editingAlarmId}
        formError={formError}
        formSuccess={formSuccess}
        handleSubmit={handleSubmit}
        isAlarmFormExpanded={isAlarmFormExpanded}
        isSaving={isSaving}
        loggedBy={loggedBy}
        remark={remark}
        repeatRule={repeatRule}
        resetAlarmFormAutoFold={resetAlarmFormAutoFold}
        resetForm={resetForm}
        setAlarmCategory={setAlarmCategory}
        setAlarmDate={setAlarmDate}
        setAlarmLabel={setAlarmLabel}
        setAlarmSound={setAlarmSound}
        setAlarmStatus={setAlarmStatus}
        setAlarmTime={setAlarmTime}
        setAlarmVolume={setAlarmVolume}
        setIsAlarmFormExpanded={setIsAlarmFormExpanded}
        setLoggedBy={setLoggedBy}
        setRemark={setRemark}
        setRepeatRule={setRepeatRule}
        setSnoozeMinutes={setSnoozeMinutes}
        snoozeMinutes={snoozeMinutes}
      />

      <RecentlyDeleted sources={['alarms']} card />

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
