import { APP_CONFIG } from '../appConfig';
import { formatRecentDate } from './formatDate';

/**
 * True when an estimated "next feed" or "next pump" time is so far in the past that it no
 * longer means anything (logging stopped for a while). The cards then show the last logged
 * one instead of an old time marked "due now".
 */
export function isNextDueStale(dueMs: number | null | undefined, nowMs: number = Date.now()): boolean {
  if (dueMs === null || dueMs === undefined || !Number.isFinite(dueMs)) return false;
  return nowMs - dueMs > APP_CONFIG.feeding.nextDueStaleHours * 3_600_000;
}

/** "No feed logged since yesterday, 10:15" / "No pump logged since 13 December, 05:30". */
export function nothingSinceLabel(what: string, lastDate: string | null | undefined, lastTime: string | null | undefined): string {
  const day = formatRecentDate(lastDate);
  const dayWords = day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day;
  const when = [dayWords, (lastTime ?? '').slice(0, 5)].filter(Boolean).join(', ');
  return when ? `No ${what} logged since ${when}` : `No ${what} logged recently`;
}
