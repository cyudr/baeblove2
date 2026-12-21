import React, { useEffect, useMemo, useRef, useState } from 'react';
import { editAction } from '../../views/routine/RhythmViews';
import type { RoutineRecord } from '../../../types';
import { UnitConverter } from '../../../data/growthStandards';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../../hooks/useChartContainerWidth';
import { APP_CONFIG } from '../../../appConfig';
import {
  buildDailyRoutineSeries,
  buildMonthlyRoutineBoxPlots,
  buildWeeklyRoutineBoxPlots,
  isMilkTargetEligibleOnDate,
  type DailyRoutineBucket,
  type DailySpanOption,
  type MonthlySpanOption,
  type ResolvedDailyWeight,
  type RoutinePeriodBoxPlotBucket,
  type WeeklySpanOption,
} from '../../../utils/careInterpreter';
import { formatChartDay, formatDateWords } from '../../../utils/formatDate';
import {
  computeProjectedFeedPlan,
} from '../../../utils/milkPlan';
import { ChartTipFrame } from '../ChartTip';
import { useRhythmEdit } from '../RhythmEdit';
import { ageDaysOnDate, computeDailyMilkRange } from '../../../utils/milkTargets';
import { SvgBoxPlot } from './SvgBoxPlot';
import {
  ChartControls,
  LoggedByTipLine,
  type SharedChartControls,
  computeLoggedFeedBoundariesMl,
  computeNiceAxisMax,
  computePeriodRecommendedMl,
  dayRoutineTargets,
  formatLocalYMD,
  formatNum,
  getDayIndexLabel,
  getMonthIndexLabel,
  getPeriodEligibleMilkDates,
  getWeekIndexLabel,
  isFeedRow,
  milkTargetPct,
  useChartControlState,
  useRoutineStripSpec,
  useStripScroll,
} from './routineChartShared';

// Moved out of RoutineTrendCharts.tsx with the code unchanged.

export interface FeedingVolumeTrendChartProps {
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
