import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Thermometer,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../../hooks/useChartContainerWidth';
import {
  buildNiceTicksWithStep,
  computeNiceAxisScale,
} from '../../../utils/chartZoom';
import { useZoomableYScale } from '../../../hooks/useZoomableYScale';
import { classifyTemperature, getGrowthRecordDate } from '../../../utils/careInterpreter';
import type {
  GrowthRecord,
} from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';
import {
  MS_PER_DAY,
  SECONDARY_CHART_CFG,
  type SvgPinchState,
  TEMP_THRESHOLDS,
  formatDayNumberFullDate,
  formatDayNumberLabel,
  useSvgPinchZoom,
} from './growthChartShared';

// Moved out of GrowthSecondaryCharts.tsx with the code unchanged.

interface MiniTemperatureCardProps {
  growthRecords: GrowthRecord[];
  isDark: boolean;
}

interface TempPoint {
  id: number;
  ts: number;
  dayNum: number;
  date: string;
  time: string | null;
  tempC: number;
  fahrenheit: number;
  severity: 'low' | 'normal' | 'elevated' | 'fever';
  label: string;
  remark: string | null;
  loggedBy?: string | null;
}

interface TempScrubber {
  dayNum: number;
  svgX: number;
  nearestReading?: TempPoint & { x: number; y: number };
}

export const MiniTemperatureCard: React.FC<MiniTemperatureCardProps> = ({ growthRecords, isDark }) => {
  const { displayZoom } = useApp();
  const figureScale = getFigureZoomScale(displayZoom);
  const uid = useId().replace(/:/g, '');
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const measuredBoxW = useChartContainerWidth(chartBoxRef, SECONDARY_CHART_CFG.fallbackWidthPx);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [customXRange, setCustomXRange] = useState<[number, number] | null>(null);
  const [customYRange, setCustomYRange] = useState<[number, number] | null>(null);
  const currentXRangeRef = useRef<[number, number]>([0, 1]);
  const isCustomZoomedRef = useRef(false);
  const pinchStateRef = useRef<SvgPinchState | null>(null);
  const suppressScrubUntilLiftRef = useRef(false);

  const [hoveredPoint, setHoveredPoint] = useState<(TempPoint & { x: number; y: number }) | null>(
    null
  );
  const [scrubberState, setScrubberState] = useState<TempScrubber | null>(null);

  const points = useMemo<TempPoint[]>(() => {
    const list: TempPoint[] = [];
    for (const g of growthRecords) {
      if (typeof g.temperature !== 'number' || !Number.isFinite(g.temperature) || g.temperature <= 0) {
        continue;
      }
      const dateStr = getGrowthRecordDate(g);
      const timePart = g.time ? g.time.slice(0, 5) : null;
      const isoGuess = timePart ? `${dateStr}T${timePart}:00` : `${dateStr}T12:00:00`;
      const parsed = new Date(isoGuess).getTime();
      const ts = Number.isFinite(parsed) ? parsed : new Date(g.created_at).getTime();
      const cls = classifyTemperature(g.temperature);
      list.push({
        id: g.id,
        ts,
        dayNum: ts / MS_PER_DAY,
        date: dateStr,
        time: timePart,
        tempC: g.temperature,
        fahrenheit: cls.fahrenheit,
        severity: cls.severity,
        label: cls.label,
        remark: g.remark,
        loggedBy: g.name ?? null,
      });
    }
    return list.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.id - b.id));
  }, [growthRecords]);

  const latestDayNum = useMemo(
    () => (points.length > 0 ? points[points.length - 1].dayNum : null),
    [points]
  );

  const prevLatestDayRef = useRef<number | null>(latestDayNum);
  useEffect(() => {
    const prevMax = prevLatestDayRef.current;
    prevLatestDayRef.current = latestDayNum;
    if (
      latestDayNum !== null &&
      (prevMax === null || latestDayNum > prevMax + 1e-6) &&
      customXRange !== null &&
      latestDayNum > customXRange[1]
    ) {
      setCustomXRange(null);
    }
  }, [latestDayNum, customXRange]);

  const { domainMin, domainMax, baseXRange } = useMemo(() => {
    if (points.length === 0) {
      return { domainMin: 0, domainMax: 7, baseXRange: [0, 7] as [number, number] };
    }
    const minD = points[0].dayNum;
    const maxD = points[points.length - 1].dayNum;
    const rawSpan = Math.max(0.25, maxD - minD);
    const padDays = points.length === 1 ? 1.5 : Math.max(0.25, rawSpan * 0.1);
    const baseMin = minD - padDays;
    const baseMax = maxD + padDays;
    const outerPad = Math.max(2, rawSpan * 0.5);
    return {
      domainMin: minD - outerPad,
      domainMax: maxD + outerPad,
      baseXRange: [baseMin, baseMax] as [number, number],
    };
  }, [points]);

  const [xMin, xMax] = customXRange ?? baseXRange;
  currentXRangeRef.current = [xMin, xMax];
  const isCustomZoomed = customXRange !== null || customYRange !== null;
  isCustomZoomedRef.current = isCustomZoomed;

  const xSpan = Math.max(0.0001, xMax - xMin);

  const autoYScale = useMemo(() => {
    const visibleVals = points
      .filter((p) => p.dayNum >= xMin - 1e-6 && p.dayNum <= xMax + 1e-6)
      .map((p) => p.tempC);
    const vals = visibleVals.length > 0 ? visibleVals : points.map((p) => p.tempC);
    // Always keep normal baseline band and fever reference from APP_CONFIG in comfortable view
    const rawMin = vals.length > 0 ? Math.min(TEMP_THRESHOLDS.lowMaxExclusive - 0.2, ...vals) : TEMP_THRESHOLDS.lowMaxExclusive - 0.5;
    const rawMax = vals.length > 0 ? Math.max(TEMP_THRESHOLDS.feverMinInclusive + 0.1, ...vals) : TEMP_THRESHOLDS.feverMinInclusive + 0.5;
    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 5,
      paddingRatio: 0.08,
      clampMinZero: false,
      minSpan: 1.5,
    });
  }, [points, xMin, xMax]);

  const { yScale, currentYRangeRef, autoYSpanRef } = useZoomableYScale(
    autoYScale,
    customYRange,
    5
  );

  const xTickSpec = useMemo(() => {
    return buildNiceTicksWithStep(xMin, xMax, [0.25, 0.5, 1, 2, 3, 5, 7, 14, 30, 60], 5);
  }, [xMin, xMax]);

  const svgW = Math.max(
    SECONDARY_CHART_CFG.minWidthPx,
    Math.min(SECONDARY_CHART_CFG.maxWidthPx, measuredBoxW)
  );
  const svgH = Math.round(
    Math.max(
      SECONDARY_CHART_CFG.minHeightPx,
      Math.min(SECONDARY_CHART_CFG.maxHeightPx, svgW * SECONDARY_CHART_CFG.heightAspectRatio)
    ) * figureScale
  );
  const pad = useMemo(
    () => ({
      top: 12,
      right: svgW < SECONDARY_CHART_CFG.compactBreakpointPx ? 18 : 26,
      bottom: 24,
      left: svgW < SECONDARY_CHART_CFG.compactBreakpointPx ? 34 : 44,
    }),
    [svgW]
  );
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const scaleX = useCallback(
    (dayNum: number) => pad.left + ((dayNum - xMin) / xSpan) * plotW,
    [pad.left, xMin, xSpan, plotW]
  );

  const scaleY = useCallback(
    (tempC: number) => {
      const span = Math.max(0.0001, yScale.max - yScale.min);
      return pad.top + plotH - ((tempC - yScale.min) / span) * plotH;
    },
    [pad.top, plotH, yScale.min, yScale.max]
  );

  const plottedAllPoints = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        x: scaleX(p.dayNum),
        y: scaleY(p.tempC),
      })),
    [points, scaleX, scaleY]
  );

  const visiblePoints = useMemo(
    () => plottedAllPoints.filter((p) => p.dayNum >= xMin - 1e-6 && p.dayNum <= xMax + 1e-6),
    [plottedAllPoints, xMin, xMax]
  );

  const linePath = useMemo(() => {
    if (plottedAllPoints.length < 2) return '';
    return plottedAllPoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }, [plottedAllPoints]);

  const clearInspect = useCallback(() => {
    setScrubberState(null);
    setHoveredPoint(null);
  }, []);

  useSvgPinchZoom({
    svgRef,
    svgWidth: svgW,
    padLeft: pad.left,
    padRight: pad.right,
    domainMin,
    domainMax,
    minSpan: 0.25,
    currentRangeRef: currentXRangeRef,
    isCustomZoomedRef,
    pinchStateRef,
    suppressScrubUntilLiftRef,
    onRangeChange: setCustomXRange,
    onClearInspect: clearInspect,
    enabled: points.length > 0,
    yZoom: {
      svgHeight: svgH,
      padTop: pad.top,
      padBottom: pad.bottom,
      currentRangeRef: currentYRangeRef,
      autoSpanRef: autoYSpanRef,
      domainMin: undefined,
      onRangeChange: setCustomYRange,
    },
  });

  const updateScrubberBySvgX = useCallback(
    (svgX: number) => {
      if (svgX < pad.left || svgX > svgW - pad.right) {
        setScrubberState(null);
        return;
      }
      const ratio = (svgX - pad.left) / plotW;
      const scrubbedDay = xMin + ratio * xSpan;
      const tolerance = Math.max(0.15, xSpan * 0.055);
      let nearest: (typeof visiblePoints)[number] | undefined;
      let bestDist = Infinity;
      for (const p of visiblePoints) {
        const dist = Math.abs(p.dayNum - scrubbedDay);
        if (dist <= tolerance && dist < bestDist) {
          bestDist = dist;
          nearest = p;
        }
      }
      setScrubberState({
        dayNum: scrubbedDay,
        svgX: scaleX(scrubbedDay),
        nearestReading: nearest,
      });
    },
    [pad.left, pad.right, plotW, svgW, xMin, xSpan, visiblePoints, scaleX]
  );

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * svgW;
    updateScrubberBySvgX(svgX);
  };

  const handleSvgTouch = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length !== 1 || pinchStateRef.current || suppressScrubUntilLiftRef.current) {
      return;
    }
    setHoveredPoint(null);
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.touches[0].clientX - rect.left) / rect.width) * svgW;
    updateScrubberBySvgX(svgX);
  };

  const latest = plottedAllPoints[plottedAllPoints.length - 1] ?? null;
  const minTemp = points.length > 0 ? Math.min(...points.map((p) => p.tempC)) : null;
  const maxTemp = points.length > 0 ? Math.max(...points.map((p) => p.tempC)) : null;

  const pointFill = (severity: TempPoint['severity']) => {
    switch (severity) {
      case 'fever':
        return isDark ? '#fb7185' : '#e11d48';
      case 'elevated':
        return isDark ? '#fbbf24' : '#d97706';
      case 'low':
        return isDark ? '#38bdf8' : '#0284c7';
      default:
        return isDark ? '#34d399' : '#059669';
    }
  };

  const severityBadgeBg = (severity: TempPoint['severity']) => {
    switch (severity) {
      case 'fever':
        return 'bg-rose-600';
      case 'elevated':
        return 'bg-amber-600';
      case 'low':
        return 'bg-sky-600';
      default:
        return 'bg-emerald-600';
    }
  };

  const severityTextClass = (severity: TempPoint['severity']) => {
    switch (severity) {
      case 'fever':
        return 'text-rose-600 dark:text-rose-400';
      case 'elevated':
        return 'text-amber-600 dark:text-amber-400';
      case 'low':
        return 'text-sky-600 dark:text-sky-400';
      default:
        return 'text-emerald-700 dark:text-emerald-400';
    }
  };

  const yNormalTop = scaleY(TEMP_THRESHOLDS.normalMaxInclusive);
  const yNormalBottom = scaleY(TEMP_THRESHOLDS.lowMaxExclusive);
  const yFever = scaleY(TEMP_THRESHOLDS.feverMinInclusive);
  const amberStroke = isDark ? '#fbbf24' : '#d97706';

  return (
    <div className="min-w-0 overflow-hidden bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-2.5 sm:p-4 shadow-xs flex flex-col justify-between gap-2 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-white break-words">
              Temperature
            </h3>
            {isCustomZoomed && (
              <button
                type="button"
                onClick={() => {
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                title="Reset zoom back to auto range"
                className="px-2 py-0.5 text-[0.625rem] font-semibold rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
              >
                Reset Zoom
              </button>
            )}
          </div>
          <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
            Normal {TEMP_THRESHOLDS.lowMaxExclusive.toFixed(1)}–{TEMP_THRESHOLDS.normalMaxInclusive.toFixed(1)}°C · Fever ≥ {TEMP_THRESHOLDS.feverMinInclusive.toFixed(1)}°C
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">
            {latest ? `${latest.tempC.toFixed(1)}°C` : '—'}
          </div>
          <div className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 flex items-center justify-end gap-1">
            {latest ? (
              <>
                <span className={`font-sans font-semibold ${severityTextClass(latest.severity)}`}>
                  {latest.label}
                </span>
                <span aria-hidden="true">·</span>
                <span>{latest.fahrenheit.toFixed(1)}°F</span>
              </>
            ) : (
              <span>No data</span>
            )}
          </div>
        </div>
      </div>

      {/* Static-Height 3-Row Scrubber / Latest Summary Strip (matches Weight Growth Chart) */}
      <div
        className={`h-[4.75rem] px-3 py-2 rounded-xl flex flex-col justify-between border text-xs overflow-hidden transition-colors ${
          hoveredPoint || scrubberState
            ? 'bg-amber-50/85 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-stone-800 dark:text-stone-200'
            : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200/60 dark:border-stone-700/60 text-stone-700 dark:text-stone-300'
        }`}
      >
        {hoveredPoint ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-amber-950 dark:text-amber-200 truncate">
                Recorded: {hoveredPoint.date}
                {hoveredPoint.time ? ` · ${hoveredPoint.time}` : ''}
                {hoveredPoint.loggedBy ? ` · By ${hoveredPoint.loggedBy}` : ''}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={clearInspect}
                  className="text-[0.625rem] font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded-md ${severityBadgeBg(
                  hoveredPoint.severity
                )} text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate`}
              >
                Logged: {hoveredPoint.tempC.toFixed(1)}°C ({hoveredPoint.label})
              </span>
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                {hoveredPoint.fahrenheit.toFixed(1)}°F
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              {hoveredPoint.remark ? (
                <span className="font-sans truncate">Note: {hoveredPoint.remark}</span>
              ) : (
                <>
                  <span className="shrink-0">
                    Normal: {TEMP_THRESHOLDS.lowMaxExclusive.toFixed(1)}–{TEMP_THRESHOLDS.normalMaxInclusive.toFixed(1)}°C
                  </span>
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                    |
                  </span>
                  <span className="shrink-0">Fever ≥ {TEMP_THRESHOLDS.feverMinInclusive.toFixed(1)}°C</span>
                </>
              )}
            </div>
          </>
        ) : scrubberState ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-amber-950 dark:text-amber-200 truncate">
                Inspecting: {formatDayNumberFullDate(scrubberState.dayNum)}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={clearInspect}
                  className="text-[0.625rem] font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              {scrubberState.nearestReading ? (
                <>
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded-md ${severityBadgeBg(
                      scrubberState.nearestReading.severity
                    )} text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate`}
                  >
                    Logged: {scrubberState.nearestReading.tempC.toFixed(1)}°C (
                    {scrubberState.nearestReading.label})
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 min-w-0 truncate whitespace-nowrap">
                    {scrubberState.nearestReading.loggedBy ? <span className="font-sans">By {scrubberState.nearestReading.loggedBy} · </span> : null}
                    {scrubberState.nearestReading.date}
                    {scrubberState.nearestReading.time ? ` ${scrubberState.nearestReading.time}` : ''}
                  </span>
                </>
              ) : (
                <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                  Logged: —
                </span>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              <span className="shrink-0">
                <span className="font-sans">Normal: </span>
                <strong className="text-stone-900 dark:text-white">
                  {TEMP_THRESHOLDS.lowMaxExclusive.toFixed(1)}–{TEMP_THRESHOLDS.normalMaxInclusive.toFixed(1)}°C
                </strong>
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                |
              </span>
              <span className="truncate">
                <span className="font-sans">Fever: </span>≥ {TEMP_THRESHOLDS.feverMinInclusive.toFixed(1)}°C
              </span>
            </div>
          </>
        ) : latest ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                {/* The card title already shows the latest °C (round 3 review, U16). */}
                <span className="font-bold text-stone-900 dark:text-white shrink-0">Latest reading</span>
                <span className="text-[0.625rem] font-mono text-stone-500 dark:text-stone-400 shrink-0">
                  {latest.fahrenheit.toFixed(1)}°F
                </span>
              </div>
              <span className="hidden sm:inline text-[0.625rem] text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                Pinch to zoom · Hover or touch
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="truncate text-[0.6875rem]">
                Status:{' '}
                <strong className={severityTextClass(latest.severity)}>{latest.label}</strong>
              </span>
              {minTemp !== null && maxTemp !== null && (
                <span className="text-[0.6875rem] font-mono tabular-nums text-stone-600 dark:text-stone-400 shrink-0 whitespace-nowrap">
                  Range: {minTemp.toFixed(1)}–{maxTemp.toFixed(1)}°C
                </span>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-500 dark:text-stone-400">
              <span className="truncate">
                Date: {formatDateWords(latest.date)}
                {latest.time ? ` ${latest.time}` : ''}
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                |
              </span>
              <span className="shrink-0">
                {points.length} {points.length === 1 ? 'reading' : 'readings'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="min-h-[1.125rem] flex items-center font-bold text-stone-800 dark:text-stone-200 leading-tight break-words">
              Temperature Trend Baseline
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              No temperature readings recorded yet
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              Log daily vitals above to track temperature against normal range
            </div>
          </>
        )}
      </div>

      {/* Chart Canvas or Empty State */}
      {points.length === 0 ? (
        <div className="h-[11.25rem] rounded-xl bg-stone-50/70 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-800 flex items-center justify-center px-4 text-center">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No temperature readings recorded yet.
          </p>
        </div>
      ) : (
        <div ref={chartBoxRef} className="w-full min-w-0 overflow-hidden select-none">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto block cursor-crosshair touch-pan-y select-none"
            role="img"
            aria-label="Body temperature trend chart in degrees Celsius"
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHoveredPoint(null)}
            onTouchStart={handleSvgTouch}
            onTouchMove={handleSvgTouch}
          >
            <defs>
              <clipPath id={`clip-temp-${uid}`}>
                <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>

            {/* Y gridlines & ticks */}
            {yScale.ticks.map((tick) => {
              const y = scaleY(tick);
              return (
                <g key={`ty-${tick}`}>
                  <line
                    x1={pad.left}
                    x2={svgW - pad.right}
                    y1={y}
                    y2={y}
                    className="stroke-stone-200/80 dark:stroke-stone-800"
                    strokeDasharray="2 3"
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-stone-400 dark:fill-stone-500 text-[0.5625rem] font-mono tabular-nums"
                  >
                    {tick.toFixed(Math.max(1, yScale.decimals))}
                  </text>
                </g>
              );
            })}

            {/* X gridlines & date ticks */}
            {xTickSpec.ticks.map((tickDay) => {
              const x = scaleX(tickDay);
              if (x < pad.left - 2 || x > svgW - pad.right + 2) return null;
              return (
                <g key={`tx-${tickDay}`}>
                  <line
                    x1={x}
                    x2={x}
                    y1={pad.top}
                    y2={pad.top + plotH}
                    stroke={isDark ? '#292524' : '#f5f5f4'}
                    strokeWidth={1}
                  />
                  <line
                    x1={x}
                    x2={x}
                    y1={pad.top + plotH}
                    y2={pad.top + plotH + 3}
                    className="stroke-stone-300 dark:stroke-stone-700"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={svgH - 7}
                    textAnchor="middle"
                    className="fill-stone-400 dark:fill-stone-500 text-[0.5625rem] font-mono tabular-nums"
                  >
                    {formatDayNumberLabel(tickDay, xSpan < 2)}
                  </text>
                </g>
              );
            })}

            {/* Clipped plot region: Normal zone + Fever line + Temperature polyline */}
            <g clipPath={`url(#clip-temp-${uid})`}>
              {/* Normal range shaded zone (36.0 – 37.4°C) */}
              <rect
                x={pad.left}
                y={Math.min(yNormalTop, yNormalBottom)}
                width={plotW}
                height={Math.max(1, Math.abs(yNormalBottom - yNormalTop))}
                fill={isDark ? 'rgba(16, 185, 129, 0.13)' : 'rgba(16, 185, 129, 0.11)'}
              />

              {/* Fever threshold dashed line */}
              {TEMP_THRESHOLDS.feverMinInclusive >= yScale.min &&
                TEMP_THRESHOLDS.feverMinInclusive <= yScale.max && (
                  <line
                    x1={pad.left}
                    x2={svgW - pad.right}
                    y1={yFever}
                    y2={yFever}
                    className="stroke-rose-500/75 dark:stroke-rose-400/75"
                    strokeWidth={1.15}
                    strokeDasharray="4 3"
                  />
                )}

              {/* Temperature line */}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke={amberStroke}
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </g>

            {/* Right-edge Fever threshold label */}
            {TEMP_THRESHOLDS.feverMinInclusive >= yScale.min &&
              TEMP_THRESHOLDS.feverMinInclusive <= yScale.max && (
                <text
                  x={svgW - pad.right + 3}
                  y={yFever + 3}
                  className="fill-rose-500 dark:fill-rose-400 text-[0.5rem] font-mono font-semibold"
                >
                  {TEMP_THRESHOLDS.feverMinInclusive.toFixed(0)}°C
                </text>
              )}

            {/* Axes */}
            <line
              x1={pad.left}
              x2={pad.left}
              y1={pad.top}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />
            <line
              x1={pad.left}
              x2={svgW - pad.right}
              y1={pad.top + plotH}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />

            {/* Hover/Click Precision Crosshair Guides to X and Y axes */}
            {hoveredPoint &&
              hoveredPoint.x >= pad.left - 1 &&
              hoveredPoint.x <= svgW - pad.right + 1 && (
                <g className="pointer-events-none">
                  <line
                    x1={pad.left}
                    y1={hoveredPoint.y}
                    x2={hoveredPoint.x}
                    y2={hoveredPoint.y}
                    stroke={pointFill(hoveredPoint.severity)}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                  <line
                    x1={hoveredPoint.x}
                    y1={hoveredPoint.y}
                    x2={hoveredPoint.x}
                    y2={pad.top + plotH}
                    stroke={pointFill(hoveredPoint.severity)}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                </g>
              )}

            {/* Real-time Vertical Scrubber Guideline */}
            {scrubberState && !hoveredPoint && (
              <g className="pointer-events-none">
                <line
                  x1={scrubberState.svgX}
                  y1={pad.top}
                  x2={scrubberState.svgX}
                  y2={pad.top + plotH}
                  stroke={amberStroke}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              </g>
            )}

            {/* Interactive temperature points */}
            {visiblePoints.map((p) => {
              const isHovered = hoveredPoint?.id === p.id;
              const fill = pointFill(p.severity);
              return (
                <g
                  key={p.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredPoint(p)}
                  onMouseLeave={() => setHoveredPoint(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setHoveredPoint(p);
                  }}
                >
                  <circle cx={p.x} cy={p.y} r={9} fill="transparent" />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered ? 5 : 3.4}
                    fill={fill}
                    opacity={isHovered ? 0.24 : 0.14}
                  />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isHovered ? 3.2 : 2.1}
                    fill={fill}
                    stroke={isDark ? '#1c1917' : '#ffffff'}
                    strokeWidth={1.2}
                  />
                </g>
              );
            })}

            {/* Unit indicator */}
            <text
              x={pad.left - 6}
              y={pad.top - 4}
              textAnchor="end"
              className="fill-stone-400 dark:fill-stone-500 text-[0.5312rem] font-mono"
            >
              °C
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// GrowthSecondaryCharts Container
// ============================================================================
