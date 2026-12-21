import React from 'react';
import {
  Check,
  Plus,
  Volume2,
  X,
} from 'lucide-react';
import { CaregiverChips } from '../../common/CaregiverChips';
import { APP_CONFIG } from '../../../appConfig';
import { isSupabaseConfigured } from '../../../lib/supabase';
import type {
  AlarmCategoryType,
  AlarmRepeatRule,
  AlarmSoundPreset,
  AlarmStatus,
} from '../../../types';
import {
  normalizeAlarmCategory,
  normalizeAlarmSound,
  normalizeRepeatRule,
  playAlarmChime,
} from '../../../utils/alarmTrigger';

export interface AlarmReminderSheetProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  alarmCategory: AlarmCategoryType;
  alarmDate: string;
  alarmLabel: string;
  alarmSound: AlarmSoundPreset;
  alarmStatus: AlarmStatus;
  alarmTime: string;
  alarmVolume: number;
  editingAlarmId: number | null;
  formError: string | null;
  formSuccess: string | null;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
  isAlarmFormExpanded: boolean;
  isSaving: boolean;
  loggedBy: string;
  remark: string;
  repeatRule: AlarmRepeatRule;
  resetAlarmFormAutoFold: () => void;
  resetForm: () => void;
  setAlarmCategory: React.Dispatch<React.SetStateAction<AlarmCategoryType>>;
  setAlarmDate: React.Dispatch<React.SetStateAction<string>>;
  setAlarmLabel: React.Dispatch<React.SetStateAction<string>>;
  setAlarmSound: React.Dispatch<React.SetStateAction<AlarmSoundPreset>>;
  setAlarmStatus: React.Dispatch<React.SetStateAction<AlarmStatus>>;
  setAlarmTime: React.Dispatch<React.SetStateAction<string>>;
  setAlarmVolume: React.Dispatch<React.SetStateAction<number>>;
  setIsAlarmFormExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setRemark: React.Dispatch<React.SetStateAction<string>>;
  setRepeatRule: React.Dispatch<React.SetStateAction<AlarmRepeatRule>>;
  setSnoozeMinutes: React.Dispatch<React.SetStateAction<number>>;
  snoozeMinutes: number;
}

/** New / edit reminder sheet of the Reminders settings, moved out of AlarmsSettingsTab.tsx with its code unchanged. */
export const AlarmReminderSheet: React.FC<AlarmReminderSheetProps> = ({
  activeProfile,
  alarmCategory,
  alarmDate,
  alarmLabel,
  alarmSound,
  alarmStatus,
  alarmTime,
  alarmVolume,
  editingAlarmId,
  formError,
  formSuccess,
  handleSubmit,
  isAlarmFormExpanded,
  isSaving,
  loggedBy,
  remark,
  repeatRule,
  resetAlarmFormAutoFold,
  resetForm,
  setAlarmCategory,
  setAlarmDate,
  setAlarmLabel,
  setAlarmSound,
  setAlarmStatus,
  setAlarmTime,
  setAlarmVolume,
  setIsAlarmFormExpanded,
  setLoggedBy,
  setRemark,
  setRepeatRule,
  setSnoozeMinutes,
  snoozeMinutes,
}) => {
  return (
    <>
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
    </>
  );
};
