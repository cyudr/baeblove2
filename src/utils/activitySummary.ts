import type { TimedActivityKind } from '../lib/activityTimerStore';
import type { ActivityRecord } from '../types';
import { parseLocal } from './sleepSummary';

const MINUTE = 60_000;

/** Start and end of a bath or activity, from its dates and times (or start plus duration). */
export function activitySpan(r: ActivityRecord): { start: number; end: number } | null {
  const start = parseLocal(r.date, r.time);
  if (start === null) return null;
  let end = r.end_time ? parseLocal(r.end_date ?? r.date, r.end_time) : null;
  if ((end === null || end <= start) && r.duration_min) end = start + r.duration_min * MINUTE;
  if (end === null || end <= start) return null;
  return { start, end };
}

/** Length in minutes: the saved duration, else worked out from start and end. */
export function activityMinutes(r: ActivityRecord): number | null {
  if (r.duration_min !== null && r.duration_min !== undefined && r.duration_min > 0) return r.duration_min;
  const span = activitySpan(r);
  return span ? (span.end - span.start) / MINUTE : null;
}

/** 'bath', 'fussy' or 'activity' (rows without a kind are read as activities). */
export function activityKindOf(r: Pick<ActivityRecord, 'kind'>): TimedActivityKind {
  const kind = (r.kind ?? '').toLowerCase();
  return kind === 'bath' || kind === 'fussy' ? kind : 'activity';
}

/** Title shown in lists: the activity's own name, else "Bath" / "Activity"; a fussy spell adds what helped. */
export function activityTitle(r: Pick<ActivityRecord, 'kind' | 'activity'>): string {
  const name = (r.activity ?? '').trim();
  if (activityKindOf(r) === 'fussy' && name.toLowerCase() === 'nothing') return 'Fussy, nothing helped';
  if (activityKindOf(r) === 'fussy') return name ? `Fussy, helped by ${name.toLowerCase()}` : 'Fussy';
  if (name) return name;
  return activityKindOf(r) === 'bath' ? 'Bath' : 'Activity';
}

/** Tummy time under any of its names in the pick list. */
export const isTummyTime = (r: Pick<ActivityRecord, 'kind' | 'activity'>): boolean =>
  activityKindOf(r) === 'activity' && /^tummy (time|exercise)$/i.test((r.activity ?? '').trim());

/** Minutes of `records` between `from` and `to`; a record that crosses `from` counts only from there. */
export function minutesSince(records: ActivityRecord[], from: number, to: number): number {
  return records.reduce((sum, r) => {
    const span = activitySpan(r);
    if (!span) return sum;
    return sum + Math.max(0, Math.min(span.end, to) - Math.max(span.start, from)) / MINUTE;
  }, 0);
}
