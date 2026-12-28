import { APP_CONFIG } from '../appConfig';
import type { ActivityRecord, RoutineRecord, SleepRecord } from '../types';
import { activitySpan } from './activitySummary';
import { sleepSpan } from './sleepSummary';

/**
 * Times in a log form that cannot both be right (Dec 27 2026, from real records: a feed saved at
 * 18:26 as 18:25 for 44 min, and a nap saved right through a bath). Hints only: nothing
 * changes without a tap. Only a start that is still to come is not saved.
 */
const MINUTE = 60_000;
const cfg = APP_CONFIG.timeChecks;

const localMs = (date: string, time: string): number | null => {
  if (!date || !time) return null;
  const ms = new Date(`${date}T${time.slice(0, 5)}`).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/**
 * A start that is still to come: the last time the clock showed it instead (Dec 29 2026, from a real
 * record: a feed at 23:46 logged after midnight was saved on the new day, 22 hours ahead). Without a
 * time only the date is checked, and today is offered.
 */
export function startAhead(date: string, time: string, nowMs: number): { pastMs: number } | null {
  if (!time) {
    const day = localMs(date, '00:00');
    return day !== null && day > nowMs ? { pastMs: nowMs } : null;
  }
  const start = localMs(date, time);
  if (start === null || start <= nowMs + cfg.feedAheadMin * MINUTE) return null;
  const past = new Date(nowMs);
  const at = new Date(start);
  past.setHours(at.getHours(), at.getMinutes(), 0, 0);
  if (past.getTime() > nowMs) past.setDate(past.getDate() - 1);
  return { pastMs: past.getTime() };
}

/** Something that already happened cannot be saved at this date and time. */
export const isAhead = (date: string, time: string): boolean => startAhead(date, time, Date.now()) !== null;

export const START_AHEAD_ERROR = 'This time is still to come. Check the date and time.';
export const DATE_AHEAD_ERROR = 'This date is still to come. Check the date.';
export const DIAPER_AHEAD_ERROR = 'The diaper time is still to come. Check when it was changed.';

/** A feed that would end in the future: when it would end, and the start if it is over now. */
export function feedEndsAhead(
  date: string,
  time: string,
  durationMin: number | null,
  nowMs: number
): { endMs: number; startedMs: number } | null {
  const start = localMs(date, time);
  if (start === null || !durationMin || durationMin <= 0 || start > nowMs + cfg.feedAheadMin * MINUTE) return null;
  const endMs = start + durationMin * MINUTE;
  if (endMs - nowMs <= cfg.feedAheadMin * MINUTE) return null;
  return { endMs, startedMs: Math.floor(nowMs / MINUTE) * MINUTE - durationMin * MINUTE };
}

export interface TimedEvent {
  /** "Feed", "Bath", "Tummy time" or "Sleep". */
  what: string;
  start: number;
  end: number;
}

export interface SleepClash {
  event: TimedEvent;
  /** What would make the times agree: baby woke when it began, or fell asleep when it ended. */
  fix: { field: 'end' | 'start'; atMs: number } | null;
}

/** Everything else baby was logged doing, with a start and an end. */
export function timedEvents(
  feeds: RoutineRecord[],
  activities: ActivityRecord[],
  sleeps: SleepRecord[],
  exceptSleepId: number | null
): TimedEvent[] {
  const out: TimedEvent[] = [];
  for (const r of feeds) {
    const start = localMs(r.date ?? '', r.time ?? '');
    const fed = (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
    if (start !== null && fed) out.push({ what: 'Feed', start, end: start + Math.max(1, r.feed_duration_min ?? 0) * MINUTE });
  }
  for (const a of activities) {
    const span = activitySpan(a);
    if (span) out.push({ what: a.activity?.trim() || (a.kind === 'bath' ? 'Bath' : 'Activity'), ...span });
  }
  for (const s of sleeps) {
    const span = s.id === exceptSleepId ? null : sleepSpan(s);
    if (span) out.push({ what: 'Sleep', ...span });
  }
  return out;
}

/** The first thing logged during this sleep, leaving out overlaps of a minute or two. */
export function sleepClash(startMs: number | null, endMs: number | null, events: TimedEvent[]): SleepClash | null {
  if (startMs === null || endMs === null || endMs <= startMs) return null;
  const slack = cfg.overlapMin * MINUTE;
  const hit = events
    .filter((e) =>
      e.start > startMs
        ? // Begins during the sleep, clear of its end.
          endMs - e.start >= slack
        : e.end - startMs >= slack
    )
    .sort((a, b) => a.start - b.start)[0];
  if (!hit) return null;
  if (hit.start - startMs >= slack) return { event: hit, fix: { field: 'end', atMs: hit.start } };
  if (endMs - hit.end >= slack) return { event: hit, fix: { field: 'start', atMs: hit.end } };
  return { event: hit, fix: null };
}

/** A logged sleep that a feed, bath or activity falls into. */
export function clashingSleep(startMs: number | null, endMs: number | null, sleeps: SleepRecord[]): { start: number; end: number } | null {
  if (startMs === null) return null;
  const end = endMs !== null && endMs > startMs ? endMs : startMs + MINUTE;
  for (const s of sleeps) {
    const span = sleepSpan(s);
    if (span && sleepClash(span.start, span.end, [{ what: '', start: startMs, end }])) return span;
  }
  return null;
}
