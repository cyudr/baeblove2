import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { chartRangeStart } from '../../lib/historyWindow';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BreastfeedingScheduleSettings, BreastfeedingSession } from '../../types';
import {
  APP_CONFIG,
  type DailySpanOption,
  type MonthlySpanOption,
  type RoutineChartGranularity,
  type WeeklySpanOption,
} from '../../appConfig';
import { parseCalendarDateUTC } from '../../utils/ageCalculator';
import { computeNiceAxisScale, formatCompactNumber } from '../../utils/chartZoom';
import { sessionDay } from '../../utils/nursingInsights';
import { careToday, startOfWeek } from '../../lib/dayTimes';
import { useApp } from '../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../hooks/useChartContainerWidth';
import { formatMl, roundMl } from '../../utils/mlAmount';

const DAILY_SPANS = APP_CONFIG.charts.routineSpans.daily;
const WEEKLY_SPANS = APP_CONFIG.charts.routineSpans.weekly;
const MONTHLY_SPANS = APP_CONFIG.charts.routineSpans.monthly;
const GRANULARITY_OPTIONS = APP_CONFIG.charts.routineSpans.granularity;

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

function formatDayLabel(ymd: string, todayStr: string): string {
  if (ymd === todayStr) return 'Today';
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

function formatShortDateAxis(ymd: string): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return ymd;
  return `${d}/${m}`;
}

/** The week holding a day: sorted by its first day, numbered by its middle day. */
function getWeekKey(ymd: string): { key: string; label: string } {
  const utc = parseCalendarDateUTC(ymd);
  if (utc === null) return { key: ymd, label: ymd };
  const first = startOfWeek(new Date(`${ymd.slice(0, 10)}T12:00`));
  const pad = (n: number) => String(n).padStart(2, '0');
  const key = `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`;
  const d = new Date(Date.UTC(first.getFullYear(), first.getMonth(), first.getDate() + 3));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return { key, label: `W${weekNo}` };
}

function getMonthKey(ymd: string): { key: string; label: string } {
  const [y, m] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m)) return { key: ymd, label: ymd };
  const d = new Date(y, m - 1, 1);
  return {
    key: `${y}-${String(m).padStart(2, '0')}`,
    label: d.toLocaleDateString('en-GB', { month: 'long' }),
  };
}

type TrendMetricMode = 'expression' | 'duration';

function hasBucketMetricData(
  bucket: AggregatedBreastfeedingBucket,
  mode: TrendMetricMode
): boolean {
  if (mode === 'expression') {
    return bucket.totalMl > 0 || bucket.expressionSessions > 0;
  }
  return (
    bucket.latchDurationMin + bucket.expressionDurationMin > 0 ||
    bucket.latchSessions + bucket.expressionSessions > 0
  );
}

function estimateYAxisWidth(ticks: number[], suffix: string, decimals: number): number {
  const maxLabelLen = ticks.reduce((maxLen, val) => {
    const label = `${formatCompactNumber(val, decimals)}${suffix}`;
    return Math.max(maxLen, label.length);
  }, 2);
  return Math.max(38, Math.ceil(maxLabelLen * 6.5) + 14);
}

interface AggregatedBreastfeedingBucket {
  key: string;
  label: string;
  subLabel: string;
  pumpMl: number;
  handMl: number;
  totalMl: number;
  leftMl: number;
  rightMl: number;
  expressionSessions: number;
  expressionDurationMin: number;
  latchSessions: number;
  latchDurationMin: number;
  leftLatchMin: number;
  rightLatchMin: number;
  daysInBucket: number;
}

interface BreastfeedingTrendChartsProps {
  sessions: BreastfeedingSession[];
  schedule: BreastfeedingScheduleSettings;
  /** Stash view (milk stored and used), shown as a third tab of the Rhythms card. */
  stashSlot?: React.ReactNode;
}

export const BreastfeedingTrendCharts: React.FC<BreastfeedingTrendChartsProps> = ({
  sessions: loggedSessions,
  schedule,
  stashSlot,
}) => {
  const bfChartCfg = APP_CONFIG.charts.responsive.breastfeeding;
  const bfSpanDefaults = APP_CONFIG.breastfeeding.defaultChartSpans;
  const { displayZoom, dayTimes } = useApp();
  const figureScale = getFigureZoomScale(displayZoom);
  const volScrollRef = useRef<HTMLDivElement | null>(null);
  const durScrollRef = useRef<HTMLDivElement | null>(null);
  const measuredVolW = useChartContainerWidth(volScrollRef, bfChartCfg.fallbackWidthPx);
  const measuredDurW = useChartContainerWidth(durScrollRef, bfChartCfg.fallbackWidthPx);
  const todayStr = careToday();
  // Each session under the day it counts on (daily breakpoint to daily breakpoint).
  const sessions = useMemo(
    () => loggedSessions.map((s) => ({ ...s, date: sessionDay(s) })),
    [loggedSessions, dayTimes.dayBreak]
  );
  const [focusedDate, setFocusedDate] = useState<string>(todayStr);

  // Which metric the single Rhythms card shows
  const [metric, setMetric] = useState<'volume' | 'duration' | 'stash'>('volume');

  // Shared chart controls
  const [volGranularity, setVolGranularity] = useState<RoutineChartGranularity>('daily');
  const [volDailySpan, setVolDailySpan] = useState<DailySpanOption>(bfSpanDefaults.daily);
  const [volWeeklySpan, setVolWeeklySpan] = useState<WeeklySpanOption>(bfSpanDefaults.weekly);
  const [volMonthlySpan, setVolMonthlySpan] = useState<MonthlySpanOption>(bfSpanDefaults.monthly);
  // A long range or an old day may reach before the recent history loaded at start.
  useHistoryNeed(
    chartRangeStart(volGranularity, volDailySpan, volWeeklySpan, volMonthlySpan, focusedDate < todayStr ? focusedDate : undefined)
  );
  const [hoveredVolIdx, setHoveredVolIdx] = useState<number | null>(null);
  const [pinnedVolKey, setPinnedVolKey] = useState<string | null>(null);

  // Duration chart controls
  // One shared range control drives both metrics
  const durGranularity = volGranularity;
  const durDailySpan = volDailySpan;
  const durWeeklySpan = volWeeklySpan;
  const durMonthlySpan = volMonthlySpan;
  const [hoveredDurIdx, setHoveredDurIdx] = useState<number | null>(null);
  const [pinnedDurKey, setPinnedDurKey] = useState<string | null>(null);

  // Daily summary for focusedDate
  const focusedDaySummary = useMemo(() => {
    const daySessions = sessions.filter((s) => s.date === focusedDate);
    let pumpMl = 0;
    let handMl = 0;
    let leftMl = 0;
    let rightMl = 0;
    let expressionCount = 0;
    let expressionMin = 0;
    let latchCount = 0;
    let latchMin = 0;
    let leftLatchMin = 0;
    let rightLatchMin = 0;

    for (const s of daySessions) {
      if (s.sessionType === 'expression') {
        expressionCount += 1;
        expressionMin += Math.max(0, s.durationMin || 0);
        const vol = Math.max(0, s.volumeMl || 0);
        if (s.method === 'hand') {
          handMl += vol;
        } else {
          pumpMl += vol;
        }
        if (s.leftVolumeMl !== undefined || s.rightVolumeMl !== undefined) {
          leftMl += Math.max(0, s.leftVolumeMl || 0);
          rightMl += Math.max(0, s.rightVolumeMl || 0);
        } else if (s.side === 'left') {
          leftMl += vol;
        } else if (s.side === 'right') {
          rightMl += vol;
        } else if (s.side === 'both') {
          leftMl += vol / 2;
          rightMl += vol / 2;
        }
      } else {
        latchCount += 1;
        const dur = Math.max(0, s.durationMin || 0);
        latchMin += dur;
        if (s.leftDurationMin !== undefined || s.rightDurationMin !== undefined) {
          leftLatchMin += Math.max(0, s.leftDurationMin || 0);
          rightLatchMin += Math.max(0, s.rightDurationMin || 0);
        } else if (s.side === 'left') {
          leftLatchMin += dur;
        } else if (s.side === 'right') {
          rightLatchMin += dur;
        } else if (s.side === 'both') {
          leftLatchMin += dur / 2;
          rightLatchMin += dur / 2;
        }
      }
    }

    const totalMl = roundMl(pumpMl + handMl);
    const avgPerExpressionMl = expressionCount > 0 ? Math.round(totalMl / expressionCount) : 0;
    const avgLatchMin = latchCount > 0 ? Math.round(latchMin / latchCount) : 0;
    const avgExpressionMin = expressionCount > 0 ? Math.round(expressionMin / expressionCount) : 0;

    return {
      totalMl,
      pumpMl: roundMl(pumpMl),
      handMl: roundMl(handMl),
      leftMl: Math.round(leftMl),
      rightMl: Math.round(rightMl),
      expressionCount,
      expressionMin,
      avgPerExpressionMl,
      avgExpressionMin,
      latchCount,
      latchMin,
      leftLatchMin: Math.round(leftLatchMin),
      rightLatchMin: Math.round(rightLatchMin),
      avgLatchMin,
    };
  }, [sessions, focusedDate]);

  // Recommended next side based on the most recent latch session overall
  const nextLatchSideHint = useMemo(() => {
    const latestLatch = sessions.find((s) => s.sessionType === 'latch');
    if (!latestLatch) return null;
    if (latestLatch.side === 'left') {
      return { recommended: 'Right', lastSide: 'Left', lastTime: latestLatch.time };
    }
    if (latestLatch.side === 'right') {
      return { recommended: 'Left', lastSide: 'Right', lastTime: latestLatch.time };
    }
    // If both, recommend the side with fewer minutes logged in that session
    if (
      latestLatch.leftDurationMin !== undefined &&
      latestLatch.rightDurationMin !== undefined &&
      latestLatch.leftDurationMin !== latestLatch.rightDurationMin
    ) {
      const rec = latestLatch.leftDurationMin < latestLatch.rightDurationMin ? 'Left' : 'Right';
      return { recommended: rec, lastSide: 'Both', lastTime: latestLatch.time };
    }
    return { recommended: 'Alternate', lastSide: 'Both', lastTime: latestLatch.time };
  }, [sessions]);

  // Shared aggregator builder with X-axis auto-scaling to active data span
  const buildBuckets = useMemo(() => {
    return (
      metricMode: TrendMetricMode,
      granularity: RoutineChartGranularity,
      dailySpan: DailySpanOption,
      weeklySpan: WeeklySpanOption,
      monthlySpan: MonthlySpanOption
    ): AggregatedBreastfeedingBucket[] => {
      const relevantSessions =
        metricMode === 'expression'
          ? sessions.filter((s) => s.sessionType === 'expression')
          : sessions;

      if (relevantSessions.length === 0) return [];

      const dayMap = new Map<string, AggregatedBreastfeedingBucket>();

      const ensureBucket = (key: string, label: string, subLabel: string) => {
        let bucket = dayMap.get(key);
        if (!bucket) {
          bucket = {
            key,
            label,
            subLabel,
            pumpMl: 0,
            handMl: 0,
            totalMl: 0,
            leftMl: 0,
            rightMl: 0,
            expressionSessions: 0,
            expressionDurationMin: 0,
            latchSessions: 0,
            latchDurationMin: 0,
            leftLatchMin: 0,
            rightLatchMin: 0,
            daysInBucket: 1,
          };
          dayMap.set(key, bucket);
        }
        return bucket;
      };

      if (granularity === 'daily') {
        const sortedDates = relevantSessions.map((s) => s.date).sort();
        const latestSessionDate = sortedDates[sortedDates.length - 1];
        const anchorEndDate = latestSessionDate > todayStr ? latestSessionDate : todayStr;

        const spanDays =
          dailySpan === 'all'
            ? (() => {
                const earliest = parseCalendarDateUTC(sortedDates[0]);
                const latest = parseCalendarDateUTC(anchorEndDate);
                if (earliest === null || latest === null) return Number(bfSpanDefaults.daily) || 14;
                return Math.max(
                  1,
                  Math.min(
                    bfSpanDefaults.maxAllDailyDays,
                    Math.round((latest - earliest) / APP_CONFIG.calendar.msPerDay) + 1
                  )
                );
              })()
            : dailySpan;

        for (let i = spanDays - 1; i >= 0; i--) {
          const ymd = shiftLocalYMD(anchorEndDate, -i);
          ensureBucket(ymd, formatShortDateAxis(ymd), formatDayLabel(ymd, todayStr));
        }

        for (const s of relevantSessions) {
          const bucket = dayMap.get(s.date);
          if (!bucket) continue;
          if (s.sessionType === 'expression') {
            bucket.expressionSessions += 1;
            bucket.expressionDurationMin += Math.max(0, s.durationMin || 0);
            const vol = Math.max(0, s.volumeMl || 0);
            if (s.method === 'hand') bucket.handMl += vol;
            else bucket.pumpMl += vol;
            bucket.totalMl += vol;
            if (s.leftVolumeMl !== undefined || s.rightVolumeMl !== undefined) {
              bucket.leftMl += Math.max(0, s.leftVolumeMl || 0);
              bucket.rightMl += Math.max(0, s.rightVolumeMl || 0);
            } else if (s.side === 'left') {
              bucket.leftMl += vol;
            } else if (s.side === 'right') {
              bucket.rightMl += vol;
            } else {
              bucket.leftMl += vol / 2;
              bucket.rightMl += vol / 2;
            }
          } else {
            bucket.latchSessions += 1;
            const dur = Math.max(0, s.durationMin || 0);
            bucket.latchDurationMin += dur;
            if (s.leftDurationMin !== undefined || s.rightDurationMin !== undefined) {
              bucket.leftLatchMin += Math.max(0, s.leftDurationMin || 0);
              bucket.rightLatchMin += Math.max(0, s.rightDurationMin || 0);
            } else if (s.side === 'left') {
              bucket.leftLatchMin += dur;
            } else if (s.side === 'right') {
              bucket.rightLatchMin += dur;
            } else {
              bucket.leftLatchMin += dur / 2;
              bucket.rightLatchMin += dur / 2;
            }
          }
        }

        // Auto-scale X-axis bounds to the active data range within the selected span
        const allDays = Array.from(dayMap.values());
        let firstActiveIdx = -1;
        let lastActiveIdx = -1;
        for (let i = 0; i < allDays.length; i++) {
          if (hasBucketMetricData(allDays[i], metricMode)) {
            if (firstActiveIdx === -1) firstActiveIdx = i;
            lastActiveIdx = i;
          }
        }
        if (firstActiveIdx === -1) return [];
        return allDays.slice(firstActiveIdx, lastActiveIdx + 1);
      }

      // Weekly or Monthly grouping
      const bucketDaysMap = new Map<string, Set<string>>();
      for (const s of relevantSessions) {
        const meta = granularity === 'weekly' ? getWeekKey(s.date) : getMonthKey(s.date);
        const bucket = ensureBucket(meta.key, meta.label, meta.key);
        let dateSet = bucketDaysMap.get(meta.key);
        if (!dateSet) {
          dateSet = new Set();
          bucketDaysMap.set(meta.key, dateSet);
        }
        dateSet.add(s.date);

        if (s.sessionType === 'expression') {
          bucket.expressionSessions += 1;
          bucket.expressionDurationMin += Math.max(0, s.durationMin || 0);
          const vol = Math.max(0, s.volumeMl || 0);
          if (s.method === 'hand') bucket.handMl += vol;
          else bucket.pumpMl += vol;
          bucket.totalMl += vol;
        } else {
          bucket.latchSessions += 1;
          bucket.latchDurationMin += Math.max(0, s.durationMin || 0);
        }
      }

      const sorted = Array.from(dayMap.values())
        .filter((b) => hasBucketMetricData(b, metricMode))
        .sort((a, b) => a.key.localeCompare(b.key));
      for (const b of sorted) {
        b.daysInBucket = Math.max(1, bucketDaysMap.get(b.key)?.size ?? 1);
      }

      const limit =
        granularity === 'weekly'
          ? weeklySpan === 'all'
            ? sorted.length
            : weeklySpan
          : monthlySpan === 'all'
            ? sorted.length
            : monthlySpan;

      return sorted.slice(-Math.max(1, limit));
    };
  }, [sessions, todayStr, bfSpanDefaults.daily, bfSpanDefaults.maxAllDailyDays, dayTimes.weekStart]);

  const volBuckets = useMemo(
    () => buildBuckets('expression', volGranularity, volDailySpan, volWeeklySpan, volMonthlySpan),
    [buildBuckets, volGranularity, volDailySpan, volWeeklySpan, volMonthlySpan]
  );

  const durBuckets = useMemo(
    () => buildBuckets('duration', durGranularity, durDailySpan, durWeeklySpan, durMonthlySpan),
    [buildBuckets, durGranularity, durDailySpan, durWeeklySpan, durMonthlySpan]
  );

  // Auto-scaled Y axes driven by actual plotted data
  const volScale = useMemo(() => {
    const dataMax = Math.max(0, ...volBuckets.map((b) => b.totalMl));
    const goalTarget =
      volGranularity === 'daily' && schedule.dailyVolumeTargetMl > 0
        ? schedule.dailyVolumeTargetMl
        : 0;
    // Include daily goal only when data is empty or already near/above the target (within 15%)
    const effectiveMax =
      dataMax <= 0
        ? goalTarget || 100
        : goalTarget > 0 && dataMax >= goalTarget * 0.85 && dataMax < goalTarget
          ? goalTarget
          : dataMax;
    return computeNiceAxisScale(0, effectiveMax, {
      targetTicks: 5,
      paddingRatio: 0.12,
      clampMinZero: true,
      minSpan: 10,
    });
  }, [volBuckets, volGranularity, schedule.dailyVolumeTargetMl]);

  const durScale = useMemo(() => {
    const dataMax = Math.max(
      0,
      ...durBuckets.map((b) => b.latchDurationMin + b.expressionDurationMin)
    );
    return computeNiceAxisScale(0, dataMax > 0 ? dataMax : 30, {
      targetTicks: 5,
      paddingRatio: 0.12,
      clampMinZero: true,
      minSpan: 5,
    });
  }, [durBuckets]);

  const volMax = Math.max(1, volScale.max);
  const durMax = Math.max(1, durScale.max);

  const dailyGoalPct =
    schedule.dailyVolumeTargetMl > 0
      ? Math.min(100, Math.round((focusedDaySummary.totalMl / schedule.dailyVolumeTargetMl) * 100))
      : 0;

  const sessionGoalPct =
    schedule.dailySessionsTarget > 0
      ? Math.min(
          100,
          Math.round((focusedDaySummary.expressionCount / schedule.dailySessionsTarget) * 100)
        )
      : 0;

  const totalLRMl = focusedDaySummary.leftMl + focusedDaySummary.rightMl;
  const leftMlPct = totalLRMl > 0 ? Math.round((focusedDaySummary.leftMl / totalLRMl) * 100) : 50;

  const totalLRLatch = focusedDaySummary.leftLatchMin + focusedDaySummary.rightLatchMin;
  const leftLatchPct =
    totalLRLatch > 0 ? Math.round((focusedDaySummary.leftLatchMin / totalLRLatch) * 100) : 50;

  const canStepForward = focusedDate < todayStr;

  const renderSpanControls = (
    granularity: RoutineChartGranularity,
    setGranularity: (g: RoutineChartGranularity) => void,
    dailySpan: DailySpanOption,
    setDailySpan: (s: DailySpanOption) => void,
    weeklySpan: WeeklySpanOption,
    setWeeklySpan: (s: WeeklySpanOption) => void,
    monthlySpan: MonthlySpanOption,
    setMonthlySpan: (s: MonthlySpanOption) => void
  ) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
        {GRANULARITY_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setGranularity(opt.value)}
            className={`px-2 py-1 text-[0.6875rem] font-semibold rounded-lg transition-colors cursor-pointer ${
              granularity === opt.value
                ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
        {granularity === 'daily' &&
          DAILY_SPANS.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => setDailySpan(opt.value)}
              className={`px-2 py-1 text-[0.6875rem] font-mono font-semibold rounded-lg transition-colors cursor-pointer ${
                dailySpan === opt.value
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        {granularity === 'weekly' &&
          WEEKLY_SPANS.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => setWeeklySpan(opt.value)}
              className={`px-2 py-1 text-[0.6875rem] font-mono font-semibold rounded-lg transition-colors cursor-pointer ${
                weeklySpan === opt.value
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        {granularity === 'monthly' &&
          MONTHLY_SPANS.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => setMonthlySpan(opt.value)}
              className={`px-2 py-1 text-[0.6875rem] font-mono font-semibold rounded-lg transition-colors cursor-pointer ${
                monthlySpan === opt.value
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
      </div>
    </div>
  );

  // Pinned auto-sized Y-axis + container-fitted auto-scaled X-axis plot geometry
  const volYAxisW = useMemo(
    () => estimateYAxisWidth(volScale.ticks, '', volScale.decimals),
    [volScale.ticks, volScale.decimals]
  );
  const durYAxisW = useMemo(
    () => estimateYAxisWidth(durScale.ticks, 'm', durScale.decimals),
    [durScale.ticks, durScale.decimals]
  );
  const svgH = Math.round(bfChartCfg.baseHeightPx * figureScale);
  const padL = 8;
  const padR = 12;
  const padT = 14;
  const padB = 30;
  const plotH = Math.max(80, svgH - padT - padB);
  const minAutoColPx = 8;

  const volSvgW = Math.max(
    bfChartCfg.minWidthPx,
    measuredVolW,
    padL + padR + volBuckets.length * minAutoColPx
  );
  const volPlotW = Math.max(120, volSvgW - padL - padR);

  const durSvgW = Math.max(
    bfChartCfg.minWidthPx,
    measuredDurW,
    padL + padR + durBuckets.length * minAutoColPx
  );
  const durPlotW = Math.max(120, durSvgW - padL - padR);

  useEffect(() => {
    const el = volScrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [volGranularity, volBuckets.length, volSvgW]);

  useEffect(() => {
    const el = durScrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [durGranularity, durBuckets.length, durSvgW]);

  const activeVolBucket = useMemo(() => {
    if (hoveredVolIdx !== null && volBuckets[hoveredVolIdx]) return volBuckets[hoveredVolIdx];
    if (pinnedVolKey) {
      const pinned = volBuckets.find((b) => b.key === pinnedVolKey);
      if (pinned) return pinned;
    }
    if (volGranularity === 'daily') {
      const focused = volBuckets.find((b) => b.key === focusedDate);
      if (focused) return focused;
    }
    return volBuckets[volBuckets.length - 1] ?? null;
  }, [hoveredVolIdx, pinnedVolKey, volBuckets, volGranularity, focusedDate]);

  const activeDurBucket = useMemo(() => {
    if (hoveredDurIdx !== null && durBuckets[hoveredDurIdx]) return durBuckets[hoveredDurIdx];
    if (pinnedDurKey) {
      const pinned = durBuckets.find((b) => b.key === pinnedDurKey);
      if (pinned) return pinned;
    }
    if (durGranularity === 'daily') {
      const focused = durBuckets.find((b) => b.key === focusedDate);
      if (focused) return focused;
    }
    return durBuckets[durBuckets.length - 1] ?? null;
  }, [hoveredDurIdx, pinnedDurKey, durBuckets, durGranularity, focusedDate]);

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 space-y-3 transition-colors">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-stone-900 dark:text-white">Rhythms</h3>
      </div>
      <div
        role="group"
        aria-label="Trend metric"
        className={SUB_TAB_TRACK}
      >
        {(
          [
            { key: 'volume', label: 'Volume' },
            { key: 'duration', label: 'Duration' },
            ...(stashSlot ? [{ key: 'stash', label: 'Stash' } as const] : []),
          ] as const
        ).map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={metric === m.key}
            onClick={() => setMetric(m.key)}
            className={subTabButton(metric === m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {metric === 'stash' && stashSlot}
      <div className={metric === 'stash' ? 'hidden' : 'space-y-3'}>
      {renderSpanControls(
        volGranularity,
        setVolGranularity,
        volDailySpan,
        setVolDailySpan,
        volWeeklySpan,
        setVolWeeklySpan,
        volMonthlySpan,
        setVolMonthlySpan
      )}
      {/* Both panels stay mounted so each chart keeps measuring its width; only one shows */}
          <div className={metric === 'volume' ? 'min-w-0 flex flex-col gap-3' : 'hidden'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                  Pump
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />
                  Hand
                </span>
                {volGranularity === 'daily' && schedule.dailyVolumeTargetMl > 0 && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono">
                    <span className="w-3 border-t border-dashed border-emerald-500 inline-block" />
                    Goal {schedule.dailyVolumeTargetMl} mL
                  </span>
                )}
              </div>
            </div>

            {volBuckets.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-stone-500 dark:text-stone-400">
                {sessions.some((s) => s.sessionType === 'expression')
                  ? 'No pumps in the selected range.'
                  : 'No pump sessions yet. Tap Pump to log one.'}
              </div>
            ) : (
              <div className="relative w-full min-w-0">
                {/* Pinned auto-scaled Y-axis + container-fitted X-axis plot */}
                <div className="w-full flex items-start">
                  <svg
                    width={volYAxisW}
                    height={svgH}
                    viewBox={`0 0 ${volYAxisW} ${svgH}`}
                    className="shrink-0 block select-none"
                    aria-hidden="true"
                  >
                    <line
                      x1={volYAxisW - 0.5}
                      x2={volYAxisW - 0.5}
                      y1={padT}
                      y2={padT + plotH}
                      className="stroke-stone-200 dark:stroke-stone-800"
                      strokeWidth={1}
                    />
                    {volScale.ticks.map((val) => {
                      const y = padT + plotH - (val / volMax) * plotH;
                      return (
                        <g key={`vol-y-${val}`}>
                          <line
                            x1={volYAxisW - 4}
                            x2={volYAxisW}
                            y1={y}
                            y2={y}
                            className="stroke-stone-300 dark:stroke-stone-700"
                            strokeWidth={1}
                          />
                          <text
                            x={volYAxisW - 6}
                            y={y + 3.5}
                            textAnchor="end"
                            className="fill-stone-400 dark:fill-stone-500 text-[0.625rem] font-mono tabular-nums"
                          >
                            {formatCompactNumber(val, volScale.decimals)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div ref={volScrollRef} className="flex-1 min-w-0 overflow-x-auto pb-1">
                    <svg
                      width={volSvgW}
                      height={svgH}
                      viewBox={`0 0 ${volSvgW} ${svgH}`}
                      className="block select-none"
                      role="img"
                      aria-label="Pumped volume trend chart"
                    >
                      {/* Horizontal gridlines synced with pinned Y-axis */}
                      {volScale.ticks.map((val) => {
                        const y = padT + plotH - (val / volMax) * plotH;
                        return (
                          <line
                            key={val}
                            x1={0}
                            x2={volSvgW - padR}
                            y1={y}
                            y2={y}
                            className="stroke-stone-200/80 dark:stroke-stone-800"
                            strokeDasharray={val === 0 ? undefined : '3 3'}
                          />
                        );
                      })}

                      {/* Daily goal reference line */}
                      {volGranularity === 'daily' &&
                        schedule.dailyVolumeTargetMl > 0 &&
                        schedule.dailyVolumeTargetMl <= volMax && (
                          <line
                            x1={0}
                            x2={volSvgW - padR}
                            y1={padT + plotH - (schedule.dailyVolumeTargetMl / volMax) * plotH}
                            y2={padT + plotH - (schedule.dailyVolumeTargetMl / volMax) * plotH}
                            className="stroke-emerald-500/70 dark:stroke-emerald-400/70"
                            strokeWidth={1.25}
                            strokeDasharray="5 4"
                          />
                        )}

                      {/* Bars */}
                      {volBuckets.map((b, idx) => {
                        const slotW = volPlotW / Math.max(1, volBuckets.length);
                        const barW = Math.min(36, Math.max(4, slotW * 0.58));
                        const cx = padL + idx * slotW + slotW / 2;
                        const x = cx - barW / 2;

                        const pumpH = (b.pumpMl / volMax) * plotH;
                        const handH = (b.handMl / volMax) * plotH;
                        const pumpY = padT + plotH - pumpH;
                        const handY = pumpY - handH;

                        const volLabelStride = Math.max(
                          1,
                          Math.ceil(bfChartCfg.minLabelPx / Math.max(1, slotW))
                        );
                        const lastIdx = volBuckets.length - 1;
                        const showLabel =
                          idx === 0 ||
                          idx === lastIdx ||
                          (idx % volLabelStride === 0 &&
                            (lastIdx - idx) * slotW >= bfChartCfg.minLabelPx * 0.85);

                        const isHovered = hoveredVolIdx === idx;
                        const isFocused =
                          volGranularity === 'daily'
                            ? b.key === focusedDate
                            : b.key === pinnedVolKey;

                        return (
                          <g
                            key={b.key}
                            onMouseEnter={() => setHoveredVolIdx(idx)}
                            onMouseLeave={() => setHoveredVolIdx(null)}
                            onClick={() => {
                              if (volGranularity === 'daily') {
                                setFocusedDate(b.key);
                                setPinnedVolKey(b.key);
                              } else {
                                setPinnedVolKey(b.key);
                              }
                            }}
                            className="cursor-pointer"
                          >
                            <rect
                              x={padL + idx * slotW}
                              y={padT}
                              width={slotW}
                              height={plotH}
                              fill="transparent"
                            />
                            {(isHovered || isFocused) && (
                              <rect
                                x={x - 3}
                                y={padT}
                                width={barW + 6}
                                height={plotH}
                                rx={6}
                                className="fill-stone-100/80 dark:fill-stone-800/60"
                              />
                            )}
                            {b.pumpMl > 0 && (
                              <rect
                                x={x}
                                y={pumpY}
                                width={barW}
                                height={Math.max(1, pumpH)}
                                rx={b.handMl > 0 ? 0 : 4}
                                className="fill-emerald-500 dark:fill-emerald-400 transition-opacity"
                              />
                            )}
                            {b.handMl > 0 && (
                              <rect
                                x={x}
                                y={handY}
                                width={barW}
                                height={Math.max(1, handH)}
                                rx={4}
                                className="fill-sky-500 dark:fill-sky-400 transition-opacity"
                              />
                            )}
                            {showLabel && (
                              <text
                                x={cx}
                                y={svgH - 8}
                                textAnchor="middle"
                                className={`text-[0.625rem] font-mono ${
                                  isFocused
                                    ? 'fill-emerald-700 dark:fill-emerald-300 font-bold'
                                    : 'fill-stone-400 dark:fill-stone-500'
                                }`}
                              >
                                {b.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* Always-mounted fixed-height detail bar so clicking/hovering never resizes card */}
                <div className="mt-2 h-9 px-3 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 flex items-center justify-between gap-3 text-[0.6875rem] tabular-nums overflow-x-auto whitespace-nowrap">
                  {activeVolBucket ? (
                    <>
                      <span className="font-bold text-stone-900 dark:text-white shrink-0">
                        {activeVolBucket.subLabel}
                      </span>
                      <div className="flex items-center gap-3 font-mono shrink-0">
                        <span className="font-bold text-stone-900 dark:text-white">
                          Total {formatMl(activeVolBucket.totalMl)} mL
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-300">
                          Pump {formatMl(activeVolBucket.pumpMl)} mL
                        </span>
                        <span className="text-sky-700 dark:text-sky-300">
                          Hand {formatMl(activeVolBucket.handMl)} mL
                        </span>
                        <span className="text-stone-500 dark:text-stone-400">
                          {activeVolBucket.expressionSessions} session
                          {activeVolBucket.expressionSessions === 1 ? '' : 's'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="text-stone-500 dark:text-stone-400">
                      Select a bar to inspect expression output
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className={metric === 'duration' ? 'min-w-0 flex flex-col gap-3' : 'hidden'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                <span className="font-bold text-stone-800 dark:text-stone-200 text-xs">
                  Session length (minutes)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  Latching
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-teal-500 inline-block" />
                  Expression
                </span>
              </div>
            </div>

            {durBuckets.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-stone-500 dark:text-stone-400">
                {sessions.length > 0
                  ? 'No latches or pumps in the selected range.'
                  : 'No sessions yet. Tap Pump or Latch to log one.'}
              </div>
            ) : (
              <div className="relative w-full min-w-0">
                {/* Pinned auto-scaled Y-axis + container-fitted X-axis plot */}
                <div className="w-full flex items-start">
                  <svg
                    width={durYAxisW}
                    height={svgH}
                    viewBox={`0 0 ${durYAxisW} ${svgH}`}
                    className="shrink-0 block select-none"
                    aria-hidden="true"
                  >
                    <line
                      x1={durYAxisW - 0.5}
                      x2={durYAxisW - 0.5}
                      y1={padT}
                      y2={padT + plotH}
                      className="stroke-stone-200 dark:stroke-stone-800"
                      strokeWidth={1}
                    />
                    {durScale.ticks.map((val) => {
                      const y = padT + plotH - (val / durMax) * plotH;
                      return (
                        <g key={`dur-y-${val}`}>
                          <line
                            x1={durYAxisW - 4}
                            x2={durYAxisW}
                            y1={y}
                            y2={y}
                            className="stroke-stone-300 dark:stroke-stone-700"
                            strokeWidth={1}
                          />
                          <text
                            x={durYAxisW - 6}
                            y={y + 3.5}
                            textAnchor="end"
                            className="fill-stone-400 dark:fill-stone-500 text-[0.625rem] font-mono tabular-nums"
                          >
                            {formatCompactNumber(val, durScale.decimals)}m
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div ref={durScrollRef} className="flex-1 min-w-0 overflow-x-auto pb-1">
                    <svg
                      width={durSvgW}
                      height={svgH}
                      viewBox={`0 0 ${durSvgW} ${svgH}`}
                      className="block select-none"
                      role="img"
                      aria-label="Latch and pump duration trend chart"
                    >
                      {durScale.ticks.map((val) => {
                        const y = padT + plotH - (val / durMax) * plotH;
                        return (
                          <line
                            key={val}
                            x1={0}
                            x2={durSvgW - padR}
                            y1={y}
                            y2={y}
                            className="stroke-stone-200/80 dark:stroke-stone-800"
                            strokeDasharray={val === 0 ? undefined : '3 3'}
                          />
                        );
                      })}

                      {durBuckets.map((b, idx) => {
                        const slotW = durPlotW / Math.max(1, durBuckets.length);
                        const barW = Math.min(36, Math.max(4, slotW * 0.58));
                        const cx = padL + idx * slotW + slotW / 2;
                        const x = cx - barW / 2;

                        const latchH = (b.latchDurationMin / durMax) * plotH;
                        const exprH = (b.expressionDurationMin / durMax) * plotH;
                        const latchY = padT + plotH - latchH;
                        const exprY = latchY - exprH;

                        const durLabelStride = Math.max(
                          1,
                          Math.ceil(bfChartCfg.minLabelPx / Math.max(1, slotW))
                        );
                        const lastIdx = durBuckets.length - 1;
                        const showLabel =
                          idx === 0 ||
                          idx === lastIdx ||
                          (idx % durLabelStride === 0 &&
                            (lastIdx - idx) * slotW >= bfChartCfg.minLabelPx * 0.85);

                        const isHovered = hoveredDurIdx === idx;
                        const isFocused =
                          durGranularity === 'daily'
                            ? b.key === focusedDate
                            : b.key === pinnedDurKey;

                        return (
                          <g
                            key={b.key}
                            onMouseEnter={() => setHoveredDurIdx(idx)}
                            onMouseLeave={() => setHoveredDurIdx(null)}
                            onClick={() => {
                              if (durGranularity === 'daily') {
                                setFocusedDate(b.key);
                                setPinnedDurKey(b.key);
                              } else {
                                setPinnedDurKey(b.key);
                              }
                            }}
                            className="cursor-pointer"
                          >
                            <rect
                              x={padL + idx * slotW}
                              y={padT}
                              width={slotW}
                              height={plotH}
                              fill="transparent"
                            />
                            {(isHovered || isFocused) && (
                              <rect
                                x={x - 3}
                                y={padT}
                                width={barW + 6}
                                height={plotH}
                                rx={6}
                                className="fill-stone-100/80 dark:fill-stone-800/60"
                              />
                            )}
                            {b.latchDurationMin > 0 && (
                              <rect
                                x={x}
                                y={latchY}
                                width={barW}
                                height={Math.max(1, latchH)}
                                rx={b.expressionDurationMin > 0 ? 0 : 4}
                                className="fill-amber-500 dark:fill-amber-400"
                              />
                            )}
                            {b.expressionDurationMin > 0 && (
                              <rect
                                x={x}
                                y={exprY}
                                width={barW}
                                height={Math.max(1, exprH)}
                                rx={4}
                                className="fill-teal-500 dark:fill-teal-400"
                              />
                            )}
                            {showLabel && (
                              <text
                                x={cx}
                                y={svgH - 8}
                                textAnchor="middle"
                                className={`text-[0.625rem] font-mono ${
                                  isFocused
                                    ? 'fill-amber-700 dark:fill-amber-300 font-bold'
                                    : 'fill-stone-400 dark:fill-stone-500'
                                }`}
                              >
                                {b.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* Always-mounted fixed-height detail bar so clicking/hovering never resizes card */}
                <div className="mt-2 h-9 px-3 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 flex items-center justify-between gap-3 text-[0.6875rem] tabular-nums overflow-x-auto whitespace-nowrap">
                  {activeDurBucket ? (
                    <>
                      <span className="font-bold text-stone-900 dark:text-white shrink-0">
                        {activeDurBucket.subLabel}
                      </span>
                      <div className="flex items-center gap-3 font-mono shrink-0">
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">
                          Latch {activeDurBucket.latchDurationMin}m ({activeDurBucket.latchSessions})
                        </span>
                        <span className="text-teal-700 dark:text-teal-300 font-semibold">
                          Expression {activeDurBucket.expressionDurationMin}m (
                          {activeDurBucket.expressionSessions})
                        </span>
                        <span className="font-bold text-stone-800 dark:text-stone-200">
                          Total{' '}
                          {activeDurBucket.latchDurationMin +
                            activeDurBucket.expressionDurationMin}
                          m
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="text-stone-500 dark:text-stone-400">
                      Select a bar to inspect duration details
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
      </div>
    </div>
  );
};
