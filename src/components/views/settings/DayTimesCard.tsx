import React, { useEffect, useMemo, useRef, useState } from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { nightRangeText, timeInWords } from '../../../lib/dayTimes';
import { AUTO_TIME_ZONE, deviceTimeZone, listTimeZones, zoneCity, zoneOffsetLabel } from '../../../lib/timeZone';
import type { DayTimes } from '../../../types';
import { cardCls } from './settingsViewShared';

/** Wait after the last change of a time field, so a time being typed is not saved half way. */
const SAVE_AFTER_MS = 900;

/** Every zone by region, for the picker. */
function zoneGroups(): Array<{ region: string; zones: Array<{ id: string; label: string }> }> {
  const groups = new Map<string, Array<{ id: string; label: string }>>();
  for (const id of listTimeZones()) {
    const region = id.includes('/') ? id.slice(0, id.indexOf('/')) : 'Other';
    const place = id.includes('/') ? id.slice(id.indexOf('/') + 1).replace(/_/g, ' ') : id;
    groups.set(region, [...(groups.get(region) ?? []), { id, label: `${place} (${zoneOffsetLabel(id)})` }]);
  }
  return [...groups].map(([region, zones]) => ({ region, zones }));
}

/** Settings, Day, units & display: the time zone, and when the day, night, daily totals and week start, saved for the whole family. */
export const DayTimesCard: React.FC = () => {
  const { dayTimes, updateDayTimes, alarmPreferences } = useApp();
  const [draft, setDraft] = useState({ dayStart: dayTimes.dayStart, nightStart: dayTimes.nightStart, dayBreak: dayTimes.dayBreak });
  // One at a time: saving one field must not undo a change being made in the other.
  useEffect(() => setDraft((prev) => ({ ...prev, dayStart: dayTimes.dayStart })), [dayTimes.dayStart]);
  useEffect(() => setDraft((prev) => ({ ...prev, nightStart: dayTimes.nightStart })), [dayTimes.nightStart]);
  useEffect(() => setDraft((prev) => ({ ...prev, dayBreak: dayTimes.dayBreak })), [dayTimes.dayBreak]);

  const same = draft.dayStart === draft.nightStart;
  const changed =
    draft.dayStart !== dayTimes.dayStart || draft.nightStart !== dayTimes.nightStart || draft.dayBreak !== dayTimes.dayBreak;
  const canSave = changed && !same && draft.dayStart !== '' && draft.nightStart !== '' && draft.dayBreak !== '';
  const saveRef = useRef<() => void>(() => {});
  saveRef.current = () => {
    if (canSave) updateDayTimes(draft);
  };
  useEffect(() => {
    if (!canSave) return;
    const id = window.setTimeout(() => saveRef.current(), SAVE_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [canSave, draft]);
  // Leaving the page saves a change that is still waiting.
  useEffect(() => () => saveRef.current(), []);

  const timeField = (key: 'dayStart' | 'nightStart' | 'dayBreak', label: string) => (
    <label className="block space-y-1.5 min-w-0">
      <span className="block text-sm font-bold text-stone-900 dark:text-white">{label}</span>
      <input
        type="time"
        value={draft[key]}
        onChange={(e) => {
          const value = e.target.value;
          setDraft((prev) => ({ ...prev, [key]: value }));
        }}
        onBlur={() => saveRef.current()}
        className="w-full min-w-0 h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-sm font-mono tabular-nums text-stone-900 dark:text-white"
      />
    </label>
  );

  const zones = useMemo(zoneGroups, []);
  const isAutoZone = dayTimes.timeZone === AUTO_TIME_ZONE;
  const detected = deviceTimeZone();

  const setNow = (updates: Partial<DayTimes>) => updateDayTimes({ ...(canSave ? draft : {}), ...updates });

  return (
    <section className={`${cardCls} p-4 space-y-4`}>
      <div className="space-y-1.5">
        <label className="block space-y-1.5">
          <span className="block text-sm font-bold text-stone-900 dark:text-white">Time zone</span>
          <select
            value={dayTimes.timeZone}
            onChange={(e) => setNow({ timeZone: e.target.value })}
            className="w-full min-w-0 h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-sm text-stone-900 dark:text-white"
          >
            <option value={AUTO_TIME_ZONE}>{`Automatic: ${zoneCity(detected)} (${zoneOffsetLabel(detected)})`}</option>
            {!isAutoZone && !zones.some((g) => g.zones.some((z) => z.id === dayTimes.timeZone)) && (
              <option value={dayTimes.timeZone}>{`${zoneCity(dayTimes.timeZone)} (${zoneOffsetLabel(dayTimes.timeZone)})`}</option>
            )}
            {zones.map((g) => (
              <optgroup key={g.region} label={g.region}>
                {g.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {isAutoZone
            ? 'Each device uses its own time zone. Pick one to use it on every device, for example while travelling.'
            : `Every device shows and logs times in ${zoneCity(dayTimes.timeZone)} time. This device is set to ${zoneCity(detected)}.`}
        </p>
      </div>

      <div className="space-y-1.5 pt-3 border-t border-stone-100 dark:border-stone-800">
        <div className="grid grid-cols-2 gap-3">
          {timeField('dayStart', 'Day starts')}
          {timeField('nightStart', 'Night starts')}
        </div>
        {same ? (
          <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
            Day and night cannot start at the same time.
          </p>
        ) : (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Night is {nightRangeText(dayTimes)}. Used for nap or night sleep, the night band in the rhythm charts, the next feed
            time, the pump gap at night and the automatic theme.
          </p>
        )}
      </div>

      <div className="space-y-1.5 pt-3 border-t border-stone-100 dark:border-stone-800">
        {timeField('dayBreak', 'Daily totals start at')}
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {dayTimes.dayBreak === '00:00'
            ? 'Every daily number and chart day runs from midnight to midnight.'
            : `Every daily number and chart day runs from ${timeInWords(dayTimes.dayBreak)} to ${timeInWords(dayTimes.dayBreak)}. Anything logged before ${timeInWords(dayTimes.dayBreak)} counts on the day before.`}{' '}
          Used for milk, diaper, sleep, pump, meal and dose totals, feed plans and forecasts. Records keep their real date and time.
        </p>
      </div>

      <div className="space-y-1.5 pt-3 border-t border-stone-100 dark:border-stone-800">
        <label className="block space-y-1.5">
          <span className="block text-sm font-bold text-stone-900 dark:text-white">Count feeds as one within</span>
          <select
            value={dayTimes.feedGroupMin}
            onChange={(e) => setNow({ feedGroupMin: Number(e.target.value) })}
            className="w-full min-w-0 h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-sm text-stone-900 dark:text-white"
          >
            {[...new Set([...APP_CONFIG.dayTimes.feedGroupChoicesMin, dayTimes.feedGroupMin])]
              .sort((a, b) => a - b)
              .map((min) => (
                <option key={min} value={min}>{`${min} minutes`}</option>
              ))}
          </select>
        </label>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          A feed logged within {dayTimes.feedGroupMin} minutes of the one before is the same feed. Used for the feed count,
          the rhythm charts, the gaps between feeds, the next feed and the feed plan. Records stay as logged.
        </p>
      </div>

      <div className="space-y-1.5 pt-3 border-t border-stone-100 dark:border-stone-800">
        <div className="text-sm font-bold text-stone-900 dark:text-white">Week starts on</div>
        <div
          role="group"
          aria-label="Week starts on"
          className="grid grid-cols-7 gap-0.5 p-1 bg-stone-100 dark:bg-stone-800 rounded-2xl"
        >
          {APP_CONFIG.dayTimes.weekdays.map((d) => {
            const on = d.id === dayTimes.weekStart;
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={on}
                aria-label={d.label}
                onClick={() => setNow({ weekStart: d.id })}
                className={`h-10 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  on
                    ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {d.short}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">Used in the weekly charts and weekday columns.</p>
      </div>

      <label className="flex items-start gap-2.5 pt-3 border-t border-stone-100 dark:border-stone-800 cursor-pointer">
        <input
          type="checkbox"
          checked={dayTimes.quietHoursFollowNight}
          onChange={(e) => setNow({ quietHoursFollowNight: e.target.checked })}
          className="mt-0.5 w-4 h-4 rounded border-stone-300 dark:border-stone-600 text-emerald-600 focus:ring-emerald-500"
        />
        <span className="min-w-0">
          <span className="block text-sm font-bold text-stone-900 dark:text-white">Quiet hours follow the night</span>
          <span className="block text-xs text-stone-500 dark:text-stone-400">
            {alarmPreferences.quietHoursEnabled
              ? 'Reminders are quiet all night, instead of between their own times.'
              : 'Quiet hours are off now. Turn them on in Reminders.'}
          </span>
        </span>
      </label>
    </section>
  );
};
