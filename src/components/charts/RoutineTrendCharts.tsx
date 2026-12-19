import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FeedPartSwitch } from '../common/FeedPartSwitch';
import { RangeToggle, RhythmDatePicker, editAction, RhythmRangeContext, useRhythmDate, useRhythmZoom, zoomedInView } from '../views/routine/RhythmViews';
import { stripDays, useLiveWidth, usePinchZoom, useTrendStrip } from '../../hooks/useTrendStrip';
import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { chartRangeStart } from '../../lib/historyWindow';
import type { FeedPart } from '../../lib/feedingStage';
import { Calendar, Droplets } from 'lucide-react';
import type { BabyMeasurement, ChildProfile, GrowthRecord, RoutineRecord } from '../../types';
import { UnitConverter } from '../../data/growthStandards';
import { parseCalendarDateUTC } from '../../utils/ageCalculator';
import { computeNiceAxisScale, formatCompactNumber } from '../../utils/chartZoom';
import { useApp } from '../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../hooks/useChartContainerWidth';
import { APP_CONFIG } from '../../appConfig';
import {
  buildDailyRoutineBucketMap,
  buildDailyRoutineIntervalSeries,
  buildDailyRoutineSeries,
  buildDailyWeightResolver,
  buildMonthlyRoutineBoxPlots,
  buildMonthlyRoutineIntervalBoxPlots,
  buildWeeklyRoutineBoxPlots,
  buildWeeklyRoutineIntervalBoxPlots,
  computeNextFeedRecommendation,
  DEFAULT_MILK_FORMULA,
  FEED_SESSION_MERGE_GAP_MIN,
  getRoutineRecordDate,
  isMilkTargetEligibleOnDate,
  isStoolWarning,
  type BoxPlotStats,
  type DailyFeedEntry,
  type DailyRoutineBucket,
  type DailyRoutineIntervalBucket,
  type DailySpanOption,
  type MonthlySpanOption,
  type NextFeedRecommendation,
  type PeriodRoutineIntervalBucket,
  type ResolvedDailyWeight,
  type RoutineChartGranularity,
  type RoutineInterpretation,
  type RoutinePeriodBoxPlotBucket,
  type WeeklySpanOption,
} from '../../utils/careInterpreter';
import { formatChartDay, formatDateWords } from '../../utils/formatDate';
import { computeMilkForecast, planForecastFeeds } from '../../utils/milkForecast';
import { MilkForecastPanel } from './MilkForecastPanel';
import { useMilkPlanEdits } from '../../lib/milkPlanEdits';
import { LoggedFeedPicker, PlannedFeedModal } from './MilkBarEditModals';
import { applyMilkPlanEdits, planTimeMs, type MilkPlanEdit } from '../../utils/milkPlan';
import { ChartTipFrame } from './ChartTip';
import { useRhythmEdit, type RhythmEditTarget } from './RhythmEdit';
import { DATA_KINDS } from '../../lib/dataKinds';
import { loggedByText } from '../../utils/caregiver';
import { ageDaysOnDate, computeDailyMilkRange } from '../../utils/milkTargets';

const DAILY_SPANS = APP_CONFIG.charts.routineSpans.daily;
const WEEKLY_SPANS = APP_CONFIG.charts.routineSpans.weekly;
const MONTHLY_SPANS = APP_CONFIG.charts.routineSpans.monthly;
const GRANULARITY_OPTIONS = APP_CONFIG.charts.routineSpans.granularity;

function computeNiceAxisMax(rawMax: number, minFloor: number): number {
  const safe = Math.max(minFloor, rawMax);
  if (safe <= 12) return Math.ceil(safe / 2) * 2;
  if (safe <= 30) return Math.ceil(safe / 5) * 5;
  if (safe <= 100) return Math.ceil(safe / 20) * 20;
  if (safe <= 500) return Math.ceil(safe / 100) * 100;
  if (safe <= 2000) return Math.ceil(safe / 200) * 200;
  return Math.ceil(safe / 500) * 500;
}

function formatNum(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatHoursHm(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

function computeLoggedFeedBoundariesMl(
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

interface ProjectedFeedSegment {
  startMl: number;
  endMl: number;
  volumeMl: number;
}

function computeProjectedFeedPlan(
  currentTotalMl: number,
  targetMl: number | null,
  recommendedFeedMl: number | null,
  /** Most feeds that still fit in the day (null: no limit). */
  maxFeeds: number | null = null,
  /** Largest sensible single feed (mL); a slice never goes above it. */
  maxPerFeedMl: number | null = null
): {
  projectedEndMl: number;
  boundariesMl: number[];
  projectedFeedCount: number;
  segments: ProjectedFeedSegment[];
} {
  if (
    targetMl === null ||
    !Number.isFinite(targetMl) ||
    targetMl <= currentTotalMl + 1 ||
    recommendedFeedMl === null ||
    !Number.isFinite(recommendedFeedMl) ||
    recommendedFeedMl <= 0
  ) {
    return { projectedEndMl: currentTotalMl, boundariesMl: [], projectedFeedCount: 0, segments: [] };
  }

  const step = Math.max(10, recommendedFeedMl);
  const { maxProjectedSlices, projectedRemainderAbsorbRatio } = APP_CONFIG.feeding.nextFeedPrediction;
  const startTotal = Math.max(0, currentTotalMl);
  const remainingMl = targetMl - startTotal;
  // Feeds needed at the suggested amount (a small last remainder is folded into the last feed),
  // limited to the feeds that still fit in the day. Every projected feed gets an equal share,
  // but never more than one large feed: then the day is projected to end below target.
  let count = Math.max(1, Math.ceil(remainingMl / step - (projectedRemainderAbsorbRatio - 1)));
  count = Math.min(count, maxProjectedSlices);
  if (maxFeeds !== null) count = Math.min(count, Math.max(0, Math.floor(maxFeeds)));
  if (count <= 0) {
    return { projectedEndMl: currentTotalMl, boundariesMl: [], projectedFeedCount: 0, segments: [] };
  }
  let perFeed = remainingMl / count;
  if (maxPerFeedMl !== null && maxPerFeedMl > 0) perFeed = Math.min(perFeed, maxPerFeedMl);
  const boundariesMl: number[] = [];
  const segments: ProjectedFeedSegment[] = [];
  let cursor = startTotal;
  for (let i = 0; i < count; i++) {
    const startMl = cursor;
    cursor += perFeed;
    if (i < count - 1) boundariesMl.push(cursor);
    segments.push({ startMl, endMl: cursor, volumeMl: Math.round(perFeed) });
  }

  return { projectedEndMl: cursor, boundariesMl, projectedFeedCount: count, segments };
}

function formatLocalHHMM(dateObj: Date): string {
  return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
}

function formatLocalYMD(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftLocalYMD(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ymd;
  const shifted = new Date(y, m - 1, d + deltaDays, 12, 0, 0, 0);
  return formatLocalYMD(shifted);
}

function formatMilkCardDateLabel(ymd: string, todayStr: string): string {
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

function layoutRowLabelPositions(
  items: Array<{ id: string; anchorPct: number }>,
  minGapPct = 13
): Map<string, number> {
  const map = new Map<string, number>();
  if (items.length === 0) return map;

  const sorted = [...items].sort((a, b) => a.anchorPct - b.anchorPct);
  const pos = sorted.map((it) => Math.max(5, Math.min(95, it.anchorPct)));

  for (let i = 1; i < pos.length; i++) {
    if (pos[i] - pos[i - 1] < minGapPct) {
      pos[i] = pos[i - 1] + minGapPct;
    }
  }

  const overflow = pos[pos.length - 1] - 95;
  if (overflow > 0) {
    for (let i = 0; i < pos.length; i++) {
      pos[i] = Math.max(4, pos[i] - overflow);
    }
    for (let i = pos.length - 2; i >= 0; i--) {
      if (pos[i + 1] - pos[i] < minGapPct) {
        pos[i] = Math.max(4, pos[i + 1] - minGapPct);
      }
    }
  }

  sorted.forEach((it, idx) => {
    map.set(it.id, pos[idx]);
  });
  return map;
}

interface PeriodIndexBadge {
  short: string;
  full: string;
}

function getIsoWeekNumber(dateStr: string): number {
  const utc = parseCalendarDateUTC(dateStr);
  if (utc === null) return 1;
  const d = new Date(utc);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

function getDayIndexLabel(dateStr: string, birthDate?: string | null): PeriodIndexBadge | null {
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

function getWeekIndexLabel(mondayStr: string, birthDate?: string | null): PeriodIndexBadge | null {
  const startUtc = parseCalendarDateUTC(mondayStr);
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

  const isoWeek = getIsoWeekNumber(mondayStr);
  return { short: `W${isoWeek}`, full: `Week ${isoWeek}` };
}

function getMonthIndexLabel(ymKey: string, birthDate?: string | null): PeriodIndexBadge | null {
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

function formatUtcDateYMD(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPeriodEligibleMilkDates(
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
function milkTargetPct(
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

function computePeriodRecommendedMl(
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

interface GranularityControlsProps {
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
const isFeedRow = (r: RoutineRecord) => (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
const isDiaperRow = (r: RoutineRecord) => Boolean(r.diaper || r.stool);
const recordInPeriod = (date: string, granularity: RoutineChartGranularity, key: string): boolean => {
  if (granularity === 'daily') return date === key;
  if (granularity === 'monthly') return date.startsWith(key);
  return date >= key && date <= shiftYmdLocal(key, 6);
};
const shiftYmdLocal = (ymd: string, days: number): string => {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Routine rows logged on a day that match, for the Edit button of a daily chart tip. */
function dayRoutineTargets(records: RoutineRecord[], date: string, match: (r: RoutineRecord) => boolean): RhythmEditTarget[] {
  return records.filter((r) => getRoutineRecordDate(r) === date && match(r)).map((record) => ({ kind: 'routine', record }));
}

const LoggedByTipLine: React.FC<{
  records: RoutineRecord[];
  periodKey: string | null | undefined;
  granularity: RoutineChartGranularity;
  kind: 'feed' | 'diaper' | 'both';
}> = ({ records, periodKey, granularity, kind }) => {
  if (!periodKey) return null;
  const match = kind === 'feed' ? isFeedRow : kind === 'diaper' ? isDiaperRow : (r: RoutineRecord) => isFeedRow(r) || isDiaperRow(r);
  const text = loggedByText(
    records.filter((r) => match(r) && recordInPeriod(getRoutineRecordDate(r), granularity, periodKey)).map((r) => r.name)
  );
  return text ? <span className="basis-full font-sans text-stone-600 dark:text-stone-300">{text}</span> : null;
};

const ChartControls: React.FC<GranularityControlsProps> = ({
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

export { ChartControls };

interface SvgBoxPlotProps {
  periods: RoutinePeriodBoxPlotBucket[];
  getStats: (period: RoutinePeriodBoxPlotBucket) => BoxPlotStats | null;
  getSubLabel?: (period: RoutinePeriodBoxPlotBucket) => string | null;
  axisMax: number;
  unitLabel: string;
  accent: 'emerald' | 'sky';
  referenceLine?: { value: number; label: string; color?: 'emerald' | 'pink' } | null;
  referencePoints?: (number | null)[];
  minReferencePoints?: (number | null)[];
  maxReferencePoints?: (number | null)[];
  minReferenceLine?: number | null;
  maxReferenceLine?: number | null;
  activeKey: string | null;
  onHoverKey: (key: string | null) => void;
  onSelectKey: (key: string) => void;
  /** Rhythms card: every week or month in one sideways strip, the span setting how many fit in view. */
  strip?: RoutineStripSpec | null;
}

const SvgBoxPlot: React.FC<SvgBoxPlotProps> = ({
  periods,
  getStats,
  getSubLabel,
  axisMax,
  unitLabel,
  accent,
  referenceLine,
  referencePoints,
  minReferencePoints,
  maxReferencePoints,
  minReferenceLine,
  maxReferenceLine,
  activeKey,
  onHoverKey,
  onSelectKey,
  strip: stripSpec = null,
}) => {
  const routineChartCfg = APP_CONFIG.charts.responsive.routine;
  const { displayZoom } = useApp();
  const figureScale = getFigureZoomScale(displayZoom);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measuredWidth = useChartContainerWidth(containerRef, routineChartCfg.fallbackWidthPx);

  const svgHeight = Math.round(routineChartCfg.boxPlotBaseHeightPx * figureScale);
  const padTop = 14;
  const padBottom = 36;
  const yAxisWidth = 38;
  const padLeft = 6;
  const padRight = 10;
  const plotHeight = svgHeight - padTop - padBottom;

  const strip = useStripScroll(stripSpec, padLeft + padRight, containerRef);
  const minSvgWidth = strip
    ? padLeft + padRight + periods.length * strip.colW
    : Math.max(
        routineChartCfg.minBoxPlotWidthPx,
        measuredWidth,
        padLeft + padRight + periods.length * routineChartCfg.boxPlotMinColPx
      );
  const plotWidth = Math.max(strip ? 1 : 120, minSvgWidth - padLeft - padRight);
  const colStep = strip ? strip.colW : periods.length > 0 ? plotWidth / periods.length : plotWidth;
  const boxWidth = Math.max(strip ? 3 : 10, Math.min(26, colStep * 0.46));
  const labelStride = Math.max(1, Math.ceil(routineChartCfg.boxPlotMinLabelPx / Math.max(1, colStep)));

  useEffect(() => {
    const el = containerRef.current;
    if (el && !strip) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [periods.length, minSvgWidth]);

  const yOf = (val: number) => {
    const clamped = Math.max(0, Math.min(axisMax, val));
    return padTop + plotHeight - (clamped / axisMax) * plotHeight;
  };

  const ticks = [0, Math.round(axisMax / 3), Math.round((axisMax * 2) / 3), axisMax];

  const boxFillClass =
    accent === 'emerald'
      ? 'fill-emerald-500/20 dark:fill-emerald-400/20'
      : 'fill-sky-500/20 dark:fill-sky-400/20';
  const strokeClass =
    accent === 'emerald'
      ? 'stroke-emerald-600 dark:stroke-emerald-400'
      : 'stroke-sky-600 dark:stroke-sky-400';
  const medianStrokeClass =
    accent === 'emerald'
      ? 'stroke-emerald-800 dark:stroke-emerald-200'
      : 'stroke-sky-800 dark:stroke-sky-200';
  const hoverFillClass =
    accent === 'emerald'
      ? 'fill-emerald-500/8 dark:fill-emerald-400/10'
      : 'fill-sky-500/8 dark:fill-sky-400/10';
  const subLabelFillClass =
    accent === 'emerald'
      ? 'fill-emerald-700/80 dark:fill-emerald-400/80'
      : 'fill-sky-700/80 dark:fill-sky-400/80';

  const buildRefSeries = (points?: (number | null)[]) => {
    if (!points || points.length === 0) return { coords: [] as { idx: number; cx: number; y: number; value: number }[], pathD: '' };
    const coords: { idx: number; cx: number; y: number; value: number }[] = [];
    for (let i = 0; i < periods.length; i++) {
      const val = points[i];
      if (val !== null && val !== undefined && val > 0) {
        coords.push({
          idx: i,
          cx: padLeft + i * colStep + colStep / 2,
          y: yOf(val),
          value: val,
        });
      }
    }
    if (coords.length === 0) return { coords, pathD: '' };
    if (coords.length === 1) {
      const p = coords[0];
      const half = Math.max(12, colStep * 0.36);
      return {
        coords,
        pathD: `M ${(p.cx - half).toFixed(1)} ${p.y.toFixed(1)} L ${(p.cx + half).toFixed(1)} ${p.y.toFixed(1)}`,
      };
    }
    return {
      coords,
      pathD: coords
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.cx.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' '),
    };
  };

  const { coords: referenceCoords, pathD: referencePathD } = useMemo(
    () => buildRefSeries(referencePoints),
    [referencePoints, periods.length, colStep, axisMax, plotHeight]
  );

  const { coords: minRefCoords, pathD: minRefPathD } = useMemo(
    () => buildRefSeries(minReferencePoints),
    [minReferencePoints, periods.length, colStep, axisMax, plotHeight]
  );

  const { coords: maxRefCoords, pathD: maxRefPathD } = useMemo(
    () => buildRefSeries(maxReferencePoints),
    [maxReferencePoints, periods.length, colStep, axisMax, plotHeight]
  );

  return (
    <div className="w-full flex items-start">
      {/* Pinned Y-axis */}
      <svg
        width={yAxisWidth}
        height={svgHeight}
        viewBox={`0 0 ${yAxisWidth} ${svgHeight}`}
        className="shrink-0 block select-none"
        aria-hidden="true"
      >
        <line
          x1={yAxisWidth - 0.5}
          x2={yAxisWidth - 0.5}
          y1={padTop}
          y2={padTop + plotHeight}
          className="stroke-stone-200 dark:stroke-stone-800"
          strokeWidth={1}
        />
        {ticks.map((tick) => {
          const y = yOf(tick);
          return (
            <g key={`yaxis-${tick}`}>
              <line
                x1={yAxisWidth - 4}
                x2={yAxisWidth}
                y1={y}
                y2={y}
                className="stroke-stone-300 dark:stroke-stone-700"
                strokeWidth={1}
              />
              <text
                x={yAxisWidth - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-stone-400 dark:fill-stone-500 text-[0.5625rem] font-mono tabular-nums"
              >
                {tick}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Horizontally scrollable plot area */}
      <div
        ref={containerRef}
        {...(strip?.handlers ?? {})}
        className={`flex-1 min-w-0 overflow-x-auto pb-1 ${strip ? 'overscroll-x-contain scrollbar-none select-none' : ''}`}
      >
        <svg
          width={minSvgWidth}
          height={svgHeight}
          viewBox={`0 0 ${minSvgWidth} ${svgHeight}`}
          className="block select-none"
          role="img"
          aria-label={`Box plot chart in ${unitLabel}`}
        >
          {/* Horizontal gridlines aligned with pinned Y-axis */}
          {ticks.map((tick) => {
            const y = yOf(tick);
            return (
              <line
                key={tick}
                x1={0}
                x2={minSvgWidth - padRight}
                y1={y}
                y2={y}
                className="stroke-stone-200/80 dark:stroke-stone-800"
                strokeWidth={1}
              />
            );
          })}

        {/* Optional constant min/max pink dotted benchmark lines */}
        {!minRefPathD &&
          minReferenceLine &&
          minReferenceLine > 0 &&
          minReferenceLine <= axisMax && (
            <line
              x1={padLeft}
              x2={minSvgWidth - padRight}
              y1={yOf(minReferenceLine)}
              y2={yOf(minReferenceLine)}
              className="stroke-pink-500/75 dark:stroke-pink-400/75"
              strokeWidth={0.9}
              strokeDasharray="1.5 3"
              strokeLinecap="round"
            />
          )}
        {!maxRefPathD &&
          maxReferenceLine &&
          maxReferenceLine > 0 &&
          maxReferenceLine <= axisMax && (
            <line
              x1={padLeft}
              x2={minSvgWidth - padRight}
              y1={yOf(maxReferenceLine)}
              y2={yOf(maxReferenceLine)}
              className="stroke-pink-500/75 dark:stroke-pink-400/75"
              strokeWidth={0.9}
              strokeDasharray="1.5 3"
              strokeLinecap="round"
            />
          )}

        {/* Optional constant benchmark/target dashed line */}
        {!referencePathD &&
          referenceLine &&
          referenceLine.value > 0 &&
          referenceLine.value <= axisMax && (
            <g>
              <line
                x1={padLeft}
                x2={minSvgWidth - padRight}
                y1={yOf(referenceLine.value)}
                y2={yOf(referenceLine.value)}
                className={
                  referenceLine.color === 'pink'
                    ? 'stroke-pink-500/80 dark:stroke-pink-400/80'
                    : 'stroke-emerald-500/70 dark:stroke-emerald-400/60'
                }
                strokeWidth={1.35}
                strokeDasharray="4 3"
              />
            </g>
          )}

        {/* Box plots per period */}
        {periods.map((period, idx) => {
          const cx = padLeft + idx * colStep + colStep / 2;
          const stats = getStats(period);
          const isHovered = activeKey === period.key;
          // This week or month is marked like today (owner, Dec 18 2026).
          const isCurrent = isCurrentPeriodKey(period.key);

          return (
            <g
              key={period.key}
              data-tip-key={period.key}
              className="cursor-pointer"
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') onHoverKey(period.key);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') onHoverKey(null);
              }}
              onClick={() => {
                if (strip?.dragged.current) return;
                onSelectKey(period.key);
              }}
            >
              {/* Hover column backdrop */}
              <rect
                x={padLeft + idx * colStep + 2}
                y={padTop - 4}
                width={Math.max(0, colStep - 4)}
                height={plotHeight + 8}
                rx={6}
                className={isHovered ? hoverFillClass : isCurrent ? 'fill-emerald-500/10 dark:fill-emerald-400/12' : 'fill-transparent'}
              />

              {stats ? (
                <>
                  {/* Vertical whisker min -> max */}
                  <line
                    x1={cx}
                    x2={cx}
                    y1={yOf(stats.max)}
                    y2={yOf(stats.min)}
                    className={strokeClass}
                    strokeWidth={1.5}
                  />
                  {/* Upper whisker cap */}
                  <line
                    x1={cx - boxWidth * 0.34}
                    x2={cx + boxWidth * 0.34}
                    y1={yOf(stats.max)}
                    y2={yOf(stats.max)}
                    className={strokeClass}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                  />
                  {/* Lower whisker cap */}
                  <line
                    x1={cx - boxWidth * 0.34}
                    x2={cx + boxWidth * 0.34}
                    y1={yOf(stats.min)}
                    y2={yOf(stats.min)}
                    className={strokeClass}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                  />

                  {/* IQR Box (Q1 to Q3) */}
                  {(() => {
                    const yQ3 = yOf(stats.q3);
                    const yQ1 = yOf(stats.q1);
                    const rawH = Math.abs(yQ1 - yQ3);
                    const boxH = Math.max(4, rawH);
                    const boxY = rawH < 4 ? yOf(stats.median) - boxH / 2 : yQ3;
                    return (
                      <rect
                        x={cx - boxWidth / 2}
                        y={boxY}
                        width={boxWidth}
                        height={boxH}
                        rx={3.5}
                        className={`${boxFillClass} ${strokeClass}`}
                        strokeWidth={1.5}
                      />
                    );
                  })()}

                  {/* Median line */}
                  <line
                    x1={cx - boxWidth / 2}
                    x2={cx + boxWidth / 2}
                    y1={yOf(stats.median)}
                    y2={yOf(stats.median)}
                    className={medianStrokeClass}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />

                  {/* Mean marker */}
                  <circle
                    cx={cx}
                    cy={yOf(stats.mean)}
                    r={2.8}
                    className={`fill-white dark:fill-stone-900 ${medianStrokeClass}`}
                    strokeWidth={1.5}
                  />
                </>
              ) : (
                <line
                  x1={cx - 5}
                  x2={cx + 5}
                  y1={yOf(0) - 2}
                  y2={yOf(0) - 2}
                  className="stroke-stone-300 dark:stroke-stone-700"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              )}

              {/* X-axis period date label + week/month number below */}
              {((periods.length - 1 - idx) % labelStride === 0 || isHovered || isCurrent) && (
                <>
                  <text
                    x={cx}
                    y={svgHeight - 19}
                    textAnchor="middle"
                    className={`text-[0.5625rem] font-mono ${
                      isHovered
                        ? 'fill-stone-900 dark:fill-white font-bold'
                        : isCurrent
                          ? 'fill-emerald-700 dark:fill-emerald-400 font-bold'
                          : 'fill-stone-400 dark:fill-stone-500'
                    }`}
                  >
                    {period.label}
                  </text>
                  {getSubLabel?.(period) && (
                    <text
                      x={cx}
                      y={svgHeight - 7}
                      textAnchor="middle"
                      className={`text-[0.5312rem] font-mono font-semibold ${
                        isHovered ? 'fill-stone-800 dark:fill-stone-100' : subLabelFillClass
                      }`}
                    >
                      {getSubLabel(period)}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}

        {/* Dynamic pink dotted min & max recommended lines across periods */}
        {(minRefPathD || maxRefPathD) && (
          <g className="pointer-events-none">
            {minRefPathD && (
              <path
                d={minRefPathD}
                fill="none"
                className="stroke-pink-500/80 dark:stroke-pink-400/80"
                strokeWidth={0.95}
                strokeDasharray="1.5 3"
                strokeLinecap="round"
              />
            )}
            {maxRefPathD && (
              <path
                d={maxRefPathD}
                fill="none"
                className="stroke-pink-500/80 dark:stroke-pink-400/80"
                strokeWidth={0.95}
                strokeDasharray="1.5 3"
                strokeLinecap="round"
              />
            )}
            {minRefCoords.map((pt) => {
              const period = periods[pt.idx];
              const isHovered = period && activeKey === period.key;
              return (
                <circle
                  key={`min-ref-${pt.idx}`}
                  cx={pt.cx}
                  cy={pt.y}
                  r={isHovered ? 2 : 1.2}
                  className="fill-pink-500 dark:fill-pink-400 stroke-white dark:stroke-stone-900"
                  strokeWidth={0.6}
                />
              );
            })}
            {maxRefCoords.map((pt) => {
              const period = periods[pt.idx];
              const isHovered = period && activeKey === period.key;
              return (
                <circle
                  key={`max-ref-${pt.idx}`}
                  cx={pt.cx}
                  cy={pt.y}
                  r={isHovered ? 2 : 1.2}
                  className="fill-pink-500 dark:fill-pink-400 stroke-white dark:stroke-stone-900"
                  strokeWidth={0.6}
                />
              );
            })}
          </g>
        )}

        {/* Dynamic green dotted recommended line across periods (based on daily weights) */}
        {referencePathD && (
          <g className="pointer-events-none">
            <path
              d={referencePathD}
              fill="none"
              className="stroke-emerald-600 dark:stroke-emerald-400"
              strokeWidth={1.65}
              strokeDasharray="4 3"
            />
            {referenceCoords.map((pt) => {
              const period = periods[pt.idx];
              const isHovered = period && activeKey === period.key;
              return (
                <circle
                  key={`ref-${pt.idx}`}
                  cx={pt.cx}
                  cy={pt.y}
                  r={isHovered ? 3.2 : 2.2}
                  className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-stone-900"
                  strokeWidth={1}
                />
              );
            })}
          </g>
        )}
      </svg>
      </div>
    </div>
  );
};

interface FeedingVolumeTrendChartProps {
  records: RoutineRecord[];
  estimatedTargetMl?: number | null;
  recommendedFeedMl?: number | null;
  targetMinMl?: number | null;
  targetMaxMl?: number | null;
  minRateMlPerKg?: number | null;
  maxRateMlPerKg?: number | null;
  effectiveTargetMlPerKg?: number | null;
  focusDate?: string;
  /** Last day the charts show (Rhythms date selector). Defaults to focusDate. */
  endDate?: string;
  birthDate?: string | null;
  resolveWeightForDate?: (dateStr: string) => ResolvedDailyWeight | null;
  /** When given, the chart follows these controls and hides its own control row. */
  sharedControls?: SharedChartControls;
}


/**
 * Rhythms card charts as one continuous strip (owner, Dec 18 2026): every day, week or month
 * from the birth date (or first log) to today sits side by side and scrolls sideways. The span
 * pill (7D / 14D / 30D, 4W / 8W / 12W, 3M / 6M / 12M, All) sets how many fit in one width, and
 * the period holding the card's chosen day sits at the right edge. Null outside the Rhythms card.
 */
interface RoutineStripSpec {
  granularity: RoutineChartGranularity;
  /** Period keys, oldest first: YYYY-MM-DD (day, or a week's Monday) or YYYY-MM (month). */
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

const mondayOf = (ymd: string) => {
  const d = new Date(`${ymd}T12:00`);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return formatLocalYMD(d);
};
/** True for the week (its Monday, YYYY-MM-DD) or month (YYYY-MM) that holds today. */
const isCurrentPeriodKey = (key: string) => {
  const today = formatLocalYMD(new Date());
  return key.length === 7 ? key === today.slice(0, 7) : key === mondayOf(today);
};
const lastDayOfMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return formatLocalYMD(new Date(y, m, 0, 12));
};

function useRoutineStripSpec(
  records: RoutineRecord[],
  birthDate: string | null | undefined,
  granularity: RoutineChartGranularity,
  span: number | 'all'
): RoutineStripSpec | null {
  const rhythm = useRhythmDate();
  const today = formatLocalYMD(new Date());
  const cfg = APP_CONFIG.charts.trendStrip;
  const firstLogged = useMemo(() => {
    let first: string | null = null;
    for (const r of records) {
      const d = getRoutineRecordDate(r);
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
      const d = new Date(`${mondayOf(today)}T12:00`);
      const stop = mondayOf(first);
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
  }, [birthDate, firstLogged, today, span, granularity, cfg.minDays, cfg.maxDays, cfg.maxWeeks, cfg.maxMonths]);
  const zoom = useRhythmZoom();
  if (!rhythm) return null;
  const [date, setDate] = rhythm;
  const endKey = granularity === 'daily' ? date : granularity === 'weekly' ? mondayOf(date) : date.slice(0, 7);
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
function useStripScroll(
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

export const FeedingVolumeTrendChart: React.FC<FeedingVolumeTrendChartProps> = ({
  records,
  estimatedTargetMl = null,
  recommendedFeedMl = null,
  targetMinMl = null,
  targetMaxMl = null,
  minRateMlPerKg = null,
  maxRateMlPerKg = null,
  effectiveTargetMlPerKg = null,
  focusDate,
  endDate,
  birthDate = null,
  resolveWeightForDate,
  sharedControls,
}) => {
  const localControls = useChartControlState();
  const controls = sharedControls ?? localControls;
  const { granularity, dailySpan, weeklySpan, monthlySpan } = controls;
  const { displayZoom } = useApp();
  const rhythmEdit = useRhythmEdit();
  const figureScale = getFigureZoomScale(displayZoom);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const activeKey = hoveredKey ?? selectedKey;
  const routineChartCfg = APP_CONFIG.charts.responsive.routine;
  const dailyScrollRef = useRef<HTMLDivElement | null>(null);
  const dailyContainerW = useChartContainerWidth(dailyScrollRef, routineChartCfg.fallbackWidthPx);
  const dailyBarHeightPx = Math.round(routineChartCfg.dailyBarBaseHeightPx * figureScale);

  const handleToggleSelectKey = (key: string) => {
    setSelectedKey((prev) => {
      const next = prev === key ? null : key;
      if (next === null) {
        setHoveredKey((h) => (h === key ? null : h));
      }
      return next;
    });
  };

  const stripSpec = useRoutineStripSpec(records, birthDate, granularity, granularity === 'daily' ? dailySpan : granularity === 'weekly' ? weeklySpan : monthlySpan);
  const strip = useStripScroll(granularity === 'daily' ? stripSpec : null, 0, dailyScrollRef);
  const dailySeries = useMemo(
    () =>
      granularity !== 'daily'
        ? []
        : strip
          ? buildDailyRoutineSeries(records, strip.keys.length as DailySpanOption, strip.today)
          : buildDailyRoutineSeries(records, dailySpan, endDate ?? focusDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, granularity, dailySpan, focusDate, endDate, strip?.keys.length, strip?.today]
  );
  // The days the span covers (in the strip: the ones ending on the chosen day).
  const windowSeries = strip ? dailySeries.slice(strip.windowFrom, strip.windowTo + 1) : dailySeries;

  const periodBuckets = useMemo(() => {
    // Rhythms strip: every week or month up to today (the span sets the zoom, not the range).
    const count = stripSpec && granularity !== 'daily' ? stripSpec.keys.length : null;
    if (granularity === 'weekly') {
      return buildWeeklyRoutineBoxPlots(records, (count ?? weeklySpan) as WeeklySpanOption, count ? stripSpec!.today : endDate ?? focusDate);
    }
    if (granularity === 'monthly') {
      return buildMonthlyRoutineBoxPlots(records, (count ?? monthlySpan) as MonthlySpanOption, count ? stripSpec!.today : endDate ?? focusDate);
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, granularity, weeklySpan, monthlySpan, focusDate, endDate, stripSpec?.keys.length, stripSpec?.today]);
  // The weeks or months in one width (in the strip: the ones ending on the chosen day).
  const windowPeriods =
    stripSpec && granularity !== 'daily' ? periodBuckets.slice(stripSpec.windowFrom, stripSpec.windowTo + 1) : periodBuckets;

  useEffect(() => {
    setHoveredKey(null);
    setSelectedKey(null);
  }, [granularity, dailySpan, weeklySpan, monthlySpan]);

  useEffect(() => {
    if (granularity === 'daily' && !strip && dailyScrollRef.current) {
      dailyScrollRef.current.scrollLeft = dailyScrollRef.current.scrollWidth;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [granularity, dailySeries.length]);

  const dailyAvgMl = useMemo(() => {
    const liveTodayStr = formatLocalYMD(new Date());
    const active = windowSeries.filter((d) => d.date !== liveTodayStr && d.totalMl > 0);
    if (active.length === 0) return null;
    return Math.round(active.reduce((s, d) => s + d.totalMl, 0) / active.length);
  }, [windowSeries]);

  const dailyTargets = useMemo(() => {
    return dailySeries.map((bucket) => {
      if (!isMilkTargetEligibleOnDate(bucket.date, birthDate)) {
        return null;
      }
      if (resolveWeightForDate && effectiveTargetMlPerKg && effectiveTargetMlPerKg > 0) {
        const resolved = resolveWeightForDate(bucket.date);
        const range =
          resolved && resolved.weightKg > 0
            ? computeDailyMilkRange({
                weightKg: resolved.weightKg,
                ageDays: ageDaysOnDate(bucket.date, birthDate),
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
    });
  }, [
    dailySeries,
    birthDate,
    resolveWeightForDate,
    effectiveTargetMlPerKg,
    minRateMlPerKg,
    maxRateMlPerKg,
    estimatedTargetMl,
    targetMinMl,
    targetMaxMl,
  ]);

  const periodTargets = useMemo(() => {
    if (granularity === 'daily') return [];
    return periodBuckets.map((period) => {
      const eligibleDates = getPeriodEligibleMilkDates(
        granularity,
        period.key,
        focusDate,
        birthDate
      );
      if (eligibleDates.length === 0) {
        return null;
      }
      if (resolveWeightForDate && effectiveTargetMlPerKg && effectiveTargetMlPerKg > 0) {
        const computed = computePeriodRecommendedMl(
          granularity,
          period.key,
          effectiveTargetMlPerKg,
          resolveWeightForDate,
          focusDate,
          birthDate,
          minRateMlPerKg,
          maxRateMlPerKg
        );
        if (computed) return computed;
      }
      if (estimatedTargetMl && estimatedTargetMl > 0) {
        return {
          targetMl: estimatedTargetMl,
          minMl: targetMinMl && targetMinMl > 0 ? targetMinMl : null,
          maxMl: targetMaxMl && targetMaxMl > 0 ? targetMaxMl : null,
          avgWeightKg: null as number | null,
        };
      }
      return null;
    });
  }, [
    granularity,
    periodBuckets,
    birthDate,
    resolveWeightForDate,
    effectiveTargetMlPerKg,
    minRateMlPerKg,
    maxRateMlPerKg,
    focusDate,
    estimatedTargetMl,
    targetMinMl,
    targetMaxMl,
  ]);

  const dailyAxisMax = useMemo(() => {
    const maxData = Math.max(0, ...dailySeries.map((d) => d.totalMl));
    const maxTarget = Math.max(
      0,
      ...dailyTargets.map((t) => Math.max(t?.targetMl ?? 0, t?.maxMl ?? 0))
    );
    return computeNiceAxisMax(Math.max(maxData, maxTarget), 200);
  }, [dailySeries, dailyTargets]);

  const boxAxisMax = useMemo(() => {
    const maxVal = Math.max(
      0,
      ...periodBuckets.map((p) => p.milkStats?.max ?? 0),
      ...periodTargets.map((t) => Math.max(t?.targetMl ?? 0, t?.maxMl ?? 0)),
      !birthDate ? Math.max(estimatedTargetMl ?? 0, targetMaxMl ?? 0) : 0
    );
    return computeNiceAxisMax(maxVal, 200);
  }, [periodBuckets, periodTargets, estimatedTargetMl, targetMaxMl, birthDate]);

  const buildDailyOverlayPath = (getValue: (idx: number) => number | null | undefined) => {
    const pts: { x: number; y: number; idx: number }[] = [];
    for (let i = 0; i < dailyTargets.length; i++) {
      const val = getValue(i);
      if (val === null || val === undefined || val <= 0) continue;
      const x = (i + 0.5) * 100;
      const clamped = Math.max(0, Math.min(dailyAxisMax, val));
      const y = 100 - (clamped / dailyAxisMax) * 100;
      pts.push({ x, y, idx: i });
    }
    if (pts.length === 0) return '';
    if (pts.length === 1) {
      const p = pts[0];
      return `M ${(p.idx * 100 + 8).toFixed(1)} ${p.y.toFixed(2)} L ${((p.idx + 1) * 100 - 8).toFixed(1)} ${p.y.toFixed(2)}`;
    }
    return pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(2)}`)
      .join(' ');
  };

  const dailyRecommendedPath = useMemo(
    () => buildDailyOverlayPath((i) => dailyTargets[i]?.targetMl),
    [dailyTargets, dailyAxisMax]
  );

  const dailyMinPath = useMemo(
    () => buildDailyOverlayPath((i) => dailyTargets[i]?.minMl),
    [dailyTargets, dailyAxisMax]
  );

  const dailyMaxPath = useMemo(
    () => buildDailyOverlayPath((i) => dailyTargets[i]?.maxMl),
    [dailyTargets, dailyAxisMax]
  );

  const hasMinMaxBounds = useMemo(() => {
    if (granularity === 'daily') {
      return Boolean(dailyMinPath || dailyMaxPath);
    }
    return periodTargets.some(
      (t) => (t?.minMl !== null && (t?.minMl ?? 0) > 0) || (t?.maxMl !== null && (t?.maxMl ?? 0) > 0)
    );
  }, [granularity, dailyMinPath, dailyMaxPath, periodTargets]);

  const legendTargetSummary = useMemo(() => {
    const vals =
      granularity === 'daily'
        ? dailyTargets.map((t) => t?.targetMl).filter((v): v is number => typeof v === 'number' && v > 0)
        : periodTargets.map((t) => t?.targetMl).filter((v): v is number => typeof v === 'number' && v > 0);
    if (vals.length === 0) return null;
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    if (minVal === maxVal) return `Recommended ${maxVal} mL a day`;
    return `Recommended ${minVal}–${maxVal} mL a day`;
  }, [granularity, dailyTargets, periodTargets]);

  const hoveredDailyIndex = useMemo(() => {
    if (granularity !== 'daily' || !activeKey) return -1;
    return dailySeries.findIndex((d) => d.date === activeKey);
  }, [granularity, activeKey, dailySeries]);

  const hoveredDaily: DailyRoutineBucket | null =
    hoveredDailyIndex >= 0 ? dailySeries[hoveredDailyIndex] : null;
  const hoveredDailyTarget = hoveredDailyIndex >= 0 ? dailyTargets[hoveredDailyIndex] : null;
  const hoveredDailyBadge = hoveredDaily ? getDayIndexLabel(hoveredDaily.date, birthDate) : null;
  const hoveredDailyProjection = useMemo(() => {
    if (!hoveredDaily || !hoveredDailyTarget || hoveredDaily.date !== focusDate) {
      return null;
    }
    const plan = computeProjectedFeedPlan(
      hoveredDaily.totalMl,
      hoveredDailyTarget.targetMl,
      recommendedFeedMl
    );
    return plan.projectedFeedCount > 0 ? plan : null;
  }, [hoveredDaily, hoveredDailyTarget, focusDate, recommendedFeedMl]);

  const hasDailyProjectedBar = useMemo(() => {
    if (granularity !== 'daily' || !focusDate || !recommendedFeedMl || recommendedFeedMl <= 0) {
      return false;
    }
    const focusIdx = dailySeries.findIndex((d) => d.date === focusDate);
    if (focusIdx < 0) return false;
    const focusBucket = dailySeries[focusIdx];
    const focusTarget = dailyTargets[focusIdx];
    return Boolean(focusTarget && focusTarget.targetMl > focusBucket.totalMl + 1);
  }, [granularity, focusDate, recommendedFeedMl, dailySeries, dailyTargets]);

  const hoveredPeriodIndex = useMemo(() => {
    if (granularity === 'daily' || !activeKey) return -1;
    return periodBuckets.findIndex((p) => p.key === activeKey);
  }, [granularity, activeKey, periodBuckets]);

  const hoveredPeriod: RoutinePeriodBoxPlotBucket | null =
    hoveredPeriodIndex >= 0 ? periodBuckets[hoveredPeriodIndex] : null;
  const hoveredPeriodTarget = hoveredPeriodIndex >= 0 ? periodTargets[hoveredPeriodIndex] : null;
  const hoveredPeriodBadge = hoveredPeriod
    ? granularity === 'weekly'
      ? getWeekIndexLabel(hoveredPeriod.key, birthDate)
      : getMonthIndexLabel(hoveredPeriod.key, birthDate)
    : null;

  const titleLabel =
    granularity === 'daily'
      ? dailySpan === 'all'
        ? `Milk, all ${windowSeries.length} days`
        : `${dailySpan}-day milk`
      : granularity === 'weekly'
        ? 'Weekly milk'
        : 'Monthly milk';

  const summaryRight = useMemo(() => {
    if (granularity === 'daily') {
      return dailyAvgMl !== null ? `Average ${dailyAvgMl} mL a day` : 'Average —';
    }
    const populated = windowPeriods.filter((p) => p.milkStats !== null);
    if (populated.length === 0) return 'No data';
    const avgMed = Math.round(
      populated.reduce((s, p) => s + (p.milkStats?.median ?? 0), 0) / populated.length
    );
    return `Median about ${avgMed} mL a day`;
  }, [granularity, dailyAvgMl, windowPeriods]);

  return (
    <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[0.6875rem] font-bold text-stone-700 dark:text-stone-200">
            {titleLabel}
          </span>
          <span
            className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400"
            title="Excludes today's live partial day"
          >
            · {summaryRight}
          </span>
        </div>

        {!sharedControls && <ChartControls {...controls} />}
      </div>

      {/* Details float over the chart (ChartTip.tsx); this line only says how to get them. */}
      <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
        {granularity === 'daily' ? 'Tap a day for details.' : 'Tap a period for details.'}
      </div>

      <ChartTipFrame
        activeKey={activeKey}
        action={editAction(rhythmEdit, hoveredDaily ? dayRoutineTargets(records, hoveredDaily.date, isFeedRow) : [], 'Which feed to edit?')}
        onDismiss={() => {
          setSelectedKey(null);
          setHoveredKey(null);
        }}
        tip={
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums [&>*:first-child]:basis-full [&>*:first-child]:text-xs">
        {granularity === 'daily' ? (
          hoveredDaily ? (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {formatDateWords(hoveredDaily.date)}
                {hoveredDailyBadge ? ` (${hoveredDailyBadge.full})` : ''}
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {hoveredDaily.totalMl} mL
              </span>
              <span>
                (EBM {hoveredDaily.ebmMl} / Formula {hoveredDaily.formulaMl})
              </span>
              <span>
                {hoveredDaily.feedCount} feed{hoveredDaily.feedCount === 1 ? '' : 's'}
                {hoveredDailyProjection
                  ? ` (about ${hoveredDailyProjection.projectedFeedCount} more planned)`
                  : ''}
              </span>
              {hoveredDailyTarget && (
                <>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Recommended {hoveredDailyTarget.targetMl} mL
                    {hoveredDailyTarget.weightKg !== null
                      ? ` (${UnitConverter.formatKgValue(hoveredDailyTarget.weightKg)} kg)`
                      : ''}
                  </span>
                  {hoveredDailyTarget.minMl !== null && hoveredDailyTarget.maxMl !== null && (
                    <span className="text-pink-600 dark:text-pink-400">
                      [{hoveredDailyTarget.minMl}–{hoveredDailyTarget.maxMl}]
                    </span>
                  )}
                </>
              )}
            </>
          ) : (
            null
          )
        ) : hoveredPeriod ? (
          hoveredPeriod.milkStats ? (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {hoveredPeriod.rangeLabel}
                {hoveredPeriodBadge ? ` (${hoveredPeriodBadge.full})` : ''}
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Med {formatNum(hoveredPeriod.milkStats.median)} mL
              </span>
              <span>
                IQR {formatNum(hoveredPeriod.milkStats.q1)}–{formatNum(hoveredPeriod.milkStats.q3)}
              </span>
              <span>
                Min {formatNum(hoveredPeriod.milkStats.min)} / Max{' '}
                {formatNum(hoveredPeriod.milkStats.max)}
              </span>
              <span>(n={hoveredPeriod.milkStats.count}d)</span>
              {hoveredPeriodTarget && (
                <>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Recommended {hoveredPeriodTarget.targetMl} mL a day
                    {hoveredPeriodTarget.avgWeightKg !== null
                      ? ` (${UnitConverter.formatKgValue(hoveredPeriodTarget.avgWeightKg)} kg)`
                      : ''}
                  </span>
                  {hoveredPeriodTarget.minMl !== null && hoveredPeriodTarget.maxMl !== null && (
                    <span className="text-pink-600 dark:text-pink-400">
                      [{hoveredPeriodTarget.minMl}–{hoveredPeriodTarget.maxMl}]
                    </span>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {hoveredPeriod.rangeLabel}
                {hoveredPeriodBadge ? ` (${hoveredPeriodBadge.full})` : ''}
              </span>
              <span>No feeding volume logged</span>
              {hoveredPeriodTarget && (
                <>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Recommended {hoveredPeriodTarget.targetMl} mL a day
                  </span>
                  {hoveredPeriodTarget.minMl !== null && hoveredPeriodTarget.maxMl !== null && (
                    <span className="text-pink-600 dark:text-pink-400">
                      [{hoveredPeriodTarget.minMl}–{hoveredPeriodTarget.maxMl}]
                    </span>
                  )}
                </>
              )}
            </>
          )
        ) : (
          null
        )}
        <LoggedByTipLine records={records} periodKey={granularity === 'daily' ? hoveredDaily?.date : hoveredPeriod?.key} granularity={granularity} kind="feed" />
          </div>
        }
      >
      {/* Chart body */}
      {granularity === 'daily' ? (
        <div
          ref={dailyScrollRef}
          {...(strip?.handlers ?? {})}
          className={`w-full min-w-0 overflow-x-auto pb-1 ${strip ? 'overscroll-x-contain scrollbar-none select-none' : ''}`}
        >
          <div
            className={`relative flex items-end ${strip ? '' : 'justify-between w-full'}`}
            style={
              strip
                ? { width: `${dailySeries.length * strip.colW}px` }
                : { minWidth: `${dailySeries.length * routineChartCfg.dailyBarMinColPx}px` }
            }
          >
            {/* Dynamic pink dotted min/max & green dotted recommended lines based on daily weight */}
            {(dailyMinPath || dailyMaxPath || dailyRecommendedPath) && (
              <svg
                viewBox={`0 0 ${Math.max(1, dailySeries.length) * 100} 100`}
                preserveAspectRatio="none"
                className="pointer-events-none absolute left-0 right-0 top-4 w-full z-20 overflow-visible"
                style={{ height: `${dailyBarHeightPx}px` }}
                aria-hidden="true"
              >
                {dailyMinPath && (
                  <path
                    d={dailyMinPath}
                    fill="none"
                    className="stroke-pink-500/80 dark:stroke-pink-400/80"
                    strokeWidth={0.95}
                    strokeDasharray="1.5 3"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {dailyMaxPath && (
                  <path
                    d={dailyMaxPath}
                    fill="none"
                    className="stroke-pink-500/80 dark:stroke-pink-400/80"
                    strokeWidth={0.95}
                    strokeDasharray="1.5 3"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {dailyRecommendedPath && (
                  <path
                    d={dailyRecommendedPath}
                    fill="none"
                    className="stroke-emerald-600 dark:stroke-emerald-400"
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
            )}

            {dailySeries.map((bucket, idx) => {
              const safeAxisMax = Math.max(1, dailyAxisMax);
              const ebmHeightPct = Math.min(100, Math.max(0, (bucket.ebmMl / safeAxisMax) * 100));
              const formulaHeightPct = Math.min(
                Math.max(0, 100 - ebmHeightPct),
                Math.max(0, (bucket.formulaMl / safeAxisMax) * 100)
              );
              const totalLoggedPct = Math.min(100, ebmHeightPct + formulaHeightPct);
              const loggedDividerBoundaries = computeLoggedFeedBoundariesMl(
                bucket.feedEntries,
                bucket.totalMl
              );

              // Today is marked in every Rhythms chart (owner, Dec 18 2026).
              const isToday = bucket.date === formatLocalYMD(new Date());
              const dayLabel = isToday ? 'Today' : formatChartDay(bucket.date);
              const dayBadge = getDayIndexLabel(bucket.date, birthDate);
              const dayTarget = dailyTargets[idx];
              const isFocusDay = Boolean(focusDate && bucket.date === focusDate);
              const projectedPlan =
                isFocusDay && dayTarget
                  ? computeProjectedFeedPlan(bucket.totalMl, dayTarget.targetMl, recommendedFeedMl)
                  : { projectedEndMl: bucket.totalMl, boundariesMl: [], projectedFeedCount: 0 };
              const projectedTopPct =
                projectedPlan.projectedFeedCount > 0
                  ? Math.min(100, (projectedPlan.projectedEndMl / safeAxisMax) * 100)
                  : totalLoggedPct;
              const projectedHeightPct = Math.max(0, projectedTopPct - totalLoggedPct);

              const targetBottomPct =
                dayTarget && dayTarget.targetMl > 0
                  ? Math.min(100, Math.max(0, (dayTarget.targetMl / safeAxisMax) * 100))
                  : null;
              const isSelected = activeKey === bucket.date;
              const effectiveRowW = Math.max(
                dailyContainerW,
                dailySeries.length * routineChartCfg.dailyBarMinColPx
              );
              const colPx = strip ? strip.colW : effectiveRowW / Math.max(1, dailySeries.length);
              const labelStride = Math.max(1, Math.ceil(routineChartCfg.dailyBarMinLabelPx / Math.max(1, colPx)));
              const showXLabel =
                (dailySeries.length - 1 - idx) % labelStride === 0 || isSelected || isToday;
              const showTopValue = colPx >= 26 || isSelected;
              const tooltipRec = dayTarget
                ? ` · Recommended ${dayTarget.targetMl} mL${
                    dayTarget.minMl !== null && dayTarget.maxMl !== null
                      ? ` (Min–Max ${dayTarget.minMl}–${dayTarget.maxMl} mL)`
                      : ''
                  }${
                    dayTarget.weightKg !== null
                      ? ` · ${UnitConverter.formatKgValue(dayTarget.weightKg)} kg`
                      : ''
                  }${
                    projectedPlan.projectedFeedCount > 0
                      ? ` · +${projectedPlan.projectedFeedCount} proj. feed${
                          projectedPlan.projectedFeedCount === 1 ? '' : 's'
                        }`
                      : ''
                  }`
                : '';
              return (
                <div
                  key={bucket.date}
                  data-tip-key={bucket.date}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(bucket.date);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(null);
                  }}
                  onClick={() => {
                    if (strip?.dragged.current) return;
                    handleToggleSelectKey(bucket.date);
                  }}
                  className={`relative z-10 flex-1 ${strip ? 'min-w-0' : 'min-w-[2.5rem]'} flex flex-col items-center rounded-lg px-0.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : isToday ? 'bg-emerald-500/10 dark:bg-emerald-400/10' : ''
                  }`}
                >
                  <span className="text-[0.5312rem] font-mono tabular-nums font-semibold text-stone-500 dark:text-stone-400 leading-none h-3 mb-1 flex items-end whitespace-nowrap">
                    {showTopValue && bucket.totalMl > 0 ? bucket.totalMl : ''}
                  </span>
                  <div
                    className="relative w-full max-w-[1.375rem]"
                    style={{ height: `${dailyBarHeightPx}px` }}
                  >
                    <div className="relative w-full h-full flex flex-col justify-end bg-stone-100 dark:bg-stone-800 rounded-lg overflow-hidden">
                      {/* Projected remaining feeds bar segment on active day */}
                      {projectedHeightPct > 0.4 && (
                        <div
                          className="pointer-events-none absolute inset-x-0 bg-emerald-500/12 dark:bg-emerald-400/12 border-t border-x border-dashed border-emerald-500/40 dark:border-emerald-400/40 rounded-t-[4px]"
                          style={{
                            bottom: `${totalLoggedPct}%`,
                            height: `${projectedHeightPct}%`,
                          }}
                        />
                      )}

                      {formulaHeightPct > 0 && (
                        <div
                          className="w-full bg-amber-400 dark:bg-amber-500 transition-all"
                          style={{ height: `${formulaHeightPct}%` }}
                        />
                      )}
                      {ebmHeightPct > 0 && (
                        <div
                          className="w-full bg-emerald-500 dark:bg-emerald-400 transition-all"
                          style={{ height: `${ebmHeightPct}%` }}
                        />
                      )}

                      {/* Subtle horizontal dividers separating individual logged feeds */}
                      {loggedDividerBoundaries.map((cumMl, dIdx) => {
                        const bottomPct = Math.min(99.5, (cumMl / safeAxisMax) * 100);
                        return (
                          <div
                            key={`logged-div-${dIdx}`}
                            className="pointer-events-none absolute inset-x-0 h-[0.0625rem] bg-white/55 dark:bg-stone-950/45 z-10"
                            style={{ bottom: `${bottomPct}%` }}
                          />
                        );
                      })}

                      {/* Subtle horizontal dashed dividers separating projected remaining feeds */}
                      {projectedPlan.boundariesMl.map((cumMl, pIdx) => {
                        const bottomPct = Math.min(99.5, (cumMl / safeAxisMax) * 100);
                        return (
                          <div
                            key={`proj-div-${pIdx}`}
                            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-emerald-600/35 dark:border-emerald-300/35 z-10"
                            style={{ bottom: `${bottomPct}%` }}
                          />
                        );
                      })}
                    </div>
                    {targetBottomPct !== null && (
                      <span
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full bg-emerald-600 dark:bg-emerald-400 ring-1 ring-white dark:ring-stone-900 z-30 ${
                          isSelected ? 'w-2 h-2' : 'w-1.5 h-1.5'
                        }`}
                        style={{ bottom: `${targetBottomPct}%` }}
                      />
                    )}
                  </div>
                  <div className="mt-1 h-[1.375rem] flex flex-col items-center justify-start leading-tight">
                    {showXLabel && (
                      <>
                        <span
                          className={`text-[0.5625rem] font-mono tabular-nums whitespace-nowrap ${
                            isSelected
                              ? 'text-stone-900 dark:text-white font-bold'
                              : isToday
                                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                                : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {dayLabel}
                        </span>
                        <span
                          className={`text-[0.5312rem] font-mono tabular-nums font-semibold whitespace-nowrap ${
                            isSelected
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-emerald-700/75 dark:text-emerald-400/75'
                          }`}
                        >
                          {dayBadge ? dayBadge.short : '—'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <SvgBoxPlot
          periods={periodBuckets}
          strip={stripSpec}
          getStats={(p) => p.milkStats}
          getSubLabel={(p) =>
            (granularity === 'weekly'
              ? getWeekIndexLabel(p.key, birthDate)
              : getMonthIndexLabel(p.key, birthDate)
            )?.short ?? null
          }
          axisMax={boxAxisMax}
          unitLabel="mL per day"
          accent="emerald"
          referencePoints={periodTargets.map((t) => t?.targetMl ?? null)}
          minReferencePoints={periodTargets.map((t) => t?.minMl ?? null)}
          maxReferencePoints={periodTargets.map((t) => t?.maxMl ?? null)}
          referenceLine={
            !birthDate && estimatedTargetMl
              ? { value: estimatedTargetMl, label: `${estimatedTargetMl} mL` }
              : null
          }
          minReferenceLine={!birthDate ? targetMinMl : null}
          maxReferenceLine={!birthDate ? targetMaxMl : null}
          activeKey={activeKey}
          onHoverKey={setHoveredKey}
          onSelectKey={handleToggleSelectKey}
        />
      )}
      </ChartTipFrame>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[0.625rem] text-stone-500 dark:text-stone-400">
        {granularity === 'daily' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-500 dark:bg-emerald-400" />
              EBM
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-amber-400 dark:bg-amber-500" />
              Formula
            </span>
            {hasDailyProjectedBar && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-emerald-500/15 border border-dashed border-emerald-500/60 dark:border-emerald-400/60" />
                Projected
              </span>
            )}
            {legendTargetSummary && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t-[1.5px] border-dashed border-emerald-600 dark:border-emerald-400" />
                Daily target (by weight)
              </span>
            )}
            {hasMinMaxBounds && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t border-dotted border-pink-500 dark:border-pink-400" />
                Min–Max
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2 rounded-xs bg-emerald-500/25 border border-emerald-600 dark:border-emerald-400" />
              IQR (Q1–Q3)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-emerald-800 dark:bg-emerald-200 rounded-full" />
              Median
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full border border-emerald-800 dark:border-emerald-200 bg-white dark:bg-stone-900" />
              Mean
            </span>
            {legendTargetSummary && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t-[1.5px] border-dashed border-emerald-600 dark:border-emerald-400" />
                Recommended (by weight)
              </span>
            )}
            {hasMinMaxBounds && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t border-dotted border-pink-500 dark:border-pink-400" />
                Min–Max
              </span>
            )}
          </div>
        )}
        {legendTargetSummary && (
          <span className="font-mono tabular-nums">{legendTargetSummary}</span>
        )}
      </div>
    </div>
  );
};

// Stool colours on the Diapers trend, the same as the Rhythms Day timeline dots.
// Stacked from the top in colour-code order; '' is stool with no colour logged.
const STOOL_WARNING_RING = '#dc2626';
const stoolStackOrder: string[] = [...APP_CONFIG.diaper.stoolTypeOptions.map((o) => o.code as string), ''];
const stoolChartColour = (code: string) =>
  APP_CONFIG.diaper.stoolChartColours[code] ?? APP_CONFIG.diaper.stoolUnknownChartColour;
const stoolLegendWord = (code: string) =>
  code ? `${APP_CONFIG.diaper.stoolTypeWords[code] ?? code} stool` : 'Stool, colour not logged';

interface DiaperOutputTrendChartProps {
  records: RoutineRecord[];
  focusDate?: string;
  /** Last day the charts show (Rhythms date selector). Defaults to focusDate. */
  endDate?: string;
  birthDate?: string | null;
  sharedControls?: SharedChartControls;
}

export const DiaperOutputTrendChart: React.FC<DiaperOutputTrendChartProps> = ({
  records,
  focusDate,
  endDate,
  birthDate = null,
  sharedControls,
}) => {
  const { displayZoom } = useApp();
  const rhythmEdit = useRhythmEdit();
  const figureScale = getFigureZoomScale(displayZoom);
  const localControls = useChartControlState();
  const controls = sharedControls ?? localControls;
  const { granularity, dailySpan, weeklySpan, monthlySpan } = controls;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const activeKey = hoveredKey ?? selectedKey;
  const routineChartCfg = APP_CONFIG.charts.responsive.routine;
  const hydrationBenchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
  const dailyScrollRef = useRef<HTMLDivElement | null>(null);
  const dailyContainerW = useChartContainerWidth(dailyScrollRef, routineChartCfg.fallbackWidthPx);
  const dailyBarHeightPx = Math.round(routineChartCfg.dailyBarBaseHeightPx * figureScale);

  const handleToggleSelectKey = (key: string) => {
    setSelectedKey((prev) => {
      const next = prev === key ? null : key;
      if (next === null) {
        setHoveredKey((h) => (h === key ? null : h));
      }
      return next;
    });
  };

  const stripSpec = useRoutineStripSpec(records, birthDate, granularity, granularity === 'daily' ? dailySpan : granularity === 'weekly' ? weeklySpan : monthlySpan);
  const strip = useStripScroll(granularity === 'daily' ? stripSpec : null, 0, dailyScrollRef);
  const dailySeries = useMemo(
    () =>
      granularity !== 'daily'
        ? []
        : strip
          ? buildDailyRoutineSeries(records, strip.keys.length as DailySpanOption, strip.today)
          : buildDailyRoutineSeries(records, dailySpan, endDate ?? focusDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, granularity, dailySpan, focusDate, endDate, strip?.keys.length, strip?.today]
  );
  // The days the span covers (in the strip: the ones ending on the chosen day).
  const windowSeries = strip ? dailySeries.slice(strip.windowFrom, strip.windowTo + 1) : dailySeries;

  const periodBuckets = useMemo(() => {
    // Rhythms strip: every week or month up to today (the span sets the zoom, not the range).
    const count = stripSpec && granularity !== 'daily' ? stripSpec.keys.length : null;
    if (granularity === 'weekly') {
      return buildWeeklyRoutineBoxPlots(records, (count ?? weeklySpan) as WeeklySpanOption, count ? stripSpec!.today : endDate ?? focusDate);
    }
    if (granularity === 'monthly') {
      return buildMonthlyRoutineBoxPlots(records, (count ?? monthlySpan) as MonthlySpanOption, count ? stripSpec!.today : endDate ?? focusDate);
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, granularity, weeklySpan, monthlySpan, focusDate, endDate, stripSpec?.keys.length, stripSpec?.today]);
  // The weeks or months in one width (in the strip: the ones ending on the chosen day).
  const windowPeriods =
    stripSpec && granularity !== 'daily' ? periodBuckets.slice(stripSpec.windowFrom, stripSpec.windowTo + 1) : periodBuckets;

  useEffect(() => {
    setHoveredKey(null);
    setSelectedKey(null);
  }, [granularity, dailySpan, weeklySpan, monthlySpan]);

  useEffect(() => {
    if (granularity === 'daily' && !strip && dailyScrollRef.current) {
      dailyScrollRef.current.scrollLeft = dailyScrollRef.current.scrollWidth;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [granularity, dailySeries.length]);

  /** Stool colours logged in the shown days, for the legend. */
  const shownStoolCodes = useMemo(
    () => stoolStackOrder.filter((code) => dailySeries.some((d) => (d.stoolByColour[code] ?? 0) > 0)),
    [dailySeries]
  );

  const dailyAvgDiapers = useMemo(() => {
    const liveTodayStr = formatLocalYMD(new Date());
    const active = windowSeries.filter((d) => d.date !== liveTodayStr && d.totalDiapers > 0);
    if (active.length === 0) return null;
    return Math.round((active.reduce((s, d) => s + d.totalDiapers, 0) / active.length) * 10) / 10;
  }, [windowSeries]);

  const dailyAxisMax = useMemo(() => {
    const maxData = Math.max(0, ...dailySeries.map((d) => d.totalDiapers));
    return computeNiceAxisMax(Math.max(maxData, 6), 8);
  }, [dailySeries]);

  const boxAxisMax = useMemo(() => {
    const maxVal = Math.max(0, ...periodBuckets.map((p) => p.diaperStats?.max ?? 0), 6);
    return computeNiceAxisMax(maxVal, 8);
  }, [periodBuckets]);

  const hoveredDaily: DailyRoutineBucket | null = useMemo(() => {
    if (granularity !== 'daily' || !activeKey) return null;
    return dailySeries.find((d) => d.date === activeKey) ?? null;
  }, [granularity, activeKey, dailySeries]);

  const hoveredPeriod: RoutinePeriodBoxPlotBucket | null = useMemo(() => {
    if (granularity === 'daily' || !activeKey) return null;
    return periodBuckets.find((p) => p.key === activeKey) ?? null;
  }, [granularity, activeKey, periodBuckets]);

  const hoveredDailyBadge = hoveredDaily ? getDayIndexLabel(hoveredDaily.date, birthDate) : null;
  const hoveredPeriodBadge = hoveredPeriod
    ? granularity === 'weekly'
      ? getWeekIndexLabel(hoveredPeriod.key, birthDate)
      : getMonthIndexLabel(hoveredPeriod.key, birthDate)
    : null;

  const titleLabel =
    granularity === 'daily'
      ? dailySpan === 'all'
        ? `Diapers, all ${windowSeries.length} days`
        : `${dailySpan}-day diapers`
      : granularity === 'weekly'
        ? 'Weekly diapers'
        : 'Monthly diapers';

  const summaryRight = useMemo(() => {
    if (granularity === 'daily') {
      return dailyAvgDiapers !== null ? `Average ${dailyAvgDiapers} a day` : 'Average —';
    }
    const populated = windowPeriods.filter((p) => p.diaperStats !== null);
    if (populated.length === 0) return 'No data';
    const avgMed =
      Math.round(
        (populated.reduce((s, p) => s + (p.diaperStats?.median ?? 0), 0) / populated.length) * 10
      ) / 10;
    return `Median about ${avgMed} a day`;
  }, [granularity, dailyAvgDiapers, windowPeriods]);

  return (
    <div className="flex flex-col justify-between h-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-700 dark:text-stone-200">
            {titleLabel}
          </span>
          <span
            className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400"
            title="Excludes today's live partial day"
          >
            · {summaryRight}
          </span>
        </div>

        {!sharedControls && <ChartControls {...controls} />}
      </div>

      {/* Details float over the chart (ChartTip.tsx); this line only says how to get them. */}
      <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
        {granularity === 'daily' ? 'Tap a day for details.' : 'Tap a period for details.'}
      </div>

      <ChartTipFrame
        activeKey={activeKey}
        action={editAction(rhythmEdit, hoveredDaily ? dayRoutineTargets(records, hoveredDaily.date, isDiaperRow) : [], 'Which diaper to edit?')}
        onDismiss={() => {
          setSelectedKey(null);
          setHoveredKey(null);
        }}
        tip={
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums [&>*:first-child]:basis-full [&>*:first-child]:text-xs">
        {granularity === 'daily' ? (
          hoveredDaily ? (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {formatDateWords(hoveredDaily.date)}
                {hoveredDailyBadge ? ` (${hoveredDailyBadge.full})` : ''}
              </span>
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                {hoveredDaily.totalDiapers} change{hoveredDaily.totalDiapers === 1 ? '' : 's'}
              </span>
              <span
                className={`font-semibold ${
                  hoveredDaily.wetDiapers + hoveredDaily.mixedDiapers >= hydrationBenchmark
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {hoveredDaily.wetDiapers + hoveredDaily.mixedDiapers} of {hydrationBenchmark} wet or mixed
              </span>
              <span>
                (Wet {hoveredDaily.wetDiapers}, Mixed {hoveredDaily.mixedDiapers}, Dirty{' '}
                {hoveredDaily.dirtyDiapers})
              </span>
              {stoolStackOrder
                .filter((code) => (hoveredDaily.stoolByColour[code] ?? 0) > 0)
                .map((code) => (
                  <span key={code || 'none'} className="inline-flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-xs"
                      style={{
                        background: stoolChartColour(code),
                        ...(isStoolWarning(code) ? { boxShadow: `inset 0 0 0 1.5px ${STOOL_WARNING_RING}` } : {}),
                      }}
                    />
                    {stoolLegendWord(code)} {hoveredDaily.stoolByColour[code]}
                  </span>
                ))}
            </>
          ) : (
            null
          )
        ) : hoveredPeriod ? (
          hoveredPeriod.diaperStats ? (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {hoveredPeriod.rangeLabel}
                {hoveredPeriodBadge ? ` (${hoveredPeriodBadge.full})` : ''}
              </span>
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                Med {formatNum(hoveredPeriod.diaperStats.median)}/d
              </span>
              {hoveredPeriod.avgWetPerDay !== null && (
                <>
                  <span
                    className={`font-semibold ${
                      hoveredPeriod.avgWetPerDay >= 6
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    Average {formatNum(hoveredPeriod.avgWetPerDay)} wet or mixed a day
                  </span>
                </>
              )}
              <span>
                IQR {formatNum(hoveredPeriod.diaperStats.q1)}–
                {formatNum(hoveredPeriod.diaperStats.q3)}
              </span>
              <span>
                Min {formatNum(hoveredPeriod.diaperStats.min)} / Max{' '}
                {formatNum(hoveredPeriod.diaperStats.max)}
              </span>
              <span>(n={hoveredPeriod.diaperStats.count}d)</span>
            </>
          ) : (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {hoveredPeriod.rangeLabel}
                {hoveredPeriodBadge ? ` (${hoveredPeriodBadge.full})` : ''}
              </span>
              <span>No diaper changes logged</span>
            </>
          )
        ) : (
          null
        )}
        <LoggedByTipLine records={records} periodKey={granularity === 'daily' ? hoveredDaily?.date : hoveredPeriod?.key} granularity={granularity} kind="diaper" />
          </div>
        }
      >
      {/* Chart body */}
      {granularity === 'daily' ? (
        <div
          ref={dailyScrollRef}
          {...(strip?.handlers ?? {})}
          className={`w-full min-w-0 overflow-x-auto pb-1 ${strip ? 'overscroll-x-contain scrollbar-none select-none' : ''}`}
        >
          <div
            className={`relative flex items-end ${strip ? '' : 'justify-between w-full'}`}
            style={
              strip
                ? { width: `${dailySeries.length * strip.colW}px` }
                : { minWidth: `${dailySeries.length * routineChartCfg.dailyDiaperMinColPx}px` }
            }
          >
            {/* Pediatric hydration reference line (pixel-aligned to dynamic bar plot zone) */}
            <div
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-pink-500/80 dark:border-pink-400/80 z-20"
              style={{
                top: `${16 + (1 - Math.min(1, hydrationBenchmark / dailyAxisMax)) * dailyBarHeightPx}px`,
              }}
              title={`Pediatric hydration benchmark: ≥${hydrationBenchmark} wet + mixed diapers/day`}
            />

            {dailySeries.map((bucket, idx) => {
              // Same colours as the Day timeline: wet is diaper blue, any stool shows its colour.
              const stoolStacks = stoolStackOrder
                .filter((code) => (bucket.stoolByColour[code] ?? 0) > 0)
                .map((code) => ({ code, count: bucket.stoolByColour[code] }));
              const stoolTotal = stoolStacks.reduce((sum, st) => sum + st.count, 0);
              const wetHeight = Math.round((bucket.wetDiapers / dailyAxisMax) * 100);
              const otherDiapers = Math.max(0, bucket.totalDiapers - bucket.wetDiapers - stoolTotal);
              const otherHeight = Math.round((otherDiapers / dailyAxisMax) * 100);
              // Today is marked in every Rhythms chart (owner, Dec 18 2026).
              const isToday = bucket.date === formatLocalYMD(new Date());
              const dayLabel = isToday ? 'Today' : formatChartDay(bucket.date);
              const dayBadge = getDayIndexLabel(bucket.date, birthDate);
              const isSelected = activeKey === bucket.date;
              const effectiveWet = bucket.wetDiapers + bucket.mixedDiapers;
              const effectiveRowW = Math.max(
                dailyContainerW,
                dailySeries.length * routineChartCfg.dailyDiaperMinColPx
              );
              const colPx = strip ? strip.colW : effectiveRowW / Math.max(1, dailySeries.length);
              const labelStride = Math.max(1, Math.ceil(routineChartCfg.dailyBarMinLabelPx / Math.max(1, colPx)));
              const showXLabel =
                (dailySeries.length - 1 - idx) % labelStride === 0 || isSelected || isToday;
              const showTopValue = colPx >= 22 || isSelected;
              return (
                <div
                  key={bucket.date}
                  data-tip-key={bucket.date}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(bucket.date);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(null);
                  }}
                  onClick={() => {
                    if (strip?.dragged.current) return;
                    handleToggleSelectKey(bucket.date);
                  }}
                  className={`relative z-10 flex-1 ${strip ? 'min-w-0' : 'min-w-[2.375rem]'} flex flex-col items-center rounded-lg px-0.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-sky-50/70 dark:bg-sky-950/30' : isToday ? 'bg-emerald-500/10 dark:bg-emerald-400/10' : ''
                  }`}
                >
                  <span
                    className={`text-[0.5625rem] font-mono tabular-nums font-semibold leading-none h-3 mb-1 flex items-end whitespace-nowrap ${
                      isSelected
                        ? 'text-stone-900 dark:text-white font-bold'
                        : 'text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {showTopValue && bucket.totalDiapers > 0 ? bucket.totalDiapers : ''}
                  </span>
                  <div
                    className="w-full max-w-[1.375rem] flex flex-col justify-end bg-stone-100 dark:bg-stone-800 rounded-lg overflow-hidden"
                    style={{ height: `${dailyBarHeightPx}px` }}
                  >
                    {otherHeight > 0 && (
                      <div
                        className="w-full bg-stone-300 dark:bg-stone-600 transition-all"
                        style={{ height: `${otherHeight}%` }}
                      />
                    )}
                    {stoolStacks.map((st) => (
                      <div
                        key={st.code || 'none'}
                        className="w-full transition-all"
                        style={{
                          height: `${Math.round((st.count / dailyAxisMax) * 100)}%`,
                          background: stoolChartColour(st.code),
                          ...(isStoolWarning(st.code) ? { boxShadow: `inset 0 0 0 1.5px ${STOOL_WARNING_RING}` } : {}),
                        }}
                      />
                    ))}
                    {wetHeight > 0 && (
                      <div
                        className="w-full transition-all"
                        style={{ height: `${wetHeight}%`, background: APP_CONFIG.diaper.wetChartColour }}
                      />
                    )}
                  </div>
                  <div className="mt-1 h-[1.375rem] flex flex-col items-center justify-start leading-tight">
                    {showXLabel && (
                      <>
                        <span
                          className={`text-[0.5625rem] font-mono tabular-nums whitespace-nowrap ${
                            isSelected
                              ? 'text-stone-900 dark:text-white font-bold'
                              : isToday
                                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                                : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {dayLabel}
                        </span>
                        <span
                          className={`text-[0.5312rem] font-mono tabular-nums font-semibold whitespace-nowrap ${
                            isSelected
                              ? 'text-sky-700 dark:text-sky-300'
                              : 'text-sky-700/75 dark:text-sky-400/75'
                          }`}
                        >
                          {dayBadge ? dayBadge.short : '—'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <SvgBoxPlot
          periods={periodBuckets}
          strip={stripSpec}
          getStats={(p) => p.diaperStats}
          getSubLabel={(p) =>
            (granularity === 'weekly'
              ? getWeekIndexLabel(p.key, birthDate)
              : getMonthIndexLabel(p.key, birthDate)
            )?.short ?? null
          }
          axisMax={boxAxisMax}
          unitLabel="diapers per day"
          accent="sky"
          referenceLine={{ value: 6, label: '6/day', color: 'pink' }}
          activeKey={activeKey}
          onHoverKey={setHoveredKey}
          onSelectKey={handleToggleSelectKey}
        />
      )}
      </ChartTipFrame>

      {/* Legend */}
      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-[0.625rem] text-stone-500 dark:text-stone-400">
        {granularity === 'daily' ? (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs" style={{ background: APP_CONFIG.diaper.wetChartColour }} />
              Wet
            </span>
            {shownStoolCodes.map((code) => (
              <span key={code || 'none'} className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-xs"
                  style={{
                    background: stoolChartColour(code),
                    ...(isStoolWarning(code) ? { boxShadow: `inset 0 0 0 1.5px ${STOOL_WARNING_RING}` } : {}),
                  }}
                />
                {stoolLegendWord(code)}
              </span>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2 rounded-xs bg-sky-500/25 border border-sky-600 dark:border-sky-400" />
              IQR (Q1–Q3)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-sky-800 dark:bg-sky-200 rounded-full" />
              Median
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full border border-sky-800 dark:border-sky-200 bg-white dark:bg-stone-900" />
              Mean
            </span>
          </div>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 border-t-[1.5px] border-dashed border-pink-500 dark:border-pink-400" />
          <span>Aim: {hydrationBenchmark} or more wet or mixed a day</span>
        </span>
      </div>
    </div>
  );
};

interface RoutineIntervalTrendChartProps {
  records: RoutineRecord[];
  focusDate?: string;
  /** Last day the charts show (Rhythms date selector). Defaults to focusDate. */
  endDate?: string;
  birthDate?: string | null;
  targetFeedCadenceHours?: number | null;
  sharedControls?: SharedChartControls;
}

export const RoutineIntervalTrendChart: React.FC<RoutineIntervalTrendChartProps> = ({
  records,
  focusDate,
  endDate,
  birthDate = null,
  targetFeedCadenceHours = null,
  sharedControls,
}) => {
  const { displayZoom } = useApp();
  const rhythmEdit = useRhythmEdit();
  const figureScale = getFigureZoomScale(displayZoom);
  const localControls = useChartControlState();
  const controls = sharedControls ?? localControls;
  const { granularity, dailySpan, weeklySpan, monthlySpan } = controls;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [showFeeds, setShowFeeds] = useState(true);
  const [showDiapers, setShowDiapers] = useState(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [scrollLeft, setScrollLeft] = useState<number>(0);

  const activeKey = hoveredKey ?? selectedKey;

  const handleToggleSelectKey = (key: string) => {
    setSelectedKey((prev) => {
      const next = prev === key ? null : key;
      if (next === null) {
        setHoveredKey((h) => (h === key ? null : h));
      }
      return next;
    });
  };

  const routineChartCfg = APP_CONFIG.charts.responsive.routine;
  const padLeft = 6;
  const padRight = 10;
  const stripSpec = useRoutineStripSpec(
    records,
    birthDate,
    granularity,
    granularity === 'daily' ? dailySpan : granularity === 'weekly' ? weeklySpan : monthlySpan
  );
  const strip = useStripScroll(stripSpec, padLeft + padRight, scrollRef);
  const dailySeries = useMemo(
    () =>
      granularity !== 'daily'
        ? []
        : strip
          ? buildDailyRoutineIntervalSeries(records, strip.keys.length as DailySpanOption, strip.today)
          : buildDailyRoutineIntervalSeries(records, dailySpan, endDate ?? focusDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, granularity, dailySpan, focusDate, endDate, strip?.keys.length, strip?.today]
  );
  // The days the span covers (in the strip: the ones ending on the chosen day).
  const windowSeries = strip && granularity === 'daily' ? dailySeries.slice(strip.windowFrom, strip.windowTo + 1) : dailySeries;

  const periodBuckets = useMemo(() => {
    // Rhythms strip: every week or month up to today (the span sets the zoom, not the range).
    const count = stripSpec && granularity !== 'daily' ? stripSpec.keys.length : null;
    if (granularity === 'weekly') {
      return buildWeeklyRoutineIntervalBoxPlots(records, (count ?? weeklySpan) as WeeklySpanOption, count ? stripSpec!.today : endDate ?? focusDate);
    }
    if (granularity === 'monthly') {
      return buildMonthlyRoutineIntervalBoxPlots(records, (count ?? monthlySpan) as MonthlySpanOption, count ? stripSpec!.today : endDate ?? focusDate);
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, granularity, weeklySpan, monthlySpan, focusDate, endDate, stripSpec?.keys.length, stripSpec?.today]);
  // The weeks or months in one width (in the strip: the ones ending on the chosen day).
  const windowPeriods =
    stripSpec && granularity !== 'daily' ? periodBuckets.slice(stripSpec.windowFrom, stripSpec.windowTo + 1) : periodBuckets;

  useEffect(() => {
    setHoveredKey(null);
    setSelectedKey(null);
  }, [granularity, dailySpan, weeklySpan, monthlySpan]);

  const itemCount = granularity === 'daily' ? dailySeries.length : periodBuckets.length;

  // Measure the scrollable plot container so Y-axis and plot SVG stay 1:1 aligned vertically
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      setContainerWidth(Math.max(0, Math.floor(el.clientWidth)));
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Shared SVG geometry (pinned Y-axis SVG + dynamically fit-to-width plot SVG share exact vertical metrics)
  const svgHeight = Math.round(routineChartCfg.intervalBaseHeightPx * figureScale);
  const padTop = 14;
  const padBottom = 36;
  const yAxisWidth = 42;
  const plotHeight = svgHeight - padTop - padBottom;

  const minIntervalColPx =
    granularity === 'daily'
      ? routineChartCfg.intervalDailyMinColPx
      : routineChartCfg.intervalPeriodMinColPx;
  const effectivePlotSvgWidth = strip
    ? padLeft + padRight + itemCount * strip.colW
    : Math.max(
        routineChartCfg.minIntervalWidthPx,
        containerWidth || routineChartCfg.intervalFallbackWidthPx,
        padLeft + padRight + itemCount * minIntervalColPx
      );
  const plotWidth = Math.max(120, effectivePlotSvgWidth - padLeft - padRight);
  const colStep = itemCount > 0 ? plotWidth / itemCount : plotWidth;
  const xLabelStride = Math.max(1, Math.ceil(routineChartCfg.intervalMinLabelPx / Math.max(1, colStep)));

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || strip) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollLeft = maxScroll;
    setScrollLeft(maxScroll);
  }, [granularity, itemCount, effectivePlotSvgWidth, containerWidth]);

  // Auto-zoom Y-axis in/out to tightly fit the visible data window (similar to WHO Growth Chart)
  const yScale = useMemo(() => {
    const viewStart = scrollLeft;
    const viewEnd = scrollLeft + (containerWidth > 0 ? containerWidth : effectivePlotSvgWidth);

    const visibleValues: number[] = [];
    const allValues: number[] = [];

    const collectBucket = (
      idx: number,
      feedStats: BoxPlotStats | null,
      diaperStats: BoxPlotStats | null
    ) => {
      const colLeft = padLeft + idx * colStep;
      const colRight = colLeft + colStep;
      const isVisible = colRight >= viewStart - 1 && colLeft <= viewEnd + 1;

      if (showFeeds && feedStats) {
        allValues.push(feedStats.min, feedStats.max);
        if (isVisible) visibleValues.push(feedStats.min, feedStats.max);
      }
      if (showDiapers && diaperStats) {
        allValues.push(diaperStats.min, diaperStats.max);
        if (isVisible) visibleValues.push(diaperStats.min, diaperStats.max);
      }
    };

    if (granularity === 'daily') {
      dailySeries.forEach((b, idx) => collectBucket(idx, b.feedStats, b.diaperStats));
    } else {
      periodBuckets.forEach((p, idx) => collectBucket(idx, p.feedStats, p.diaperStats));
    }

    const activeValues = visibleValues.length > 0 ? [...visibleValues] : [...allValues];

    if (
      showFeeds &&
      targetFeedCadenceHours &&
      Number.isFinite(targetFeedCadenceHours) &&
      targetFeedCadenceHours > 0
    ) {
      activeValues.push(targetFeedCadenceHours);
    }

    if (activeValues.length === 0) {
      return computeNiceAxisScale(0, 6, {
        targetTicks: 5,
        paddingRatio: 0,
        clampMinZero: true,
        minSpan: 1,
      });
    }

    const rawMin = Math.min(...activeValues);
    const rawMax = Math.max(...activeValues);

    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 5,
      paddingRatio: 0.12,
      clampMinZero: true,
      minSpan: 0.5,
    });
  }, [
    granularity,
    dailySeries,
    periodBuckets,
    showFeeds,
    showDiapers,
    targetFeedCadenceHours,
    scrollLeft,
    containerWidth,
    effectivePlotSvgWidth,
    colStep,
  ]);

  const summaryRight = useMemo(() => {
    if (granularity === 'daily') {
      const feedAll = windowSeries.flatMap((d) => d.feedIntervalsHours);
      const diaperAll = windowSeries.flatMap((d) => d.diaperIntervalsHours);
      const parts: string[] = [];
      if (feedAll.length > 0) {
        const avg = feedAll.reduce((s, v) => s + v, 0) / feedAll.length;
        parts.push(`Feeds about ${formatHoursHm(avg)} apart`);
      }
      if (diaperAll.length > 0) {
        const avg = diaperAll.reduce((s, v) => s + v, 0) / diaperAll.length;
        parts.push(`diapers about ${formatHoursHm(avg)}`);
      }
      return parts.length > 0 ? parts.join(' · ') : 'No intervals yet';
    }
    const feedMeds = windowPeriods
      .map((p) => p.feedStats?.median)
      .filter((v): v is number => typeof v === 'number');
    const diaperMeds = windowPeriods
      .map((p) => p.diaperStats?.median)
      .filter((v): v is number => typeof v === 'number');
    const parts: string[] = [];
    if (feedMeds.length > 0) {
      const avgMed = feedMeds.reduce((s, v) => s + v, 0) / feedMeds.length;
      parts.push(`Feeds median ${formatHoursHm(avgMed)} apart`);
    }
    if (diaperMeds.length > 0) {
      const avgMed = diaperMeds.reduce((s, v) => s + v, 0) / diaperMeds.length;
      parts.push(`diapers median ${formatHoursHm(avgMed)}`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'No intervals yet';
  }, [granularity, windowSeries, windowPeriods]);

  const hoveredDaily: DailyRoutineIntervalBucket | null = useMemo(() => {
    if (granularity !== 'daily' || !activeKey) return null;
    return dailySeries.find((d) => d.date === activeKey) ?? null;
  }, [granularity, activeKey, dailySeries]);

  const hoveredPeriod: PeriodRoutineIntervalBucket | null = useMemo(() => {
    if (granularity === 'daily' || !activeKey) return null;
    return periodBuckets.find((p) => p.key === activeKey) ?? null;
  }, [granularity, activeKey, periodBuckets]);

  const hoveredDailyBadge = hoveredDaily ? getDayIndexLabel(hoveredDaily.date, birthDate) : null;
  const hoveredPeriodBadge = hoveredPeriod
    ? granularity === 'weekly'
      ? getWeekIndexLabel(hoveredPeriod.key, birthDate)
      : getMonthIndexLabel(hoveredPeriod.key, birthDate)
    : null;

  const titleLabel =
    granularity === 'daily'
      ? dailySpan === 'all'
        ? `Gaps, all ${windowSeries.length} days`
        : `${dailySpan}-day gaps`
      : granularity === 'weekly'
        ? 'Weekly gaps'
        : 'Monthly gaps';

  const yOf = (hours: number) => {
    const span = Math.max(0.0001, yScale.max - yScale.min);
    const clamped = Math.max(yScale.min, Math.min(yScale.max, hours));
    return padTop + plotHeight - ((clamped - yScale.min) / span) * plotHeight;
  };

  const hourTicks = yScale.ticks;

  // Build daily polylines for feed & diaper average intervals
  const dailyOffset = showFeeds && showDiapers ? Math.min(5, colStep * 0.1) : 0;

  const dailyFeedPathD = useMemo(() => {
    if (granularity !== 'daily' || !showFeeds) return '';
    const pts: { x: number; y: number }[] = [];
    dailySeries.forEach((b, idx) => {
      if (!b.feedStats) return;
      const cx = padLeft + idx * colStep + colStep / 2 - dailyOffset;
      pts.push({ x: cx, y: yOf(b.feedStats.mean) });
    });
    if (pts.length < 2) return '';
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  }, [granularity, showFeeds, dailySeries, colStep, dailyOffset, yScale.min, yScale.max, plotHeight]);

  const dailyDiaperPathD = useMemo(() => {
    if (granularity !== 'daily' || !showDiapers) return '';
    const pts: { x: number; y: number }[] = [];
    dailySeries.forEach((b, idx) => {
      if (!b.diaperStats) return;
      const cx = padLeft + idx * colStep + colStep / 2 + dailyOffset;
      pts.push({ x: cx, y: yOf(b.diaperStats.mean) });
    });
    if (pts.length < 2) return '';
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  }, [granularity, showDiapers, dailySeries, colStep, dailyOffset, yScale.min, yScale.max, plotHeight]);

  const toggleSeries = (series: 'feed' | 'diaper') => {
    if (series === 'feed') {
      if (showFeeds && !showDiapers) return;
      setShowFeeds((v) => !v);
    } else {
      if (showDiapers && !showFeeds) return;
      setShowDiapers((v) => !v);
    }
  };

  const renderMiniBoxPlot = (
    cx: number,
    stats: BoxPlotStats,
    boxW: number,
    accent: 'emerald' | 'sky'
  ) => {
    const fillClass =
      accent === 'emerald'
        ? 'fill-emerald-500/22 dark:fill-emerald-400/22'
        : 'fill-sky-500/22 dark:fill-sky-400/22';
    const strokeClass =
      accent === 'emerald'
        ? 'stroke-emerald-600 dark:stroke-emerald-400'
        : 'stroke-sky-600 dark:stroke-sky-400';
    const medianClass =
      accent === 'emerald'
        ? 'stroke-emerald-800 dark:stroke-emerald-200'
        : 'stroke-sky-800 dark:stroke-sky-200';
    const yQ3 = yOf(stats.q3);
    const yQ1 = yOf(stats.q1);
    const rawH = Math.abs(yQ1 - yQ3);
    const boxH = Math.max(4, rawH);
    const boxY = rawH < 4 ? yOf(stats.median) - boxH / 2 : yQ3;

    return (
      <g>
        <line
          x1={cx}
          x2={cx}
          y1={yOf(stats.max)}
          y2={yOf(stats.min)}
          className={strokeClass}
          strokeWidth={1.35}
        />
        <line
          x1={cx - boxW * 0.34}
          x2={cx + boxW * 0.34}
          y1={yOf(stats.max)}
          y2={yOf(stats.max)}
          className={strokeClass}
          strokeWidth={1.35}
          strokeLinecap="round"
        />
        <line
          x1={cx - boxW * 0.34}
          x2={cx + boxW * 0.34}
          y1={yOf(stats.min)}
          y2={yOf(stats.min)}
          className={strokeClass}
          strokeWidth={1.35}
          strokeLinecap="round"
        />
        <rect
          x={cx - boxW / 2}
          y={boxY}
          width={boxW}
          height={boxH}
          rx={3}
          className={`${fillClass} ${strokeClass}`}
          strokeWidth={1.35}
        />
        <line
          x1={cx - boxW / 2}
          x2={cx + boxW / 2}
          y1={yOf(stats.median)}
          y2={yOf(stats.median)}
          className={medianClass}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <circle
          cx={cx}
          cy={yOf(stats.mean)}
          r={2.4}
          className={`fill-white dark:fill-stone-900 ${medianClass}`}
          strokeWidth={1.3}
        />
      </g>
    );
  };

  return (
    <div className="flex flex-col justify-between h-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-700 dark:text-stone-200">
            {titleLabel}
          </span>
          <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
            · {summaryRight}
          </span>
        </div>

        {!sharedControls && <ChartControls {...controls} />}
      </div>

      {/* Details float over the chart (ChartTip.tsx); this line only says how to get them. */}
      <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
        {granularity === 'daily' ? 'Tap a day for details.' : 'Tap a period for details.'}
      </div>

      <ChartTipFrame
        activeKey={activeKey}
        action={editAction(rhythmEdit, hoveredDaily ? dayRoutineTargets(records, hoveredDaily.date, (r: RoutineRecord) => (showFeeds && isFeedRow(r)) || (showDiapers && isDiaperRow(r))) : [], 'Which record to edit?')}
        onDismiss={() => {
          setSelectedKey(null);
          setHoveredKey(null);
        }}
        tip={
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums [&>*:first-child]:basis-full [&>*:first-child]:text-xs">
        {granularity === 'daily' ? (
          hoveredDaily ? (
            <>
              <span className="font-bold text-stone-800 dark:text-stone-100">
                {formatDateWords(hoveredDaily.date)}
                {hoveredDailyBadge ? ` (${hoveredDailyBadge.full})` : ''}
              </span>
              {hoveredDaily.feedStats ? (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Feed {formatHoursHm(hoveredDaily.feedStats.mean)}{' '}
                  <span className="font-normal text-stone-500 dark:text-stone-400">
                    ({formatNum(hoveredDaily.feedStats.min)}–{formatNum(hoveredDaily.feedStats.max)}h, n={hoveredDaily.feedStats.count})
                  </span>
                </span>
              ) : (
                <span>Feed —</span>
              )}
              {hoveredDaily.diaperStats ? (
                <span className="font-semibold text-sky-700 dark:text-sky-400">
                  Diaper {formatHoursHm(hoveredDaily.diaperStats.mean)}{' '}
                  <span className="font-normal text-stone-500 dark:text-stone-400">
                    ({formatNum(hoveredDaily.diaperStats.min)}–{formatNum(hoveredDaily.diaperStats.max)}h, n={hoveredDaily.diaperStats.count})
                  </span>
                </span>
              ) : (
                <span>Diaper —</span>
              )}
            </>
          ) : (
            null
          )
        ) : hoveredPeriod ? (
          <>
            <span className="font-bold text-stone-800 dark:text-stone-100">
              {hoveredPeriod.rangeLabel}
              {hoveredPeriodBadge ? ` (${hoveredPeriodBadge.full})` : ''}
            </span>
            {hoveredPeriod.feedStats ? (
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Feed med {formatHoursHm(hoveredPeriod.feedStats.median)}{' '}
                <span className="font-normal text-stone-500 dark:text-stone-400">
                  (IQR {formatNum(hoveredPeriod.feedStats.q1)}–{formatNum(hoveredPeriod.feedStats.q3)}h, n={hoveredPeriod.feedStats.count})
                </span>
              </span>
            ) : (
              <span>Feed —</span>
            )}
            {hoveredPeriod.diaperStats ? (
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                Diaper med {formatHoursHm(hoveredPeriod.diaperStats.median)}{' '}
                <span className="font-normal text-stone-500 dark:text-stone-400">
                  (IQR {formatNum(hoveredPeriod.diaperStats.q1)}–{formatNum(hoveredPeriod.diaperStats.q3)}h, n={hoveredPeriod.diaperStats.count})
                </span>
              </span>
            ) : (
              <span>Diaper —</span>
            )}
          </>
        ) : (
          null
        )}
        <LoggedByTipLine records={records} periodKey={granularity === 'daily' ? hoveredDaily?.date : hoveredPeriod?.key} granularity={granularity} kind="both" />
          </div>
        }
      >
      {/* Unified Interactive SVG Canvas: Pinned auto-zoom Y-axis + Horizontally scrollable plot */}
      <div className="w-full flex items-start">
        {/* Always-visible pinned Y-axis */}
        <svg
          width={yAxisWidth}
          height={svgHeight}
          viewBox={`0 0 ${yAxisWidth} ${svgHeight}`}
          className="shrink-0 block select-none"
          aria-hidden="true"
        >
          <line
            x1={yAxisWidth - 0.5}
            x2={yAxisWidth - 0.5}
            y1={padTop}
            y2={padTop + plotHeight}
            className="stroke-stone-200 dark:stroke-stone-800"
            strokeWidth={1}
          />
          {hourTicks.map((tick) => {
            const y = yOf(tick);
            return (
              <g key={`yaxis-${tick}`}>
                <line
                  x1={yAxisWidth - 4}
                  x2={yAxisWidth}
                  y1={y}
                  y2={y}
                  className="stroke-stone-300 dark:stroke-stone-700"
                  strokeWidth={1}
                />
                <text
                  x={yAxisWidth - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-stone-400 dark:fill-stone-500 text-[0.5625rem] font-mono tabular-nums"
                >
                  {formatCompactNumber(tick, yScale.decimals)}h
                </text>
              </g>
            );
          })}
        </svg>

        {/* Horizontally scrollable plot area (1:1 vertically aligned with pinned Y-axis) */}
        <div
          ref={scrollRef}
          {...(strip?.handlers ?? {})}
          onScroll={(e) => {
            setScrollLeft(e.currentTarget.scrollLeft);
            strip?.handlers.onScroll?.();
          }}
          className={`flex-1 min-w-0 overflow-x-auto pb-1 ${strip ? 'overscroll-x-contain scrollbar-none select-none' : ''}`}
        >
          <svg
            width={effectivePlotSvgWidth}
            height={svgHeight}
            viewBox={`0 0 ${effectivePlotSvgWidth} ${svgHeight}`}
            className="block select-none"
            role="img"
            aria-label="Feeding and diaper time interval trend chart in hours"
          >
            {/* Horizontal gridlines synced 1:1 with pinned Y-axis ticks */}
            {hourTicks.map((tick) => {
              const y = yOf(tick);
              return (
                <line
                  key={`grid-${tick}`}
                  x1={0}
                  x2={effectivePlotSvgWidth - padRight}
                  y1={y}
                  y2={y}
                  className="stroke-stone-200/80 dark:stroke-stone-800"
                  strokeWidth={1}
                />
              );
            })}

            {/* Optional target feed cadence reference line */}
            {showFeeds &&
              targetFeedCadenceHours &&
              targetFeedCadenceHours >= yScale.min &&
              targetFeedCadenceHours <= yScale.max && (
                <line
                  x1={0}
                  x2={effectivePlotSvgWidth - padRight}
                  y1={yOf(targetFeedCadenceHours)}
                  y2={yOf(targetFeedCadenceHours)}
                  className="stroke-pink-500/80 dark:stroke-pink-400/80"
                  strokeWidth={1.25}
                  strokeDasharray="4 3"
                />
              )}

          {granularity === 'daily' ? (
            <>
              {/* Interactive day columns & range whiskers */}
              {dailySeries.map((bucket, idx) => {
                const cx = padLeft + idx * colStep + colStep / 2;
                const isSelected = activeKey === bucket.date;
                // Today is marked in every Rhythms chart (owner, Dec 18 2026).
              const isToday = bucket.date === formatLocalYMD(new Date());
              const dayLabel = isToday ? 'Today' : formatChartDay(bucket.date);
                const dayBadge = getDayIndexLabel(bucket.date, birthDate);
                const feedX = cx - dailyOffset;
                const diaperX = cx + dailyOffset;

                return (
                  <g
                    key={bucket.date}
                    data-tip-key={bucket.date}
                    className="cursor-pointer"
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse') setHoveredKey(bucket.date);
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') setHoveredKey(null);
                    }}
                    onClick={() => {
                      if (strip?.dragged.current) return;
                      handleToggleSelectKey(bucket.date);
                    }}
                  >
                    <rect
                      x={padLeft + idx * colStep + 2}
                      y={padTop - 4}
                      width={Math.max(0, colStep - 4)}
                      height={plotHeight + 8}
                      rx={6}
                      className={
                        isSelected
                          ? 'fill-stone-900/5 dark:fill-white/8'
                          : isToday
                            ? 'fill-emerald-500/10 dark:fill-emerald-400/12'
                            : 'fill-transparent'
                      }
                    />

                    {/* Subtle min–max range bar for Feeding interval */}
                    {showFeeds && bucket.feedStats && bucket.feedStats.max > bucket.feedStats.min && (
                      <line
                        x1={feedX}
                        x2={feedX}
                        y1={yOf(bucket.feedStats.max)}
                        y2={yOf(bucket.feedStats.min)}
                        className="stroke-emerald-500/40 dark:stroke-emerald-400/40"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                      />
                    )}

                    {/* Subtle min–max range bar for Diaper interval */}
                    {showDiapers &&
                      bucket.diaperStats &&
                      bucket.diaperStats.max > bucket.diaperStats.min && (
                        <line
                          x1={diaperX}
                          x2={diaperX}
                          y1={yOf(bucket.diaperStats.max)}
                          y2={yOf(bucket.diaperStats.min)}
                          className="stroke-sky-500/40 dark:stroke-sky-400/40"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                        />
                      )}

                    {/* X-axis date + day index badge (auto-thinned to fit viewing width) */}
                    {((dailySeries.length - 1 - idx) % xLabelStride === 0 || isSelected || isToday) && (
                      <>
                        <text
                          x={cx}
                          y={svgHeight - 19}
                          textAnchor="middle"
                          className={`text-[0.5625rem] font-mono ${
                            isSelected
                              ? 'fill-stone-900 dark:fill-white font-bold'
                              : isToday
                                ? 'fill-emerald-700 dark:fill-emerald-400 font-bold'
                                : 'fill-stone-400 dark:fill-stone-500'
                          }`}
                        >
                          {dayLabel}
                        </text>
                        <text
                          x={cx}
                          y={svgHeight - 7}
                          textAnchor="middle"
                          className={`text-[0.5312rem] font-mono font-semibold ${
                            isSelected
                              ? 'fill-stone-800 dark:fill-stone-100'
                              : 'fill-emerald-700/75 dark:fill-emerald-400/75'
                          }`}
                        >
                          {dayBadge ? dayBadge.short : '—'}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Connected trend lines */}
              {dailyFeedPathD && (
                <path
                  d={dailyFeedPathD}
                  fill="none"
                  className="pointer-events-none stroke-emerald-600 dark:stroke-emerald-400"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {dailyDiaperPathD && (
                <path
                  d={dailyDiaperPathD}
                  fill="none"
                  className="pointer-events-none stroke-sky-600 dark:stroke-sky-400"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Daily average interval markers */}
              {dailySeries.map((bucket, idx) => {
                const cx = padLeft + idx * colStep + colStep / 2;
                const isSelected = activeKey === bucket.date;
                const feedX = cx - dailyOffset;
                const diaperX = cx + dailyOffset;
                return (
                  <g key={`dots-${bucket.date}`} className="pointer-events-none">
                    {showFeeds && bucket.feedStats && (
                      <circle
                        cx={feedX}
                        cy={yOf(bucket.feedStats.mean)}
                        r={isSelected ? 4.4 : 3.1}
                        className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-stone-900"
                        strokeWidth={1.5}
                      />
                    )}
                    {showDiapers && bucket.diaperStats && (
                      <circle
                        cx={diaperX}
                        cy={yOf(bucket.diaperStats.mean)}
                        r={isSelected ? 4.4 : 3.1}
                        className="fill-sky-600 dark:fill-sky-400 stroke-white dark:stroke-stone-900"
                        strokeWidth={1.5}
                      />
                    )}
                  </g>
                );
              })}
            </>
          ) : (
            /* Weekly & Monthly paired side-by-side box plots */
            periodBuckets.map((period, idx) => {
              const cx = padLeft + idx * colStep + colStep / 2;
              const isSelected = activeKey === period.key;
              // This week or month is marked like today (owner, Dec 18 2026).
              const isCurrent = isCurrentPeriodKey(period.key);
              const subBadge =
                granularity === 'weekly'
                  ? getWeekIndexLabel(period.key, birthDate)?.short
                  : getMonthIndexLabel(period.key, birthDate)?.short;
              const bothShown = showFeeds && showDiapers;
              const pairBoxW = bothShown
                ? Math.max(4, Math.min(18, colStep * 0.28))
                : Math.max(6, Math.min(24, colStep * 0.42));
              const pairOffset = bothShown ? pairBoxW * 0.62 : 0;

              return (
                <g
                  key={period.key}
                  data-tip-key={period.key}
                  className="cursor-pointer"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(period.key);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredKey(null);
                  }}
                  onClick={() => {
                    if (strip?.dragged.current) return;
                    handleToggleSelectKey(period.key);
                  }}
                >
                  <rect
                    x={padLeft + idx * colStep + 2}
                    y={padTop - 4}
                    width={Math.max(0, colStep - 4)}
                    height={plotHeight + 8}
                    rx={6}
                    className={
                      isSelected
                        ? 'fill-stone-900/5 dark:fill-white/8'
                        : isCurrent
                          ? 'fill-emerald-500/10 dark:fill-emerald-400/12'
                          : 'fill-transparent'
                    }
                  />

                  {showFeeds && period.feedStats ? (
                    renderMiniBoxPlot(cx - pairOffset, period.feedStats, pairBoxW, 'emerald')
                  ) : showFeeds && !showDiapers ? (
                    <line
                      x1={cx - 5}
                      x2={cx + 5}
                      y1={padTop + plotHeight - 2}
                      y2={padTop + plotHeight - 2}
                      className="stroke-stone-300 dark:stroke-stone-700"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    />
                  ) : null}

                  {showDiapers && period.diaperStats ? (
                    renderMiniBoxPlot(cx + pairOffset, period.diaperStats, pairBoxW, 'sky')
                  ) : showDiapers && !showFeeds ? (
                    <line
                      x1={cx - 5}
                      x2={cx + 5}
                      y1={padTop + plotHeight - 2}
                      y2={padTop + plotHeight - 2}
                      className="stroke-stone-300 dark:stroke-stone-700"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    />
                  ) : null}

                  {bothShown && !period.feedStats && !period.diaperStats && (
                    <line
                      x1={cx - 5}
                      x2={cx + 5}
                      y1={padTop + plotHeight - 2}
                      y2={padTop + plotHeight - 2}
                      className="stroke-stone-300 dark:stroke-stone-700"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    />
                  )}

                  {((periodBuckets.length - 1 - idx) % xLabelStride === 0 || isSelected || isCurrent) && (
                    <>
                      <text
                        x={cx}
                        y={svgHeight - 19}
                        textAnchor="middle"
                        className={`text-[0.5625rem] font-mono ${
                          isSelected
                            ? 'fill-stone-900 dark:fill-white font-bold'
                            : isCurrent
                              ? 'fill-emerald-700 dark:fill-emerald-400 font-bold'
                              : 'fill-stone-400 dark:fill-stone-500'
                        }`}
                      >
                        {period.label}
                      </text>
                      {subBadge && (
                        <text
                          x={cx}
                          y={svgHeight - 7}
                          textAnchor="middle"
                          className={`text-[0.5312rem] font-mono font-semibold ${
                            isSelected
                              ? 'fill-stone-800 dark:fill-stone-100'
                              : 'fill-emerald-700/75 dark:fill-emerald-400/75'
                          }`}
                        >
                          {subBadge}
                        </text>
                      )}
                    </>
                  )}
                </g>
              );
            })
          )}
          </svg>
        </div>
      </div>
      </ChartTipFrame>

      {/* Interactive Legend */}
      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-[0.625rem] text-stone-500 dark:text-stone-400">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => toggleSeries('feed')}
            className={`inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
              showFeeds ? 'opacity-100 font-semibold text-stone-700 dark:text-stone-200' : 'opacity-40'
            }`}
            title="Toggle feeding interval series"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
            <span>Feed interval</span>
          </button>
          <button
            type="button"
            onClick={() => toggleSeries('diaper')}
            className={`inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${
              showDiapers ? 'opacity-100 font-semibold text-stone-700 dark:text-stone-200' : 'opacity-40'
            }`}
            title="Toggle diaper interval series"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500 dark:bg-sky-400" />
            <span>Diaper interval</span>
          </button>
          <span className="text-stone-500 dark:text-stone-400">
            {granularity === 'daily' ? 'Dots = avg · Bars = min–max' : 'Boxes = IQR · Line = med · Dot = avg'}
          </span>
        </div>

        {targetFeedCadenceHours && targetFeedCadenceHours > 0 && (
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <span className="w-3.5 border-t-[1.5px] border-dashed border-pink-500 dark:border-pink-400" />
            <span>Target feed cadence: {formatHoursHm(targetFeedCadenceHours)}</span>
          </span>
        )}
      </div>
    </div>
  );
};

/** Feed holds milk and meals, with a Milk / Meals / Both switch while the baby has both. */
type TrendTab = 'day' | 'feed' | 'diapers' | 'sleep' | 'medicine' | 'gaps';
const TREND_TABS: Array<{ value: TrendTab; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'feed', label: 'Feed' },
  { value: 'diapers', label: 'Diapers' },
  { value: 'sleep', label: 'Sleep' },
  { value: 'medicine', label: 'Medicine' },
  { value: 'gaps', label: 'Gaps' },
];


interface MilkDayPanelProps {
  activeMilkDate: string;
  focusDate: string;
  todayStr: string;
  forecastDate: string;
  birthDate: string | null;
  routineInsights: RoutineInterpretation;
  routineBucketMap: Map<string, DailyRoutineBucket>;
  resolveWeightForDate: (date: string) => ResolvedDailyWeight | null;
  feedsPerDay: number;
  resolvedNextFeed: NextFeedRecommendation | null;
  feedsLeftToday: number | null;
  /** top = totals and targets (stays still), bar = the intake bar (scrolls sideways with the days). */
  part: 'top' | 'bar';
  /** Bars join into one strip across the days; only the oldest day's bar rounds its left end. */
  roundLeft?: boolean;
  /** Hand changes to this day's planned feeds (today and the forecast day only). */
  planEdits?: MilkPlanEdit[];
  /** Tap a logged slice of the bar: edit that feed. */
  onPickLoggedFeed?: (entry: DailyFeedEntry) => void;
  /** Tap a planned slice of the bar: change that planned feed. */
  onPickPlannedFeed?: (pick: PlannedFeedPick) => void;
}

/** A planned feed tapped on the Milk intake bar. */
export interface PlannedFeedPick {
  date: string;
  time: string;
  volumeMl: number;
  edited: boolean;
  /** Planned feeds must come after this time (HH:MM) on the day; null = any time. */
  afterTime: string | null;
  /** True on the next-day forecast. */
  forecast: boolean;
}

type ProjectedBarPlan = {
  projectedEndMl: number;
  boundariesMl: number[];
  projectedFeedCount: number;
  segments: Array<ProjectedFeedSegment & { atMs: number | null; edited: boolean }>;
};

/** One day of the Milk intake card. The card lays these side by side in a sideways scroller. */
const MilkDayPanel = React.memo(function MilkDayPanel({
  activeMilkDate,
  focusDate,
  todayStr,
  forecastDate,
  birthDate,
  routineInsights,
  routineBucketMap,
  resolveWeightForDate,
  feedsPerDay,
  resolvedNextFeed,
  feedsLeftToday,
  part,
  roundLeft = false,
  planEdits,
  onPickLoggedFeed,
  onPickPlannedFeed,
}: MilkDayPanelProps) {
  // Per-day Milk Intake bucket & weight-resolved target calculations for activeMilkDate
  const milkBucket = useMemo<DailyRoutineBucket>(() => {
    if (activeMilkDate === focusDate) return routineInsights.todayBucket;
    return (
      routineBucketMap.get(activeMilkDate) ?? {
        date: activeMilkDate,
        ebmMl: 0,
        formulaMl: 0,
        totalMl: 0,
        feedCount: 0,
        feedEntries: [],
        breastfeedCount: 0,
        breastfeedMin: 0,
        breastfeedEntries: [],
        totalDurationMin: 0,
        avgDurationMin: null,
        wetDiapers: 0,
        dirtyDiapers: 0,
        mixedDiapers: 0,
        totalDiapers: 0,
        stoolByColour: {},
      }
    );
  }, [activeMilkDate, focusDate, routineInsights.todayBucket, routineBucketMap]);

  const milkTargets = useMemo(() => {
    if (activeMilkDate === focusDate) {
      return {
        eligible: routineInsights.milkTargetEligible,
        estimatedTargetMl: routineInsights.estimatedTargetMl,
        targetMinMl: routineInsights.targetMinMl,
        targetMaxMl: routineInsights.targetMaxMl,
        recommendedFeedMl: routineInsights.recommendedFeedMl,
        perFeedMinMl: routineInsights.perFeedMinMl,
        perFeedMaxMl: routineInsights.perFeedMaxMl,
      };
    }

    const eligible = isMilkTargetEligibleOnDate(activeMilkDate, birthDate);
    if (!eligible) {
      return {
        eligible: false,
        estimatedTargetMl: null,
        targetMinMl: null,
        targetMaxMl: null,
        recommendedFeedMl: null,
        perFeedMinMl: null,
        perFeedMaxMl: null,
      };
    }

    const resolvedWeight = resolveWeightForDate(activeMilkDate);
    if (!resolvedWeight || !Number.isFinite(resolvedWeight.weightKg) || resolvedWeight.weightKg <= 0) {
      return {
        eligible: true,
        estimatedTargetMl: null,
        targetMinMl: null,
        targetMaxMl: null,
        recommendedFeedMl: null,
        perFeedMinMl: null,
        perFeedMaxMl: null,
      };
    }

    const safeFeeds =
      Number.isFinite(feedsPerDay) && feedsPerDay > 0
        ? feedsPerDay
        : DEFAULT_MILK_FORMULA.feedsPerDay;
    // Same rules as today's target (daily cap, toddler range): src/utils/milkTargets.ts.
    const range = computeDailyMilkRange({
      weightKg: resolvedWeight.weightKg,
      ageDays: ageDaysOnDate(activeMilkDate, birthDate),
      minRateMlPerKg: routineInsights.minRateMlPerKg,
      maxRateMlPerKg: routineInsights.maxRateMlPerKg,
      targetPct: milkTargetPct(
        routineInsights.minRateMlPerKg,
        routineInsights.maxRateMlPerKg,
        routineInsights.effectiveTargetMlPerKg
      ),
    });
    if (!range) {
      return {
        eligible: true,
        estimatedTargetMl: null,
        targetMinMl: null,
        targetMaxMl: null,
        recommendedFeedMl: null,
        perFeedMinMl: null,
        perFeedMaxMl: null,
      };
    }
    const targetMinMl = range.minMl;
    const targetMaxMl = range.maxMl;
    const estimatedTargetMl = range.targetMl;
    return {
      eligible: true,
      estimatedTargetMl,
      targetMinMl,
      targetMaxMl,
      recommendedFeedMl: Math.round(estimatedTargetMl / safeFeeds),
      perFeedMinMl: Math.round(targetMinMl / safeFeeds),
      perFeedMaxMl: Math.round(targetMaxMl / safeFeeds),
    };
  }, [
    activeMilkDate,
    focusDate,
    birthDate,
    resolveWeightForDate,
    feedsPerDay,
    routineInsights.milkTargetEligible,
    routineInsights.estimatedTargetMl,
    routineInsights.targetMinMl,
    routineInsights.targetMaxMl,
    routineInsights.recommendedFeedMl,
    routineInsights.perFeedMinMl,
    routineInsights.perFeedMaxMl,
    routineInsights.minRateMlPerKg,
    routineInsights.maxRateMlPerKg,
    routineInsights.effectiveTargetMlPerKg,
    routineInsights.dailyTargetSource,
  ]);

  const totalMl = milkBucket.totalMl;
  const ebmMl = milkBucket.ebmMl;
  const formulaMl = milkBucket.formulaMl;
  const milkEbmSharePct = totalMl > 0 ? Math.round((ebmMl / totalMl) * 100) : 0;
  const milkFormulaSharePct = totalMl > 0 ? 100 - milkEbmSharePct : 0;
  const targetMl = milkTargets.estimatedTargetMl;
  const milkTargetProgressPct =
    targetMl !== null && targetMl > 0
      ? Math.min(200, Math.round((totalMl / targetMl) * 100))
      : null;
  const gapMl = targetMl !== null && targetMl > 0 ? targetMl - totalMl : null;
  const showProjectedForMilkDay = activeMilkDate === todayStr;
  const autoProjectedPlan = useMemo(
    () =>
      showProjectedForMilkDay
        ? computeProjectedFeedPlan(
            totalMl,
            targetMl,
            milkTargets.recommendedFeedMl,
            feedsLeftToday,
            milkTargets.perFeedMaxMl
          )
        : { projectedEndMl: totalMl, boundariesMl: [], projectedFeedCount: 0, segments: [] },
    [showProjectedForMilkDay, totalMl, targetMl, milkTargets.recommendedFeedMl, milkTargets.perFeedMaxMl, feedsLeftToday]
  );

  // Last feed logged on this day (local ms): planned feeds changed by hand count only after it.
  const lastLoggedFeedMs = useMemo(() => {
    let last: number | null = null;
    const times = [
      ...(milkBucket.feedEntries ?? []).map((e) => e.time),
      ...(milkBucket.breastfeedEntries ?? []).map((e) => e.time),
    ];
    for (const t of times) {
      const ms = t ? planTimeMs(activeMilkDate, t) : null;
      if (ms !== null && (last === null || ms > last)) last = ms;
    }
    return last;
  }, [milkBucket.feedEntries, milkBucket.breastfeedEntries, activeMilkDate]);
  const earliestPlanMs =
    lastLoggedFeedMs !== null ? lastLoggedFeedMs + FEED_SESSION_MERGE_GAP_MIN * 60_000 : null;
  // Hand changes still ahead (a change near a feed logged since is taken as that feed).
  const activePlanEdits = useMemo(
    () =>
      showProjectedForMilkDay
        ? (planEdits ?? []).filter((e) => {
            const ms = planTimeMs(activeMilkDate, e.time);
            return ms !== null && (earliestPlanMs === null || ms > earliestPlanMs);
          })
        : [],
    [showProjectedForMilkDay, planEdits, activeMilkDate, earliestPlanMs]
  );

  // Today's remaining feeds: the suggested ones with the hand changes (tap a projected slice).
  const projectedBarPlan = useMemo((): ProjectedBarPlan => {
    const firstMs = resolvedNextFeed?.recommendedTimestampMs ?? null;
    if (!showProjectedForMilkDay || !resolvedNextFeed || firstMs === null) {
      return { ...autoProjectedPlan, segments: autoProjectedPlan.segments.map((seg) => ({ ...seg, atMs: null, edited: false })) };
    }
    const stepMs = Math.max(FEED_SESSION_MERGE_GAP_MIN, resolvedNextFeed.subsequentIntervalMin) * 60_000;
    const suggested = autoProjectedPlan.segments.map((seg, idx) => ({ atMs: firstMs + idx * stepMs, volumeMl: seg.volumeMl }));
    const planned = applyMilkPlanEdits(
      suggested,
      activePlanEdits,
      activeMilkDate,
      Math.max(0, autoProjectedPlan.projectedEndMl - totalMl),
      {
        replaceWithinMin: APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin,
        maxPerFeedMl: milkTargets.perFeedMaxMl,
      }
    );
    const segments: ProjectedBarPlan['segments'] = [];
    const boundariesMl: number[] = [];
    let cursor = Math.max(0, totalMl);
    planned.forEach((slot, idx) => {
      const startMl = cursor;
      cursor += slot.volumeMl;
      if (idx < planned.length - 1) boundariesMl.push(cursor);
      segments.push({ startMl, endMl: cursor, volumeMl: slot.volumeMl, atMs: slot.atMs, edited: slot.edited });
    });
    return { projectedEndMl: cursor, boundariesMl, projectedFeedCount: segments.length, segments };
  }, [showProjectedForMilkDay, resolvedNextFeed, autoProjectedPlan, activePlanEdits, activeMilkDate, totalMl, milkTargets.perFeedMaxMl]);

  // Planned feeds changed by hand can go past the target: the bar then makes room for them.
  const progressScaleMax =
    targetMl !== null && targetMl > 0
      ? Math.max(targetMl, totalMl, projectedBarPlan.projectedEndMl)
      : Math.max(1, totalMl);
  const ebmBarPct =
    targetMl !== null && targetMl > 0
      ? Math.min(100, (ebmMl / progressScaleMax) * 100)
      : milkEbmSharePct;
  const formulaBarPct =
    targetMl !== null && targetMl > 0
      ? Math.min(Math.max(0, 100 - ebmBarPct), (formulaMl / progressScaleMax) * 100)
      : milkFormulaSharePct;
  const targetMarkerPct =
    targetMl !== null && targetMl > 0 && progressScaleMax > targetMl
      ? Math.round((targetMl / progressScaleMax) * 100)
      : null;

  const loggedBarBoundariesMl = useMemo(
    () => computeLoggedFeedBoundariesMl(milkBucket.feedEntries, totalMl),
    [milkBucket.feedEntries, totalMl]
  );


  const barFeedTimeMarkers = useMemo(() => {
    interface BarTimeMarker {
      id: string;
      kind: 'actual' | 'projected';
      timeLabel: string;
      tooltip: string;
      anchorPct: number;
      row: 'top' | 'bottom';
      isDue: boolean;
      edited?: boolean;
    }

    const raw: Array<Omit<BarTimeMarker, 'row'>> = [];

    // 1. Actual logged feeds positioned at each feed slice midpoint
    let cumMl = 0;
    const entries = milkBucket.feedEntries ?? [];
    entries.forEach((entry, idx) => {
      const vol = Math.max(0, entry.totalMl);
      if (vol <= 0) return;
      const startMl = cumMl;
      const endMl = cumMl + vol;
      cumMl = endMl;
      const anchorPct = Math.max(1, Math.min(99, (((startMl + endMl) / 2) / progressScaleMax) * 100));
      const cleanTime = entry.time ? entry.time.slice(0, 5) : '';
      if (!cleanTime) return;
      raw.push({
        id: `actual-${idx}-${cleanTime}`,
        kind: 'actual',
        timeLabel: cleanTime,
        tooltip: (() => {
          const by = loggedByText(entry.loggedBy ?? []);
          return `Logged feed #${idx + 1} · ${cleanTime} (${vol} mL)${by ? ` · ${by}` : ''}`;
        })(),
        anchorPct,
        isDue: false,
      });
    });

    // 2. Projected remaining feeds aligned with Next Feed suggestion & formula cadence
    const canShowProjectedTimes =
      showProjectedForMilkDay &&
      projectedBarPlan.segments.length > 0 &&
      resolvedNextFeed !== null;

    if (canShowProjectedTimes && resolvedNextFeed) {
      projectedBarPlan.segments.forEach((seg, idx) => {
        if (seg.atMs === null) return;
        const d = new Date(seg.atMs);
        const dateYmd = formatLocalYMD(d);
        const hhmm =
          !seg.edited && seg.atMs === resolvedNextFeed.recommendedTimestampMs
            ? resolvedNextFeed.recommendedTime
            : formatLocalHHMM(d);
        const crossesNextDay = dateYmd > activeMilkDate;
        const anchorPct = Math.max(
          1,
          Math.min(99, (((seg.startMl + seg.endMl) / 2) / progressScaleMax) * 100)
        );
        raw.push({
          id: `proj-${idx}-${hhmm}`,
          kind: 'projected',
          timeLabel: hhmm,
          tooltip: `${seg.edited ? 'Planned' : 'Projected'} feed #${idx + 1} · ${crossesNextDay ? `${formatDateWords(dateYmd)} ` : ''}${hhmm} (~${seg.volumeMl} mL)`,
          anchorPct,
          isDue: !seg.edited && seg.atMs === resolvedNextFeed.recommendedTimestampMs && resolvedNextFeed.isDue,
          edited: seg.edited,
        });
      });
    }

    // Alternate labels up (top) and down (bottom) across actual -> projected feeds
    const markers: BarTimeMarker[] = raw.map((item, idx) => ({
      ...item,
      row: idx % 2 === 0 ? 'top' : 'bottom',
    }));

    const topLayout = layoutRowLabelPositions(
      markers.filter((m) => m.row === 'top').map((m) => ({ id: m.id, anchorPct: m.anchorPct })),
      APP_CONFIG.charts.milkIntakeBar.timeLabelMinGapPct
    );
    const bottomLayout = layoutRowLabelPositions(
      markers.filter((m) => m.row === 'bottom').map((m) => ({ id: m.id, anchorPct: m.anchorPct })),
      APP_CONFIG.charts.milkIntakeBar.timeLabelMinGapPct
    );

    return markers.map((m) => ({
      ...m,
      labelPct: (m.row === 'top' ? topLayout.get(m.id) : bottomLayout.get(m.id)) ?? m.anchorPct,
    }));
  }, [
    milkBucket.feedEntries,
    showProjectedForMilkDay,
    activeMilkDate,
    progressScaleMax,
    projectedBarPlan.segments,
    resolvedNextFeed,
  ]);

  const topBarMarkers = useMemo(
    () => barFeedTimeMarkers.filter((m) => m.row === 'top'),
    [barFeedTimeMarkers]
  );
  const bottomBarMarkers = useMemo(
    () => barFeedTimeMarkers.filter((m) => m.row === 'bottom'),
    [barFeedTimeMarkers]
  );

  const barVolumeSegments = useMemo(() => {
    const segs: Array<{
      id: string;
      kind: 'actual' | 'projected';
      /** Index in feedEntries (actual) or projectedBarPlan.segments (projected). */
      index: number;
      volumeMl: number;
      leftPct: number;
      widthPct: number;
    }> = [];

    let cumMl = 0;
    const entries = milkBucket.feedEntries ?? [];
    entries.forEach((entry, idx) => {
      const vol = Math.max(0, entry.totalMl);
      if (vol <= 0) return;
      const startMl = cumMl;
      const endMl = cumMl + vol;
      cumMl = endMl;
      const leftPct = (startMl / progressScaleMax) * 100;
      const widthPct = ((endMl - startMl) / progressScaleMax) * 100;
      segs.push({
        id: `vol-actual-${idx}`,
        kind: 'actual',
        index: idx,
        volumeMl: Math.round(vol),
        leftPct,
        widthPct,
      });
    });

    projectedBarPlan.segments.forEach((seg, idx) => {
      if (seg.volumeMl <= 0) return;
      const leftPct = (seg.startMl / progressScaleMax) * 100;
      const widthPct = ((seg.endMl - seg.startMl) / progressScaleMax) * 100;
      segs.push({
        id: `vol-proj-${idx}`,
        kind: 'projected',
        index: idx,
        volumeMl: Math.round(seg.volumeMl),
        leftPct,
        widthPct,
      });
    });

    return segs;
  }, [milkBucket.feedEntries, progressScaleMax, projectedBarPlan.segments]);

  const loggedFillTotalPct = Math.min(100, ebmBarPct + formulaBarPct);
  const projectedBarWidthPct =
    projectedBarPlan.projectedFeedCount > 0 && targetMl !== null && targetMl > 0
      ? Math.max(0, Math.min(100, (projectedBarPlan.projectedEndMl / progressScaleMax) * 100) - loggedFillTotalPct)
      : 0;

  const isForecastDay = activeMilkDate === forecastDate;
  const milkForecast = useMemo(
    () =>
      isForecastDay
        ? computeMilkForecast(routineBucketMap, todayStr, {
            targetMl: routineInsights.estimatedTargetMl,
            feedsPerDay,
            perFeedMinMl: routineInsights.perFeedMinMl,
            perFeedMaxMl: routineInsights.perFeedMaxMl,
            usualFeedMl: routineInsights.recommendedFeedMl,
            rollingPaceMl: resolvedNextFeed?.rollingPaceMl ?? null,
            outputBoostPct: resolvedNextFeed?.output?.boostPct ?? null,
            projectedTodayMl:
              resolvedNextFeed && resolvedNextFeed.recommendedDate === todayStr
                ? resolvedNextFeed.projectedDayTotalMl
                : null,
          })
        : null,
    [
      isForecastDay,
      routineBucketMap,
      todayStr,
      routineInsights.estimatedTargetMl,
      routineInsights.perFeedMinMl,
      routineInsights.perFeedMaxMl,
      routineInsights.recommendedFeedMl,
      resolvedNextFeed,
      feedsPerDay,
    ]
  );
  const forecastPlan = useMemo(
    () =>
      milkForecast
        ? planForecastFeeds(
            milkForecast,
            resolvedNextFeed?.recommendedTimestampMs ?? null,
            resolvedNextFeed
              ? Math.max(FEED_SESSION_MERGE_GAP_MIN, resolvedNextFeed.subsequentIntervalMin)
              : null
          )
        : { feeds: [], feedCount: 0, perFeedMl: 0 },
    [milkForecast, resolvedNextFeed]
  );

  // The forecast day's feeds with the hand changes (tap a forecast slice); totals follow them.
  const plannedForecast = useMemo(() => {
    if (!milkForecast || !planEdits || planEdits.length === 0 || !isForecastDay) {
      return { forecast: milkForecast, feeds: forecastPlan.feeds };
    }
    const suggested = forecastPlan.feeds
      .map((f) => ({ atMs: planTimeMs(activeMilkDate, f.time), volumeMl: f.volumeMl }))
      .filter((f): f is { atMs: number; volumeMl: number } => f.atMs !== null);
    const planned = applyMilkPlanEdits(suggested, planEdits, activeMilkDate, milkForecast.totalMl, {
      replaceWithinMin: APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin,
      maxPerFeedMl: routineInsights.perFeedMaxMl,
      roundTo: 5,
    });
    const feeds = planned.map((p) => ({ time: formatLocalHHMM(new Date(p.atMs)), volumeMl: p.volumeMl, edited: p.edited }));
    const totalMl = Math.round(feeds.reduce((sum, f) => sum + f.volumeMl, 0));
    const ebmShare = milkForecast.totalMl > 0 ? milkForecast.ebmMl / milkForecast.totalMl : 0;
    const ebmMl = Math.round(totalMl * ebmShare);
    return {
      forecast: { ...milkForecast, totalMl, ebmMl, formulaMl: Math.max(0, totalMl - ebmMl), feedCount: feeds.length },
      feeds,
    };
  }, [milkForecast, planEdits, isForecastDay, forecastPlan.feeds, activeMilkDate, routineInsights.perFeedMaxMl]);

  if (part === 'bar' && isForecastDay) {
    return (
      <MilkForecastPanel
        part="bar"
        forecast={plannedForecast.forecast}
        feeds={plannedForecast.feeds}
        feedCount={plannedForecast.feeds.length || forecastPlan.feedCount}
        onPickFeed={
          onPickPlannedFeed && plannedForecast.forecast
            ? (f) =>
                onPickPlannedFeed({
                  date: activeMilkDate,
                  time: f.time,
                  volumeMl: f.volumeMl,
                  edited: Boolean(f.edited),
                  afterTime: null,
                  forecast: true,
                })
            : undefined
        }
        perFeedMl={forecastPlan.perFeedMl}
        targetMl={milkTargets.estimatedTargetMl}
        targetMinMl={milkTargets.targetMinMl}
        targetMaxMl={milkTargets.targetMaxMl}
      />
    );
  }

  return (
    <>
      {part === 'top' && (
      <div>
        {isForecastDay ? (
          <MilkForecastPanel
            part="top"
            forecast={plannedForecast.forecast}
            feeds={plannedForecast.feeds}
            feedCount={plannedForecast.feeds.length || forecastPlan.feedCount}
            perFeedMl={forecastPlan.perFeedMl}
            targetMl={milkTargets.estimatedTargetMl}
            targetMinMl={milkTargets.targetMinMl}
            targetMaxMl={milkTargets.targetMaxMl}
            perFeedTargetMl={milkTargets.recommendedFeedMl}
            perFeedMinMl={milkTargets.perFeedMinMl}
            perFeedMaxMl={milkTargets.perFeedMaxMl}
            feedsPerDay={feedsPerDay}
          />
        ) : (<>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mt-2">
          <div className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
            {totalMl}{' '}
            <span className="text-base font-bold font-sans text-stone-400">mL</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
            {targetMl !== null && targetMl > 0 && (
              <span>
                Recommended{' '}
                <strong className="text-stone-800 dark:text-stone-200">{targetMl} mL</strong>
              </span>
            )}
            {milkTargetProgressPct !== null && (
              <span className="text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400">
                {milkTargetProgressPct}%
              </span>
            )}
            {milkTargets.targetMinMl && milkTargets.targetMaxMl && (
              <span className="text-[0.6875rem]">
                Range {milkTargets.targetMinMl}–{milkTargets.targetMaxMl} mL
              </span>
            )}
          </div>
        </div>

        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
          EBM:{' '}
          <strong className="font-mono text-emerald-700 dark:text-emerald-400">
            {ebmMl} mL
          </strong>
          {' · '}
          Formula:{' '}
          <strong className="font-mono text-amber-700 dark:text-amber-400">
            {formulaMl} mL
          </strong>
          {' · '}
          <strong className="font-mono text-stone-700 dark:text-stone-200">
            {milkBucket.feedCount}
          </strong>{' '}
          feed{milkBucket.feedCount === 1 ? '' : 's'}
          {milkBucket.breastfeedCount > 0 && (
            <>
              {' (including '}
              <strong className="font-mono text-rose-700 dark:text-rose-300">
                {milkBucket.breastfeedCount}
              </strong>
              {` breastfeed${milkBucket.breastfeedCount === 1 ? '' : 's'}, ${milkBucket.breastfeedMin} min, not measured in mL)`}
            </>
          )}
        </div>

        {milkTargets.recommendedFeedMl !== null &&
          milkTargets.perFeedMinMl !== null &&
          milkTargets.perFeedMaxMl !== null && (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-2 tabular-nums">
              Per-feed target:{' '}
              <strong className="font-mono text-stone-800 dark:text-stone-200">
                {milkTargets.recommendedFeedMl} mL
              </strong>{' '}
              <span className="text-stone-400">
                ({milkTargets.perFeedMinMl}–{milkTargets.perFeedMaxMl} mL)
              </span>
              <span className="text-stone-400">
                {' '}· for {feedsPerDay} feed{feedsPerDay === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </>)}
      </div>
      )}

      {/* Intake vs Recommended Gap Progress Bar, one per day in the sideways strip (not on the forecast day) */}
      {part === 'bar' && (
      <div className="pt-3 space-y-2">
        <div className="flex items-center justify-between gap-2 pl-2.5 pr-3 text-[0.6875rem] font-mono tabular-nums">
          <span className="font-sans font-semibold text-stone-600 dark:text-stone-300">
            {/* The day's name stands in for the old "Intake vs Recommended" title, so each bar says which day it is */}
            <span className="text-stone-900 dark:text-white">{formatMilkCardDateLabel(activeMilkDate, todayStr)}</span>
          </span>
          {gapMl !== null ? (
            <span
              className={`font-bold ${
                gapMl > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {gapMl > 0
                ? `${gapMl} mL ${showProjectedForMilkDay ? 'remaining' : 'below target'}`
                : gapMl === 0
                  ? 'Target reached'
                  : `+${Math.abs(gapMl)} mL above target`}
            </span>
          ) : (
            <span className="text-[0.625rem] font-sans text-stone-500 dark:text-stone-400">
              {!milkTargets.eligible ? 'Targets start Day 6' : 'Log weight for target gap'}
            </span>
          )}
        </div>

        {/* Horizontal Intake Bar with Alternating Up/Down Actual & Projected Feed Time Labels */}
        <div className="relative">
        {/* Tap a slice (or its time) to edit that logged feed or change that planned feed */}
        {part === 'bar' &&
          barVolumeSegments.map((seg) => {
            if (seg.widthPct <= 0) return null;
            if (seg.kind === 'actual') {
              const entry = (milkBucket.feedEntries ?? [])[seg.index];
              if (!entry || !onPickLoggedFeed || !(entry.recordIds ?? []).some((id) => id > 0)) return null;
              return (
                <button
                  key={`tap-${seg.id}`}
                  type="button"
                  onClick={() => onPickLoggedFeed(entry)}
                  aria-label={`Edit the feed logged at ${entry.time.slice(0, 5)}, ${entry.totalMl} mL`}
                  title={`Feed ${entry.time.slice(0, 5)} (${entry.totalMl} mL). Tap to edit.`}
                  style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                  className="absolute inset-y-0 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-stone-900/5 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-emerald-500"
                />
              );
            }
            const planned = projectedBarPlan.segments[seg.index];
            if (!planned || planned.atMs === null || !onPickPlannedFeed) return null;
            const hhmm = formatLocalHHMM(new Date(planned.atMs));
            return (
              <button
                key={`tap-${seg.id}`}
                type="button"
                onClick={() =>
                  onPickPlannedFeed({
                    date: activeMilkDate,
                    time: hhmm,
                    volumeMl: planned.volumeMl,
                    edited: planned.edited,
                    afterTime: earliestPlanMs !== null ? formatLocalHHMM(new Date(earliestPlanMs)) : null,
                    forecast: false,
                  })
                }
                aria-label={`Change the planned feed at ${hhmm}, ${planned.volumeMl} mL`}
                title={`${planned.edited ? 'Planned' : 'Projected'} feed ${hhmm} (${planned.volumeMl} mL). Tap to change.`}
                style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                className="absolute inset-y-0 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-sky-500/10 focus-visible:outline-2 focus-visible:outline-sky-500"
              />
            );
          })}
        <div className="space-y-0.5">
          {/* Always kept in the strip so every day's bar sits at the same height and they join */}
          {(topBarMarkers.length > 0 || part === 'bar') && (
            <div className="relative w-full h-[1.125rem] select-none" aria-hidden="true">
              {topBarMarkers.map((m) => (
                <React.Fragment key={m.id}>
                  <span
                    title={m.tooltip}
                    style={{ left: `${m.labelPct}%` }}
                    className={`absolute bottom-1.5 -translate-x-1/2 text-[0.5625rem] leading-none font-mono tabular-nums whitespace-nowrap ${m.edited ? 'underline decoration-dotted underline-offset-2 ' : ''}${
                      m.kind === 'actual'
                        ? 'font-semibold text-black dark:text-stone-100'
                        : m.isDue
                          ? 'font-bold text-amber-700 dark:text-amber-300 [text-shadow:0_0_8px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_10px_rgba(251,191,36,0.9)]'
                          : 'font-bold text-sky-700 dark:text-sky-300 [text-shadow:0_0_8px_rgba(14,165,233,0.65)] dark:[text-shadow:0_0_10px_rgba(56,189,248,0.9)]'
                    }`}
                  >
                    {m.timeLabel}
                  </span>
                  <span
                    style={{ left: `${m.anchorPct}%` }}
                    className={`pointer-events-none absolute bottom-0 -translate-x-1/2 w-px h-1 ${
                      m.kind === 'actual'
                        ? 'bg-black/45 dark:bg-stone-300/50'
                        : m.isDue
                          ? 'bg-amber-500/70 dark:bg-amber-300/80'
                          : 'bg-sky-500/70 dark:bg-sky-300/80'
                    }`}
                  />
                </React.Fragment>
              ))}
            </div>
          )}

          <div
            className={`relative w-full h-5 bg-stone-100 dark:bg-stone-800 overflow-hidden flex ${roundLeft ? 'rounded-l-full' : ''}`}
            role="progressbar"
            aria-label={`Milk intake on ${activeMilkDate} against recommended daily target`}
            aria-valuenow={totalMl}
            aria-valuemin={0}
            aria-valuemax={targetMl ?? Math.max(1, totalMl)}
          >
            {totalMl > 0 && (
              <>
                {ebmBarPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 dark:bg-emerald-400 transition-all"
                    style={{ width: `${ebmBarPct}%` }}
                    title={`EBM: ${ebmMl} mL (${milkEbmSharePct}%)`}
                  />
                )}
                {formulaBarPct > 0 && (
                  <div
                    className="h-full bg-amber-400 dark:bg-amber-500 transition-all"
                    style={{ width: `${formulaBarPct}%` }}
                    title={`Formula: ${formulaMl} mL (${milkFormulaSharePct}%)`}
                  />
                )}
              </>
            )}

            {/* Subtle projected remaining feeds region */}
            {projectedBarWidthPct > 0 && (
              <div
                className="h-full bg-emerald-500/10 dark:bg-emerald-400/12 transition-all"
                style={{ width: `${projectedBarWidthPct}%` }}
                title={`Projected: ~${projectedBarPlan.projectedFeedCount} remaining feed${
                  projectedBarPlan.projectedFeedCount === 1 ? '' : 's'
                } (${gapMl} mL to target)`}
              />
            )}

            {/* Subtle vertical dividers separating individual logged feeds */}
            {loggedBarBoundariesMl.map((cumMl, idx) => {
              const leftPct = Math.min(99.5, (cumMl / progressScaleMax) * 100);
              return (
                <div
                  key={`bar-logged-div-${idx}`}
                  className="pointer-events-none absolute inset-y-0 w-[0.0625rem] bg-white/60 dark:bg-stone-950/50 z-10"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            {/* Subtle vertical dashed dividers separating projected remaining feeds */}
            {projectedBarPlan.boundariesMl.map((cumMl, idx) => {
              const leftPct = Math.min(99.5, (cumMl / progressScaleMax) * 100);
              return (
                <div
                  key={`bar-proj-div-${idx}`}
                  className="pointer-events-none absolute inset-y-0 border-l border-dashed border-emerald-600/35 dark:border-emerald-300/35 z-10"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            {/* Unit-free per-feed volume labels inside each actual & projected slice */}
            {barVolumeSegments.map((seg) =>
              seg.widthPct >= APP_CONFIG.charts.milkIntakeBar.insideVolumeMinWidthPct ? (
                <span
                  key={seg.id}
                  style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                  className={`pointer-events-none select-none absolute inset-y-0 px-0.5 flex items-center justify-center overflow-hidden text-[0.625rem] leading-none font-mono tabular-nums z-10 ${
                    seg.kind === 'actual'
                      ? 'font-bold text-stone-950/90'
                      : 'font-semibold text-emerald-800/80 dark:text-emerald-200/80'
                  }`}
                >
                  {seg.volumeMl}
                </span>
              ) : null
            )}

            {/* Recommended target reference line when current intake exceeds target */}
            {targetMarkerPct !== null && (
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-stone-900/75 dark:bg-white/85 z-20"
                style={{ left: `${targetMarkerPct}%` }}
                title={`Recommended target: ${targetMl} mL`}
              />
            )}
          </div>

          {(bottomBarMarkers.length > 0 || part === 'bar') && (
            <div className="relative w-full h-[1.125rem] select-none" aria-hidden="true">
              {bottomBarMarkers.map((m) => (
                <React.Fragment key={m.id}>
                  <span
                    style={{ left: `${m.anchorPct}%` }}
                    className={`pointer-events-none absolute top-0 -translate-x-1/2 w-px h-1 ${
                      m.kind === 'actual'
                        ? 'bg-black/45 dark:bg-stone-300/50'
                        : m.isDue
                          ? 'bg-amber-500/70 dark:bg-amber-300/80'
                          : 'bg-sky-500/70 dark:bg-sky-300/80'
                    }`}
                  />
                  <span
                    title={m.tooltip}
                    style={{ left: `${m.labelPct}%` }}
                    className={`absolute top-1.5 -translate-x-1/2 text-[0.5625rem] leading-none font-mono tabular-nums whitespace-nowrap ${m.edited ? 'underline decoration-dotted underline-offset-2 ' : ''}${
                      m.kind === 'actual'
                        ? 'font-semibold text-black dark:text-stone-100'
                        : m.isDue
                          ? 'font-bold text-amber-700 dark:text-amber-300 [text-shadow:0_0_8px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_10px_rgba(251,191,36,0.9)]'
                          : 'font-bold text-sky-700 dark:text-sky-300 [text-shadow:0_0_8px_rgba(14,165,233,0.65)] dark:[text-shadow:0_0_10px_rgba(56,189,248,0.9)]'
                    }`}
                  >
                    {m.timeLabel}
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
        </div>

        {/* One line, so every day in the strip has the same height (owner, Dec 18 2026) */}
        <div className="flex items-center gap-2 overflow-hidden whitespace-nowrap pl-2.5 pr-3 text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
          <div className="flex flex-nowrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-500 dark:bg-emerald-400" />
              EBM {milkEbmSharePct}%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-amber-400 dark:bg-amber-500" />
              Formula {milkFormulaSharePct}%
            </span>
            {gapMl !== null && gapMl > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-emerald-500/15 border border-dashed border-emerald-500/60 dark:border-emerald-400/60" />
                Gap {gapMl} mL
              </span>
            )}
          </div>
        </div>
      </div>
      )}
    </>
  );
});

interface RoutineSummaryAndChartsGridProps {
  records: RoutineRecord[];
  routineInsights: RoutineInterpretation;
  profile?: ChildProfile;
  growthRecords?: GrowthRecord[];
  babyMeasurements?: BabyMeasurement[];
  feedsPerDay?: number;
  nextFeedRecommendation?: NextFeedRecommendation | null;
  /** Optional controls rendered under the Milk Intake card header (weight basis, prep & formula buttons). */
  milkSuggestionSlot?: React.ReactNode;
  /**
   * Extra Rhythms tabs drawn by the Routine tab (see routine/RhythmViews.tsx): the day timeline
   * and the sleep, meals and medicine charts. A tab is shown only when its slot is given.
   */
  daySlot?: React.ReactNode;
  sleepSlot?: React.ReactNode;
  mealsSlot?: React.ReactNode;
  medicineSlot?: React.ReactNode;
  /** Feeding stage parts (src/lib/feedingStage.ts). Without milk the Milk intake card is hidden. */
  feedParts?: { milk: boolean; meal: boolean };
  /**
   * Which card to draw: both side by side (default), only the Milk intake card or only Rhythms.
   * The Routine tab draws the Milk intake card under the sleep timer and Rhythms further down.
   */
  part?: 'all' | 'milk' | 'rhythms';
  /** Tap a logged slice of the Milk intake bar: open that feed log for editing. */
  onEditFeedRecord?: (row: RoutineRecord) => void;
}

export const RoutineSummaryAndChartsGrid: React.FC<RoutineSummaryAndChartsGridProps> = ({
  records,
  routineInsights,
  profile,
  growthRecords = [],
  babyMeasurements = [],
  feedsPerDay = DEFAULT_MILK_FORMULA.feedsPerDay,
  nextFeedRecommendation,
  milkSuggestionSlot,
  daySlot,
  sleepSlot,
  mealsSlot,
  medicineSlot,
  feedParts,
  part = 'all',
  onEditFeedRecord,
}) => {
  const showMilk = feedParts?.milk ?? true;
  // Tap the Milk intake bar: logged slices open the feed log, planned slices change the plan.
  const planEditsByDay = useMilkPlanEdits(profile?.id);
  const [plannedPick, setPlannedPick] = useState<PlannedFeedPick | null>(null);
  const [loggedPickRows, setLoggedPickRows] = useState<RoutineRecord[] | null>(null);
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const onEditFeedRef = useRef(onEditFeedRecord);
  onEditFeedRef.current = onEditFeedRecord;
  const handlePickLoggedFeed = useCallback((entry: DailyFeedEntry) => {
    const ids = new Set((entry.recordIds ?? []).filter((id) => id > 0));
    const rows = recordsRef.current
      .filter((r) => ids.has(r.id))
      .sort((a, b) => `${a.date ?? ''} ${a.time ?? ''}`.localeCompare(`${b.date ?? ''} ${b.time ?? ''}`) || a.id - b.id);
    if (rows.length === 0 || !onEditFeedRef.current) return;
    if (rows.length === 1) onEditFeedRef.current(rows[0]);
    else setLoggedPickRows(rows);
  }, []);
  const handlePickPlannedFeed = useCallback((pick: PlannedFeedPick) => setPlannedPick(pick), []);
  const closePlannedPick = useCallback(() => setPlannedPick(null), []);
  const closeLoggedPick = useCallback(() => setLoggedPickRows(null), []);
  const showMeals = Boolean(mealsSlot) && (feedParts?.meal ?? true);
  const [feedView, setFeedView] = useState<FeedPart>('both');
  const feedShowsMilk = showMilk && (!showMeals || feedView !== 'meal');
  const feedShowsMeals = showMeals && (!showMilk || feedView !== 'milk');
  const focusDate = routineInsights.todayBucket.date;
  const todayStr = formatLocalYMD(new Date());
  // One day past today shows the next-day forecast (src/utils/milkForecast.ts).
  const forecastDate = shiftLocalYMD(todayStr, 1);
  const maxSelectableMilkDate = focusDate > forecastDate ? focusDate : forecastDate;
  const birthDate =
    profile?.type === 'baby' && profile.dateOfEvent ? profile.dateOfEvent.slice(0, 10) : null;

  const routineBucketMap = useMemo(() => buildDailyRoutineBucketMap(records), [records]);

  const minSelectableMilkDate = useMemo(() => {
    let earliest: string | null = birthDate;
    for (const dateKey of routineBucketMap.keys()) {
      if (!earliest || dateKey < earliest) {
        earliest = dateKey;
      }
    }
    return earliest;
  }, [birthDate, routineBucketMap]);

  // Milk intake day strip (owner, Dec 18 2026): every day sits side by side in a sideways scroller
  // that moves freely; the header shows the day that fills most of the card.
  const stripCfg = APP_CONFIG.charts.milkIntakeStrip;
  const milkDates = useMemo(() => {
    let first = minSelectableMilkDate && minSelectableMilkDate < focusDate ? minSelectableMilkDate : shiftLocalYMD(focusDate, -6);
    const floor = shiftLocalYMD(maxSelectableMilkDate, -(stripCfg.maxDays - 1));
    if (first < floor) first = floor;
    const out: string[] = [];
    for (let d = first; d <= maxSelectableMilkDate && out.length < stripCfg.maxDays; d = shiftLocalYMD(d, 1)) out.push(d);
    return out;
  }, [minSelectableMilkDate, focusDate, maxSelectableMilkDate, stripCfg.maxDays]);

  const [visibleMilkDate, setVisibleMilkDate] = useState<string>(focusDate);
  const milkDateInputRef = useRef<HTMLInputElement | null>(null);
  const milkStripRef = useRef<HTMLDivElement | null>(null);
  const visibleMilkIdx = Math.max(0, milkDates.indexOf(visibleMilkDate));
  const isViewingDefaultMilkDay = visibleMilkDate === focusDate;
  // Days before the loaded history window need their older rows (src/hooks/useHistoryNeed.ts).
  useHistoryNeed(visibleMilkDate < todayStr ? shiftLocalYMD(visibleMilkDate, -stripCfg.renderNearbyDays) : null);

  const scrollToMilkDate = (date: string, smooth: boolean) => {
    const strip = milkStripRef.current;
    const idx = milkDates.indexOf(date);
    const el = idx >= 0 ? (strip?.children[idx] as HTMLElement | undefined) : undefined;
    if (!strip || !el) return;
    const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
    const far = Math.abs(idx - milkDates.indexOf(visibleMilkDate)) > stripCfg.smoothJumpMaxDays;
    strip.scrollTo({ left: el.offsetLeft - pad, behavior: smooth && !far ? 'smooth' : 'auto' });
    if (!smooth || far) setVisibleMilkDate(date);
  };

  // The day whose panel covers the largest share of the visible strip.
  const milkScrollFrame = useRef<number | null>(null);
  const handleMilkStripScroll = () => {
    if (milkScrollFrame.current !== null) return;
    milkScrollFrame.current = requestAnimationFrame(() => {
      milkScrollFrame.current = null;
      const strip = milkStripRef.current;
      if (!strip || strip.children.length === 0) return;
      const width = (strip.children[0] as HTMLElement).offsetWidth || 1;
      const pad = parseFloat(getComputedStyle(strip).paddingLeft) || 0;
      const v0 = strip.scrollLeft;
      const v1 = v0 + strip.clientWidth;
      const guess = Math.floor((v0 - pad) / width);
      let best = -1;
      let bestVisible = -1;
      for (let i = Math.max(0, guess - 1); i <= Math.min(strip.children.length - 1, guess + 2); i += 1) {
        const el = strip.children[i] as HTMLElement;
        const seen = Math.min(el.offsetLeft + el.offsetWidth, v1) - Math.max(el.offsetLeft, v0);
        if (seen > bestVisible) {
          bestVisible = seen;
          best = i;
        }
      }
      if (best >= 0 && milkDates[best]) setVisibleMilkDate(milkDates[best]);
    });
  };
  useEffect(() => () => {
    if (milkScrollFrame.current !== null) cancelAnimationFrame(milkScrollFrame.current);
  }, []);

  // Keep the same day in view when days are added before it (older history arrives).
  const visibleMilkDateRef = useRef(visibleMilkDate);
  visibleMilkDateRef.current = visibleMilkDate;
  useLayoutEffect(() => {
    scrollToMilkDate(visibleMilkDateRef.current, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milkDates, showMilk]);
  // A new child profile opens on its latest day.
  useLayoutEffect(() => {
    scrollToMilkDate(focusDate, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const handleJumpMilkDate = (pickedDate: string) => {
    if (!pickedDate || !/^\d{4}-\d{2}-\d{2}$/.test(pickedDate)) return;
    let clamped = pickedDate;
    if (clamped > maxSelectableMilkDate) clamped = maxSelectableMilkDate;
    if (clamped < milkDates[0]) clamped = milkDates[0];
    scrollToMilkDate(clamped, true);
  };

  // Mouse drag on laptops (touch and trackpads scroll natively).
  const milkDrag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const handleMilkPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !milkStripRef.current) return;
    milkDrag.current = { x: e.clientX, left: milkStripRef.current.scrollLeft, moved: false };
  };
  const handleMilkPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = milkDrag.current;
    const strip = milkStripRef.current;
    if (!drag || !strip) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 5) return;
    if (!drag.moved) strip.setPointerCapture(e.pointerId);
    drag.moved = true;
    strip.scrollLeft = drag.left - dx;
  };
  const milkDragEndedAt = useRef(0);
  const handleMilkPointerUp = () => {
    if (milkDrag.current?.moved) milkDragEndedAt.current = Date.now();
    milkDrag.current = null;
  };
  // A mouse drag through the strip ends with a click: it must not open a feed.
  const handleMilkClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - milkDragEndedAt.current < 300) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  // Tallest the totals block has been at this width: kept as its minimum height (owner, Dec 18 2026).
  const milkTopInnerRef = useRef<HTMLDivElement | null>(null);
  const [milkTopMinHeight, setMilkTopMinHeight] = useState(0);
  useEffect(() => {
    const el = milkTopInnerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight;
      if (el.offsetWidth !== width) {
        width = el.offsetWidth;
        setMilkTopMinHeight(h);
      } else {
        setMilkTopMinHeight((prev) => (h > prev ? h : prev));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showMilk]);
  useEffect(() => {
    setMilkTopMinHeight(0);
  }, [profile?.id]);

  // A short row of day marks under the header: where you are, tap one to go there.
  const rulerDates = useMemo(() => {
    const n = Math.min(stripCfg.rulerDays, milkDates.length);
    const end = Math.min(milkDates.length - 1, Math.max(n - 1, visibleMilkIdx + Math.floor(n / 2)));
    return milkDates.slice(end - n + 1, end + 1);
  }, [milkDates, visibleMilkIdx, stripCfg.rulerDays]);

  const { activeGrowthFormulaConfig } = useApp();

  const resolveWeightForDate = useMemo(
    () =>
      buildDailyWeightResolver(
        growthRecords,
        babyMeasurements,
        profile,
        activeGrowthFormulaConfig
      ),
    [growthRecords, babyMeasurements, profile, activeGrowthFormulaConfig]
  );

  const targetFeedCadenceHours =
    Number.isFinite(feedsPerDay) && feedsPerDay > 0 ? 24 / feedsPerDay : null;
  const [chosenTrendTab, setTrendTab] = useState<TrendTab | null>(null);
  const trendSlots: Partial<Record<TrendTab, React.ReactNode>> = { day: daySlot, sleep: sleepSlot, medicine: medicineSlot };
  const trendTabs = TREND_TABS.filter((t) => !(t.value in trendSlots) || Boolean(trendSlots[t.value]));
  // Opens on the day timeline when the Routine tab provides it.
  // Keep the chosen tab fully in view when the one-row tab strip scrolls sideways on a narrow phone.
  const trendTabListRef = useRef<HTMLDivElement | null>(null);
  const trendTab: TrendTab =
    chosenTrendTab && trendTabs.some((t) => t.value === chosenTrendTab) ? chosenTrendTab : daySlot ? 'day' : 'feed';
  useEffect(() => {
    const list = trendTabListRef.current;
    const tab = list?.querySelector<HTMLElement>('[data-active]');
    if (!list || !tab) return;
    const left = tab.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft) list.scrollTo({ left: Math.max(0, left - 4), behavior: 'smooth' });
    else if (left + tab.offsetWidth > list.scrollLeft + list.clientWidth)
      list.scrollTo({ left: left + tab.offsetWidth - list.clientWidth + 4, behavior: 'smooth' });
  }, [trendTab]);
  const trendControls = useChartControlState();
  // Sleep, meals and medicine share the milk, diaper and gap charts' daily window (7, 14 or 30 days).
  const sharedDays = typeof trendControls.dailySpan === 'number' ? trendControls.dailySpan : 30;
  const setSharedDays = (d: number) => {
    trendControls.onGranularityChange('daily');
    trendControls.onDailySpanChange(d as DailySpanOption);
  };
  // Rhythms date selector (owner, Dec 2026): the Day tab shows this day and every chart ends on it.
  // null = today, so the card follows the clock past midnight.
  const [rhythmPickedDate, setRhythmPickedDate] = useState<string | null>(null);
  useEffect(() => {
    setRhythmPickedDate(null);
  }, [profile?.id]);
  const rhythmDate = rhythmPickedDate && rhythmPickedDate < todayStr ? rhythmPickedDate : todayStr;
  const setRhythmDate = (d: string) => setRhythmPickedDate(d >= todayStr ? null : d);
  // Before today the charts end on the chosen day; on today they keep their usual end (focusDate).
  const rhythmEndDate = rhythmDate < todayStr ? rhythmDate : undefined;
  // A past day chosen in the date selector: the charts end there, so they start earlier too.
  useHistoryNeed(
    rhythmEndDate
      ? chartRangeStart(
          trendControls.granularity,
          trendControls.dailySpan,
          trendControls.weeklySpan,
          trendControls.monthlySpan,
          rhythmEndDate
        )
      : null
  );
  // Pinch zoom per chart (owner, Dec 18 2026); a span pill, another child or another window starts it afresh.
  const [rhythmZooms, setRhythmZooms] = useState<Record<string, number>>({});
  const zoomKey = trendTab === 'day' ? 'day' : `${trendTab}:${trendControls.granularity}`;
  useEffect(() => {
    setRhythmZooms({});
  }, [profile?.id, trendControls.granularity, trendControls.dailySpan, trendControls.weeklySpan, trendControls.monthlySpan]);
  const rhythmRange = {
    days: sharedDays,
    setDays: setSharedDays,
    date: rhythmDate,
    setDate: setRhythmDate,
    min: birthDate,
    zoom: rhythmZooms[zoomKey] ?? 1,
    setZoom: (z: number) => setRhythmZooms((prev) => ({ ...prev, [zoomKey]: z })),
  };

  const resolvedNextFeed = useMemo(() => {
    if (nextFeedRecommendation !== undefined) return nextFeedRecommendation;
    return computeNextFeedRecommendation(
      records,
      routineInsights.recommendedFeedMl,
      feedsPerDay,
      new Date(),
      {
        dailyTargetMl: routineInsights.estimatedTargetMl,
        ageDays: routineInsights.focusAgeDays,
        perFeedMinMl: routineInsights.perFeedMinMl,
        perFeedMaxMl: routineInsights.perFeedMaxMl,
      }
    );
  }, [
    nextFeedRecommendation,
    records,
    routineInsights.recommendedFeedMl,
    routineInsights.estimatedTargetMl,
    feedsPerDay,
  ]);

  // Remaining feeds are projected only on today, and only those that still fit before midnight.
  const feedsLeftToday = useMemo(() => {
    if (!resolvedNextFeed) return null;
    const stepMs = Math.max(FEED_SESSION_MERGE_GAP_MIN, resolvedNextFeed.subsequentIntervalMin) * 60_000;
    const [y, m, d] = todayStr.split('-').map((n) => parseInt(n, 10));
    const endMs = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
    let n = 0;
    for (let ts = resolvedNextFeed.recommendedTimestampMs; ts < endMs && n < 48; ts += stepMs) n += 1;
    return n;
  }, [resolvedNextFeed, todayStr]);

  return (
    <div className={part === 'all' ? 'grid grid-cols-1 lg:grid-cols-2 gap-3.5' : undefined}>
      {/* Milk intake summary card (hidden once the baby has meals only) */}
      {part !== 'rhythms' && (
      <div className={`bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 shadow-xs flex-col justify-between transition-colors ${showMilk ? 'flex' : 'hidden'}`}>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-stone-700 dark:text-stone-200">
            <span className="flex items-center gap-2">
              <Droplets className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Milk intake</span>
            </span>

            {/* Date of the day filling most of the card, and Today / Tomorrow */}
            <div className="flex items-center gap-1">
              {isViewingDefaultMilkDay ? (
                <button
                  type="button"
                  onClick={() => scrollToMilkDate(forecastDate, true)}
                  className="px-2.5 h-10 rounded-lg text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors cursor-pointer touch-manipulation"
                  title="Show the forecast for tomorrow"
                >
                  Tomorrow
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => scrollToMilkDate(focusDate, true)}
                  className="px-2.5 h-10 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer touch-manipulation"
                  title={`Return to ${routineInsights.activeDateLabel}`}
                >
                  {routineInsights.isToday ? 'Today' : 'Latest'}
                </button>
              )}

              <label
                title={`Jump to date (${visibleMilkDate})`}
                onClick={() => {
                  const el = milkDateInputRef.current;
                  if (el && typeof el.showPicker === 'function') {
                    try {
                      el.showPicker();
                    } catch {
                      // Fallback to native input click
                    }
                  }
                }}
                className="relative inline-flex items-center justify-center gap-1.5 px-3 h-10 min-w-32 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-stone-700 transition-colors cursor-pointer select-none"
              >
                <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span aria-live="polite">{formatMilkCardDateLabel(visibleMilkDate, todayStr)}</span>
                <input
                  ref={milkDateInputRef}
                  type="date"
                  value={visibleMilkDate}
                  min={milkDates[0]}
                  max={maxSelectableMilkDate}
                  onChange={(e) => handleJumpMilkDate(e.target.value)}
                  aria-label="Jump to milk intake date"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {milkSuggestionSlot}

          {/* Totals for the day the bar below mostly shows; they stay still while the bar scrolls.
              The box never shrinks while scrolling, so the bar strip below does not jump. */}
          <div style={{ minHeight: milkTopMinHeight || undefined }}>
            <div ref={milkTopInnerRef}>
              <MilkDayPanel
                part="top"
                planEdits={planEditsByDay[visibleMilkDate]}
                activeMilkDate={visibleMilkDate}
                focusDate={focusDate}
                todayStr={todayStr}
                forecastDate={forecastDate}
                birthDate={birthDate}
                routineInsights={routineInsights}
                routineBucketMap={routineBucketMap}
                resolveWeightForDate={resolveWeightForDate}
                feedsPerDay={feedsPerDay}
                resolvedNextFeed={resolvedNextFeed}
                feedsLeftToday={feedsLeftToday}
              />
            </div>
          </div>
        </div>

        {/* Day marks and the sideways bar strip (owner, Dec 18 2026: only the bar scrolls) */}
        <div className="mt-4 border-t border-stone-100 dark:border-stone-800">
          <div className="flex items-end gap-0.5 mt-1" role="group" aria-label="Days">
            {rulerDates.map((d) => {
              const on = d === visibleMilkDate;
              const forecast = d === forecastDate;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => scrollToMilkDate(d, true)}
                  aria-label={`Show ${forecast ? 'the forecast for ' : ''}${formatDateWords(d)}`}
                  aria-current={on ? 'date' : undefined}
                  className="flex-1 h-4 flex items-end cursor-pointer touch-manipulation"
                >
                  <span
                    className={`block w-full rounded-full transition-all ${on ? 'h-1.5' : 'h-1'} ${
                      forecast
                        ? on
                          ? 'bg-sky-500 dark:bg-sky-400'
                          : 'bg-sky-400/40 dark:bg-sky-400/40'
                        : on
                          ? 'bg-emerald-500 dark:bg-emerald-400'
                          : 'bg-stone-200 dark:bg-stone-700'
                    }`}
                  />
                </button>
              );
            })}
          </div>

        {/* Day strip: swipe the bar sideways through the days; the header and totals follow the day filling most of it */}
        <div className="relative -mx-5">
          <div
            ref={milkStripRef}
            onScroll={handleMilkStripScroll}
            onPointerDown={handleMilkPointerDown}
            onPointerMove={handleMilkPointerMove}
            onPointerUp={handleMilkPointerUp}
            onPointerCancel={handleMilkPointerUp}
            onClickCapture={handleMilkClickCapture}
            role="group"
            aria-label="Milk intake by day. Scroll sideways for other days. Tap a feed to edit it."
            className="relative flex overflow-x-auto overscroll-x-contain scrollbar-none px-5 select-none"
          >
            {milkDates.map((d, i) => (
              <section
                key={d}
                aria-label={formatDateWords(d)}
                className="relative shrink-0 basis-[calc(100%-1.5rem)] min-w-0"
              >
                {/* Date line where one day's bar meets the next */}
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-stone-400 dark:bg-stone-500 z-30"
                  />
                )}
                {Math.abs(i - visibleMilkIdx) <= stripCfg.renderNearbyDays ? (
                  <MilkDayPanel
                    part="bar"
                    roundLeft={i === 0}
                    planEdits={planEditsByDay[d]}
                    onPickLoggedFeed={onEditFeedRecord ? handlePickLoggedFeed : undefined}
                    onPickPlannedFeed={profile?.id ? handlePickPlannedFeed : undefined}
                    activeMilkDate={d}
                    focusDate={focusDate}
                    todayStr={todayStr}
                    forecastDate={forecastDate}
                    birthDate={birthDate}
                    routineInsights={routineInsights}
                    routineBucketMap={routineBucketMap}
                    resolveWeightForDate={resolveWeightForDate}
                    feedsPerDay={feedsPerDay}
                    resolvedNextFeed={resolvedNextFeed}
                    feedsLeftToday={feedsLeftToday}
                  />
                ) : null}
              </section>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-linear-to-r from-white dark:from-stone-900 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-linear-to-l from-white dark:from-stone-900 to-transparent" />
        </div>
        </div>
      </div>
      )}

      {plannedPick && profile?.id && (
        <PlannedFeedModal
          pick={plannedPick}
          profileId={profile.id}
          dayHasEdits={(planEditsByDay[plannedPick.date] ?? []).length > 0}
          recommendedFeedMl={routineInsights.recommendedFeedMl}
          onClose={closePlannedPick}
        />
      )}
      {loggedPickRows && (
        <LoggedFeedPicker
          rows={loggedPickRows}
          onClose={closeLoggedPick}
          onPick={(row) => {
            setLoggedPickRows(null);
            onEditFeedRef.current?.(row);
          }}
        />
      )}

      {/* Rhythms: one card, one control row, Milk / Diapers / Gaps tabs */}
      {part !== 'milk' && (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-5 shadow-xs flex flex-col gap-3 transition-colors min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Rhythms</h3>
          <RhythmDatePicker date={rhythmDate} today={todayStr} min={birthDate} onChange={setRhythmDate} />
          {((trendTab === 'feed' && feedShowsMilk) || trendTab === 'gaps') && (
            <span className="basis-full text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Feeds within {APP_CONFIG.feeding.sessionMergeGapMin} min count as one
            </span>
          )}
        </div>
        <div
          role="tablist"
          aria-label="Trend metric"
          ref={trendTabListRef}
          className={SUB_TAB_TRACK}
        >
          {trendTabs.map((tab) => {
            const active = trendTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                data-active={active || undefined}
                onClick={() => setTrendTab(tab.value)}
                className={subTabButton(active)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {trendTab === 'feed' && showMilk && showMeals && (
          <FeedPartSwitch label="Feed rhythm" plural value={feedView} onChange={setFeedView} />
        )}
        {/* One time window for every tab, in the same place: the milk, diaper and gap charts also
            offer weekly and monthly views; sleep, meals and medicine are daily. The Day tab steps by day. */}
        {trendTab !== 'day' &&
          ((trendTab === 'feed' && feedShowsMilk) || trendTab === 'diapers' || trendTab === 'gaps' ? (
            <ChartControls {...trendControls} />
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <RangeToggle days={sharedDays} onChange={setSharedDays} />
            </div>
          ))}
        <RhythmRangeContext.Provider value={rhythmRange}>
        {trendTab !== 'feed' && trendSlots[trendTab]}

        {trendTab === 'feed' && feedShowsMilk && (
          <FeedingVolumeTrendChart
            records={records}
            estimatedTargetMl={routineInsights.estimatedTargetMl}
            recommendedFeedMl={routineInsights.recommendedFeedMl}
            targetMinMl={routineInsights.targetMinMl}
            targetMaxMl={routineInsights.targetMaxMl}
            minRateMlPerKg={routineInsights.minRateMlPerKg}
            maxRateMlPerKg={routineInsights.maxRateMlPerKg}
            effectiveTargetMlPerKg={routineInsights.effectiveTargetMlPerKg}
            focusDate={focusDate}
            endDate={rhythmEndDate}
            birthDate={birthDate}
            resolveWeightForDate={resolveWeightForDate}
            sharedControls={trendControls}
          />
        )}
        {trendTab === 'feed' && feedShowsMeals && (
          <div className={feedShowsMilk ? 'pt-3 border-t border-stone-100 dark:border-stone-800' : ''}>{mealsSlot}</div>
        )}
        {trendTab === 'diapers' && (
          <DiaperOutputTrendChart
            records={records}
            focusDate={focusDate}
            endDate={rhythmEndDate}
            birthDate={birthDate}
            sharedControls={trendControls}
          />
        )}
        {trendTab === 'gaps' && (
          <RoutineIntervalTrendChart
            records={records}
            focusDate={focusDate}
            endDate={rhythmEndDate}
            birthDate={birthDate}
            targetFeedCadenceHours={targetFeedCadenceHours}
            sharedControls={trendControls}
          />
        )}
        </RhythmRangeContext.Provider>
      </div>
      )}
    </div>
  );
};
