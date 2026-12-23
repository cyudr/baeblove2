import React, { useEffect, useMemo, useRef } from 'react';
import { columnKeyAt, useTouchInspect } from '../../../hooks/useTouchInspect';
import { useItemCache } from '../../../hooks/useItemCache';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../../hooks/useChartContainerWidth';
import { APP_CONFIG } from '../../../appConfig';
import {
  type BoxPlotStats,
  type RoutinePeriodBoxPlotBucket,
} from '../../../utils/careInterpreter';
import { type RoutineStripSpec, isCurrentPeriodKey, useStripScroll } from './routineChartShared';

// Moved out of RoutineTrendCharts.tsx with the code unchanged.

export interface SvgBoxPlotProps {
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
  /** Pick (or clear) a period while a finger is on the chart. */
  onTouchKey: (key: string | null) => void;
  /** Rhythms card: every week or month in one sideways strip, the span setting how many fit in view. */
  strip?: RoutineStripSpec | null;
}

export const SvgBoxPlot: React.FC<SvgBoxPlotProps> = ({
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
  onTouchKey,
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

  // Texts, not the function: getSubLabel is a new function on every render.
  const subLabels = periods.map((p) => getSubLabel?.(p) ?? '').join('|');
  const drawPeriod = useItemCache([periods, subLabels, axisMax, svgHeight, colStep, accent]);
  useTouchInspect<string>(containerRef, {
    at: (cx) => columnKeyAt(containerRef.current, cx),
    current: activeKey,
    select: onTouchKey,
  });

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
        {periods.map((period, idx) => drawPeriod(period.key, activeKey === period.key, () => {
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
        }))}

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
