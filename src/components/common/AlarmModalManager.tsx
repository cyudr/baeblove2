import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Info,
  Moon,
  SlidersHorizontal,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { preferenceChanged } from '../../lib/syncedPreferences';
import { useApp } from '../../context/AppContext';
import { useAutoFoldTimer } from '../../hooks/useAutoFoldTimer';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { AlarmRepeatRule, AlarmSoundPreset } from '../../types';
import {
  buildAppleShortcutCreateUrl,
  buildAppleShortcutRunUrl,
  buildNativeDeviceAlarmUrl,
  computeNextRecurrenceDate,
  detectDevicePlatform,
  findActiveDbAlarmForCategory,
  formatDateYYYYMMDD,
  formatTimeHHMM,
  getAlarmSoundLabel,
  getRepeatRuleLabel,
  isAlarmEligibleForAutoCleanup,
  loadAppleShortcutConfig,
  loadScheduledAlarms,
  normalizeAlarmCategory,
  normalizeAlarmSound,
  normalizeRepeatRule,
  parseLocalDateTime,
  playAlarmChime,
  setAlarmAudioSessionActive,
  removeScheduledAlarm,
  resolveAlarmVolumePct,
  resolveEffectiveAlarmPlayback,
  resolveUpcomingAlarmDate,
  saveAppleShortcutConfig,
  subscribeAlarmPrompt,
  subscribeScheduledAlarms,
  unlockAlarmAudio,
  upsertScheduledAlarm,
  type AlarmRequest,
  type AppleShortcutConfig,
  type ScheduledAlarm,
} from '../../utils/alarmTrigger';

function formatCountdownShort(triggerAtMs: number, nowMs: number): string {
  const diffMin = Math.max(0, Math.round((triggerAtMs - nowMs) / 60_000));
  if (diffMin < 1) return 'less than 1 min';
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs === 0) return `in ${mins}m`;
  if (mins === 0) return `in ${hrs}h`;
  return `in ${hrs}h ${mins}m`;
}

export const AlarmModalManager: React.FC = () => {
  const {
    activeAlarms,
    alarmPreferences,
    addAlarmRecord,
    editAlarmRecord,
    removeAlarmRecord,
    cleanupExpiredAlarms,
    pauseSongForAlarm,
    resumeSongAfterAlarm,
  } = useApp();

  const [pendingRequest, setPendingRequest] = useState<AlarmRequest | null>(null);
  const [dateInput, setDateInput] = useState<string>('');
  const [timeInput, setTimeInput] = useState<string>('');
  const [labelInput, setLabelInput] = useState<string>('');
  const [soundInput, setSoundInput] = useState<AlarmSoundPreset>(alarmPreferences.defaultSound);
  const [volumeInput, setVolumeInput] = useState<number>(
    resolveAlarmVolumePct(alarmPreferences.defaultVolumePct, APP_CONFIG.alarms.defaultVolume)
  );
  const [repeatInput, setRepeatInput] = useState<AlarmRepeatRule>(APP_CONFIG.alarms.defaultRepeatRule);
  const [snoozeInput, setSnoozeInput] = useState<number>(alarmPreferences.defaultSnoozeMinutes);
  const [notesInput, setNotesInput] = useState<string>('');
  const [isFormExpanded, setIsFormExpanded] = useState<boolean>(false);
  const { resetAutoFoldTimer: resetModalFormAutoFold } = useAutoFoldTimer(
    Boolean(pendingRequest) && isFormExpanded,
    () => setIsFormExpanded(false)
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedTime, setCopiedTime] = useState<boolean>(false);
  const [showShortcutGuide, setShowShortcutGuide] = useState<boolean>(false);
  const [shortcutCfg, setShortcutCfg] = useState<AppleShortcutConfig>(() =>
    loadAppleShortcutConfig()
  );
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const [localAlarms, setLocalAlarms] = useState<ScheduledAlarm[]>(() => loadScheduledAlarms());
  const [ringingAlarm, setRingingAlarm] = useState<ScheduledAlarm | null>(null);
  const chimeIntervalRef = useRef<number | null>(null);
  const firedDbMinuteKeysRef = useRef<Set<string>>(new Set());
  const activeAlarmsRef = useRef(activeAlarms);
  activeAlarmsRef.current = activeAlarms;
  const alarmPrefsRef = useRef(alarmPreferences);
  alarmPrefsRef.current = alarmPreferences;
  const pauseSongForAlarmRef = useRef(pauseSongForAlarm);
  pauseSongForAlarmRef.current = pauseSongForAlarm;
  const cleanupRunningRef = useRef(false);

  const platform = detectDevicePlatform();
  const isApple = platform === 'ios' || platform === 'macos';

  // Subscribe to open-alarm-prompt events from RoutineView / BreastfeedingView
  useEffect(() => {
    return subscribeAlarmPrompt((req) => {
      unlockAlarmAudio();
      const prefs = alarmPrefsRef.current;
      const matchedDb =
        req.category === 'feed' || req.category === 'expression'
          ? findActiveDbAlarmForCategory(activeAlarmsRef.current, req.category)
          : null;
      setPendingRequest(req);
      setDateInput(formatDateYYYYMMDD(req.targetDate));
      setTimeInput(formatTimeHHMM(req.targetDate));
      setLabelInput(req.title);
      setSoundInput(normalizeAlarmSound(req.sound ?? matchedDb?.alarm_sound ?? prefs.defaultSound));
      setVolumeInput(
        resolveAlarmVolumePct(req.volumePct ?? matchedDb?.alarmVolume, prefs.defaultVolumePct)
      );
      setRepeatInput(normalizeRepeatRule(req.repeatRule ?? matchedDb?.repeat_rule));
      setSnoozeInput(
        req.snoozeMinutes ?? matchedDb?.snooze_minutes ?? prefs.defaultSnoozeMinutes
      );
      setNotesInput(req.notes ?? matchedDb?.remark ?? '');
      setIsFormExpanded(false);
      setSaveError(null);
      setCopiedTime(false);
      setShowShortcutGuide(false);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setNotificationPermission(Notification.permission);
      }
    });
  }, []);

  // Automatic background cleanup of expired triggered/dismissed one-off alarms
  useEffect(() => {
    if (!alarmPreferences.autoCleanupEnabled || !isSupabaseConfigured) return;

    const runSweep = () => {
      if (cleanupRunningRef.current) return;
      const hasExpired = activeAlarmsRef.current.some((a) =>
        isAlarmEligibleForAutoCleanup(a, alarmPrefsRef.current)
      );
      if (!hasExpired) return;
      cleanupRunningRef.current = true;
      void cleanupExpiredAlarms().finally(() => {
        cleanupRunningRef.current = false;
      });
    };

    runSweep();
    const sweepTimer = window.setInterval(runSweep, 15 * 60_000);
    return () => window.clearInterval(sweepTimer);
  }, [
    alarmPreferences.autoCleanupEnabled,
    alarmPreferences.autoCleanupHours,
    activeAlarms.length,
    cleanupExpiredAlarms,
  ]);

  // Keep local fallback alarms synced
  useEffect(() => {
    return subscribeScheduledAlarms((next) => setLocalAlarms(next));
  }, []);

  // Keep alarm audio unlocked: on any tap/key, resume the shared AudioContext if the browser
  // suspended it (first visit, or iOS/Android after the tab was backgrounded). Alarms can be
  // synced in from another device at any time, so this runs whether or not alarms exist yet.
  useEffect(() => {
    const handleInteraction = () => {
      unlockAlarmAudio();
    };
    document.addEventListener('pointerdown', handleInteraction, { capture: true, passive: true });
    document.addEventListener('touchend', handleInteraction, { capture: true, passive: true });
    document.addEventListener('keydown', handleInteraction, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', handleInteraction, { capture: true });
      document.removeEventListener('touchend', handleInteraction, { capture: true });
      document.removeEventListener('keydown', handleInteraction, { capture: true });
    };
  }, []);

  // Poll every second to fire due Supabase alarms & local fallback alarms
  useEffect(() => {
    const triggerRinging = (alarm: ScheduledAlarm) => {
      setRingingAlarm(alarm);
      // Interrupt the lullaby/song so the alarm is heard; it resumes on Dismiss/Snooze.
      pauseSongForAlarmRef.current();
      setAlarmAudioSessionActive(true);
      playAlarmChime(alarm.sound, alarm.volumePct ?? alarmPrefsRef.current.defaultVolumePct);

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(alarm.title, {
            body: alarm.notes
              ? `${alarm.timeLabel} — ${alarm.notes}`
              : `Scheduled alarm for ${alarm.timeLabel}`,
            tag: `baelove-alarm-${alarm.dbId ?? alarm.id}`,
            requireInteraction: true,
          });
        } catch {
          // Ignore notification constructor errors on restricted mobile browsers
        }
      }
    };

    const timer = window.setInterval(() => {
      const nowDate = new Date();
      const nowMs = nowDate.getTime();
      const nowIso = nowDate.toISOString();
      const todayYYYYMMDD = formatDateYYYYMMDD(nowDate);
      const currentHHMM = formatTimeHHMM(nowDate);
      const minuteStamp = `${todayYYYYMMDD}T${currentHHMM}`;
      const prefs = alarmPrefsRef.current;

      // 1. Check Supabase-backed active/snoozed alarms
      for (const dbAlarm of activeAlarmsRef.current) {
        const st = (dbAlarm.status ?? 'active').toLowerCase();
        if (st !== 'active' && st !== 'snoozed') continue;
        if (!dbAlarm.alarm_time || dbAlarm.alarm_time.slice(0, 5) !== currentHHMM) continue;

        // Respect explicit alarm_date when set (so future-day alarms don't fire early)
        if (dbAlarm.alarm_date && dbAlarm.alarm_date !== todayYYYYMMDD) continue;

        // Multi-device dedup: skip if another open device already triggered it within 90s
        if (dbAlarm.last_triggered_at) {
          const lastMs = Date.parse(dbAlarm.last_triggered_at);
          if (Number.isFinite(lastMs) && nowMs - lastMs < 90_000) continue;
        }

        const fireKey = `${dbAlarm.id}@${minuteStamp}`;
        if (firedDbMinuteKeysRef.current.has(fireKey)) continue;
        firedDbMinuteKeysRef.current.add(fireKey);

        const playback = resolveEffectiveAlarmPlayback(
          dbAlarm.alarm_sound,
          prefs,
          nowDate,
          dbAlarm.alarmVolume
        );
        const label = dbAlarm.alarm_label || 'Care Alarm';
        const repeatRule = normalizeRepeatRule(dbAlarm.repeat_rule);
        const category = dbAlarm.category
          ? normalizeAlarmCategory(dbAlarm.category)
          : `${label} ${dbAlarm.remark ?? ''}`.toLowerCase().includes('feed')
            ? 'feed'
            : `${label} ${dbAlarm.remark ?? ''}`.toLowerCase().includes('expression')
              ? 'expression'
              : 'custom';

        const nextOccurrence = computeNextRecurrenceDate(repeatRule, nowDate);
        if (nextOccurrence) {
          // Advance recurring alarm automatically to its next date/time
          void editAlarmRecord(dbAlarm.id, {
            status: 'active',
            alarm_date: nextOccurrence.nextDate,
            alarm_time: nextOccurrence.nextTime,
            last_triggered_at: nowIso,
          });
        } else {
          // One-off alarm: mark triggered & stamp last_triggered_at for sync + auto-cleanup
          void editAlarmRecord(dbAlarm.id, {
            status: 'triggered',
            last_triggered_at: nowIso,
          });
        }

        triggerRinging({
          id: `db-${dbAlarm.id}`,
          dbId: dbAlarm.id,
          category,
          title: label,
          notes: dbAlarm.remark ?? undefined,
          sound: playback.sound,
          volumePct: playback.volumePct,
          quietModeApplied: playback.quietModeApplied,
          repeatRule,
          snoozeMinutes: dbAlarm.snooze_minutes ?? prefs.defaultSnoozeMinutes,
          timeLabel: currentHHMM,
          dateLabel: todayYYYYMMDD,
          triggerAtMs: nowMs,
          createdAtMs: nowMs,
        });
        return;
      }

      // 2. Fallback check for local-only alarms (when Supabase is unconfigured)
      const currentLocal = loadScheduledAlarms();
      const due = currentLocal.find((a) => !a.dbId && a.triggerAtMs <= nowMs);
      if (due) {
        removeScheduledAlarm(due.id);
        const playback = resolveEffectiveAlarmPlayback(due.sound, prefs, nowDate, due.volumePct);
        triggerRinging({
          ...due,
          sound: playback.sound,
          volumePct: playback.volumePct,
          quietModeApplied: playback.quietModeApplied,
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [editAlarmRecord]);

  // Repeat chime every 3.5 seconds while ringing overlay is open
  useEffect(() => {
    if (!ringingAlarm) {
      if (chimeIntervalRef.current !== null) {
        window.clearInterval(chimeIntervalRef.current);
        chimeIntervalRef.current = null;
      }
      return;
    }

    chimeIntervalRef.current = window.setInterval(() => {
      playAlarmChime(ringingAlarm.sound, ringingAlarm.volumePct ?? alarmPrefsRef.current.defaultVolumePct);
    }, 3500);

    return () => {
      if (chimeIntervalRef.current !== null) {
        window.clearInterval(chimeIntervalRef.current);
        chimeIntervalRef.current = null;
      }
    };
  }, [ringingAlarm]);

  const existingDbAlarm =
    pendingRequest && (pendingRequest.category === 'feed' || pendingRequest.category === 'expression')
      ? findActiveDbAlarmForCategory(activeAlarms, pendingRequest.category)
      : null;

  const existingLocalAlarm = pendingRequest
    ? localAlarms.find((a) => a.category === pendingRequest.category) ?? null
    : null;

  const hasExistingAlarm = Boolean(existingDbAlarm || existingLocalAlarm);

  const updateShortcutCfg = (patch: Partial<AppleShortcutConfig>) => {
    setShortcutCfg((prev) => {
      const next = { ...prev, ...patch };
      saveAppleShortcutConfig(next);
      preferenceChanged('apple_shortcut');
      return next;
    });
  };

  const handleConfirmAlarm = async () => {
    if (!pendingRequest || !timeInput) return;
    unlockAlarmAudio();
    setSaveError(null);

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      void Notification.requestPermission()
        .then((perm) => setNotificationPermission(perm))
        .catch(() => {
          // Ignore permission prompt errors
        });
    }

    const resolvedDate =
      (dateInput.trim() ? parseLocalDateTime(dateInput.trim(), timeInput) : null) ??
      resolveUpcomingAlarmDate(timeInput, pendingRequest.targetDate);
    const finalDateLabel = formatDateYYYYMMDD(resolvedDate);
    const finalTimeLabel = formatTimeHHMM(resolvedDate);
    const finalTitle = labelInput.trim() || pendingRequest.title;
    const finalNotes = notesInput.trim() || null;
    const finalVolume = resolveAlarmVolumePct(volumeInput, alarmPreferences.defaultVolumePct);

    if (isSupabaseConfigured) {
      setIsSaving(true);
      try {
        const res = existingDbAlarm
          ? await editAlarmRecord(existingDbAlarm.id, {
              alarm_date: finalDateLabel,
              alarm_time: finalTimeLabel,
              alarm_label: finalTitle,
              alarm_sound: soundInput,
              alarmVolume: finalVolume,
              repeat_rule: repeatInput,
              category: pendingRequest.category,
              snooze_minutes: snoozeInput,
              remark: finalNotes,
              status: 'active',
            })
          : await addAlarmRecord({
              alarm_date: finalDateLabel,
              alarm_time: finalTimeLabel,
              alarm_label: finalTitle,
              alarm_sound: soundInput,
              alarmVolume: finalVolume,
              repeat_rule: repeatInput,
              category: pendingRequest.category,
              snooze_minutes: snoozeInput,
              remark: finalNotes,
              status: 'active',
            });

        if (res.error) {
          setSaveError(res.error);
          return;
        }

        // Clear any legacy local duplicate for this category
        if (pendingRequest.category !== 'custom') {
          removeScheduledAlarm(pendingRequest.category);
        }
        setPendingRequest(null);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // Offline / local fallback when Supabase is not configured
    const alarm: ScheduledAlarm = {
      id: `${pendingRequest.category}-${Date.now()}`,
      category: pendingRequest.category,
      title: finalTitle,
      notes: finalNotes ?? undefined,
      sound: soundInput,
      volumePct: finalVolume,
      repeatRule: repeatInput,
      snoozeMinutes: snoozeInput,
      timeLabel: finalTimeLabel,
      dateLabel: finalDateLabel,
      triggerAtMs: resolvedDate.getTime(),
      createdAtMs: Date.now(),
    };

    upsertScheduledAlarm(alarm);
    setPendingRequest(null);
  };

  const handleCancelExistingAlarm = async () => {
    if (!pendingRequest) return;
    if (existingDbAlarm) {
      setIsSaving(true);
      try {
        await removeAlarmRecord(existingDbAlarm.id);
      } finally {
        setIsSaving(false);
      }
    }
    removeScheduledAlarm(pendingRequest.category);
    setPendingRequest(null);
  };

  const handleCopyAlarmText = () => {
    const cleanLabel = labelInput.trim() || pendingRequest?.title || 'Care Alarm';
    const text = `${timeInput} — ${cleanLabel}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedTime(true);
        window.setTimeout(() => setCopiedTime(false), 2000);
      });
    }
  };

  const handleSnoozeRinging = (
    minutes: number = ringingAlarm?.snoozeMinutes ?? alarmPreferences.defaultSnoozeMinutes
  ) => {
    if (!ringingAlarm) return;
    unlockAlarmAudio();
    const snoozeDate = new Date(Date.now() + minutes * 60_000);
    const nextHHMM = formatTimeHHMM(snoozeDate);
    const nextDateStr = formatDateYYYYMMDD(snoozeDate);

    if (ringingAlarm.dbId && isSupabaseConfigured) {
      void editAlarmRecord(ringingAlarm.dbId, {
        alarm_date: nextDateStr,
        alarm_time: nextHHMM,
        snooze_minutes: minutes,
        status: 'snoozed',
      });
    } else {
      upsertScheduledAlarm({
        ...ringingAlarm,
        id: `${ringingAlarm.category}-${Date.now()}`,
        timeLabel: nextHHMM,
        dateLabel: nextDateStr,
        snoozeMinutes: minutes,
        triggerAtMs: snoozeDate.getTime(),
        createdAtMs: Date.now(),
      });
    }
    setRingingAlarm(null);
    setAlarmAudioSessionActive(false);
    resumeSongAfterAlarm();
  };

  const handleDismissRinging = () => {
    if (ringingAlarm?.dbId && isSupabaseConfigured) {
      const isRecurring = normalizeRepeatRule(ringingAlarm.repeatRule) !== 'once';
      if (!isRecurring) {
        void editAlarmRecord(ringingAlarm.dbId, { status: 'dismissed' });
      }
    }
    setRingingAlarm(null);
    setAlarmAudioSessionActive(false);
    resumeSongAfterAlarm();
  };

  const previewDate =
    pendingRequest && timeInput
      ? ((dateInput.trim() ? parseLocalDateTime(dateInput.trim(), timeInput) : null) ??
        resolveUpcomingAlarmDate(timeInput, pendingRequest.targetDate))
      : null;

  const cleanLabel = labelInput.trim() || pendingRequest?.title || 'Care Alarm';
  const nativeDeviceAlarmHref = buildNativeDeviceAlarmUrl(
    platform,
    timeInput || '00:00',
    cleanLabel,
    shortcutCfg
  );

  return (
    <>
      {/* Set Alarm Confirmation Modal */}
      {pendingRequest && (
        <div
          className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-950/55 backdrop-blur-xs"
          onClick={() => setPendingRequest(null)}
        >
          <div
            className="bae-panel w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2 bg-sky-50/70 dark:bg-sky-950/30 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <AlarmClock className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-white break-words">
                  Set Alarm
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingRequest(null)}
                aria-label="Close alarm dialog"
                className="bae-close p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3.5 overflow-y-auto">
              {/* Compact Pre-Filled Alarm Summary */}
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-950/70 border border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-black tabular-nums text-stone-900 dark:text-white leading-none">
                      {timeInput || '--:--'}
                    </span>
                    {previewDate && (
                      <span className="text-[0.6875rem] font-semibold text-sky-700 dark:text-sky-300 break-words">
                        {formatCountdownShort(previewDate.getTime(), Date.now())}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-stone-800 dark:text-stone-200 break-words">
                    {cleanLabel}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    {previewDate && (
                      <span>
                        {previewDate.toLocaleDateString('en-GB', {
                          weekday: 'long',
                          month: 'long',
                          day: 'numeric',
                        })}
                      </span>
                    )}
                    <span>·</span>
                    <span>{getAlarmSoundLabel(soundInput)}</span>
                    <span>·</span>
                    <span className="font-mono">{volumeInput}%</span>
                    <span>·</span>
                    <span>{getRepeatRuleLabel(repeatInput)}</span>
                    <span>·</span>
                    <span>Snooze {snoozeInput}m</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => playAlarmChime(soundInput, volumeInput)}
                  title="Preview alarm sound & volume"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Test</span>
                </button>
              </div>

              {/* Auto-Folded Alarm Input Form */}
              <div
                onInput={resetModalFormAutoFold}
                onFocusCapture={resetModalFormAutoFold}
                onPointerDownCapture={resetModalFormAutoFold}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/40 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setIsFormExpanded((prev) => !prev)}
                  aria-expanded={isFormExpanded}
                  title={
                    isFormExpanded
                      ? `Fold alarm input form (auto-folds after ${APP_CONFIG.ui.logFormAutoFoldMinutes} min)`
                      : 'Expand alarm input form'
                  }
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-stone-100/70 dark:hover:bg-stone-800/50 transition-colors cursor-pointer ${
                    isFormExpanded ? 'border-b border-stone-200/80 dark:border-stone-800' : ''
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-200">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Alarm Input Form</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                    <span>{isFormExpanded ? 'Fold' : 'Customize'}</span>
                    {isFormExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {isFormExpanded && (
                  <div className="p-3.5 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                          Alarm Date
                        </label>
                        <input
                          type="date"
                          value={dateInput}
                          onChange={(e) => setDateInput(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                          Alarm Time
                        </label>
                        <input
                          type="time"
                          value={timeInput}
                          onChange={(e) => setTimeInput(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono text-sm font-bold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                        Alarm Label
                      </label>
                      <input
                        type="text"
                        value={labelInput}
                        onChange={(e) => setLabelInput(e.target.value)}
                        placeholder="Next Feed"
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    </div>

                    <div>
                      <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                        Alarm Sound
                      </label>
                      <select
                        value={soundInput}
                        onChange={(e) => {
                          const nextSound = normalizeAlarmSound(e.target.value);
                          setSoundInput(nextSound);
                          playAlarmChime(nextSound, volumeInput);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      >
                        {APP_CONFIG.alarms.soundOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                          Alarm Volume
                        </label>
                        <span className="text-[0.6875rem] font-mono font-bold text-sky-700 dark:text-sky-300">
                          {volumeInput}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={volumeInput}
                        onChange={(e) => setVolumeInput(Number(e.target.value))}
                        onMouseUp={() => playAlarmChime(soundInput, volumeInput)}
                        onTouchEnd={() => playAlarmChime(soundInput, volumeInput)}
                        aria-label="Alarm volume"
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                          Repeat
                        </label>
                        <select
                          value={repeatInput}
                          onChange={(e) => setRepeatInput(normalizeRepeatRule(e.target.value))}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        >
                          {APP_CONFIG.alarms.repeatRuleOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                          Snooze
                        </label>
                        <select
                          value={snoozeInput}
                          onChange={(e) => setSnoozeInput(Number(e.target.value) || 5)}
                          className="w-full px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        >
                          {APP_CONFIG.alarms.snoozePresetsMinutes.map((mins) => (
                            <option key={mins} value={mins}>
                              {mins} min
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[0.6875rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                        Remark / Notes
                      </label>
                      <input
                        type="text"
                        value={notesInput}
                        onChange={(e) => setNotesInput(e.target.value)}
                        placeholder="Optional note..."
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    </div>
                  </div>
                )}
              </div>

              {saveError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[0.6875rem] font-medium text-rose-700 dark:text-rose-300">
                  {saveError}
                </div>
              )}

              {/* Primary Confirm / Cancel Buttons */}
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleConfirmAlarm()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : hasExistingAlarm
                        ? 'Update Alarm'
                        : 'Confirm & Set Alarm'}
                  </span>
                </button>
                {hasExistingAlarm && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleCancelExistingAlarm()}
                    title="Remove existing alarm"
                    className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Native Device Clock Section — only show genuinely supported OS launchers */}
              <div className="pt-2.5 border-t border-stone-200/80 dark:border-stone-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.625rem] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Device Clock App
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAlarmText}
                    className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {copiedTime ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied {timeInput}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy {timeInput}</span>
                      </>
                    )}
                  </button>
                </div>

                {platform === 'windows' && (
                  <a
                    href={nativeDeviceAlarmHref}
                    target="_top"
                    onClick={handleCopyAlarmText}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/80 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Open Windows Clock</span>
                  </a>
                )}

                {isApple && (
                  <div className="space-y-1.5">
                    {shortcutCfg.isConfigured ? (
                      <a
                        href={buildAppleShortcutRunUrl(
                          timeInput || '00:00',
                          shortcutCfg.shortcutName
                        )}
                        target="_top"
                        onClick={handleCopyAlarmText}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/80 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                        <span>Run Apple Clock Shortcut ({timeInput})</span>
                      </a>
                    ) : (
                      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-snug">
                        Safari/iPadOS blocks websites from opening the Apple Clock app directly. Use{' '}
                        <strong className="text-stone-700 dark:text-stone-200">
                          Confirm &amp; Set Alarm
                        </strong>{' '}
                        above, or connect a 1-time Apple Shortcut below.
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[0.6875rem]">
                      <label className="inline-flex items-center gap-1.5 text-stone-600 dark:text-stone-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={shortcutCfg.isConfigured}
                          onChange={(e) =>
                            updateShortcutCfg({ isConfigured: e.target.checked })
                          }
                          className="rounded border-stone-300 dark:border-stone-600 text-sky-600 focus:ring-sky-500/40"
                        />
                        <span>I have an Apple Clock Shortcut</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowShortcutGuide((v) => !v)}
                        className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                      >
                        <Info className="w-3 h-3" />
                        <span>{showShortcutGuide ? 'Hide steps' : 'Setup steps'}</span>
                      </button>
                    </div>

                    {shortcutCfg.isConfigured && (
                      <input
                        type="text"
                        value={shortcutCfg.shortcutName}
                        onChange={(e) =>
                          updateShortcutCfg({ shortcutName: e.target.value })
                        }
                        placeholder="Set Care Alarm"
                        aria-label="Apple Shortcut name"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-[0.6875rem] font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    )}

                    {showShortcutGuide && (
                      <div className="p-2.5 rounded-xl bg-stone-100/90 dark:bg-stone-800/70 text-[0.6875rem] text-stone-600 dark:text-stone-300 leading-relaxed space-y-1">
                        <p className="font-semibold text-stone-800 dark:text-stone-100">
                          One-time Apple Shortcut setup:
                        </p>
                        <p>
                          1. Open Apple <strong>Shortcuts</strong> and create a shortcut named{' '}
                          <code className="px-1 py-0.5 rounded bg-white dark:bg-stone-900 font-mono text-[0.625rem]">
                            {shortcutCfg.shortcutName || 'Set Care Alarm'}
                          </code>
                          .
                        </p>
                        <p>
                          2. Add action <strong>Create Alarm</strong> and set the time to{' '}
                          <strong>Shortcut Input</strong> (or add <strong>Open App → Clock</strong>).
                        </p>
                        <p>
                          3. Check <em>&ldquo;I have an Apple Clock Shortcut&rdquo;</em> above so the button runs it directly.
                        </p>
                        <a
                          href={buildAppleShortcutCreateUrl()}
                          target="_top"
                          className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400 hover:underline pt-0.5"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open Shortcuts editor to create it</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {platform === 'android' && (
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-snug">
                    Android Chrome blocks web pages from launching the native Clock app directly. Use{' '}
                    <strong className="text-stone-700 dark:text-stone-200">
                      Confirm &amp; Set Alarm
                    </strong>{' '}
                    above, or copy {timeInput} into your Clock app.
                  </p>
                )}

                {notificationPermission === 'denied' && (
                  <p className="text-[0.625rem] text-amber-700 dark:text-amber-400">
                    Browser notifications are blocked in site settings — the in-app chime &amp; ringing popup will still alert you while this tab is open.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Ringing Alarm Toast / Banner */}
      {ringingAlarm && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[21.25rem] z-50 rounded-2xl bg-amber-50 dark:bg-stone-900 border-2 border-amber-400 dark:border-amber-500 shadow-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 animate-bounce">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.625rem] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Alarm · {ringingAlarm.timeLabel}
                </span>
                {ringingAlarm.quietModeApplied && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-[0.625rem] font-bold text-indigo-700 dark:text-indigo-300">
                    <Moon className="w-2.5 h-2.5" />
                    {ringingAlarm.quietModeApplied === 'visual-only' ? 'Quiet · Silent' : 'Quiet · Low'}
                  </span>
                )}
              </div>
              <h4 className="text-sm font-bold text-stone-900 dark:text-white break-words mt-0.5">
                {ringingAlarm.title}
              </h4>
              {ringingAlarm.notes && (
                <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5">
                  {ringingAlarm.notes}
                </p>
              )}
              <div className="flex items-center gap-2 mt-3">
                {(() => {
                  const primarySnooze =
                    ringingAlarm.snoozeMinutes ?? alarmPreferences.defaultSnoozeMinutes;
                  const secondarySnooze = primarySnooze === 10 ? 15 : 10;
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSnoozeRinging(primarySnooze)}
                        className="flex-1 px-2.5 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-800 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                      >
                        Snooze {primarySnooze}m
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSnoozeRinging(secondarySnooze)}
                        className="px-2.5 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-800 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                      >
                        +{secondarySnooze}m
                      </button>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={handleDismissRinging}
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
