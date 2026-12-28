import React, { useMemo, useState } from 'react';
import { useRhythmDate, useRhythmZoom, zoomedInView } from '../../views/routine/RhythmViews';
import { stripDays, useLiveWidth, usePinchZoom, useTrendStrip } from '../../../hooks/useTrendStrip';
import { useHistoryNeed } from '../../../hooks/useHistoryNeed';
import { chartRangeStart } from '../../../lib/historyWindow';
import type { RoutineRecord } from '../../../types';
import { parseCalendarDateUTC } from '../../../utils/ageCalculator';
import { APP_CONFIG } from '../../../appConfig';
import { careToday, startOfWeek } from '../../../lib/dayTimes';
import {
  DEFAULT_MILK_FORMULA,
  getRoutineCareDay,
  isMilkTargetEligibleOnDate,
  type DailyRoutineBucket,
  type DailySpanOption,
  type MonthlySpanOption,
  type ResolvedDailyWeight,
  type RoutineChartGranularity,
  type WeeklySpanOption,
} from '../../../utils/careInterpreter';
import { type RhythmEditTarget } from '../RhythmEdit';
import { loggedByText } from '../../../utils/caregiver';
import { ageDaysOnDate, computeDailyMilkRange } from '../../../utils/milkTargets';

// Moved out of RoutineTrendCharts.tsx with the code unchanged.

export const DAILY_SPANS = APP_CONFIG.charts.routineSpans.daily;
export const WEEKLY_SPANS = APP_CONFIG.charts.routineSpans.weekly;
export const MONTHLY_SPANS = APP_CONFIG.charts.routineSpans.monthly;
export const GRANULARITY_OPTIONS = APP_CONFIG.charts.routineSpans.granularity;

export function computeNiceAxisMax(rawMax: number, minFloor: number): number {
  const safe = Math.max(minFloor, rawMax);
  if (safe <= 12) return Math.ceil(safe / 2) * 2;
  if (safe <= 30) return Math.ceil(safe / 5) * 5;
  if (safe <= 100) return Math.ceil(safe / 20) * 20;
  if (safe <= 500) return Math.ceil(safe / 100) * 100;
  if (safe <= 2000) return Math.ceil(safe / 200) * 200;
  return Math.ceil(safe / 500) * 500;
}

export function formatNum(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatHoursHm(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

export function computeLoggedFeedBoundariesMl(
  feedEntries: DailyRoutineBucket['feedEntries'] | undefined,
  totalMl: number
): number[] {
  if (!feedEntries || feedEntries.length < 2 || totalMl <= 0) return [];
  const boundaries: number[] = [];
  let cumulative = 0;
  for (let i = 0; i < feedEntries.length - 1; i++) {
    const vol = Math.max(0, feedEntries[i].totalMl);
    if (vol <= 0) continue;
    cumulative += vol;
    if (cumulative > 0 && cumulative < totalMl - 0.5) {
      boundaries.push(cumulative);
    }
  }
  return boundaries;
}

export function formatLocalHHMM(dateObj: Date): string {
  return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
}

export function formatLocalYMD(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftLocalYMD(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ymd;
  const shifted = new Date(y, m - 1, d + deltaDays, 12, 0, 0, 0);
  return formatLocalYMD(shifted);
}

export function formatMilkCardDateLabel(ymd: string, todayStr: string): string {
  if (ymd === todayStr) return 'Today';
  if (ymd === shiftLocalYMD(todayStr, 1)) return 'Tomorrow';
  if (ymd === shiftLocalYMD(todayStr, -1)) return 'Yesterday';
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ymd;
  const dateObj = new Date(y, m - 1, d, 12, 0, 0, 0);
  const currentYear = parseInt(todayStr.slice(0, 4), 10);
  return dateObj.toLocaleDateString('en-GB', {
    month: 'long',
    day: 'numeric',
    ...(y !== currentYear ? { year: 'numeric' } : {}),
  });
}

export function layoutRowLabelPositions(
  items: Array<{ id: string; anchorPct: number }>,
  minGapPct = 13
): Map<string, number> {
  const map = new Map<string, number>();
  if (items.length === 0) return map;

  const sorted = [...items].sort((a, b) => a.anchorPct - b.anchorPct);
  const lo = 5;
  const hi = 95;
  const gap = items.length > 1 ? Math.min(minGapPct, (hi - lo) / (items.length - 1)) : 0;
  // Labels too close together move apart both ways, so each stays as near its own slice as it can:
  // a run that touches is centred over its anchors.
  const runs: { sum: number; count: number }[] = [];
  sorted.forEach((it, i) => {
    runs.push({ sum: it.anchorPct - i * gap, count: 1 });
    while (runs.length > 1) {
      const last = runs[runs.length - 1];
      const prev = runs[runs.length - 2];
      if (prev.sum / prev.count <= last.sum / last.count) break;
      runs.pop();
      prev.sum += last.sum;
      prev.count += last.count;
    }
  });
  const maxStart = hi - (items.length - 1) * gap;
  const pos = runs
    .flatMap((run) => Array<number>(run.count).fill(Math.max(lo, Math.min(maxStart, run.sum / run.count))))
    .map((start, i) => start + i * gap);

  sorted.forEach((it, idx) => {
    map.set(it.id, pos[idx]);
  });
  return map;
}

export interface PeriodIndexBadge {
  short: string;
  full: string;
}

export function getIsoWeekNumber(dateStr: string): number {
  const utc = parseCalendarDateUTC(dateStr);
  if (utc === null) return 1;
  const d = new Date(utc);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

export function getDayIndexLabel(dateStr: string, birthDate?: string | null): PeriodIndexBadge | null {
  const dateUtc = parseCalendarDateUTC(dateStr);
  if (dateUtc === null) return null;

  const birthUtc = birthDate ? parseCalendarDateUTC(birthDate) : null;
  if (birthUtc !== null) {
    const rawDays = Math.round((dateUtc - birthUtc) / 86_400_000);
    if (rawDays < 0) return null;
    return { short: `D${rawDays}`, full: `Day ${rawDays}` };
  }

  const d = new Date(dateUtc);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((dateUtc - yearStart) / 86_400_000) + 1;
  return { short: `D${dayOfYear}`, full: `Day ${dayOfYear}` };
}

export function getWeekIndexLabel(weekStartStr: string, birthDate?: string | null): PeriodIndexBadge | null {
  const startUtc = parseCalendarDateUTC(weekStartStr);
  if (startUtc === null) return null;

  const birthUtc = birthDate ? parseCalendarDateUTC(birthDate) : null;
  if (birthUtc !== null) {
    const endUtc = startUtc + 6 * 86_400_000;
    if (endUtc < birthUtc) return null;
    const midUtc = startUtc + 3 * 86_400_000;
    const midDays = Math.round((midUtc - birthUtc) / 86_400_000);
    const weekNum = Math.floor(Math.max(0, midDays) / 7) + 1;
    return { short: `W${weekNum}`, full: `Week ${weekNum}` };
  }

  // Numbered by the middle of the week, so any week start gets the number most of its days have.
  const isoWeek = getIsoWeekNumber(shiftLocalYMD(weekStartStr, 3));
  return { short: `W${isoWeek}`, full: `Week ${isoWeek}` };
}

export function getMonthIndexLabel(ymKey: string, birthDate?: string | null): PeriodIndexBadge | null {
  const match = /^(\d{4})-(\d{2})/.exec(ymKey);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);

  if (birthDate) {
    const birthMatch = /^(\d{4})-(\d{2})/.exec(birthDate.trim());
    if (birthMatch) {
      const by = Number(birthMatch[1]);
      const bm = Number(birthMatch[2]);
      const diff = (y - by) * 12 + (m - bm);
      if (diff < 0) return null;
      const monthNum = diff + 1;
      return { short: `M${monthNum}`, full: `Month ${monthNum}` };
    }
  }

  return { short: `M${m}`, full: `Month ${m}` };
}

export function formatUtcDateYMD(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getPeriodEligibleMilkDates(
  granularity: 'weekly' | 'monthly',
  periodKey: string,
  focusDate?: string,
  birthDate?: string | null
): string[] {
  const allDates: string[] = [];
  if (granularity === 'weekly') {
    const startUtc = parseCalendarDateUTC(periodKey);
    if (startUtc === null) return [];
    for (let i = 0; i < 7; i++) {
      allDates.push(formatUtcDateYMD(startUtc + i * 86_400_000));
    }
  } else {
    const match = /^(\d{4})-(\d{2})/.exec(periodKey);
    if (!match) return [];
    const y = Number(match[1]);
    const m = Number(match[2]);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    for (let day = 1; day <= daysInMonth; day++) {
      allDates.push(`${match[1]}-${match[2]}-${String(day).padStart(2, '0')}`);
    }
  }

  const cappedDates = focusDate ? allDates.filter((d) => d <= focusDate) : allDates;
  const candidateDates = cappedDates.length > 0 ? cappedDates : allDates;
  return candidateDates.filter((d) => isMilkTargetEligibleOnDate(d, birthDate));
}

/** Where the target rate sits between the min and max rate, 0–100 (50 when unknown). */
export function milkTargetPct(
  minRate: number | null | undefined,
  maxRate: number | null | undefined,
  targetRate: number | null | undefined
): number {
  if (!minRate || !maxRate || !targetRate) return DEFAULT_MILK_FORMULA.targetRangePct;
  const lo = Math.min(minRate, maxRate);
  const hi = Math.max(minRate, maxRate);
  if (hi <= lo) return DEFAULT_MILK_FORMULA.targetRangePct;
  return Math.min(100, Math.max(0, ((targetRate - lo) / (hi - lo)) * 100));
}

/** What a day's milk target is worked out from; the props of the milk charts. */
export interface DailyMilkTargetInputs {
  birthDate?: string | null;
  resolveWeightForDate?: (dateStr: string) => ResolvedDailyWeight | null;
  effectiveTargetMlPerKg?: number | null;
  minRateMlPerKg?: number | null;
  maxRateMlPerKg?: number | null;
  estimatedTargetMl?: number | null;
  targetMinMl?: number | null;
  targetMaxMl?: number | null;
}

export interface DailyMilkTarget {
  targetMl: number;
  minMl: number | null;
  maxMl: number | null;
  weightKg: number | null;
  isExactWeight: boolean;
}

/** Recommended milk for one day, from that day's weight (else the current estimate). */
export function resolveDailyMilkTarget(
  date: string,
  {
    birthDate = null,
    resolveWeightForDate,
    effectiveTargetMlPerKg,
    minRateMlPerKg,
    maxRateMlPerKg,
    estimatedTargetMl,
    targetMinMl,
    targetMaxMl,
  }: DailyMilkTargetInputs
): DailyMilkTarget | null {
  if (!isMilkTargetEligibleOnDate(date, birthDate)) {
    return null;
  }
  if (resolveWeightForDate && effectiveTargetMlPerKg && effectiveTargetMlPerKg > 0) {
    const resolved = resolveWeightForDate(date);
    const range =
      resolved && resolved.weightKg > 0
        ? computeDailyMilkRange({
            weightKg: resolved.weightKg,
            ageDays: ageDaysOnDate(date, birthDate),
            minRateMlPerKg: minRateMlPerKg ?? effectiveTargetMlPerKg,
            maxRateMlPerKg: maxRateMlPerKg ?? effectiveTargetMlPerKg,
            targetPct: milkTargetPct(minRateMlPerKg, maxRateMlPerKg, effectiveTargetMlPerKg),
          })
        : null;
    if (resolved && range) {
      return {
        targetMl: range.targetMl,
        minMl: minRateMlPerKg && minRateMlPerKg > 0 ? range.minMl : null,
        maxMl: maxRateMlPerKg && maxRateMlPerKg > 0 ? range.maxMl : null,
        weightKg: resolved.weightKg,
        isExactWeight: resolved.isExact,
      };
    }
  }
  if (estimatedTargetMl && estimatedTargetMl > 0) {
    return {
      targetMl: estimatedTargetMl,
      minMl: targetMinMl && targetMinMl > 0 ? targetMinMl : null,
      maxMl: targetMaxMl && targetMaxMl > 0 ? targetMaxMl : null,
      weightKg: null,
      isExactWeight: false,
    };
  }
  return null;
}

export function computePeriodRecommendedMl(
  granularity: 'weekly' | 'monthly',
  periodKey: string,
  effectiveRateMlPerKg: number | null,
  resolveWeight: (dateStr: string) => ResolvedDailyWeight | null,
  focusDate?: string,
  birthDate?: string | null,
  minRateMlPerKg?: number | null,
  maxRateMlPerKg?: number | null
): { targetMl: number; minMl: number | null; maxMl: number | null; avgWeightKg: number } | null {
  if (!effectiveRateMlPerKg || effectiveRateMlPerKg <= 0) return null;

  const eligibleDates = getPeriodEligibleMilkDates(granularity, periodKey, focusDate, birthDate);
  if (eligibleDates.length === 0) return null;

  const weights: number[] = [];
  for (const dateStr of eligibleDates) {
    const resolved = resolveWeight(dateStr);
    if (resolved && resolved.weightKg > 0) {
      weights.push(resolved.weightKg);
    }
  }

  if (weights.length === 0) return null;
  const avgWeightKg =
    Math.round((weights.reduce((sum, w) => sum + w, 0) / weights.length) * 1000) / 1000;
  // Same rules as the daily target (cap, toddler range), at the age on the period's last day.
  const range = computeDailyMilkRange({
    weightKg: avgWeightKg,
    ageDays: ageDaysOnDate(eligibleDates[eligibleDates.length - 1], birthDate),
    minRateMlPerKg: minRateMlPerKg ?? effectiveRateMlPerKg,
    maxRateMlPerKg: maxRateMlPerKg ?? effectiveRateMlPerKg,
    targetPct: milkTargetPct(minRateMlPerKg, maxRateMlPerKg, effectiveRateMlPerKg),
  });
  if (!range) return null;
  return {
    targetMl: range.targetMl,
    minMl: minRateMlPerKg && minRateMlPerKg > 0 ? range.minMl : null,
    maxMl: maxRateMlPerKg && maxRateMlPerKg > 0 ? range.maxMl : null,
    avgWeightKg,
  };
}

export interface GranularityControlsProps {
  granularity: RoutineChartGranularity;
  onGranularityChange: (next: RoutineChartGranularity) => void;
  dailySpan: DailySpanOption;
  onDailySpanChange: (next: DailySpanOption) => void;
  weeklySpan: WeeklySpanOption;
  onWeeklySpanChange: (next: WeeklySpanOption) => void;
  monthlySpan: MonthlySpanOption;
  onMonthlySpanChange: (next: MonthlySpanOption) => void;
}

// "Logged by" line under a trend chart tip: who logged the records of that day, week or month.
export const isFeedRow = (r: RoutineRecord) => (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
export const isDiaperRow = (r: RoutineRecord) => Boolean(r.diaper || r.stool);
export const recordInPeriod = (date: string, granularity: RoutineChartGranularity, key: string): boolean => {
  if (granularity === 'daily') return date === key;
  if (granularity === 'monthly') return date.startsWith(key);
  return date >= key && date <= shiftYmdLocal(key, 6);
};
export const shiftYmdLocal = (ymd: string, days: number): string => {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Routine rows logged on a day that match, for the Edit button of a daily chart tip. */
export function dayRoutineTargets(records: RoutineRecord[], date: string, match: (r: RoutineRecord) => boolean): RhythmEditTarget[] {
  return records.filter((r) => getRoutineCareDay(r) === date && match(r)).map((record) => ({ kind: 'routine', record }));
}

export const LoggedByTipLine: React.FC<{
  records: RoutineRecord[];
  periodKey: string | null | undefined;
  granularity: RoutineChartGranularity;
  kind: 'feed' | 'diaper' | 'both';
}> = ({ records, periodKey, granularity, kind }) => {
  if (!periodKey) return null;
  const match = kind === 'feed' ? isFeedRow : kind === 'diaper' ? isDiaperRow : (r: RoutineRecord) => isFeedRow(r) || isDiaperRow(r);
  const text = loggedByText(
    records.filter((r) => match(r) && recordInPeriod(getRoutineCareDay(r), granularity, periodKey)).map((r) => r.name)
  );
  return text ? <span className="basis-full font-sans text-stone-600 dark:text-stone-300">{text}</span> : null;
};

export const ChartControls: React.FC<GranularityControlsProps> = ({
  granularity,
  onGranularityChange,
  dailySpan,
  onDailySpanChange,
  weeklySpan,
  onWeeklySpanChange,
  monthlySpan,
  onMonthlySpanChange,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Granularity segmented control */}
      <div
        role="group"
        aria-label="Chart granularity"
        className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70"
      >
        {GRANULARITY_OPTIONS.map((opt) => {
          const active = granularity === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onGranularityChange(opt.value)}
              className={`px-2 py-1 text-[0.625rem] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Span / expansion selector */}
      <div
        role="group"
        aria-label="Time window"
        className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70"
      >
        {granularity === 'daily' &&
          DAILY_SPANS.map((opt) => {
            const active = dailySpan === opt.value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => onDailySpanChange(opt.value)}
                className={`px-1.5 py-1 text-[0.625rem] font-mono font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-stone-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

        {granularity === 'weekly' &&
          WEEKLY_SPANS.map((opt) => {
            const active = weeklySpan === opt.value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => onWeeklySpanChange(opt.value)}
                className={`px-1.5 py-1 text-[0.625rem] font-mono font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-stone-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

        {granularity === 'monthly' &&
          MONTHLY_SPANS.map((opt) => {
            const active = monthlySpan === opt.value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => onMonthlySpanChange(opt.value)}
                className={`px-1.5 py-1 text-[0.625rem] font-mono font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-stone-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
      </div>
    </div>
  );
};

/** Shared Daily/Weekly/Monthly + span state so one control row can drive several charts. */
export type SharedChartControls = GranularityControlsProps;

export function useChartControlState(): SharedChartControls {
  const [granularity, setGranularity] = useState<RoutineChartGranularity>('daily');
  const [dailySpan, setDailySpan] = useState<DailySpanOption>(7);
  const [weeklySpan, setWeeklySpan] = useState<WeeklySpanOption>(4);
  const [monthlySpan, setMonthlySpan] = useState<MonthlySpanOption>(6);
  // A long range may reach before the recent history loaded at start: fetch the older rows.
  useHistoryNeed(chartRangeStart(granularity, dailySpan, weeklySpan, monthlySpan));
  return {
    granularity,
    onGranularityChange: setGranularity,
    dailySpan,
    onDailySpanChange: setDailySpan,
    weeklySpan,
    onWeeklySpanChange: setWeeklySpan,
    monthlySpan,
    onMonthlySpanChange: setMonthlySpan,
  };
}


/**
 * Rhythms card charts as one continuous strip (owner, Dec 18 2026): every day, week or month
 * from the birth date (or first log) to today sits side by side and scrolls sideways. The span
 * pill (7D / 14D / 30D, 4W / 8W / 12W, 3M / 6M / 12M, All) sets how many fit in one width, and
 * the period holding the card's chosen day sits at the right edge. Null outside the Rhythms card.
 */
export interface RoutineStripSpec {
  granularity: RoutineChartGranularity;
  /** Period keys, oldest first: YYYY-MM-DD (day, or a week's first day) or YYYY-MM (month). */
  keys: string[];
  /** How many periods fit in one width (whole, for the summaries) and exactly, after a pinch. */
  inView: number;
  inViewExact: number;
  /** Pinch by `factor` (above 1 = zoom in); undefined when the card offers no zoom. */
  onPinch?: (factor: number) => void;
  /** Key of the period at the right edge, and how scrolling sets it. */
  endKey: string;
  setEndKey: (key: string) => void;
  /** Index range [from, to] of the periods in one width, ending on the chosen one. */
  windowFrom: number;
  windowTo: number;
  today: string;
}

/** First day of the week holding `ymd` (the family's own week start). */
export const weekStartOf = (ymd: string) => formatLocalYMD(startOfWeek(new Date(`${ymd}T12:00`)));
/** True for the week (its first day, YYYY-MM-DD) or month (YYYY-MM) that holds today. */
export const isCurrentPeriodKey = (key: string) => {
  const today = careToday();
  return key.length === 7 ? key === today.slice(0, 7) : key === weekStartOf(today);
};
export const lastDayOfMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return formatLocalYMD(new Date(y, m, 0, 12));
};

export function useRoutineStripSpec(
  records: RoutineRecord[],
  birthDate: string | null | undefined,
  granularity: RoutineChartGranularity,
  span: number | 'all'
): RoutineStripSpec | null {
  const rhythm = useRhythmDate();
  const today = careToday();
  const cfg = APP_CONFIG.charts.trendStrip;
  const firstLogged = useMemo(() => {
    let first: string | null = null;
    for (const r of records) {
      const d = getRoutineCareDay(r);
      if (d && (!first || d < first)) first = d;
    }
    return first;
  }, [records]);
  const keys = useMemo(() => {
    const first = birthDate ?? firstLogged ?? today;
    const min = span === 'all' ? 1 : span;
    if (granularity === 'daily') {
      const atLeast = shiftLocalYMD(today, -(Math.max(cfg.minDays, min) - 1));
      return stripDays(first < atLeast ? first : atLeast, today, cfg.maxDays);
    }
    const out: string[] = [];
    if (granularity === 'weekly') {
      const d = new Date(`${weekStartOf(today)}T12:00`);
      const stop = weekStartOf(first);
      while (out.length < cfg.maxWeeks && (out.length < min || formatLocalYMD(d) >= stop)) {
        out.push(formatLocalYMD(d));
        d.setDate(d.getDate() - 7);
      }
    } else {
      const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 1, 12);
      const stop = first.slice(0, 7);
      while (out.length < cfg.maxMonths) {
        const key = formatLocalYMD(d).slice(0, 7);
        if (out.length >= min && key < stop) break;
        out.push(key);
        d.setMonth(d.getMonth() - 1);
      }
    }
    return out.reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [birthDate, firstLogged, today, span, granularity, weekStartOf(today), cfg.minDays, cfg.maxDays, cfg.maxWeeks, cfg.maxMonths]);
  const zoom = useRhythmZoom();
  if (!rhythm) return null;
  const [date, setDate] = rhythm;
  const endKey = granularity === 'daily' ? date : granularity === 'weekly' ? weekStartOf(date) : date.slice(0, 7);
  const setEndKey = (key: string) => {
    const d = granularity === 'daily' ? key : granularity === 'weekly' ? shiftLocalYMD(key, 6) : lastDayOfMonth(key);
    setDate(d > today ? today : d);
  };
  // Pinch zoom (owner, Dec 18 2026) from what the span pill sets: at least 3 days or 2 weeks or
  // months in one width, at most everything.
  const zoomed = zoomedInView(
    span === 'all' ? keys.length : Math.max(1, span),
    zoom?.[0] ?? 1,
    granularity === 'daily' ? 3 : 2,
    keys.length
  );
  const inView = Math.max(1, Math.round(zoomed.exact));
  const found = keys.indexOf(endKey);
  const endIdx = found >= 0 ? found : endKey > keys[keys.length - 1] ? keys.length - 1 : 0;
  return {
    granularity,
    keys,
    inView,
    inViewExact: zoomed.exact,
    onPinch: zoom ? (f: number) => zoom[1](zoomed.zoomFor(f)) : undefined,
    endKey,
    setEndKey,
    windowFrom: Math.max(0, endIdx - inView + 1),
    windowTo: endIdx,
    today,
  };
}

/**
 * Scrolling for a strip spec, on the scroller `scrollRef`; `padX` is the plot's own side padding
 * inside it. Null when there is no spec.
 */
export function useStripScroll(
  spec: RoutineStripSpec | null,
  padX: number,
  scrollRef: React.MutableRefObject<HTMLDivElement | null>
) {
  // Measured here, not by the chart: the scroller is a new element after Daily / Weekly switches.
  const containerW = Math.max(0, useLiveWidth(scrollRef) - padX);
  const colW = spec ? Math.max(1, containerW) / spec.inViewExact : 1;
  const cfg = APP_CONFIG.charts.trendStrip;
  const scroll = useTrendStrip({
    keys: spec?.keys ?? [],
    colW,
    end: spec?.endKey ?? '',
    setEnd: spec?.setEndKey ?? (() => {}),
    smoothJumpMax: spec?.granularity === 'daily' ? cfg.smoothJumpMaxDays : cfg.smoothJumpMaxPeriods,
    enabled: Boolean(spec) && containerW > 0,
    ref: scrollRef,
  });
  usePinchZoom(scrollRef, (f) => spec?.onPinch?.(f), Boolean(spec?.onPinch));
  if (!spec) return null;
  return { ...spec, colW, handlers: scroll.handlers, dragged: scroll.dragged };
}
