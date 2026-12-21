import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Ruler,
  CircleDot,
  Plus,
  TrendingUp,
} from 'lucide-react';
import {
  calculatePercentile,
  getWHOCurve,
  getActiveGrowthStandard,
  type GrowthBandKey,
  UnitConverter,
  type MetricType,
  type WHODataPoint,
} from '../../../data/growthStandards';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../../hooks/useChartContainerWidth';
import {
  buildNiceTicksWithStep,
  computeAutoZoomRange,
  computeNiceAxisScale,
  formatCompactNumber,
} from '../../../utils/chartZoom';
import { useZoomableYScale } from '../../../hooks/useZoomableYScale';
import {
  ageUnitToDays,
  computeExactAgeFromBirth,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  daysToAgeUnit,
  formatAdaptiveAgeFromDays,
  formatAgeAxisTick,
  selectAutoAgeUnit,
} from '../../../utils/ageCalculator';
import { APP_CONFIG } from '../../../appConfig';
import type {
  BabyMeasurement,
  ChildProfile,
  FetalMeasurement,
  UnitSystem,
} from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';
import { formatPercentile } from '../../../utils/formatNumber';
import {
  SECONDARY_CHART_CFG,
  type SvgPinchState,
  domainMaxDays,
  formatGestationalWeeksLabel,
  interpolateWHO,
  useSvgPinchZoom,
} from './growthChartShared';

// Moved out of GrowthSecondaryCharts.tsx with the code unchanged.

interface MiniWhoMetricCardProps {
  title: string;
  subtitle: string;
  metric: Extract<MetricType, 'length' | 'headCircumference'>;
  accent: 'teal' | 'violet';
  profile: ChildProfile | undefined;
  measurements: BabyMeasurement[];
  fetalMeasurements?: FetalMeasurement[];
  unitSystem: UnitSystem;
  isDark: boolean;
  onOpenLogModal?: () => void;
}

interface MiniWhoPoint {
  id: string;
  xVal: number;
  rawVal: number;
  displayVal: number;
  date: string;
  ageLabel: string;
  percentile: number | null;
  zScore: number | null;
  loggedBy?: string | null;
}

interface MiniWhoScrubber {
  xVal: number;
  svgX: number;
  p3: number | null;
  p50: number | null;
  p97: number | null;
  nearestMeasurement?: MiniWhoPoint & { x: number; y: number };
}

export const MiniWhoMetricCard: React.FC<MiniWhoMetricCardProps> = ({
  title,
  subtitle,
  metric,
  accent,
  profile,
  measurements,
  fetalMeasurements = [],
  unitSystem,
  isDark,
  onOpenLogModal,
}) => {
  const { displayZoom } = useApp();
  const figureScale = getFigureZoomScale(displayZoom);
  const uid = useId().replace(/:/g, '');
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const measuredBoxW = useChartContainerWidth(chartBoxRef, SECONDARY_CHART_CFG.fallbackWidthPx);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [customXRange, setCustomXRange] = useState<[number, number] | null>(null);
  const [customYRange, setCustomYRange] = useState<[number, number] | null>(null);
  const currentXRangeRef = useRef<[number, number]>([0, 12 * DAYS_PER_MONTH]);
  const isCustomZoomedRef = useRef(false);
  const pinchStateRef = useRef<SvgPinchState | null>(null);
  const suppressScrubUntilLiftRef = useRef(false);

  const [hoveredPoint, setHoveredPoint] = useState<(MiniWhoPoint & { x: number; y: number }) | null>(
    null
  );
  const [scrubberState, setScrubberState] = useState<MiniWhoScrubber | null>(null);

  const isFetal = profile?.type === 'fetal';
  const unitSuffix = isFetal ? 'mm' : unitSystem === 'imperial' ? 'in' : 'cm';

  const toDisplayVal = useCallback(
    (val: number) => {
      if (isFetal) return val;
      return unitSystem === 'imperial' ? val / 2.54 : val;
    },
    [isFetal, unitSystem]
  );

  const formatMetricVal = useCallback(
    (rawVal: number) => {
      if (isFetal) return `${rawVal.toFixed(1)} mm`;
      return UnitConverter.formatLength(rawVal, unitSystem);
    },
    [isFetal, unitSystem]
  );

  const rawCurve = useMemo(() => {
    if (!profile || profile.type !== 'baby') return [];
    return getWHOCurve(metric, profile.gender);
  }, [profile, metric]);

  const points = useMemo<MiniWhoPoint[]>(() => {
    if (isFetal) {
      return fetalMeasurements
        .map((m): MiniWhoPoint | null => {
          const val = metric === 'headCircumference' ? m.hcMm : (m.crlMm ?? m.flMm);
          if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
          const exactWeeks = m.gestationalWeeks + m.gestationalDays / 7;
          return {
            id: m.id,
            xVal: exactWeeks,
            rawVal: val,
            displayVal: val,
            date: m.date.slice(0, 10),
            ageLabel: `${m.gestationalWeeks}w ${m.gestationalDays}d`,
            percentile: null,
            zScore: null,
            loggedBy: m.loggedBy ?? null,
          };
        })
        .filter((p): p is MiniWhoPoint => p !== null)
        .sort((a, b) => a.xVal - b.xVal);
    }

    return measurements
      .map((m): MiniWhoPoint | null => {
        const rawVal = metric === 'length' ? m.lengthCm : m.headCircumferenceCm;
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal <= 0) return null;
        const exact = profile ? computeExactAgeFromBirth(profile.dateOfEvent, m.date) : null;
        const exactDays = exact
          ? exact.totalDays
          : m.ageInDays !== undefined && Number.isFinite(m.ageInDays)
            ? Math.max(0, m.ageInDays)
            : Math.max(0, m.ageInMonths * DAYS_PER_MONTH);
        const exactMonths = exactDays / DAYS_PER_MONTH;
        const ageLabel = formatAdaptiveAgeFromDays(exactDays, {
          birthDateStr: profile?.dateOfEvent,
          recordDateStr: m.date,
        });
        const stats =
          profile && profile.type === 'baby'
            ? calculatePercentile(rawVal, exactMonths, metric, profile.gender)
            : null;
        return {
          id: m.id,
          xVal: exactDays,
          rawVal,
          displayVal: toDisplayVal(rawVal),
          date: m.date.slice(0, 10),
          ageLabel,
          percentile: stats ? stats.percentile : null,
          zScore: stats ? stats.zScore : null,
          loggedBy: m.loggedBy ?? null,
        };
      })
      .filter((p): p is MiniWhoPoint => p !== null)
      .sort((a, b) => a.xVal - b.xVal);
  }, [isFetal, fetalMeasurements, measurements, metric, profile, toDisplayVal]);

  const latestXVal = useMemo(
    () => (points.length > 0 ? points[points.length - 1].xVal : null),
    [points]
  );

  // Auto-reset custom zoom if newer synced data extends past current zoomed window
  const prevLatestXRef = useRef<number | null>(latestXVal);
  useEffect(() => {
    const prevMax = prevLatestXRef.current;
    prevLatestXRef.current = latestXVal;
    if (
      latestXVal !== null &&
      (prevMax === null || latestXVal > prevMax + 1e-6) &&
      customXRange !== null &&
      latestXVal > customXRange[1]
    ) {
      setCustomXRange(null);
    }
  }, [latestXVal, customXRange]);

  useEffect(() => {
    setCustomXRange(null);
    setCustomYRange(null);
    setHoveredPoint(null);
    setScrubberState(null);
  }, [profile?.id, metric, isFetal, unitSystem]);

  const baseXRange = useMemo<[number, number]>(() => {
    const xs = points.map((p) => p.xVal);
    if (isFetal) {
      return computeAutoZoomRange(xs, {
        domainMin: 8,
        domainMax: 42,
        minSpan: 4,
        emptyRange: [12, 40],
        singlePointAnchorAtOrigin: false,
        singlePointFallbackSpan: 10,
      });
    }
    return computeAutoZoomRange(xs, {
      domainMin: 0,
      domainMax: domainMaxDays(),
      minSpan: APP_CONFIG.charts.growthMinPinchSpanDays,
      emptyRange: [0, 12 * DAYS_PER_MONTH],
      singlePointAnchorAtOrigin: true,
      singlePointFallbackSpan: 14,
    });
  }, [points, isFetal]);

  const [xMin, xMax] = customXRange ?? baseXRange;
  currentXRangeRef.current = [xMin, xMax];
  const isCustomZoomed = customXRange !== null || customYRange !== null;
  isCustomZoomedRef.current = isCustomZoomed;

  const xSpan = Math.max(0.0001, xMax - xMin);

  const effectiveUnit = useMemo(() => {
    if (isFetal) return 'weeks' as const;
    return selectAutoAgeUnit(xMax, xSpan);
  }, [isFetal, xMax, xSpan]);

  const whoSamples = useMemo(() => {
    if (isFetal || rawCurve.length === 0) return [];
    const steps = 28;
    const arr: Array<WHODataPoint & { day: number }> = [];
    for (let i = 0; i <= steps; i++) {
      const day = xMin + (xSpan * i) / steps;
      arr.push({ ...interpolateWHO(rawCurve, day / DAYS_PER_MONTH), day });
    }
    return arr;
  }, [isFetal, rawCurve, xMin, xSpan]);

  const autoYScale = useMemo(() => {
    const vals: number[] = [];
    points.forEach((p) => {
      if (p.xVal >= xMin - 1e-6 && p.xVal <= xMax + 1e-6) {
        vals.push(p.displayVal);
      }
    });
    if (whoSamples.length > 0) {
      whoSamples.forEach((s) => {
        vals.push(toDisplayVal(s.p3), toDisplayVal(s.p97));
      });
    }
    if (vals.length === 0) {
      points.forEach((p) => vals.push(p.displayVal));
    }
    if (vals.length === 0) {
      return computeNiceAxisScale(0, 60, { targetTicks: 5, clampMinZero: true, minSpan: 5 });
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 5,
      paddingRatio: 0.08,
      clampMinZero: true,
      minSpan: isFetal ? 5 : unitSystem === 'imperial' ? 1 : 2,
    });
  }, [points, whoSamples, xMin, xMax, isFetal, unitSystem, toDisplayVal]);

  const { yScale, currentYRangeRef, autoYSpanRef } = useZoomableYScale(
    autoYScale,
    customYRange,
    5
  );

  const xTickSpec = useMemo(() => {
    if (isFetal) {
      return buildNiceTicksWithStep(xMin, xMax, [0.5, 1, 2, 4, 6, 8], 5);
    }
    const minU = daysToAgeUnit(xMin, effectiveUnit);
    const maxU = daysToAgeUnit(xMax, effectiveUnit);
    const stepsMap = {
      days: [1, 2, 3, 5, 7, 10, 14, 15, 20, 30, 60, 90],
      weeks: [0.5, 1, 2, 3, 4, 6, 8, 12, 24],
      months: [0.25, 0.5, 1, 2, 3, 6, 12],
      years: [0.1, 0.25, 0.5, 1],
    };
    return buildNiceTicksWithStep(minU, maxU, stepsMap[effectiveUnit], 5);
  }, [isFetal, xMin, xMax, effectiveUnit]);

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
  const isInPlotY = (svgY: number) => svgY >= pad.top - 1 && svgY <= pad.top + plotH + 1;

  const scaleX = useCallback(
    (x: number) => pad.left + ((x - xMin) / xSpan) * plotW,
    [pad.left, xMin, xSpan, plotW]
  );

  const scaleY = useCallback(
    (displayVal: number) => {
      const span = Math.max(0.0001, yScale.max - yScale.min);
      return pad.top + plotH - ((displayVal - yScale.min) / span) * plotH;
    },
    [pad.top, plotH, yScale.min, yScale.max]
  );

  const plottedAllPoints = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        x: scaleX(p.xVal),
        y: scaleY(p.displayVal),
      })),
    [points, scaleX, scaleY]
  );

  const visiblePoints = useMemo(
    () => plottedAllPoints.filter((p) => p.xVal >= xMin - 1e-6 && p.xVal <= xMax + 1e-6),
    [plottedAllPoints, xMin, xMax]
  );

  const makeBandPath = useCallback(
    (lowKey: 'p3' | GrowthBandKey, highKey: 'p97' | GrowthBandKey) => {
      if (whoSamples.length < 2) return '';
      const top = whoSamples.map(
        (s) => `${scaleX(s.day).toFixed(1)},${scaleY(toDisplayVal(s[highKey] ?? s.p50)).toFixed(1)}`
      );
      const bottom = [...whoSamples]
        .reverse()
        .map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(toDisplayVal(s[lowKey] ?? s.p50)).toFixed(1)}`);
      return `M ${top.join(' L ')} L ${bottom.join(' L ')} Z`;
    },
    [whoSamples, scaleX, scaleY, toDisplayVal]
  );

  const makeCurvePath = useCallback(
    (key: 'p3' | 'p15' | 'p50' | 'p85' | 'p97') => {
      if (whoSamples.length < 2) return '';
      return whoSamples
        .map(
          (s, i) =>
            `${i === 0 ? 'M' : 'L'} ${scaleX(s.day).toFixed(1)} ${scaleY(toDisplayVal(s[key])).toFixed(1)}`
        )
        .join(' ');
    },
    [whoSamples, scaleX, scaleY, toDisplayVal]
  );

  const outerBandPath = useMemo(() => makeBandPath('p3', 'p97'), [makeBandPath]);
  const innerBandPath = useMemo(() => makeBandPath(...getActiveGrowthStandard().innerBand), [makeBandPath]);
  const p97Path = useMemo(() => makeCurvePath('p97'), [makeCurvePath]);
  const p50Path = useMemo(() => makeCurvePath('p50'), [makeCurvePath]);
  const p3Path = useMemo(() => makeCurvePath('p3'), [makeCurvePath]);

  const clearInspect = useCallback(() => {
    setScrubberState(null);
    setHoveredPoint(null);
  }, []);

  useSvgPinchZoom({
    svgRef,
    svgWidth: svgW,
    padLeft: pad.left,
    padRight: pad.right,
    domainMin: isFetal ? 8 : 0,
    domainMax: isFetal ? 42 : domainMaxDays(),
    minSpan: isFetal ? 2 : 2,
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
      domainMin: isFetal ? undefined : 0,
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
      const rawX = xMin + ratio * xSpan;
      const snapStep = isFetal
        ? xSpan <= 10
          ? 1 / 7
          : 0.5
        : xSpan <= 21
          ? 0.5
          : xSpan <= 120
            ? 1
            : xSpan <= 400
              ? DAYS_PER_WEEK / 2
              : DAYS_PER_WEEK;
      const scrubbedX = Math.max(
        xMin,
        Math.min(xMax, Number((Math.round(rawX / snapStep) * snapStep).toFixed(2)))
      );

      const curvePt =
        !isFetal && rawCurve.length > 0
          ? interpolateWHO(rawCurve, scrubbedX / DAYS_PER_MONTH)
          : null;

      const tolerance = Math.max(isFetal ? 0.25 : 0.6, xSpan * 0.045);
      let nearest: (typeof visiblePoints)[number] | undefined;
      let bestDist = Infinity;
      for (const p of visiblePoints) {
        const dist = Math.abs(p.xVal - scrubbedX);
        if (dist <= tolerance && dist < bestDist) {
          bestDist = dist;
          nearest = p;
        }
      }

      setScrubberState({
        xVal: scrubbedX,
        svgX: scaleX(scrubbedX),
        p3: curvePt ? curvePt.p3 : null,
        p50: curvePt ? curvePt.p50 : null,
        p97: curvePt ? curvePt.p97 : null,
        nearestMeasurement: nearest,
      });
    },
    [pad.left, pad.right, plotW, svgW, xMin, xMax, xSpan, isFetal, rawCurve, visiblePoints, scaleX]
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
  const first = plottedAllPoints.length >= 2 ? plottedAllPoints[0] : null;
  const deltaDisplay =
    latest && first ? Number((latest.displayVal - first.displayVal).toFixed(1)) : null;

  const scrubberAgeLabel = useMemo(() => {
    if (!scrubberState) return '';
    return isFetal
      ? formatGestationalWeeksLabel(scrubberState.xVal)
      : formatAdaptiveAgeFromDays(scrubberState.xVal);
  }, [scrubberState, isFetal]);

  const strokeHex =
    accent === 'teal'
      ? isDark
        ? '#2dd4bf'
        : '#0d9488'
      : isDark
        ? '#a78bfa'
        : '#7c3aed';
  const medianHex =
    accent === 'teal'
      ? isDark
        ? '#34d399'
        : '#0f766e'
      : isDark
        ? '#c4b5fd'
        : '#6d28d9';
  const innerBandFill =
    accent === 'teal'
      ? isDark
        ? 'rgba(20, 184, 166, 0.16)'
        : 'rgba(20, 184, 166, 0.13)'
      : isDark
        ? 'rgba(139, 92, 246, 0.16)'
        : 'rgba(139, 92, 246, 0.12)';
  const outerBandFill = isDark ? 'rgba(41, 37, 36, 0.55)' : 'rgba(244, 244, 245, 0.72)';
  const iconClass =
    accent === 'teal'
      ? 'text-teal-600 dark:text-teal-400'
      : 'text-violet-600 dark:text-violet-400';
  const activeStripClass =
    accent === 'teal'
      ? 'bg-teal-50/80 dark:bg-teal-950/40 border-teal-300 dark:border-teal-800 text-stone-800 dark:text-stone-200'
      : 'bg-violet-50/80 dark:bg-violet-950/40 border-violet-300 dark:border-violet-800 text-stone-800 dark:text-stone-200';
  const headingAccentClass =
    accent === 'teal'
      ? 'text-teal-950 dark:text-teal-200'
      : 'text-violet-950 dark:text-violet-200';
  const accentTextClass =
    accent === 'teal'
      ? 'text-teal-700 dark:text-teal-300'
      : 'text-violet-700 dark:text-violet-300';
  const badgeBgClass = accent === 'teal' ? 'bg-teal-600' : 'bg-violet-600';
  const resetZoomBtnClass =
    accent === 'teal'
      ? 'border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60'
      : 'border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60';

  return (
    <div className="min-w-0 overflow-hidden bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-2.5 sm:p-4 shadow-xs flex flex-col justify-between gap-2 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {metric === 'length' ? (
              <Ruler className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
            ) : (
              <CircleDot className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
            )}
            <h3 className="text-sm font-bold text-stone-900 dark:text-white break-words">{title}</h3>
            {isCustomZoomed && (
              <button
                type="button"
                onClick={() => {
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                title="Reset zoom back to auto range"
                className={`px-2 py-0.5 text-[0.625rem] font-semibold rounded-lg border transition-colors cursor-pointer ${resetZoomBtnClass}`}
              >
                Reset Zoom
              </button>
            )}
          </div>
          <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
            {subtitle}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">
            {latest ? formatMetricVal(latest.rawVal) : '—'}
          </div>
          <div className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 flex items-center justify-end gap-1">
            {latest?.percentile !== null && latest?.percentile !== undefined && (
              <span className={`font-semibold ${accentTextClass}`}>{latest.percentile}th %</span>
            )}
            {latest?.percentile !== null &&
              latest?.percentile !== undefined &&
              deltaDisplay !== null && <span aria-hidden="true">·</span>}
            {deltaDisplay !== null ? (
              <span>
                {deltaDisplay >= 0 ? '+' : ''}
                {deltaDisplay} {unitSuffix}
              </span>
            ) : latest ? (
              <span>{formatDateWords(latest.date)}</span>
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
            ? activeStripClass
            : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200/60 dark:border-stone-700/60 text-stone-700 dark:text-stone-300'
        }`}
      >
        {hoveredPoint ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className={`font-bold truncate ${headingAccentClass}`}>
                Measured Age: {hoveredPoint.ageLabel}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={clearInspect}
                  className={`text-[0.625rem] font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0 ${accentTextClass}`}
                >
                  Latest
                </button>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded-md ${badgeBgClass} text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate`}
              >
                Logged: {formatMetricVal(hoveredPoint.rawVal)}
                {hoveredPoint.percentile !== null ? ` (${hoveredPoint.percentile}%)` : ''}
              </span>
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 min-w-0 truncate whitespace-nowrap">
                {hoveredPoint.loggedBy ? <span className="font-sans">By {hoveredPoint.loggedBy} · </span> : null}
                {hoveredPoint.date}
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              {hoveredPoint.percentile !== null && hoveredPoint.zScore !== null ? (
                <>
                  <span className="shrink-0">{formatPercentile(hoveredPoint.percentile)}</span>
                </>
              ) : (
                <span className="truncate font-sans text-stone-500 dark:text-stone-400">
                  Ultrasound biometric measurement
                </span>
              )}
            </div>
          </>
        ) : scrubberState ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className={`font-bold truncate ${headingAccentClass}`}>
                Inspecting Age: {scrubberAgeLabel}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={clearInspect}
                  className={`text-[0.625rem] font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0 ${accentTextClass}`}
                >
                  Latest
                </button>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              {scrubberState.nearestMeasurement ? (
                <>
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded-md ${badgeBgClass} text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate`}
                  >
                    Logged: {formatMetricVal(scrubberState.nearestMeasurement.rawVal)}
                    {scrubberState.nearestMeasurement.percentile !== null
                      ? ` (${scrubberState.nearestMeasurement.percentile}%)`
                      : ''}
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 min-w-0 truncate whitespace-nowrap">
                    {scrubberState.nearestMeasurement.loggedBy ? <span className="font-sans">By {scrubberState.nearestMeasurement.loggedBy} · </span> : null}
                    {scrubberState.nearestMeasurement.date}
                  </span>
                </>
              ) : (
                <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                  Logged: —
                </span>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums">
              {scrubberState.p50 !== null && scrubberState.p3 !== null && scrubberState.p97 !== null ? (
                <>
                  <span className="shrink-0">
                    <span className="font-sans text-stone-600 dark:text-stone-400">Median: </span>
                    <strong className="text-stone-900 dark:text-white">
                      {formatMetricVal(scrubberState.p50)}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                    |
                  </span>
                  <span className="text-stone-600 dark:text-stone-400 truncate">
                    <span className="font-sans">Band: </span>
                    {formatMetricVal(scrubberState.p3)}–{formatMetricVal(scrubberState.p97)}
                  </span>
                </>
              ) : (
                <span className="font-sans text-stone-500 dark:text-stone-400 truncate">
                  Pinch to zoom · Drag or tap to inspect
                </span>
              )}
            </div>
          </>
        ) : latest ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                <span className="font-bold text-stone-900 dark:text-white shrink-0">Latest:</span>
                <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-white shrink-0">
                  {formatMetricVal(latest.rawVal)}
                </span>
              </div>
              <span className="hidden sm:inline text-[0.625rem] text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                Pinch to zoom · Hover or touch
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="truncate text-[0.6875rem]">
                Age: <strong className="text-stone-900 dark:text-white">{latest.ageLabel}</strong>
              </span>
              {latest.percentile !== null && (
                <span
                  className={`inline-flex items-center gap-1 text-[0.6875rem] font-bold shrink-0 whitespace-nowrap ${accentTextClass}`}
                >
                  <TrendingUp className="w-3 h-3" />
                  <span>{formatPercentile(latest.percentile)}</span>
                </span>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-500 dark:text-stone-400">
              <span className="truncate">Date: {formatDateWords(latest.date)}</span>
              {latest.zScore !== null && (
                <>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="min-h-[1.125rem] flex items-center font-bold text-stone-800 dark:text-stone-200 leading-tight break-words">
              {title} Reference Curve
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              No measurements logged yet
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              Log a measurement to plot {getActiveGrowthStandard().short} percentiles and inspect trends
            </div>
          </>
        )}
      </div>

      {/* Chart Canvas or Empty State */}
      {points.length === 0 ? (
        <div className="h-[11.25rem] rounded-xl bg-stone-50/70 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-800 flex flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No {title.toLowerCase()} measurements logged yet.
          </p>
          {onOpenLogModal && (
            <button
              type="button"
              onClick={onOpenLogModal}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-[0.6875rem] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Log Measurement</span>
            </button>
          )}
        </div>
      ) : (
        <div ref={chartBoxRef} className="w-full min-w-0 overflow-hidden select-none">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto block cursor-crosshair touch-pan-y select-none"
            role="img"
            aria-label={`${title} trend chart`}
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHoveredPoint(null)}
            onTouchStart={handleSvgTouch}
            onTouchMove={handleSvgTouch}
          >
            <defs>
              <clipPath id={`clip-who-${uid}`}>
                <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>

            {/* Y gridlines & ticks */}
            {yScale.ticks.map((tick) => {
              const y = scaleY(tick);
              return (
                <g key={`y-${tick}`}>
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
                    {formatCompactNumber(tick, yScale.decimals)}
                  </text>
                </g>
              );
            })}

            {/* X gridlines & ticks */}
            {xTickSpec.ticks.map((t) => {
              const rawX = isFetal ? t : ageUnitToDays(t, effectiveUnit);
              const x = scaleX(rawX);
              if (x < pad.left - 2 || x > svgW - pad.right + 2) return null;
              return (
                <g key={`x-${t}`}>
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
                    {isFetal
                      ? `${formatCompactNumber(t, xTickSpec.decimals)}w`
                      : formatAgeAxisTick(t, effectiveUnit, xTickSpec.decimals)}
                  </text>
                </g>
              );
            })}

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

            {/* WHO 3rd-97th & 15th-85th bands + 50th median (clipped) */}
            <g clipPath={`url(#clip-who-${uid})`}>
              {outerBandPath && <path d={outerBandPath} fill={outerBandFill} opacity={0.8} />}
              {innerBandPath && <path d={innerBandPath} fill={innerBandFill} />}
              {p97Path && (
                <path
                  d={p97Path}
                  fill="none"
                  stroke={isDark ? '#78716c' : '#a8a29e'}
                  strokeWidth={0.9}
                  strokeDasharray="2 3"
                />
              )}
              {p3Path && (
                <path
                  d={p3Path}
                  fill="none"
                  stroke={isDark ? '#78716c' : '#a8a29e'}
                  strokeWidth={0.9}
                  strokeDasharray="2 3"
                />
              )}
              {p50Path && (
                <path d={p50Path} fill="none" stroke={medianHex} strokeWidth={1.5} opacity={0.75} />
              )}

            </g>

            {/* Right-edge WHO curve labels (hidden when a vertical pinch moves the curve out of view) */}
            {whoSamples.length > 0 && (
              <>
                {isInPlotY(scaleY(toDisplayVal(whoSamples[whoSamples.length - 1].p97))) && (
                  <text
                    x={svgW - pad.right + 3}
                    y={Math.max(pad.top + 6, Math.min(pad.top + plotH - 2, scaleY(toDisplayVal(whoSamples[whoSamples.length - 1].p97)) + 3))}
                    className="text-[0.5rem] fill-stone-400 dark:fill-stone-500 font-sans"
                  >
                    97th
                  </text>
                )}
                {isInPlotY(scaleY(toDisplayVal(whoSamples[whoSamples.length - 1].p50))) && (
                  <text
                    x={svgW - pad.right + 3}
                    y={Math.max(pad.top + 6, Math.min(pad.top + plotH - 2, scaleY(toDisplayVal(whoSamples[whoSamples.length - 1].p50)) + 3))}
                    className="text-[0.5rem] font-sans font-semibold"
                    fill={medianHex}
                  >
                    50th
                  </text>
                )}
                {isInPlotY(scaleY(toDisplayVal(whoSamples[whoSamples.length - 1].p3))) && (
                  <text
                    x={svgW - pad.right + 3}
                    y={Math.max(pad.top + 6, Math.min(pad.top + plotH - 2, scaleY(toDisplayVal(whoSamples[whoSamples.length - 1].p3)) + 3))}
                    className="text-[0.5rem] fill-stone-400 dark:fill-stone-500 font-sans"
                  >
                    3rd
                  </text>
                )}
              </>
            )}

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
                    stroke={strokeHex}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                  <line
                    x1={hoveredPoint.x}
                    y1={hoveredPoint.y}
                    x2={hoveredPoint.x}
                    y2={pad.top + plotH}
                    stroke={strokeHex}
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
                  stroke={strokeHex}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              </g>
            )}

            {/* Interactive data points (halo + solid core matching Weight Growth Chart) */}
            {visiblePoints.map((p) => {
              const isHovered = hoveredPoint?.id === p.id;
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
                  {/* Raw logged value: "x" marker, no outline */}
                  <path
                    d={(() => {
                      const h = isHovered ? 2.8 : 1.9;
                      return `M ${p.x - h} ${p.y - h} L ${p.x + h} ${p.y + h} M ${p.x - h} ${p.y + h} L ${p.x + h} ${p.y - h}`;
                    })()}
                    fill="none"
                    stroke={strokeHex}
                    strokeWidth={isHovered ? 1.6 : 1.25}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* Unit indicator at top-left of Y-axis */}
            <text
              x={pad.left - 6}
              y={pad.top - 4}
              textAnchor="end"
              className="fill-stone-400 dark:fill-stone-500 text-[0.5312rem] font-mono"
            >
              {unitSuffix}
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. MiniBmiCard (Strictly registered ONLY on dates with length data from
//    growth log or pediatric visit, with Weight Growth Chart interactions)
// ============================================================================
