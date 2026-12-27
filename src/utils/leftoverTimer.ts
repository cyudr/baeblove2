import type { BreastfeedingSession } from '../types';
import { parseLocalDateTimeMs } from './stashFreshness';

/** A session of the same kind saved within half an hour of the timer's start: probably the same one. */
export function savedNear(
  sessions: BreastfeedingSession[],
  form: 'latch' | 'pump',
  startMs: number
): BreastfeedingSession | null {
  const type = form === 'latch' ? 'latch' : 'expression';
  return (
    sessions.find((s) => {
      const at = s.sessionType === type ? parseLocalDateTimeMs(s.date, s.time) : null;
      return at !== null && Math.abs(at - startMs) <= 30 * 60_000;
    }) ?? null
  );
}
