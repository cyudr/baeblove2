import React, { useEffect, useMemo, useRef, useState } from 'react';
import { careToday } from '../../../lib/dayTimes';
import { editAction } from '../../views/routine/RhythmViews';
import type { RoutineRecord } from '../../../types';
import { computeNiceAxisScale, formatCompactNumber } from '../../../utils/chartZoom';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale } from '../../../hooks/useChartContainerWidth';
import { APP_CONFIG } from '../../../appConfig';
import {
  buildDailyRoutineIntervalSeries,
  buildMonthlyRoutineIntervalBoxPlots,
  buildWeeklyRoutineIntervalBoxPlots,
  type BoxPlotStats,
  type DailyRoutineIntervalBucket,
  type DailySpanOption,
  type MonthlySpanOption,
  type PeriodRoutineIntervalBucket,
  type WeeklySpanOption,
} from '../../../utils/careInterpreter';
import { formatChartDay, formatDateWords } from '../../../utils/formatDate';
import { columnKeyAt, useTouchInspect } from '../../../hooks/useTouchInspect';
import { useItemCache } from '../../../hooks/useItemCache';
import { ChartTipFrame } from '../ChartTip';
import { useRhythmEdit } from '../RhythmEdit';
import {
  ChartControls,
  LoggedByTipLine,
  type SharedChartControls,
  dayRoutineTargets,
  formatHoursHm,
  formatNum,
  getDayIndexLabel,
  getMonthIndexLabel,
  getWeekIndexLabel,
  isCurrentPeriodKey,
  isDiaperRow,
  isFeedRow,
  useChartControlState,
  useRoutineStripSpec,
  useStripScroll,
} from './routineChartShared';

// Moved out of RoutineTrendCharts.tsx with the code unchanged.

export interface RoutineIntervalTrendChartProps {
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
  const { displayZoom, dayTimes } = useApp();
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
  }, [records, granularity, weeklySpan, monthlySpan, focusDate, endDate, stripSpec?.keys.length, stripSpec?.today, dayTimes.weekStart]);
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

  const drawColumn = useItemCache([
    granularity,
    dailySeries,
    periodBuckets,
    colStep,
    dailyOffset,
    xLabelStride,
    svgHeight,
    yScale.min,
    yScale.max,
    showFeeds,
    showDiapers,
    birthDate,
    careToday(),
  ]);
  useTouchInspect<string>(scrollRef, {
    at: (cx) => columnKeyAt(scrollRef.current, cx),
    current: selectedKey,
    select: setSelectedKey,
  });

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
              {dailySeries.map((bucket, idx) => drawColumn(bucket.date, activeKey === bucket.date, () => {
                const cx = padLeft + idx * colStep + colStep / 2;
                const isSelected = activeKey === bucket.date;
                // Today is marked in every Rhythms chart (owner, Dec 18 2026).
              const isToday = bucket.date === careToday();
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
              }))}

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
              {dailySeries.map((bucket, idx) => drawColumn(`dots-${bucket.date}`, activeKey === bucket.date, () => {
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
              }))}
            </>
          ) : (
            /* Weekly & Monthly paired side-by-side box plots */
            periodBuckets.map((period, idx) => drawColumn(period.key, activeKey === period.key, () => {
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
            }))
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
