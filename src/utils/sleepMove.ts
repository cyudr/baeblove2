/** Times picked by clock while a sleep runs: the start of the sleep, and when baby was moved. */

const MINUTE = 60_000;

/**
 * The latest moment at that clock time that is not in the future (a time later than now means
 * yesterday, for example a night sleep started before midnight).
 */
export function startFromClock(hhmm: string, nowMs: number): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const d = new Date(nowMs);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
  return d.getTime();
}

export type SleepMove =
  /** `minutes`: whole clock minutes in the first place, as saved in the record. 0 = only the place changes. */
  | { atMs: number; minutes: number; error?: undefined }
  | { error: string };

/** When baby was moved: `clock` is the picked HH:MM, or null for right now. */
export function resolveSleepMove(startMs: number, clock: string | null, nowMs: number): SleepMove {
  const atMs = clock === null ? nowMs : startFromClock(clock, nowMs);
  if (atMs === null) return { error: 'Pick the time baby was moved.' };
  const minutes = Math.floor(atMs / MINUTE) - Math.floor(startMs / MINUTE);
  if (minutes < 0) return { error: 'Pick a time between when baby fell asleep and now.' };
  return { atMs, minutes };
}
