import { useApp } from '../../../context/AppContext';
import { SETTINGS_PAGE_LABELS } from '../settingsPages';
import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import type {
  AlarmPreferences,
  QuietHoursMode,
} from '../../../types';
import {
  getAlarmSoundLabel,
  normalizeAlarmSound,
  playAlarmChime,
} from '../../../utils/alarmTrigger';

export interface AlarmPreferencesCardProps {
  alarmPreferences: AlarmPreferences;
  eligibleCleanupCount: number;
  handleResetPrefs: () => Promise<void>;
  handleRunCleanupNow: () => Promise<void>;
  handleSavePrefs: (e: React.FormEvent) => Promise<void>;
  isCleaningUp: boolean;
  isPrefsCardExpanded: boolean;
  isSavingPrefs: boolean;
  prefsDraft: AlarmPreferences;
  prefsMessage: {
        type: 'success' | 'info' | 'error';
        text: string;
    } | null;
  resetPrefsCardAutoFold: () => void;
  setIsPrefsCardExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setPrefsDraft: React.Dispatch<React.SetStateAction<AlarmPreferences>>;
}

/** Reminder preferences card (defaults, quiet hours, auto clean-up), moved out of AlarmsSettingsTab.tsx with its code unchanged. */
export const AlarmPreferencesCard: React.FC<AlarmPreferencesCardProps> = ({
  alarmPreferences,
  eligibleCleanupCount,
  handleResetPrefs,
  handleRunCleanupNow,
  handleSavePrefs,
  isCleaningUp,
  isPrefsCardExpanded,
  isSavingPrefs,
  prefsDraft,
  prefsMessage,
  resetPrefsCardAutoFold,
  setIsPrefsCardExpanded,
  setPrefsDraft,
}) => {
  const quietFollowsNight = useApp().dayTimes.quietHoursFollowNight;
  return (
    <>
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
                  disabled={quietFollowsNight}
                  value={prefsDraft.quietHoursStart}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({ ...prev, quietHoursStart: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 font-mono text-xs font-bold text-stone-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  disabled={quietFollowsNight}
                  value={prefsDraft.quietHoursEnd}
                  onChange={(e) =>
                    setPrefsDraft((prev) => ({ ...prev, quietHoursEnd: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 font-mono text-xs font-bold text-stone-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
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
            {quietFollowsNight && (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                These times follow the night. Change it in Settings, {SETTINGS_PAGE_LABELS.preferences}.
              </p>
            )}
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
    </>
  );
};
