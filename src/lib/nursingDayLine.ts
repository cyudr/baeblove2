import { intervalHoursAfter, type NightInterval } from '../utils/nursingInsights';

const HOUR = 3_600_000;

/**
 * Recommended pump times from the next one until `endMs`. The night gap follows a pump that starts
 * at night. After an overdue pump the gap runs from now, not from the time that was missed.
 */
export function plannedPumpTimes(
  next: Date | null,
  nowMs: number,
  endMs: number,
  intervalHours: number,
  night: NightInterval
): number[] {
  const out: number[] = [];
  if (!next) return out;
  for (let ms = next.getTime(); ms < endMs; ) {
    out.push(ms);
    const from = new Date(Math.max(ms, nowMs));
    const hhmm = `${String(from.getHours()).padStart(2, '0')}:${String(from.getMinutes()).padStart(2, '0')}`;
    ms = from.getTime() + Math.max(0.5, intervalHoursAfter(intervalHours, night, hhmm)) * HOUR;
  }
  return out;
}

/** Where a period sits on a line from `startMs` to `endMs`, in percent and cut at both ends. Null when outside it. */
export function linePart(fromMs: number, toMs: number, startMs: number, endMs: number): { left: number; width: number } | null {
  if (fromMs >= endMs || toMs < startMs) return null;
  const from = Math.max(fromMs, startMs);
  const pct = 100 / (endMs - startMs);
  return { left: (from - startMs) * pct, width: Math.max(0, Math.min(toMs, endMs) - from) * pct };
}
