import React, { useEffect, useRef } from 'react';
import {
  type WHODataPoint,
  getGrowthChartMaxMonths,
} from '../../../data/growthStandards';
import {
  computePinchAxisFactors,
  zoomRangeAroundAnchor,
} from '../../../utils/chartZoom';
import {
  DAYS_PER_MONTH,
} from '../../../utils/ageCalculator';
import { APP_CONFIG } from '../../../appConfig';

// Moved out of GrowthSecondaryCharts.tsx with the code unchanged.

/** Oldest age the chart may show, in days. Read at use: it follows the active growth standard. */
export const domainMaxDays = () => getGrowthChartMaxMonths(APP_CONFIG.charts.growthDomainMaxMonths) * DAYS_PER_MONTH;
export const MS_PER_DAY = APP_CONFIG.calendar.msPerDay;
export const SECONDARY_CHART_CFG = APP_CONFIG.charts.responsive.growthSecondaryGrid;
export const TEMP_THRESHOLDS = APP_CONFIG.clinical.temperatureC;

export function interpolateWHO(rawCurve: WHODataPoint[], month: number): WHODataPoint {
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

export function formatDayNumberLabel(dayNum: number, includeTime: boolean): string {
  const d = new Date(dayNum * MS_PER_DAY);
  if (Number.isNaN(d.getTime())) return '';
  // Day/month like every other chart (H8).
  const dm = `${d.getDate()}/${d.getMonth() + 1}`;
  if (!includeTime) return dm;
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dm} ${hh}:${mi}`;
}

export function formatDayNumberFullDate(dayNum: number): string {
  const d = new Date(dayNum * MS_PER_DAY);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} ${hh}:${mi}`;
}

export function formatGestationalWeeksLabel(totalWeeks: number): string {
  const wholeWeeks = Math.floor(totalWeeks + 1e-6);
  const remDays = Math.round((totalWeeks - wholeWeeks) * 7);
  if (remDays === 7) return `${wholeWeeks + 1}w 0d`;
  return `${wholeWeeks}w ${remDays}d`;
}

export interface SvgPinchState {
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
export function useSvgPinchZoom(params: {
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
