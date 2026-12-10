import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Info,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildAppleShortcutCreateUrl,
  buildAppleShortcutRunUrl,
  buildNativeDeviceAlarmUrl,
  detectDevicePlatform,
  formatTimeHHMM,
  loadAppleShortcutConfig,
  loadScheduledAlarms,
  playAlarmChime,
  removeScheduledAlarm,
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
  const [pendingRequest, setPendingRequest] = useState<AlarmRequest | null>(null);
  const [timeInput, setTimeInput] = useState<string>('');
  const [labelInput, setLabelInput] = useState<string>('');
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

  const [alarms, setAlarms] = useState<ScheduledAlarm[]>(() => loadScheduledAlarms());
  const [ringingAlarm, setRingingAlarm] = useState<ScheduledAlarm | null>(null);
  const chimeIntervalRef = useRef<number | null>(null);

  const platform = detectDevicePlatform();
  const isApple = platform === 'ios' || platform === 'macos';

  // Subscribe to open-alarm-prompt events from RoutineView / BreastfeedingView
  useEffect(() => {
    return subscribeAlarmPrompt((req) => {
      unlockAlarmAudio();
      setPendingRequest(req);
      setTimeInput(formatTimeHHMM(req.targetDate));
      setLabelInput(req.title);
      setCopiedTime(false);
      setShowShortcutGuide(false);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setNotificationPermission(Notification.permission);
      }
    });
  }, []);

  // Keep scheduled alarms synced
  useEffect(() => {
    return subscribeScheduledAlarms((next) => setAlarms(next));
  }, []);

  // Re-unlock Safari audio on first user interaction whenever alarms are active (e.g. after reload)
  useEffect(() => {
    if (alarms.length === 0) return;
    const handleFirstInteraction = () => {
      unlockAlarmAudio();
    };
    document.addEventListener('pointerdown', handleFirstInteraction, { once: true, passive: true });
    document.addEventListener('keydown', handleFirstInteraction, { once: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', handleFirstInteraction);
      document.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [alarms.length]);

  // Poll every second to fire due alarms
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const currentAlarms = loadScheduledAlarms();
      const due = currentAlarms.find((a) => a.triggerAtMs <= now);
      if (!due) return;

      removeScheduledAlarm(due.id);
      setRingingAlarm(due);
      playAlarmChime();

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(due.title, {
            body: due.notes
              ? `${due.timeLabel} — ${due.notes}`
              : `Scheduled alarm for ${due.timeLabel}`,
            tag: `baelove-alarm-${due.category}`,
            requireInteraction: true,
          });
        } catch {
          // Ignore notification constructor errors on restricted mobile browsers
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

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
      playAlarmChime();
    }, 3500);

    return () => {
      if (chimeIntervalRef.current !== null) {
        window.clearInterval(chimeIntervalRef.current);
        chimeIntervalRef.current = null;
      }
    };
  }, [ringingAlarm]);

  const existingCategoryAlarm = pendingRequest
    ? alarms.find((a) => a.category === pendingRequest.category) ?? null
    : null;

  const updateShortcutCfg = (patch: Partial<AppleShortcutConfig>) => {
    setShortcutCfg((prev) => {
      const next = { ...prev, ...patch };
      saveAppleShortcutConfig(next);
      return next;
    });
  };

  const handleConfirmAlarm = () => {
    if (!pendingRequest || !timeInput) return;
    unlockAlarmAudio();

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

    const resolvedDate = resolveUpcomingAlarmDate(timeInput, pendingRequest.targetDate);
    const finalTimeLabel = formatTimeHHMM(resolvedDate);
    const alarm: ScheduledAlarm = {
      id: `${pendingRequest.category}-${Date.now()}`,
      category: pendingRequest.category,
      title: labelInput.trim() || pendingRequest.title,
      notes: pendingRequest.notes,
      timeLabel: finalTimeLabel,
      triggerAtMs: resolvedDate.getTime(),
      createdAtMs: Date.now(),
    };

    upsertScheduledAlarm(alarm);
    setPendingRequest(null);
  };

  const handleCancelExistingAlarm = () => {
    if (!pendingRequest) return;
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

  const handleSnoozeRinging = (minutes = 5) => {
    if (!ringingAlarm) return;
    unlockAlarmAudio();
    const snoozeDate = new Date(Date.now() + minutes * 60_000);
    upsertScheduledAlarm({
      ...ringingAlarm,
      id: `${ringingAlarm.category}-${Date.now()}`,
      timeLabel: formatTimeHHMM(snoozeDate),
      triggerAtMs: snoozeDate.getTime(),
      createdAtMs: Date.now(),
    });
    setRingingAlarm(null);
  };

  const previewDate =
    pendingRequest && timeInput
      ? resolveUpcomingAlarmDate(timeInput, pendingRequest.targetDate)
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/55 backdrop-blur-xs"
          onClick={() => setPendingRequest(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2 bg-sky-50/70 dark:bg-sky-950/30">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <AlarmClock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">
                    Set Alarm
                  </h3>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                    Confirm alarm time &amp; alert method
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingRequest(null)}
                aria-label="Close alarm dialog"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3.5">
              {/* Time + Label */}
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                    Alarm Time
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={timeInput}
                      onChange={(e) => setTimeInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-lg font-mono font-bold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        // Call playAlarmChime directly inside the click gesture so Safari plays immediately
                        playAlarmChime();
                      }}
                      title="Preview alarm chime"
                      className="inline-flex items-center gap-1 px-2.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Test</span>
                    </button>
                  </div>
                  {previewDate && (
                    <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                      Rings {formatCountdownShort(previewDate.getTime(), Date.now())} (
                      {previewDate.toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                      )
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                    Alarm Label
                  </label>
                  <input
                    type="text"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Next Feed"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>
              </div>

              {/* Primary Confirm / Cancel Buttons */}
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleConfirmAlarm}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>{existingCategoryAlarm ? 'Update Alarm' : 'Confirm & Set Alarm'}</span>
                </button>
                {existingCategoryAlarm && (
                  <button
                    type="button"
                    onClick={handleCancelExistingAlarm}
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
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                    Device Clock App
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAlarmText}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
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

                {/* Windows Desktop: ms-clock: natively opens Windows Clock */}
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

                {/* Apple (iPhone / iPad / Mac): Apple blocks direct Clock app URLs from web browsers */}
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
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                        Safari/iPadOS blocks websites from opening the Apple Clock app directly. Use{' '}
                        <strong className="text-stone-700 dark:text-stone-200">Confirm &amp; Set Alarm</strong>{' '}
                        above for an audible alarm, or connect a 1-time Apple Shortcut below.
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px]">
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
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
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
                        className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-[11px] font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    )}

                    {showShortcutGuide && (
                      <div className="p-2.5 rounded-xl bg-stone-100/90 dark:bg-stone-800/70 text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed space-y-1">
                        <p className="font-semibold text-stone-800 dark:text-stone-100">
                          One-time Apple Shortcut setup:
                        </p>
                        <p>
                          1. Open Apple <strong>Shortcuts</strong> and create a shortcut named{' '}
                          <code className="px-1 py-0.5 rounded bg-white dark:bg-stone-900 font-mono text-[10px]">
                            {shortcutCfg.shortcutName || 'Set Care Alarm'}
                          </code>
                          .
                        </p>
                        <p>
                          2. Add action <strong>Create Alarm</strong> and set the time to{' '}
                          <strong>Shortcut Input</strong> (or add <strong>Open App → Clock</strong>).
                        </p>
                        <p>
                          3. Check <em>&ldquo;I have an Apple Clock Shortcut&rdquo;</em> above so the button runs it directly without opening the Shortcuts editor.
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

                {/* Android Chrome: Chromium blocks websites from launching Android's Clock / SET_ALARM intents */}
                {platform === 'android' && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                    Android Chrome blocks web pages from launching the native Clock app directly. Use{' '}
                    <strong className="text-stone-700 dark:text-stone-200">Confirm &amp; Set Alarm</strong>{' '}
                    above for an audible alert + notification, or copy {timeInput} into your Clock app.
                  </p>
                )}

                {notificationPermission === 'denied' && (
                  <p className="text-[10px] text-amber-700 dark:text-amber-400">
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
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-[340px] z-50 rounded-2xl bg-amber-50 dark:bg-stone-900 border-2 border-amber-400 dark:border-amber-500 shadow-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 animate-bounce">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Alarm · {ringingAlarm.timeLabel}
                </span>
              </div>
              <h4 className="text-sm font-bold text-stone-900 dark:text-white truncate mt-0.5">
                {ringingAlarm.title}
              </h4>
              {ringingAlarm.notes && (
                <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 line-clamp-2">
                  {ringingAlarm.notes}
                </p>
              )}
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => handleSnoozeRinging(5)}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-stone-800 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                >
                  Snooze 5m
                </button>
                <button
                  type="button"
                  onClick={() => setRingingAlarm(null)}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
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
