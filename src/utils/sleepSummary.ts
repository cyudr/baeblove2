import { APP_CONFIG } from '../appConfig.ts';
import { careDayOf, careDayStartMs } from '../lib/dayTimes.ts';
import { formatRecentDate } from './formatDate.ts';
import type { SleepRecord } from '../types';
import type { RunningSleep } from '../lib/sleepTimerStore';

const MINUTE = 60_000;

export function parseLocal(date: string | null, time: string | null): number | null {
  if (!date) return null;
  const t = (time || '00:00').slice(0, 5);
  const ms = new Date(`${date}T${t}`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function sleepSpan(r: SleepRecord): { start: number; end: number } | null {
  const start = parseLocal(r.date, r.time);
  if (start === null) return null;
  let end = parseLocal(r.end_date ?? r.date, r.end_time);
  if (end === null || !r.end_time) {
    end = r.duration_min ? start + r.duration_min * MINUTE : null;
  }
  if (end === null || end <= start) return null;
  return { start, end };
}

export function formatSleepMinutes(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} min`;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}


export interface SleepSpan {
  record: SleepRecord;
  span: { start: number; end: number };
}

/** Sleeps with a valid start and end, newest first. */
export function getSleepSpans(records: SleepRecord[]): SleepSpan[] {
  return records
    .map((r) => ({ record: r, span: sleepSpan(r) }))
    .filter((x): x is SleepSpan => x.span !== null)
    .sort((a, b) => b.span.start - a.span.start);
}

/**
 * Groups spans that carry on from each other: one that starts within joinGapMin of the end of those
 * before it belongs to the same sleep, moved to another place. Oldest first.
 */
export function groupContinuing<T>(
  items: T[],
  spanOf: (item: T) => { start: number; end: number },
  joinGapMin: number = APP_CONFIG.sleep.joinGapMin
): Array<{ start: number; end: number; parts: T[] }> {
  const groups: Array<{ start: number; end: number; parts: T[] }> = [];
  for (const item of [...items].sort((a, b) => spanOf(a).start - spanOf(b).start)) {
    const { start, end } = spanOf(item);
    const last = groups[groups.length - 1];
    if (last && start - last.end <= joinGapMin * MINUTE) {
      last.end = Math.max(last.end, end);
      last.parts.push(item);
    } else {
      groups.push({ start, end, parts: [item] });
    }
  }
  return groups;
}

/** Sleeps as the baby slept them, for counting naps. The records are not changed; the first part decides nap or night. */
export const joinSleeps = (spans: SleepSpan[]) =>
  groupContinuing(spans, (s) => s.span).map((g) => ({ ...g, nap: g.parts[0].record.sleep_type === 'nap' }));

/** "16:00", "yesterday, 16:00" or "25 December, 16:00": when the last logged sleep ended. */
export function noSleepSinceText(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = formatRecentDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return day === 'Today' ? time : `${day === 'Yesterday' ? 'yesterday' : day}, ${time}`;
}

/** Today's sleep (since the daily breakpoint, including a running timer) and how long the baby has been awake. */
export function summariseSleep(spans: SleepSpan[], running: RunningSleep | null, now: number) {
  const dayStart = careDayStartMs(careDayOf(now));
  let totalMs = 0;
  for (const { span } of spans) {
    const overlap = Math.min(span.end, now) - Math.max(span.start, dayStart);
    if (overlap > 0) totalMs += overlap;
  }
  const naps = joinSleeps(spans).filter((j) => j.nap && Math.min(j.end, now) > Math.max(j.start, dayStart)).length;
  if (running) {
    const overlap = now - Math.max(running.startMs, dayStart);
    if (overlap > 0) totalMs += overlap;
  }
  const lastWake = spans.length ? Math.max(...spans.map((s) => s.span.end)) : null;
  const awakeMs = !running && lastWake !== null && lastWake <= now ? now - lastWake : null;
  // Too long to be one awake stretch: when the last logged sleep ended, so the cards can say so.
  const noSleepSinceMs = awakeMs !== null && awakeMs > APP_CONFIG.sleep.unloggedAfterHours * 60 * MINUTE ? lastWake : null;
  return { today: { totalMin: totalMs / MINUTE, naps }, awakeMs, noSleepSinceMs };
}
