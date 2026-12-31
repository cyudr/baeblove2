import React, { useState } from 'react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { careDayOf, careDayStartMs } from '../../../lib/dayTimes';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { ageDaysOnDate } from '../../../utils/milkTargets';
import { isTummyTime, minutesSince } from '../../../utils/activitySummary';
import { formatSleepMinutes } from '../../../utils/sleepSummary';

const MINUTE = 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Activity sub tab: today's tummy time beside the AAP's daily range, and one tap to add the few minutes just done. */
export const TummyTimeToday: React.FC<{ now: number }> = ({ now }) => {
  const { activeProfile, activities } = useApp();
  const { quickAddMin, untilAgeDays, dailyFromDays, dailyRangeMin, sourceUrl } = APP_CONFIG.activities.tummyTime;
  const [added, setAdded] = useState<{ id: number; time: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const age = activeProfile?.type === 'baby' ? ageDaysOnDate(dateOf(new Date(now)), activeProfile.dateOfEvent) : null;
  if (age === null || age < 0 || age > untilAgeDays) return null;

  const style = DATA_KINDS.activity;
  const minutes = minutesSince(activities.activeRecords.filter(isTummyTime), careDayStartMs(careDayOf(now)), now);
  const [from, to] = dailyRangeMin;
  const scale = Math.max(to * 1.2, minutes);
  const pct = (m: number) => `${Math.min(100, (m / scale) * 100)}%`;

  const add = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const end = new Date();
    const start = new Date(end.getTime() - quickAddMin * MINUTE);
    const res = await activities.add({
      date: dateOf(start),
      time: timeOf(start),
      end_date: dateOf(end),
      end_time: timeOf(end),
      duration_min: quickAddMin,
      kind: 'activity',
      activity: 'Tummy time',
    });
    setBusy(false);
    if (!res.record) {
      setError(res.error ?? 'Could not save this tummy time.');
      return;
    }
    setAdded({ id: res.record.id, time: timeOf(end) });
  };

  const undoAdd = async () => {
    if (!added || busy) return;
    setBusy(true);
    const res = await activities.remove(added.id);
    setBusy(false);
    if (res.error) setError(res.error);
    else setAdded(null);
  };

  return (
    <div className={`rounded-2xl p-3 ${style.soft}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">Tummy time today</div>
          <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">{formatSleepMinutes(minutes)}</div>
        </div>
        <button
          type="button"
          onClick={() => void add()}
          disabled={busy}
          aria-label={`Add ${quickAddMin} minutes of tummy time ending now`}
          className={`min-h-11 px-4 rounded-2xl border border-yellow-300 dark:border-yellow-800 bg-white dark:bg-stone-900 text-sm font-bold cursor-pointer disabled:opacity-50 ${style.text}`}
        >
          +{quickAddMin} min
        </button>
      </div>
      {age >= dailyFromDays && (
        <div className="relative h-2 mt-2.5 rounded-full overflow-hidden bg-white dark:bg-stone-800" aria-hidden="true">
          <span className="absolute inset-y-0 bg-yellow-300 dark:bg-yellow-900" style={{ left: pct(from), width: pct(to - from) }} />
          <span className="absolute inset-y-0 left-0 rounded-full bg-yellow-700" style={{ width: pct(minutes) }} />
        </div>
      )}
      <p className="mt-1.5 text-[0.6875rem] leading-relaxed text-stone-600 dark:text-stone-300">
        {age >= dailyFromDays ? `Shaded: ${from} to ${to} minutes a day` : '3 to 5 minutes, two or three times a day'}, as the{' '}
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          AAP suggests
        </a>
        . Only while awake and watched.
      </p>
      {added && (
        <p className="text-xs font-semibold text-stone-800 dark:text-stone-100">
          Added {quickAddMin} min ending {added.time}.
          <button type="button" onClick={() => void undoAdd()} className={`min-h-9 px-2 underline underline-offset-2 cursor-pointer ${style.text}`}>
            Undo
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
};
