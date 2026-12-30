import { APP_CONFIG } from '../appConfig';
import { groupContinuing, type SleepSpan } from './sleepSummary';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Something baby was awake for: a feed, diaper, latch, bath or activity. */
export interface AwakeEvent {
  /** "feed", "diaper", "latch", "bath" ... as it reads in "after the 20:10 feed". */
  what: string;
  start: number;
  end: number;
}

export interface QuietTime {
  start: number;
  end: number;
  /** What was logged last before it. */
  after: { what: string; at: number } | null;
}

export interface SleepGap {
  start: number;
  end: number;
  quiet: QuietTime[];
}

export type AnsweredTime = [startMs: number, endMs: number];

const overlap = (a: { start: number; end: number }, [start, end]: AnsweredTime) =>
  Math.min(a.end, end) - Math.max(a.start, start);

/**
 * Stretches of more than `unloggedAfterHours` between two logged sleeps, with the quiet times in
 * them: nothing logged for a while, so baby may have slept (owner, Dec 30 2026). Newest first.
 * Only offered, never saved without a tap. Quiet times already answered are left out.
 */
export function findSleepGaps(spans: SleepSpan[], events: AwakeEvent[], answered: AnsweredTime[], now: number): SleepGap[] {
  const { lookBackDays, minQuietMin, settleMin, awakeAroundSleepMin } = APP_CONFIG.sleep.gaps;
  const sleeps = groupContinuing(spans, (s) => s.span);
  const sorted = [...events].sort((a, b) => a.start - b.start);
  const gaps: SleepGap[] = [];
  for (let i = 1; i < sleeps.length; i += 1) {
    // Ends so far, not only the last one: a long sleep can cover the shorter ones after it.
    const start = Math.max(...sleeps.slice(Math.max(0, i - 5), i).map((s) => s.end));
    const end = sleeps[i].start;
    if (end > now || end < now - lookBackDays * DAY || end - start <= APP_CONFIG.sleep.unloggedAfterHours * 60 * MINUTE) continue;
    const quiet: QuietTime[] = [];
    // Baby is awake for a while after waking and before falling asleep.
    let from = start + awakeAroundSleepMin * MINUTE;
    let after: QuietTime['after'] = null;
    const close = (to: number) => {
      const q = { start: from, end: to, after };
      const isAnswered = answered.some((a) => overlap(q, a) > (to - from) / 2);
      if (to - from >= minQuietMin * MINUTE && !isAnswered) quiet.push(q);
    };
    for (const e of sorted) {
      if (e.end <= start || e.start >= end) continue;
      close(e.start);
      const settled = Math.max(e.end, e.start + settleMin * MINUTE);
      if (settled > from) {
        from = settled;
        after = { what: e.what, at: e.start };
      }
    }
    close(end - awakeAroundSleepMin * MINUTE);
    if (quiet.length > 0) gaps.push({ start, end, quiet });
  }
  return gaps.reverse();
}
