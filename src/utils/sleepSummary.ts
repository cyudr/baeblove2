import { careDayOf, careDayStartMs } from '../lib/dayTimes.ts';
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

/** Today's sleep (since the daily breakpoint, including a running timer) and how long the baby has been awake. */
export function summariseSleep(spans: SleepSpan[], running: RunningSleep | null, now: number) {
  const dayStart = careDayStartMs(careDayOf(now));
  let totalMs = 0;
  let naps = 0;
  for (const { record, span } of spans) {
    const overlap = Math.min(span.end, now) - Math.max(span.start, dayStart);
    if (overlap > 0) {
      totalMs += overlap;
      if (record.sleep_type === 'nap') naps += 1;
    }
  }
  if (running) {
    const overlap = now - Math.max(running.startMs, dayStart);
    if (overlap > 0) totalMs += overlap;
  }
  const lastWake = spans.length ? Math.max(...spans.map((s) => s.span.end)) : null;
  const awakeMs = !running && lastWake !== null && lastWake <= now ? now - lastWake : null;
  return { today: { totalMin: totalMs / MINUTE, naps }, awakeMs };
}
