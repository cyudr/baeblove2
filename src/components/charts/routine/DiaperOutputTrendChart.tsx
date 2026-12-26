import React, { useEffect, useMemo, useRef, useState } from 'react';
import { editAction } from '../../views/routine/RhythmViews';
import type { RoutineRecord } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../../hooks/useChartContainerWidth';
import { APP_CONFIG } from '../../../appConfig';
import {
  buildDailyRoutineSeries,
  buildMonthlyRoutineBoxPlots,
  buildWeeklyRoutineBoxPlots,
  isStoolWarning,
  type DailyRoutineBucket,
  type DailySpanOption,
  type MonthlySpanOption,
  type RoutinePeriodBoxPlotBucket,
  type WeeklySpanOption,
} from '../../../utils/careInterpreter';
import { formatChartDay, formatDateWords } from '../../../utils/formatDate';
import { columnKeyAt, useTouchInspect } from '../../../hooks/useTouchInspect';
import { useItemCache } from '../../../hooks/useItemCache';
import { ChartTipFrame } from '../ChartTip';
import { useRhythmEdit } from '../RhythmEdit';
import { SvgBoxPlot } from './SvgBoxPlot';
import {
  ChartControls,
  LoggedByTipLine,
  type SharedChartControls,
  computeNiceAxisMax,
  dayRoutineTargets,
  formatLocalYMD,
  formatNum,
  getDayIndexLabel,
  getMonthIndexLabel,
  getWeekIndexLabel,
  isDiaperRow,
  useChartControlState,
  useRoutineStripSpec,
  useStripScroll,
} from './routineChartShared';

// Moved out of RoutineTrendCharts.tsx with the code unchanged.

// Stool colours on the Diapers trend, the same as the Rhythms Day timeline dots.
// Stacked from the top in colour-code order; '' is stool with no colour logged.
export const STOOL_WARNING_RING = '#dc2626';
export const stoolStackOrder: string[] = [...APP_CONFIG.diaper.stoolTypeOptions.map((o) => o.code as string), ''];
export const stoolChartColour = (code: string) =>
  APP_CONFIG.diaper.stoolChartColours[code] ?? APP_CONFIG.diaper.stoolUnknownChartColour;
export const stoolLegendWord = (code: string) =>
  code ? `${APP_CONFIG.diaper.stoolTypeWords[code] ?? code} stool` : 'Stool, colour not logged';

export interface DiaperOutputTrendChartProps {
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
  const { displayZoom, dayTimes } = useApp();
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
  }, [records, granularity, weeklySpan, monthlySpan, focusDate, endDate, stripSpec?.keys.length, stripSpec?.today, dayTimes.weekStart]);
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

  // Y axis numbers: every 2 diapers, wider steps on a taller axis. Each step divides the axis evenly.
  const dailyTicks = useMemo(() => {
    const step = dailyAxisMax <= 12 ? 2 : dailyAxisMax <= 30 ? 5 : 20;
    return Array.from({ length: Math.floor(dailyAxisMax / step) + 1 }, (_, i) => i * step);
  }, [dailyAxisMax]);
  /** Distance from the chart's top to `value` on the axis: the 1rem row of totals, then the bars. */
  const dailyTop = (value: number) =>
    `calc(1rem + ${(1 - Math.min(1, value / dailyAxisMax)) * dailyBarHeightPx}px)`;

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

  const drawColumn = useItemCache([dailySeries, dailyAxisMax, dailyBarHeightPx, dailyContainerW, strip?.colW, birthDate, formatLocalYMD(new Date())]);
  useTouchInspect<string>(dailyScrollRef, {
    at: (cx) => columnKeyAt(dailyScrollRef.current, cx),
    current: selectedKey,
    select: setSelectedKey,
  });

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
        <div className="flex items-start">
        {/* Y axis, diapers a day: stays in place while the days scroll (owner, Dec 25 2026) */}
        <div
          className="relative shrink-0 w-6 select-none"
          style={{ height: `calc(1rem + ${dailyBarHeightPx}px)` }}
          aria-hidden="true"
        >
          <div
            className="absolute right-0 top-4 border-r border-stone-200 dark:border-stone-800"
            style={{ height: `${dailyBarHeightPx}px` }}
          />
          {dailyTicks.map((tick) => (
            <div
              key={tick}
              className="absolute right-0 flex items-center gap-0.5 -translate-y-1/2"
              style={{ top: dailyTop(tick) }}
            >
              <span className="text-[0.5625rem] leading-none font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {tick}
              </span>
              <span className="w-1 border-t border-stone-300 dark:border-stone-700" />
            </div>
          ))}
        </div>
        <div
          ref={dailyScrollRef}
          {...(strip?.handlers ?? {})}
          className={`flex-1 min-w-0 overflow-x-auto pb-1 ${strip ? 'overscroll-x-contain scrollbar-none select-none' : ''}`}
        >
          <div
            className={`relative flex items-end ${strip ? '' : 'justify-between w-full'}`}
            style={
              strip
                ? { width: `${dailySeries.length * strip.colW}px` }
                : { minWidth: `${dailySeries.length * routineChartCfg.dailyDiaperMinColPx}px` }
            }
          >
            {/* Gridlines behind the bars, one per axis number */}
            {dailyTicks.map((tick) => (
              <div
                key={`grid-${tick}`}
                className="pointer-events-none absolute left-0 right-0 border-t border-stone-200/80 dark:border-stone-800"
                style={{ top: dailyTop(tick) }}
              />
            ))}

            {/* Pediatric hydration reference line (pixel-aligned to dynamic bar plot zone) */}
            <div
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-pink-500/80 dark:border-pink-400/80 z-20"
              style={{
                top: dailyTop(hydrationBenchmark),
              }}
              title={`Pediatric hydration benchmark: ≥${hydrationBenchmark} wet + mixed diapers/day`}
            />

            {dailySeries.map((bucket, idx) => drawColumn(bucket.date, activeKey === bucket.date, () => {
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
            }))}
          </div>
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
          onTouchKey={setSelectedKey}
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
