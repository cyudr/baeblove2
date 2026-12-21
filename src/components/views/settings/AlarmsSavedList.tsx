import React from 'react';
import {
  AlarmClock,
  Calendar,
  Check,
  Clock,
  Pencil,
  Repeat,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AlarmPreferences,
  AlarmRecord,
} from '../../../types';
import {
  getAlarmCategoryLabel,
  getAlarmSoundLabel,
  getRepeatRuleLabel,
  normalizeRepeatRule,
  playAlarmChime,
  resolveAlarmVolumePct,
  unlockAlarmAudio,
} from '../../../utils/alarmTrigger';
import {
  type AlarmFilter,
  formatAlarmDateChip,
  formatCountdownBadge,
  formatLastTriggeredShort,
  getStatusBadgeStyle,
} from './alarmsSettingsShared';

export interface AlarmsSavedListProps {
  activeCount: number;
  alarmPreferences: AlarmPreferences;
  editAlarmRecord: (id: number, updates: import("../../../types").NewAlarmRecordInput) => Promise<{
        record: AlarmRecord | null;
        error?: string;
    }>;
  filterMode: AlarmFilter;
  filteredAlarms: AlarmRecord[];
  handleDeleteAlarm: (alarm: AlarmRecord) => void;
  handleStartEdit: (alarm: AlarmRecord) => void;
  handleToggleAlarmActive: (alarm: AlarmRecord) => Promise<void>;
  isSavingInlineVolume: boolean;
  setFilterMode: React.Dispatch<React.SetStateAction<AlarmFilter>>;
  setIsSavingInlineVolume: React.Dispatch<React.SetStateAction<boolean>>;
  setVolumeEditorAlarmId: React.Dispatch<React.SetStateAction<number | null>>;
  setVolumeEditorValue: React.Dispatch<React.SetStateAction<number>>;
  volumeEditorAlarmId: number | null;
  volumeEditorValue: number;
}

/** Saved reminders list of the Reminders settings, moved out of AlarmsSettingsTab.tsx with its code unchanged. */
export const AlarmsSavedList: React.FC<AlarmsSavedListProps> = ({
  activeCount,
  alarmPreferences,
  editAlarmRecord,
  filterMode,
  filteredAlarms,
  handleDeleteAlarm,
  handleStartEdit,
  handleToggleAlarmActive,
  isSavingInlineVolume,
  setFilterMode,
  setIsSavingInlineVolume,
  setVolumeEditorAlarmId,
  setVolumeEditorValue,
  volumeEditorAlarmId,
  volumeEditorValue,
}) => {
  return (
    <>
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
                            <span className="text-stone-500 dark:text-stone-400">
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
    </>
  );
};
