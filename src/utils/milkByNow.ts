import { careDayStartMs, careToday } from '../lib/dayTimes';
import { roundMl } from './mlAmount';
import type { TimedAmount } from './movingTotal';

const DAYS = 7;
/** Fewer logged days than this say nothing about what is usual. */
const MIN_DAYS = 3;

/**
 * Milk usually logged by this time of day: the middle value of the last 7 days, each counted from
 * the start of its day up to the same time. Days with no milk logged at all are left out.
 */
export function usualMilkByNow(amounts: TimedAmount[], nowMs: number, today = careToday()): number | null {
  const elapsed = nowMs - careDayStartMs(today);
  const totals: number[] = [];
  for (let back = 1; back <= DAYS; back += 1) {
    const start = careDayStartMs(today, -back);
    const end = careDayStartMs(today, 1 - back);
    const day = amounts.filter((a) => a.ts >= start && a.ts < end);
    if (day.length === 0) continue;
    totals.push(
      day.filter((a) => a.ts <= start + elapsed).reduce((sum, a) => sum + a.parts.reduce((x, y) => x + y, 0), 0)
    );
  }
  if (totals.length < MIN_DAYS) return null;
  totals.sort((a, b) => a - b);
  const mid = Math.floor(totals.length / 2);
  return Math.round(totals.length % 2 ? totals[mid] : (totals[mid - 1] + totals[mid]) / 2);
}

/** "today is 119 mL less": how today compares, in words. */
export function comparedWithUsual(todayMl: number, usualMl: number): string {
  const diff = Math.round(roundMl(todayMl - usualMl));
  if (diff === 0) return 'the same as today';
  return `today is ${Math.abs(diff)} mL ${diff < 0 ? 'less' : 'more'}`;
}
