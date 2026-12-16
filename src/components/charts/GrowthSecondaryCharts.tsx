import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Ruler,
  CircleDot,
  Thermometer,
  Activity,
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
  getGrowthChartMaxMonths,
} from '../../data/growthStandards';
import { useApp } from '../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../hooks/useChartContainerWidth';
import {
  buildNiceTicksWithStep,
  computeAutoZoomRange,
  computeNiceAxisScale,
  computePinchAxisFactors,
  formatCompactNumber,
  zoomRangeAroundAnchor,
} from '../../utils/chartZoom';
import { useZoomableYScale } from '../../hooks/useZoomableYScale';
import {
  ageUnitToDays,
  computeExactAgeFromBirth,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  daysToAgeUnit,
  formatAdaptiveAgeFromDays,
  formatAgeAxisTick,
  selectAutoAgeUnit,
} from '../../utils/ageCalculator';
import { classifyTemperature, getGrowthRecordDate } from '../../utils/careInterpreter';
import { APP_CONFIG } from '../../appConfig';
import type {
  BabyMeasurement,
  ChildProfile,
  FetalMeasurement,
  GrowthRecord,
  UnitSystem,
} from '../../types';
import { formatDateWords } from '../../utils/formatDate';
import { formatPercentile } from '../../utils/formatNumber';

/** Oldest age the chart may show, in days. Read at use: it follows the active growth standard. */
const domainMaxDays = () => getGrowthChartMaxMonths(APP_CONFIG.charts.growthDomainMaxMonths) * DAYS_PER_MONTH;
const MS_PER_DAY = APP_CONFIG.calendar.msPerDay;
const SECONDARY_CHART_CFG = APP_CONFIG.charts.responsive.growthSecondaryGrid;
const TEMP_THRESHOLDS = APP_CONFIG.clinical.temperatureC;

function interpolateWHO(rawCurve: WHODataPoint[], month: number): WHODataPoint {
  if (rawCurve.length === 0) {
    return { month, L: 0, M: 0, S: 0, p3: 0, p15: 0, p50: 0, p85: 0, p97: 0 };
  }
  const minM = rawCurve[0].month;
  const maxM = rawCurve[rawCurve.length - 1].month;
  const clamped = Math.max(minM, Math.min(maxM, month));

  let low = rawCurve[0];
  let high = rawCurve[rawCurve.length - 1];
  for (let i = 0; i < rawCurve.length - 1; i++) {
    if (clamped >= rawCurve[i].month && clamped <= rawCurve[i + 1].month) {
      low = rawCurve[i];
      high = rawCurve[i + 1];
      break;
    }
  }
  const span = high.month - low.month;
  const t = span > 0 ? (clamped - low.month) / span : 0;
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    month: clamped,
    L: lerp(low.L, high.L),
    M: lerp(low.M, high.M),
    S: lerp(low.S, high.S),
    p3: lerp(low.p3, high.p3),
    p15: lerp(low.p15, high.p15),
    p50: lerp(low.p50, high.p50),
    p85: lerp(low.p85, high.p85),
    p97: lerp(low.p97, high.p97),
    ...(low.p10 !== undefined && high.p10 !== undefined ? { p10: lerp(low.p10, high.p10) } : {}),
    ...(low.p90 !== undefined && high.p90 !== undefined ? { p90: lerp(low.p90, high.p90) } : {}),
  };
}

function formatDayNumberLabel(dayNum: number, includeTime: boolean): string {
  const d = new Date(dayNum * MS_PER_DAY);
  if (Number.isNaN(d.getTime())) return '';
  // Day/month like every other chart (H8).
  const dm = `${d.getDate()}/${d.getMonth() + 1}`;
  if (!includeTime) return dm;
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dm} ${hh}:${mi}`;
}

function formatDayNumberFullDate(dayNum: number): string {
  const d = new Date(dayNum * MS_PER_DAY);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} ${hh}:${mi}`;
}

function formatGestationalWeeksLabel(totalWeeks: number): string {
  const wholeWeeks = Math.floor(totalWeeks + 1e-6);
  const remDays = Math.round((totalWeeks - wholeWeeks) * 7);
  if (remDays === 7) return `${wholeWeeks + 1}w 0d`;
  return `${wholeWeeks}w ${remDays}d`;
}

interface SvgPinchState {
  initialDist: number;
  initialMidRatio: number;
  initialRange: [number, number];
  initialDx: number;
  initialDy: number;
  initialMidYRatio: number;
  initialYRange: [number, number];
}

/**
 * Shared pinch-to-zoom, Ctrl/Cmd+wheel zoom, and zoomed horizontal trackpad pan hook
 * matching InteractiveGrowthChart's exact scrolling and zoom mechanics.
 * A horizontal finger spread zooms X, a vertical spread zooms Y (when `yZoom` is given),
 * a diagonal spread zooms both. Never blocks normal vertical page scrolling.
 */
function useSvgPinchZoom(params: {
  svgRef: React.RefObject<SVGSVGElement | null>;
  svgWidth: number;
  padLeft: number;
  padRight: number;
  domainMin: number;
  domainMax: number;
  minSpan: number;
  currentRangeRef: React.MutableRefObject<[number, number]>;
  isCustomZoomedRef: React.MutableRefObject<boolean>;
  pinchStateRef: React.MutableRefObject<SvgPinchState | null>;
  suppressScrubUntilLiftRef: React.MutableRefObject<boolean>;
  onRangeChange: (nextRange: [number, number]) => void;
  onClearInspect: () => void;
  enabled: boolean;
  yZoom: {
    svgHeight: number;
    padTop: number;
    padBottom: number;
    currentRangeRef: React.MutableRefObject<[number, number]>;
    autoSpanRef: React.MutableRefObject<number>;
    domainMin?: number;
    onRangeChange: (nextRange: [number, number]) => void;
  };
}) {
  const {
    svgRef,
    svgWidth,
    padLeft,
    padRight,
    domainMin,
    domainMax,
    minSpan,
    currentRangeRef,
    isCustomZoomedRef,
    pinchStateRef,
    suppressScrubUntilLiftRef,
    onRangeChange,
    onClearInspect,
    enabled,
    yZoom,
  } = params;
  const { svgHeight, padTop, padBottom, domainMin: yDomainMin } = yZoom;

  const onRangeChangeRef = useRef(onRangeChange);
  const onClearInspectRef = useRef(onClearInspect);
  const yZoomRef = useRef(yZoom);
  onRangeChangeRef.current = onRangeChange;
  onClearInspectRef.current = onClearInspect;
  yZoomRef.current = yZoom;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !enabled) return;

    const usableW = svgWidth - padLeft - padRight;
    const fullDomainSpan = Math.max(minSpan, domainMax - domainMin);

    const clientXToPlotRatio = (clientX: number): number => {
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return 0.5;
      const svgX = ((clientX - rect.left) / rect.width) * svgWidth;
      return Math.max(0, Math.min(1, (svgX - padLeft) / usableW));
    };

    const usableH = svgHeight - padTop - padBottom;
    // 0 = bottom of the plot (Y min), 1 = top (Y max)
    const clientYToPlotRatio = (clientY: number): number => {
      const rect = svg.getBoundingClientRect();
      if (rect.height <= 0) return 0.5;
      const svgY = ((clientY - rect.top) / rect.height) * svgHeight;
      return Math.max(0, Math.min(1, (svgHeight - padBottom - svgY) / usableH));
    };

    const clampRange = (start: number, span: number): [number, number] => {
      const clampedSpan = Math.max(minSpan, Math.min(fullDomainSpan, span));
      let nextMin = start;
      let nextMax = nextMin + clampedSpan;
      if (nextMin < domainMin) {
        nextMin = domainMin;
        nextMax = Math.min(domainMax, domainMin + clampedSpan);
      }
      if (nextMax > domainMax) {
        nextMax = domainMax;
        nextMin = Math.max(domainMin, domainMax - clampedSpan);
      }
      return [nextMin, nextMax];
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const midClientX = (t0.clientX + t1.clientX) / 2;
        pinchStateRef.current = {
          initialDist: Math.max(10, dist),
          initialMidRatio: clientXToPlotRatio(midClientX),
          initialRange: currentRangeRef.current,
          initialDx: t1.clientX - t0.clientX,
          initialDy: t1.clientY - t0.clientY,
          initialMidYRatio: clientYToPlotRatio((t0.clientY + t1.clientY) / 2),
          initialYRange: yZoomRef.current.currentRangeRef.current,
        };
        suppressScrubUntilLiftRef.current = true;
        onClearInspectRef.current();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStateRef.current) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const currentMidRatio = clientXToPlotRatio((t0.clientX + t1.clientX) / 2);
        const pinch = pinchStateRef.current;
        const [initMin, initMax] = pinch.initialRange;
        const initSpan = Math.max(minSpan, initMax - initMin);

        const factors = computePinchAxisFactors(
          pinch.initialDx,
          pinch.initialDy,
          t1.clientX - t0.clientX,
          t1.clientY - t0.clientY
        );
        const nextSpan = Math.max(minSpan, Math.min(fullDomainSpan, initSpan * factors.x));
        const anchor = initMin + pinch.initialMidRatio * initSpan;
        const nextRange = clampRange(anchor - currentMidRatio * nextSpan, nextSpan);
        onRangeChangeRef.current(nextRange);

        if (factors.y !== 1) {
          const y = yZoomRef.current;
          const autoSpan = y.autoSpanRef.current;
          y.onRangeChange(
            zoomRangeAroundAnchor(
              pinch.initialYRange,
              factors.y,
              pinch.initialMidYRatio,
              clientYToPlotRatio((t0.clientY + t1.clientY) / 2),
              { minSpan: autoSpan * 0.05, maxSpan: autoSpan * 4, domainMin: yDomainMin }
            )
          );
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStateRef.current = null;
      }
      if (e.touches.length === 0) {
        suppressScrubUntilLiftRef.current = false;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const [curMin, curMax] = currentRangeRef.current;
        const curSpan = Math.max(minSpan, curMax - curMin);
        const zoomFactor = Math.exp(e.deltaY * 0.008);
        const nextSpan = Math.max(minSpan, Math.min(fullDomainSpan, curSpan * zoomFactor));
        const focusRatio = clientXToPlotRatio(e.clientX);
        const anchor = curMin + focusRatio * curSpan;
        const nextRange = clampRange(anchor - focusRatio * nextSpan, nextSpan);
        onClearInspectRef.current();
        onRangeChangeRef.current(nextRange);
        return;
      }

      // Allow smooth horizontal pan with trackpad swipe only when zoomed in (never blocks vertical page scroll)
      if (
        isCustomZoomedRef.current &&
        Math.abs(e.deltaX) > Math.abs(e.deltaY) &&
        Math.abs(e.deltaX) > 0
      ) {
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0) return;
        e.preventDefault();
        const [curMin, curMax] = currentRangeRef.current;
        const curSpan = Math.max(minSpan, curMax - curMin);
        const panDelta = (e.deltaX / rect.width) * curSpan;
        const nextRange = clampRange(curMin + panDelta, curSpan);
        onClearInspectRef.current();
        onRangeChangeRef.current(nextRange);
      }
    };

    svg.addEventListener('touchstart', onTouchStart, { passive: false });
    svg.addEventListener('touchmove', onTouchMove, { passive: false });
    svg.addEventListener('touchend', onTouchEnd);
    svg.addEventListener('touchcancel', onTouchEnd);
    svg.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      svg.removeEventListener('touchstart', onTouchStart);
      svg.removeEventListener('touchmove', onTouchMove);
      svg.removeEventListener('touchend', onTouchEnd);
      svg.removeEventListener('touchcancel', onTouchEnd);
      svg.removeEventListener('wheel', onWheel);
    };
  }, [
    svgRef,
    svgWidth,
    padLeft,
    padRight,
    domainMin,
    domainMax,
    minSpan,
    currentRangeRef,
    isCustomZoomedRef,
    pinchStateRef,
    suppressScrubUntilLiftRef,
    enabled,
    svgHeight,
    padTop,
    padBottom,
    yDomainMin,
  ]);
}

// ============================================================================
// 1. MiniWhoMetricCard (Length & Cranial)
// ============================================================================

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
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                {hoveredPoint.date}
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              {hoveredPoint.percentile !== null && hoveredPoint.zScore !== null ? (
                <>
                  <span className="shrink-0">{formatPercentile(hoveredPoint.percentile)}</span>
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                    |
                  </span>
                  <span className="shrink-0">
                    Z-score: {hoveredPoint.zScore > 0 ? `+${hoveredPoint.zScore}` : hoveredPoint.zScore}
                  </span>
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
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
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
              <span className="hidden sm:inline text-[0.625rem] text-stone-400 dark:text-stone-500 shrink-0 whitespace-nowrap">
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
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                    |
                  </span>
                  <span className="shrink-0">
                    Z-score: {latest.zScore > 0 ? `+${latest.zScore}` : latest.zScore}
                  </span>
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

interface MiniBmiCardProps {
  profile: ChildProfile | undefined;
  pediatricMeasurements: BabyMeasurement[];
  allGrowthRecords: GrowthRecord[];
  isDark: boolean;
  onOpenLogModal?: () => void;
}

interface BmiPoint {
  id: string;
  xVal: number;
  bmi: number;
  weightKg: number;
  lengthCm: number;
  date: string;
  ageLabel: string;
  percentile: number;
  zScore: number;
  lengthSource: 'pediatric' | 'growth';
  pairedWeightDate: string | null;
}

interface BmiScrubber {
  days: number;
  svgX: number;
  p3: number;
  p50: number;
  p97: number;
  nearestMeasurement?: BmiPoint & { x: number; y: number };
}

export const MiniBmiCard: React.FC<MiniBmiCardProps> = ({
  profile,
  pediatricMeasurements,
  allGrowthRecords,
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

  const [hoveredPoint, setHoveredPoint] = useState<(BmiPoint & { x: number; y: number }) | null>(
    null
  );
  const [scrubberState, setScrubberState] = useState<BmiScrubber | null>(null);

  const isFetal = profile?.type === 'fetal';

  const rawCurve = useMemo(() => {
    if (!profile || profile.type !== 'baby') return [];
    return getWHOCurve('bmi', profile.gender);
  }, [profile]);

  const points = useMemo<BmiPoint[]>(() => {
    if (!profile || profile.type !== 'baby') return [];

    interface DayAggregate {
      id: string;
      date: string;
      exactDays: number;
      weightKg?: number;
      lengthCm?: number;
      pairedWeightKg?: number;
      lengthSource?: 'pediatric' | 'growth';
    }

    const byDate = new Map<string, DayAggregate>();

    const getOrCreateDay = (dateStr: string, fallbackId: string, fallbackDays?: number) => {
      const existing = byDate.get(dateStr);
      if (existing) return existing;
      const exact = computeExactAgeFromBirth(profile.dateOfEvent, dateStr);
      const exactDays = exact
        ? exact.totalDays
        : fallbackDays !== undefined && Number.isFinite(fallbackDays)
          ? Math.max(0, fallbackDays)
          : 0;
      const created: DayAggregate = {
        id: fallbackId,
        date: dateStr,
        exactDays,
      };
      byDate.set(dateStr, created);
      return created;
    };

    // 1. Ingest pediatric visits (sorted chronologically)
    const sortedPediatric = [...pediatricMeasurements]
      .filter((m) => !m.id.startsWith('profile-birth-'))
      .sort((a, b) => a.date.localeCompare(b.date));

    for (const m of sortedPediatric) {
      const dateStr = m.date?.slice(0, 10);
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      const hasW = typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 0;
      const hasL = typeof m.lengthCm === 'number' && Number.isFinite(m.lengthCm) && m.lengthCm > 0;
      if (!hasW && !hasL) continue;

      const fallbackDays =
        m.ageInDays !== undefined && Number.isFinite(m.ageInDays)
          ? m.ageInDays
          : m.ageInMonths * DAYS_PER_MONTH;
      const entry = getOrCreateDay(dateStr, m.id, fallbackDays);
      if (hasW) {
        entry.weightKg = m.weightKg;
      }
      if (hasL) {
        entry.id = m.id;
        entry.lengthCm = m.lengthCm;
        entry.lengthSource = 'pediatric';
        if (hasW) {
          entry.pairedWeightKg = m.weightKg;
        }
      }
    }

    // 2. Ingest daily growth logs (sorted chronologically so latest entry on the same date wins)
    const sortedGrowth = [...allGrowthRecords].sort((a, b) => {
      const aKey = `${getGrowthRecordDate(a)}T${a.time ?? a.created_at.slice(11, 19)}`;
      const bKey = `${getGrowthRecordDate(b)}T${b.time ?? b.created_at.slice(11, 19)}`;
      if (aKey !== bKey) return aKey.localeCompare(bKey);
      return a.id - b.id;
    });

    for (const g of sortedGrowth) {
      const dateStr = getGrowthRecordDate(g);
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      const hasW =
        typeof g.daily_weight === 'number' &&
        Number.isFinite(g.daily_weight) &&
        g.daily_weight > 0;
      const hasL =
        typeof g.daily_length === 'number' &&
        Number.isFinite(g.daily_length) &&
        g.daily_length > 0;
      if (!hasW && !hasL) continue;

      const entry = getOrCreateDay(dateStr, `growth-${g.id}`);
      if (hasW) {
        entry.weightKg = g.daily_weight as number;
      }
      if (hasL) {
        entry.id = `growth-${g.id}`;
        entry.lengthCm = g.daily_length as number;
        entry.lengthSource = 'growth';
        if (hasW) {
          entry.pairedWeightKg = g.daily_weight as number;
        }
      }
    }

    const snapshots = Array.from(byDate.values()).sort((a, b) => a.exactDays - b.exactDays);
    const withWeight = snapshots.filter(
      (s): s is DayAggregate & { weightKg: number } =>
        typeof s.weightKg === 'number' && s.weightKg > 0
    );

    // 3. Strictly register BMI ONLY on dates where length data is available
    //    (from either a growth log or pediatric visit).
    const out: BmiPoint[] = [];
    for (const snap of snapshots) {
      if (typeof snap.lengthCm !== 'number' || snap.lengthCm <= 0) continue;

      let resolvedWeightKg: number | undefined = snap.pairedWeightKg ?? snap.weightKg;
      let pairedWeightDate: string | null = null;

      // If length was recorded on a date without a same-day weight entry, pair with nearest weight within ±7 days
      if (!resolvedWeightKg || resolvedWeightKg <= 0) {
        let bestDist = Infinity;
        let bestWeight: { weightKg: number; date: string; exactDays: number } | null = null;
        for (const w of withWeight) {
          const dist = Math.abs(w.exactDays - snap.exactDays);
          if (
            dist <= 7 &&
            (dist < bestDist ||
              (dist === bestDist && bestWeight !== null && w.exactDays < bestWeight.exactDays))
          ) {
            bestDist = dist;
            bestWeight = { weightKg: w.weightKg, date: w.date, exactDays: w.exactDays };
          }
        }
        if (!bestWeight) continue;
        resolvedWeightKg = bestWeight.weightKg;
        pairedWeightDate = bestWeight.date;
      }

      const lengthM = snap.lengthCm / 100;
      if (lengthM <= 0) continue;
      const bmi = resolvedWeightKg / (lengthM * lengthM);
      if (!Number.isFinite(bmi) || bmi <= 0 || bmi > 60) continue;

      const exactMonths = snap.exactDays / DAYS_PER_MONTH;
      const ageLabel = formatAdaptiveAgeFromDays(snap.exactDays, {
        birthDateStr: profile.dateOfEvent,
        recordDateStr: snap.date,
      });
      const { percentile, zScore } = calculatePercentile(bmi, exactMonths, 'bmi', profile.gender);

      out.push({
        id: `bmi-${snap.date}-${snap.id}`,
        xVal: snap.exactDays,
        bmi,
        weightKg: resolvedWeightKg,
        lengthCm: snap.lengthCm,
        date: snap.date,
        ageLabel,
        percentile,
        zScore,
        lengthSource: snap.lengthSource ?? 'growth',
        pairedWeightDate,
      });
    }

    return out.sort((a, b) => a.xVal - b.xVal);
  }, [profile, pediatricMeasurements, allGrowthRecords]);

  const latestXVal = useMemo(
    () => (points.length > 0 ? points[points.length - 1].xVal : null),
    [points]
  );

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
  }, [profile?.id]);

  const baseXRange = useMemo<[number, number]>(() => {
    const xs = points.map((p) => p.xVal);
    return computeAutoZoomRange(xs, {
      domainMin: 0,
      domainMax: domainMaxDays(),
      minSpan: APP_CONFIG.charts.growthMinPinchSpanDays,
      emptyRange: [0, 12 * DAYS_PER_MONTH],
      singlePointAnchorAtOrigin: true,
      singlePointFallbackSpan: 14,
    });
  }, [points]);

  const [xMin, xMax] = customXRange ?? baseXRange;
  currentXRangeRef.current = [xMin, xMax];
  const isCustomZoomed = customXRange !== null || customYRange !== null;
  isCustomZoomedRef.current = isCustomZoomed;

  const xSpan = Math.max(0.0001, xMax - xMin);
  const effectiveUnit = useMemo(() => selectAutoAgeUnit(xMax, xSpan), [xMax, xSpan]);

  const whoSamples = useMemo(() => {
    if (rawCurve.length === 0) return [];
    const steps = 28;
    const arr: Array<WHODataPoint & { day: number }> = [];
    for (let i = 0; i <= steps; i++) {
      const day = xMin + (xSpan * i) / steps;
      arr.push({ ...interpolateWHO(rawCurve, day / DAYS_PER_MONTH), day });
    }
    return arr;
  }, [rawCurve, xMin, xSpan]);

  const autoYScale = useMemo(() => {
    const vals: number[] = [];
    points.forEach((p) => {
      if (p.xVal >= xMin - 1e-6 && p.xVal <= xMax + 1e-6) {
        vals.push(p.bmi);
      }
    });
    if (whoSamples.length > 0) {
      whoSamples.forEach((s) => {
        vals.push(s.p3, s.p97);
      });
    }
    if (vals.length === 0) {
      points.forEach((p) => vals.push(p.bmi));
    }
    if (vals.length === 0) {
      return computeNiceAxisScale(11, 20, { targetTicks: 5, clampMinZero: false, minSpan: 3 });
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 5,
      paddingRatio: 0.08,
      clampMinZero: false,
      minSpan: 2,
    });
  }, [points, whoSamples, xMin, xMax]);

  const { yScale, currentYRangeRef, autoYSpanRef } = useZoomableYScale(
    autoYScale,
    customYRange,
    5
  );

  const xTickSpec = useMemo(() => {
    const minU = daysToAgeUnit(xMin, effectiveUnit);
    const maxU = daysToAgeUnit(xMax, effectiveUnit);
    const stepsMap = {
      days: [1, 2, 3, 5, 7, 10, 14, 15, 20, 30, 60, 90],
      weeks: [0.5, 1, 2, 3, 4, 6, 8, 12, 24],
      months: [0.25, 0.5, 1, 2, 3, 6, 12],
      years: [0.1, 0.25, 0.5, 1],
    };
    return buildNiceTicksWithStep(minU, maxU, stepsMap[effectiveUnit], 5);
  }, [xMin, xMax, effectiveUnit]);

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
    (val: number) => {
      const span = Math.max(0.0001, yScale.max - yScale.min);
      return pad.top + plotH - ((val - yScale.min) / span) * plotH;
    },
    [pad.top, plotH, yScale.min, yScale.max]
  );

  const plottedAllPoints = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        x: scaleX(p.xVal),
        y: scaleY(p.bmi),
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
      const top = whoSamples.map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(s[highKey] ?? s.p50).toFixed(1)}`);
      const bottom = [...whoSamples]
        .reverse()
        .map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(s[lowKey] ?? s.p50).toFixed(1)}`);
      return `M ${top.join(' L ')} L ${bottom.join(' L ')} Z`;
    },
    [whoSamples, scaleX, scaleY]
  );

  const makeCurvePath = useCallback(
    (key: 'p3' | 'p50' | 'p97') => {
      if (whoSamples.length < 2) return '';
      return whoSamples
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(s.day).toFixed(1)} ${scaleY(s[key]).toFixed(1)}`)
        .join(' ');
    },
    [whoSamples, scaleX, scaleY]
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
    domainMin: 0,
    domainMax: domainMaxDays(),
    minSpan: APP_CONFIG.charts.growthMinPinchSpanDays,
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
      const rawDays = xMin + ratio * xSpan;
      const snapDays =
        xSpan <= 21 ? 0.5 : xSpan <= 120 ? 1 : xSpan <= 400 ? DAYS_PER_WEEK / 2 : DAYS_PER_WEEK;
      const scrubbedDays = Math.max(
        xMin,
        Math.min(xMax, Number((Math.round(rawDays / snapDays) * snapDays).toFixed(2)))
      );

      const curvePt = interpolateWHO(rawCurve, scrubbedDays / DAYS_PER_MONTH);
      const toleranceDays = Math.max(0.6, xSpan * 0.045);
      let nearest: (typeof visiblePoints)[number] | undefined;
      let bestDist = Infinity;
      for (const p of visiblePoints) {
        const dist = Math.abs(p.xVal - scrubbedDays);
        if (dist <= toleranceDays && dist < bestDist) {
          bestDist = dist;
          nearest = p;
        }
      }

      setScrubberState({
        days: scrubbedDays,
        svgX: scaleX(scrubbedDays),
        p3: curvePt.p3,
        p50: curvePt.p50,
        p97: curvePt.p97,
        nearestMeasurement: nearest,
      });
    },
    [pad.left, pad.right, plotW, svgW, xMin, xMax, xSpan, rawCurve, visiblePoints, scaleX]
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
  const deltaBmi = latest && first ? Number((latest.bmi - first.bmi).toFixed(1)) : null;

  const scrubberAgeLabel = useMemo(() => {
    if (!scrubberState) return '';
    return formatAdaptiveAgeFromDays(scrubberState.days);
  }, [scrubberState]);

  const strokeHex = isDark ? '#38bdf8' : '#0284c7';
  const medianHex = isDark ? '#7dd3fc' : '#0369a1';
  const innerBandFill = isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.12)';
  const outerBandFill = isDark ? 'rgba(41, 37, 36, 0.55)' : 'rgba(244, 244, 245, 0.72)';

  return (
    <div className="min-w-0 overflow-hidden bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-2.5 sm:p-4 shadow-xs flex flex-col justify-between gap-2 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-white break-words">BMI</h3>
            {isCustomZoomed && (
              <button
                type="button"
                onClick={() => {
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                title="Reset zoom back to auto range"
                className="px-2 py-0.5 text-[0.625rem] font-semibold rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors cursor-pointer"
              >
                Reset Zoom
              </button>
            )}
          </div>
          <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
            {isFetal ? 'Postnatal weight-to-length index' : `Logged length dates vs ${getActiveGrowthStandard().short} 3–97th`}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">
            {latest ? `${latest.bmi.toFixed(1)} kg/m²` : '—'}
          </div>
          <div className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 flex items-center justify-end gap-1">
            {latest && (
              <span className="font-semibold text-sky-700 dark:text-sky-300">
                {latest.percentile}th %
              </span>
            )}
            {latest && deltaBmi !== null && <span aria-hidden="true">·</span>}
            {deltaBmi !== null ? (
              <span>
                {deltaBmi >= 0 ? '+' : ''}
                {deltaBmi}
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
            ? 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-stone-800 dark:text-stone-200'
            : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200/60 dark:border-stone-700/60 text-stone-700 dark:text-stone-300'
        }`}
      >
        {hoveredPoint ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-sky-950 dark:text-sky-200 truncate">
                Measured Age: {hoveredPoint.ageLabel}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={clearInspect}
                  className="text-[0.625rem] font-semibold text-sky-800 dark:text-sky-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-sky-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                Logged: {hoveredPoint.bmi.toFixed(1)} kg/m² ({hoveredPoint.percentile}%)
              </span>
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                {hoveredPoint.date}
                {hoveredPoint.pairedWeightDate ? ` (weight on ${formatDateWords(hoveredPoint.pairedWeightDate)})` : ''}
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              <span className="shrink-0">{formatPercentile(hoveredPoint.percentile)}</span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                |
              </span>
              <span className="shrink-0">
                Z: {hoveredPoint.zScore > 0 ? `+${hoveredPoint.zScore}` : hoveredPoint.zScore}
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                |
              </span>
              <span className="truncate">
                {UnitConverter.formatKgValue(hoveredPoint.weightKg)} kg · {hoveredPoint.lengthCm.toFixed(1)} cm
              </span>
            </div>
          </>
        ) : scrubberState ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-sky-950 dark:text-sky-200 truncate">
                Inspecting Age: {scrubberAgeLabel}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={clearInspect}
                  className="text-[0.625rem] font-semibold text-sky-800 dark:text-sky-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              {scrubberState.nearestMeasurement ? (
                <>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-sky-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                    Logged: {scrubberState.nearestMeasurement.bmi.toFixed(1)} kg/m² (
                    {scrubberState.nearestMeasurement.percentile}%)
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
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
              <span className="shrink-0">
                <span className="font-sans text-stone-600 dark:text-stone-400">Median: </span>
                <strong className="text-stone-900 dark:text-white">
                  {scrubberState.p50.toFixed(1)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                |
              </span>
              <span className="text-stone-600 dark:text-stone-400 truncate">
                <span className="font-sans">Band: </span>
                {scrubberState.p3.toFixed(1)}–{scrubberState.p97.toFixed(1)} kg/m²
              </span>
            </div>
          </>
        ) : latest ? (
          <>
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                <span className="font-bold text-stone-900 dark:text-white shrink-0">Latest:</span>
                <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-white shrink-0">
                  {latest.bmi.toFixed(1)} kg/m²
                </span>
              </div>
              <span className="hidden sm:inline text-[0.625rem] text-stone-400 dark:text-stone-500 shrink-0 whitespace-nowrap">
                Pinch to zoom · Hover or touch
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="truncate text-[0.6875rem]">
                Age: <strong className="text-stone-900 dark:text-white">{latest.ageLabel}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[0.6875rem] font-bold text-sky-700 dark:text-sky-300 shrink-0 whitespace-nowrap">
                <TrendingUp className="w-3 h-3" />
                <span>{formatPercentile(latest.percentile)}</span>
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-500 dark:text-stone-400">
              <span className="truncate">Date: {formatDateWords(latest.date)}</span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">
                |
              </span>
              <span className="shrink-0">
                Z-score: {latest.zScore > 0 ? `+${latest.zScore}` : latest.zScore}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="min-h-[1.125rem] flex items-center font-bold text-stone-800 dark:text-stone-200 leading-tight break-words">
              {getActiveGrowthStandard().short} BMI-for-Age Curve
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              {isFetal
                ? 'Starts once a postnatal baby profile is active'
                : 'No length-dated BMI measurements yet'}
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              Registers on dates with length from growth logs or pediatric visits
            </div>
          </>
        )}
      </div>

      {/* Chart Canvas or Empty State */}
      {points.length === 0 ? (
        <div className="h-[11.25rem] rounded-xl bg-stone-50/70 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-800 flex flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {isFetal
              ? 'BMI-for-age is tracked once a postnatal baby profile is active.'
              : 'Log length in a daily growth log or pediatric checkup to register BMI.'}
          </p>
          {!isFetal && onOpenLogModal && (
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
            aria-label="BMI-for-age trend chart in kilograms per square meter"
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHoveredPoint(null)}
            onTouchStart={handleSvgTouch}
            onTouchMove={handleSvgTouch}
          >
            <defs>
              <clipPath id={`clip-bmi-${uid}`}>
                <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>

            {/* Y gridlines & ticks */}
            {yScale.ticks.map((tick) => {
              const y = scaleY(tick);
              return (
                <g key={`by-${tick}`}>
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
              const rawX = ageUnitToDays(t, effectiveUnit);
              const x = scaleX(rawX);
              if (x < pad.left - 2 || x > svgW - pad.right + 2) return null;
              return (
                <g key={`bx-${t}`}>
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
                    {formatAgeAxisTick(t, effectiveUnit, xTickSpec.decimals)}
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
            <g clipPath={`url(#clip-bmi-${uid})`}>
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
                {isInPlotY(scaleY(whoSamples[whoSamples.length - 1].p97)) && (
                  <text
                    x={svgW - pad.right + 3}
                    y={Math.max(pad.top + 6, Math.min(pad.top + plotH - 2, scaleY(whoSamples[whoSamples.length - 1].p97) + 3))}
                    className="text-[0.5rem] fill-stone-400 dark:fill-stone-500 font-sans"
                  >
                    97th
                  </text>
                )}
                {isInPlotY(scaleY(whoSamples[whoSamples.length - 1].p50)) && (
                  <text
                    x={svgW - pad.right + 3}
                    y={Math.max(pad.top + 6, Math.min(pad.top + plotH - 2, scaleY(whoSamples[whoSamples.length - 1].p50) + 3))}
                    className="text-[0.5rem] font-sans font-semibold"
                    fill={medianHex}
                  >
                    50th
                  </text>
                )}
                {isInPlotY(scaleY(whoSamples[whoSamples.length - 1].p3)) && (
                  <text
                    x={svgW - pad.right + 3}
                    y={Math.max(pad.top + 6, Math.min(pad.top + plotH - 2, scaleY(whoSamples[whoSamples.length - 1].p3) + 3))}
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

            {/* Interactive data points */}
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
              kg/m²
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. MiniTemperatureCard (Continuous time axis + Weight Growth Chart
//    scrolling, tooltip scrubber strip, and clicking style)
// ============================================================================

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
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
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
                <span className="font-bold text-stone-900 dark:text-white shrink-0">Latest:</span>
                <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-white shrink-0">
                  {latest.tempC.toFixed(1)}°C
                </span>
                <span className="text-[0.625rem] font-mono text-stone-400 dark:text-stone-500 shrink-0">
                  ({latest.fahrenheit.toFixed(1)}°F)
                </span>
              </div>
              <span className="hidden sm:inline text-[0.625rem] text-stone-400 dark:text-stone-500 shrink-0 whitespace-nowrap">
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

interface GrowthSecondaryChartsProps {
  profile: ChildProfile | undefined;
  babyMeasurements: BabyMeasurement[];
  pediatricMeasurements?: BabyMeasurement[];
  fetalMeasurements: FetalMeasurement[];
  growthRecords: GrowthRecord[];
  allGrowthRecords?: GrowthRecord[];
  unitSystem: UnitSystem;
  onOpenLogModal?: () => void;
}

export const GrowthSecondaryCharts: React.FC<GrowthSecondaryChartsProps> = ({
  profile,
  babyMeasurements,
  pediatricMeasurements,
  fetalMeasurements,
  growthRecords,
  allGrowthRecords,
  unitSystem,
  onOpenLogModal,
}) => {
  const { theme } = useApp();
  const isDark = theme === 'dark';
  const isFetal = profile?.type === 'fetal';

  const effectivePediatric = pediatricMeasurements ?? babyMeasurements;
  const effectiveAllGrowth = allGrowthRecords ?? growthRecords;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4 w-full min-w-0">
      {/* 1. Temperature */}
      <MiniTemperatureCard growthRecords={growthRecords} isDark={isDark} />

      {/* 2. Length */}
      <MiniWhoMetricCard
        title="Length"
        subtitle={isFetal ? 'Ultrasound CRL / Femur Length' : `Height / Length vs ${getActiveGrowthStandard().short} 3–97th`}
        metric="length"
        accent="teal"
        profile={profile}
        measurements={babyMeasurements}
        fetalMeasurements={fetalMeasurements}
        unitSystem={unitSystem}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      {/* 3. BMI */}
      <MiniBmiCard
        profile={profile}
        pediatricMeasurements={effectivePediatric}
        allGrowthRecords={effectiveAllGrowth}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      {/* 4. Cranial */}
      <MiniWhoMetricCard
        title="Cranial"
        subtitle={
          isFetal ? 'Ultrasound Head Circumference (HC)' : `Head Circumference vs ${getActiveGrowthStandard().short} 3–97th`
        }
        metric="headCircumference"
        accent="violet"
        profile={profile}
        measurements={babyMeasurements}
        fetalMeasurements={fetalMeasurements}
        unitSystem={unitSystem}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />
    </div>
  );
};
