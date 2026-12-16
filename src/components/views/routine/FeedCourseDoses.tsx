import React, { useMemo, useState } from 'react';
import { Pill } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import type { MedicineCourse } from '../../../types';
import {
  courseStatus,
  describeFeedTiming,
  doseTimeForFeed,
  formatCourseDose,
  isCourseDueAt,
  isCourseOnDay,
  toTimeStr,
  type CourseDayStatus,
} from '../../../lib/medicineCourses';

export interface FeedCourseItem {
  course: MedicineCourse;
  status: CourseDayStatus;
  due: boolean;
  checked: boolean;
  /** The feed time the status was worked out for. */
  at: number;
}

function feedMs(date: string, time: string): number {
  const ms = new Date(`${date}T${(time || '00:00').slice(0, 5)}`).getTime();
  return Number.isFinite(ms) ? ms : Date.now();
}

/**
 * Courses tied to feeds (right before, with, right after) that still have doses left on the
 * feed's day. A due dose starts ticked; saving the feed logs the ticked doses to `health`.
 */
export function useFeedCourseDoses(date: string, time: string, enabled: boolean) {
  const { activeMedicineCourses, health } = useApp();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const items = useMemo<FeedCourseItem[]>(() => {
    if (!enabled || !date) return [];
    const feedAt = feedMs(date, time);
    return activeMedicineCourses
      .filter((c) => c.feedTiming !== 'none' && isCourseOnDay(c, date))
      .map((course) => {
        // Status at the dose's own time (for example 30 minutes before the feed).
        const at = doseTimeForFeed(course, feedAt, null);
        const status = courseStatus(course, health.activeRecords, at);
        const due = isCourseDueAt(course, status, at);
        return { course, status, due, checked: overrides[course.id] ?? due, at };
      })
      .filter((it) => it.course.asNeeded || (it.status.remaining ?? 0) > 0 || overrides[it.course.id]);
  }, [enabled, date, time, activeMedicineCourses, health.activeRecords, overrides]);

  const toggle = (id: string) =>
    setOverrides((prev) => {
      const it = items.find((x) => x.course.id === id);
      return { ...prev, [id]: !(it?.checked ?? false) };
    });
  const reset = () => setOverrides({});

  /** Logs the ticked doses; returns an error text, or null when all were saved. */
  const saveChecked = async (opts: { caregiver: string; durationMin: number | null }): Promise<string | null> => {
    const failed: string[] = [];
    for (const it of items) {
      if (!it.checked) continue;
      const c = it.course;
      const when = new Date(doseTimeForFeed(c, feedMs(date, time), opts.durationMin));
      const pad = (n: number) => String(n).padStart(2, '0');
      const res = await health.add({
        date: `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`,
        time: toTimeStr(when),
        kind: 'medicine',
        medicine: c.medicine,
        dose: c.dose ?? null,
        dose_unit: c.dose !== null && c.dose !== undefined ? c.doseUnit ?? null : null,
        interval_hours: c.intervalHours ?? null,
        name: opts.caregiver.trim() || null,
        remark: c.remark ?? null,
      });
      if (!res.record) failed.push(`${c.medicine} (${res.error ?? 'not saved'})`);
      else setOverrides((prev) => ({ ...prev, [c.id]: false }));
    }
    return failed.length ? `The medicine dose was not saved: ${failed.join(', ')}. Log it from the Medicine card.` : null;
  };

  return { items, toggle, reset, saveChecked };
}

function statusText(it: FeedCourseItem): string {
  const s = it.status;
  const parts: string[] = [];
  const sameDay = new Date(it.at).toDateString() === new Date().toDateString();
  if (s.planned !== null) parts.push(`${s.given} of ${s.planned} given ${sameDay ? 'today' : 'that day'}`);
  if (s.nextAllowedMs !== null && !it.due && s.nextAllowedMs > it.at) {
    parts.push(`allowed from ${toTimeStr(new Date(s.nextAllowedMs))}`);
  } else if (s.nextPlanned && !it.due) parts.push(`next at ${s.nextPlanned}`);
  if (it.course.asNeeded) parts.push('only when needed');
  return parts.join(', ');
}

/** Feed form section: the medicines to give before, with or after this feed (as set on each course). */
export const FeedCourseDoses: React.FC<{ items: FeedCourseItem[]; onToggle: (id: string) => void }> = ({
  items,
  onToggle,
}) => {
  if (items.length === 0) return null;
  // Groups in time order: furthest before the feed first, then with it, then after.
  const rank = (c: MedicineCourse) => {
    const off = c.feedOffsetMin && c.feedOffsetMin > 0 ? c.feedOffsetMin : 0;
    return c.feedTiming === 'before' ? -1000 - off : c.feedTiming === 'with' ? 0 : 1000 + off;
  };
  const groups: Array<{ label: string; items: FeedCourseItem[] }> = [];
  for (const it of [...items].sort((a, b) => rank(a.course) - rank(b.course))) {
    const label = describeFeedTiming(it.course, 'this');
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(it);
    else groups.push({ label, items: [it] });
  }
  return (
    <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-800 dark:text-rose-200">
        <Pill className="w-3.5 h-3.5" />
        Medicine
      </div>
      {groups.map(({ label, items: group }) => {
        return (
          <div key={label} className="space-y-1.5">
            <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">{label}</div>
            {group.map((it) => (
              <label
                key={it.course.id}
                className="flex items-start gap-2.5 min-h-11 px-2.5 py-2 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={it.checked}
                  onChange={() => onToggle(it.course.id)}
                  className="mt-0.5 w-5 h-5 shrink-0 accent-rose-700"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-stone-900 dark:text-white break-words">
                    {it.course.medicine}
                    {formatCourseDose(it.course) ? <span className="font-semibold"> · {formatCourseDose(it.course)}</span> : null}
                    {it.due && <span className="ml-1.5 text-[0.6875rem] font-bold text-rose-700 dark:text-rose-300">Due</span>}
                  </span>
                  <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">{statusText(it)}</span>
                </span>
              </label>
            ))}
          </div>
        );
      })}
      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
        Ticked doses are logged with this feed, with the dose from Medicine → Courses.
      </p>
    </div>
  );
};
