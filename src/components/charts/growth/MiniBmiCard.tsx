import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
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
import { getGrowthRecordDate } from '../../../utils/careInterpreter';
import { APP_CONFIG } from '../../../appConfig';
import type {
  BabyMeasurement,
  ChildProfile,
  GrowthRecord,
} from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';
import { formatPercentile } from '../../../utils/formatNumber';
import {
  SECONDARY_CHART_CFG,
  type SvgPinchState,
  domainMaxDays,
  interpolateWHO,
  useSvgPinchZoom,
} from './growthChartShared';

// Moved out of GrowthSecondaryCharts.tsx with the code unchanged.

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
  loggedBy?: string | null;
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
      loggedBy?: string | null;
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
        entry.loggedBy = m.loggedBy ?? null;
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
        entry.loggedBy = g.name ?? null;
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
        loggedBy: snap.loggedBy ?? null,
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
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 min-w-0 truncate whitespace-nowrap">
                {hoveredPoint.loggedBy ? <span className="font-sans">By {hoveredPoint.loggedBy} · </span> : null}
                {hoveredPoint.date}
                {hoveredPoint.pairedWeightDate ? ` (weight on ${formatDateWords(hoveredPoint.pairedWeightDate)})` : ''}
              </span>
            </div>

            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              <span className="shrink-0">{formatPercentile(hoveredPoint.percentile)}</span>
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
              <span className="hidden sm:inline text-[0.625rem] text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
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
