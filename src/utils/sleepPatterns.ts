import { APP_CONFIG } from '../appConfig';
import { isNightAt } from '../lib/dayTimes';
import { groupContinuing, type SleepSpan } from './sleepSummary';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const quantile = (sorted: number[], q: number) => {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
};

/**
 * The usual daytime awake stretch: the middle half of the last days' gaps between sleeps that
 * started and ended in the daytime. Short stirs and gaps long enough to be an unlogged sleep are left out. Null until there
 * are enough of them. Only says what was logged; it does not predict the next nap.
 */
export function usualAwakeRange(spans: SleepSpan[], now: number): { fromMin: number; toMin: number; count: number } | null {
  const { lookBackDays, minStretchMin, minCount, roundMin } = APP_CONFIG.sleep.usualAwake;
  const joined = groupContinuing(spans, (s) => s.span, minStretchMin);
  const gaps: number[] = [];
  for (let i = 1; i < joined.length; i += 1) {
    const woke = joined[i - 1].end;
    const slept = joined[i].start;
    const min = (slept - woke) / MINUTE;
    if (slept > now || now - woke > lookBackDays * DAY || min > APP_CONFIG.sleep.unloggedAfterHours * 60) continue;
    if (isNightAt(new Date(woke)) || isNightAt(new Date(slept))) continue;
    gaps.push(min);
  }
  if (gaps.length < minCount) return null;
  gaps.sort((a, b) => a - b);
  const round = (m: number) => Math.round(m / roundMin) * roundMin;
  return { fromMin: round(quantile(gaps, 0.25)), toMin: round(quantile(gaps, 0.75)), count: gaps.length };
}

export interface NightStretch {
  /** Morning the night ended on (YYYY-MM-DD). */
  date: string;
  minutes: number;
  startMs: number;
  endMs: number;
}

/**
 * Longest sleep of each of the last nights, oldest first. A sleep belongs to the night when its
 * middle is in the night; its full length counts. Nights with no sleep logged are left out.
 */
export function longestNightStretches(spans: SleepSpan[], now: number): NightStretch[] {
  const byNight = new Map<string, NightStretch>();
  const since = now - APP_CONFIG.sleep.nightTrendDays * DAY;
  for (const { start, end } of groupContinuing(spans, (s) => s.span)) {
    if (end < since || end > now) continue;
    const middle = new Date((start + end) / 2);
    if (!isNightAt(middle)) continue;
    // Before midnight belongs to the next morning.
    const morning = middle.getHours() >= 12 ? new Date(middle.getFullYear(), middle.getMonth(), middle.getDate() + 1, 12) : middle;
    const date = ymd(morning);
    const minutes = Math.round((end - start) / MINUTE);
    const best = byNight.get(date);
    if (!best || minutes > best.minutes) byNight.set(date, { date, minutes, startMs: start, endMs: end });
  }
  return [...byNight.values()].sort((a, b) => a.date.localeCompare(b.date));
}
