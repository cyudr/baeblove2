import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  MetricType,
  WHODataPoint,
  getWHOCurve,
  getActiveGrowthStandard,
  calculatePercentile,
  UnitConverter,
} from '../../data/growthStandards';
import { BabyMeasurement, ChildProfile, UnitSystem } from '../../types';
import { useApp } from '../../context/AppContext';
import { getFigureZoomScale, useChartContainerWidth } from '../../hooks/useChartContainerWidth';
import {
  computeAutoZoomRange,
  computeNiceAxisScale,
  computePinchAxisFactors,
  zoomRangeAroundAnchor,
  buildNiceTicksWithStep,
} from '../../utils/chartZoom';
import { useZoomableYScale } from '../../hooks/useZoomableYScale';
import {
  AgeAxisScaleMode,
  AgeAxisUnit,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  computeExactAgeFromBirth,
  daysToAgeUnit,
  calendarDateFromBirthDays,
  formatAdaptiveAgeFromDays,
  formatAgeAxisTick,
  selectAutoAgeUnit,
} from '../../utils/ageCalculator';
import { APP_CONFIG } from '../../appConfig';
import {
  computeSmoothedZSeries,
  getGrowthSmoothingBadgeLabel,
  getGrowthSmoothingFullLabel,
  weightFromWHOLMS,
  zScoreFromWHOLMS,
} from '../../utils/growthSmoothing';
import { computeWeightTrend, sanitizeTrendDays, trendZShift } from '../../utils/weightTrend';
import { Info } from 'lucide-react';
import {
  GESTURE_HINT_KEY,
  type GrowthZoomMode,
  type MovingAveragePoint,
  RECENT_WINDOW_DAYS,
  type WeightProjectionPoint,
  type WeightProjectionResult,
  coleWeightCorrelation,
  domainMaxDays,
  interpolateWHOPoint,
} from './growth/interactiveGrowthChartShared';
import { GrowthChartHeader } from './growth/GrowthChartHeader';
import { GrowthChartSummaryStrip } from './growth/GrowthChartSummaryStrip';
import { GrowthChartCanvas } from './growth/GrowthChartCanvas';

interface InteractiveGrowthChartProps {
  profile: ChildProfile;
  measurements: BabyMeasurement[];
  unitSystem: UnitSystem;
  onOpenFormulaModal?: () => void;
  /** When set, the parent controls the metric (e.g. summary tiles) and the in-card metric tabs are hidden. */
  metric?: MetricType;
}

export const InteractiveGrowthChart: React.FC<InteractiveGrowthChartProps> = ({
  profile,
  measurements,
  unitSystem,
  onOpenFormulaModal,
  metric: controlledMetric,
}) => {
  const { theme, displayZoom, activeGrowthFormulaConfig, formulaSettings, updateFormulaSettings } = useApp();
  const standard = getActiveGrowthStandard();
  const [innerLowKey, innerHighKey] = standard.innerBand;
  const isDark = theme === 'dark';
  const figureScale = getFigureZoomScale(displayZoom);
  const [internalMetric, setMetric] = useState<MetricType>('weight');
  const metric = controlledMetric ?? internalMetric;
  const [showVisits, setShowVisits] = useState<boolean>(true);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  // "Pinch to zoom" is shown on the first visit only (round 3 review, U19).
  const [showGestureHint] = useState<boolean>(() => {
    try {
      return !window.localStorage.getItem(GESTURE_HINT_KEY);
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(GESTURE_HINT_KEY, '1');
    } catch {
      /* private mode: the hint simply shows again */
    }
  }, []);
  const [zoomMode, setZoomMode] = useState<GrowthZoomMode>('auto');
  const [customXRange, setCustomXRange] = useState<[number, number] | null>(null);
  // Vertical pinch zoom: Y range in display units (kg/lb or cm/in); null = auto-fit
  const [customYRange, setCustomYRange] = useState<[number, number] | null>(null);
  const [timeScaleMode, setTimeScaleMode] = useState<AgeAxisScaleMode>('auto');
  const [showBands, setShowBands] = useState<boolean>(true);
  const [showProjection, setShowProjection] = useState<boolean>(true);
  const chartCfg = APP_CONFIG.charts.responsive.growthMain;
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const measuredContainerW = useChartContainerWidth(chartContainerRef, chartCfg.fallbackWidthPx);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const currentXRangeRef = useRef<[number, number]>([0, 12 * DAYS_PER_MONTH]);
  const isCustomZoomedRef = useRef<boolean>(false);
  const pinchStateRef = useRef<{
    initialDist: number;
    initialMidRatio: number;
    initialRange: [number, number];
    initialDx: number;
    initialDy: number;
    initialMidYRatio: number;
    initialYRange: [number, number];
  } | null>(null);
  const suppressScrubUntilLiftRef = useRef<boolean>(false);
  const [hoveredPoint, setHoveredPoint] = useState<{
    id: string;
    exactDays: number;
    ageLabel: string;
    value: number;
    percentile: number;
    zScore: number;
    date: string;
    notes?: string;
    loggedBy?: string;
    x: number;
    y: number;
  } | null>(null);

  // Interactive scrubber state tracking continuously across exact age in days
  const [scrubberState, setScrubberState] = useState<{
    days: number;
    svgX: number;
    p3: number;
    p15: number;
    p50: number;
    p85: number;
    p97: number;
    nearestMeasurement?: {
      id: string;
      exactDays: number;
      ageLabel: string;
      val: number;
      percentile: number;
      zScore: number;
      date: string;
      notes?: string;
      loggedBy?: string;
      x: number;
      y: number;
    };
    projected?: {
      val: number;
      low: number;
      high: number;
      se: number;
      percentile: number;
      date: string | null;
    };
    movingAverage?: {
      val: number;
      percentile: number;
      zScore: number;
      sampleCount: number;
    };
  } | null>(null);

  const rawCurve = useMemo(() => {
    return getWHOCurve(metric, profile.gender);
  }, [metric, profile.gender]);

  // Recalculate exact age (days / months) for every retrieved measurement taking reference from birthday
  const enrichedMeasurements = useMemo(() => {
    return measurements.map((m) => {
      const exact = computeExactAgeFromBirth(profile.dateOfEvent, m.date);
      const exactDays = exact
        ? exact.totalDays
        : m.ageInDays !== undefined && Number.isFinite(m.ageInDays)
        ? Math.max(0, m.ageInDays)
        : Math.max(0, m.ageInMonths * DAYS_PER_MONTH);
      const exactMonths = exactDays / DAYS_PER_MONTH;
      const ageLabel = formatAdaptiveAgeFromDays(exactDays, {
        birthDateStr: profile.dateOfEvent,
        recordDateStr: m.date,
      });
      return {
        ...m,
        exactDays,
        exactMonths,
        ageLabel,
      };
    });
  }, [measurements, profile.dateOfEvent]);

  // Compute preset X-axis range in exact days (Auto = 200% of current available data time range)
  const metricDays = useMemo<number[]>(() => {
    return enrichedMeasurements
      .filter((m) => {
        if (metric === 'weight') return typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 0;
        if (metric === 'length') return typeof m.lengthCm === 'number' && Number.isFinite(m.lengthCm) && m.lengthCm > 0;
        if (metric === 'headCircumference') {
          return (
            typeof m.headCircumferenceCm === 'number' &&
            Number.isFinite(m.headCircumferenceCm) &&
            m.headCircumferenceCm > 0
          );
        }
        return false;
      })
      .map((m) => m.exactDays);
  }, [enrichedMeasurements, metric]);

  const latestMetricDay = useMemo(
    () => (metricDays.length > 0 ? Math.max(...metricDays) : null),
    [metricDays]
  );

  // If newer growth data syncs beyond a previously pinched custom range, reset zoom so the latest data is immediately visible
  const prevLatestMetricDayRef = useRef<number | null>(latestMetricDay);
  useEffect(() => {
    const prevMax = prevLatestMetricDayRef.current;
    prevLatestMetricDayRef.current = latestMetricDay;
    if (
      latestMetricDay !== null &&
      (prevMax === null || latestMetricDay > prevMax + 1e-6) &&
      customXRange !== null &&
      latestMetricDay > customXRange[1]
    ) {
      setCustomXRange(null);
    }
  }, [latestMetricDay, customXRange]);

  const baseXRange = useMemo<[number, number]>(() => {
    const latestDay = metricDays.length > 0 ? Math.max(...metricDays) : null;
    if (zoomMode === '1y') {
      return [0, 12 * DAYS_PER_MONTH];
    }
    if (zoomMode === 'all' && latestDay !== null) {
      return [0, Math.min(domainMaxDays(), latestDay + Math.max(14, latestDay * 0.1))];
    }
    const recentDays = RECENT_WINDOW_DAYS[zoomMode];
    if (recentDays !== undefined && latestDay !== null) {
      // Window ends a little past the latest reading so the fitted line and projection stay visible
      return [
        Math.max(0, latestDay - recentDays),
        Math.min(domainMaxDays(), latestDay + Math.max(3, recentDays * 0.25)),
      ];
    }

    const sourceDays =
      metricDays.length > 0 ? metricDays : enrichedMeasurements.map((m) => m.exactDays);

    return computeAutoZoomRange(sourceDays, {
      domainMin: 0,
      domainMax: domainMaxDays(),
      minSpan: APP_CONFIG.charts.growthMinPinchSpanDays,
      emptyRange: [0, 12 * DAYS_PER_MONTH],
      singlePointAnchorAtOrigin: true,
      singlePointFallbackSpan: APP_CONFIG.charts.growthSinglePointFallbackDays,
    });
  }, [zoomMode, metricDays, enrichedMeasurements]);

  const [xMinDays, xMaxDays] = customXRange ?? baseXRange;
  currentXRangeRef.current = [xMinDays, xMaxDays];
  const isCustomZoomed = customXRange !== null || customYRange !== null;
  isCustomZoomedRef.current = isCustomZoomed;

  const xSpanDays = Math.max(0.0001, xMaxDays - xMinDays);

  // Auto-select Days / Weeks / Months / Years based on the visible/retrieved age range
  const effectiveUnit = useMemo<AgeAxisUnit>(() => {
    if (timeScaleMode !== 'auto') return timeScaleMode;
    return selectAutoAgeUnit(xMaxDays, xSpanDays);
  }, [timeScaleMode, xMaxDays, xSpanDays]);

  // Build smooth interpolated WHO reference curve spanning exactly [xMinDays, xMaxDays]
  const curve = useMemo<Array<WHODataPoint & { day: number }>>(() => {
    if (rawCurve.length === 0) return [];
    const xMinMonths = xMinDays / DAYS_PER_MONTH;
    const xMaxMonths = xMaxDays / DAYS_PER_MONTH;
    const sampleDays = new Set<number>([xMinDays, xMaxDays]);

    rawCurve.forEach((pt) => {
      if (pt.month > xMinMonths && pt.month < xMaxMonths) {
        sampleDays.add(pt.month * DAYS_PER_MONTH);
      }
    });

    const minSteps = 28;
    if (sampleDays.size < minSteps) {
      for (let i = 1; i < minSteps; i++) {
        sampleDays.add(xMinDays + (xSpanDays * i) / minSteps);
      }
    }

    return Array.from(sampleDays)
      .sort((a, b) => a - b)
      .map((day) => ({
        ...interpolateWHOPoint(rawCurve, day / DAYS_PER_MONTH),
        day,
      }));
  }, [rawCurve, xMinDays, xMaxDays, xSpanDays]);

  // SVG dimensions & coordinate padding dynamically adapted to viewing width + figure zoom
  const width = Math.max(chartCfg.minWidthPx, Math.min(chartCfg.maxWidthPx, measuredContainerW));
  const height = Math.round(
    Math.max(chartCfg.minHeightPx, Math.min(chartCfg.maxHeightPx, width * chartCfg.heightAspectRatio)) *
      figureScale
  );
  const padding = useMemo(
    () => ({
      top: 28,
      right: width < chartCfg.compactBreakpointPx ? 18 : 34,
      bottom: 42,
      left: width < chartCfg.compactBreakpointPx ? 44 : 60,
    }),
    [width, chartCfg.compactBreakpointPx]
  );

  // Convert underlying metric value (kg or cm) into the active Y-axis display unit
  const toDisplayY = useCallback(
    (metricVal: number): number => {
      if (metric === 'weight') {
        return unitSystem === 'imperial' ? metricVal * 2.20462 : metricVal;
      }
      return unitSystem === 'imperial' ? metricVal / 2.54 : metricVal;
    },
    [metric, unitSystem]
  );

  const yUnitSuffix = useMemo(() => {
    if (metric === 'weight') return unitSystem === 'imperial' ? 'lb' : 'kg';
    return unitSystem === 'imperial' ? 'in' : 'cm';
  }, [metric, unitSystem]);

  const trendDays = sanitizeTrendDays(formulaSettings.projectionTrendDays);

  // Compute literature-based weight projection line & ±1 SE standard error zone
  // using the Cole (1995) Conditional WHO 2006 LMS Growth Model (Arch Dis Child 73:8-16).
  const weightProjection = useMemo<WeightProjectionResult | null>(() => {
    if (metric !== 'weight' || rawCurve.length === 0) return null;

    // Group weights by day bucket (0.25d precision) to avoid same-day duplicate bias
    const byDay = new Map<number, { day: number; sum: number; count: number }>();
    for (const m of enrichedMeasurements) {
      if (typeof m.weightKg !== 'number' || !Number.isFinite(m.weightKg) || m.weightKg <= 0) {
        continue;
      }
      // Pediatrician-visit weights are shown on the chart but kept out of smoothing & projection
      if (m.pediatricianVisit) continue;
      const key = Math.round(m.exactDays * 4) / 4;
      const existing = byDay.get(key);
      if (existing) {
        existing.sum += m.weightKg;
        existing.count += 1;
      } else {
        byDay.set(key, { day: m.exactDays, sum: m.weightKg, count: 1 });
      }
    }

    const obs = Array.from(byDay.values())
      .map((b) => {
        const day = b.day;
        const weightKg = b.sum / b.count;
        const month = day / DAYS_PER_MONTH;
        const whoPt = interpolateWHOPoint(rawCurve, month);
        const zScore = zScoreFromWHOLMS(whoPt, weightKg);
        return { day, month, weightKg, zScore };
      })
      .sort((a, b) => a.day - b.day);

    if (obs.length === 0) return null;

    const lastObs = obs[obs.length - 1];
    const totalObsSpan = lastObs.day - obs[0].day;
    const startDay = lastObs.day;
    const startMonth = lastObs.month;

    // Project forward within the visible domain using `appConfig` smoothing method & window days
    const projCfg = APP_CONFIG.clinical.weightProjection;
    const smoothingMethod = activeGrowthFormulaConfig.growthSmooth;
    const windowDays = activeGrowthFormulaConfig.growthDays;
    const smoothingBadgeLabel = getGrowthSmoothingBadgeLabel(smoothingMethod, windowDays);
    const smoothingFullLabel = getGrowthSmoothingFullLabel(smoothingMethod, windowDays);

    // Compute smoothed trajectory in age-normalized WHO LMS Z-space (`moving_average`, `loess`, `ewma`, or `none`)
    const smoothedZSeries = computeSmoothedZSeries(
      obs.map((o) => ({ day: o.day, zScore: o.zScore })),
      smoothingMethod,
      windowDays
    );

    const movingAveragePoints: MovingAveragePoint[] = obs.map((o, idx) => {
      const sm = smoothedZSeries[idx];
      const smZ = sm ? sm.zScore : o.zScore;
      const whoPt = interpolateWHOPoint(rawCurve, o.month);
      const val = Math.max(0.2, weightFromWHOLMS(whoPt, smZ));
      return {
        day: o.day,
        val,
        zScore: smZ,
        sampleCount: sm ? sm.sampleCount : 1,
      };
    });

    // Anchor Cole (1995) conditional projection directly on the smoothed weight at startDay
    const lastSmoothedPt = movingAveragePoints[movingAveragePoints.length - 1];
    const z1 = lastSmoothedPt ? lastSmoothedPt.zScore : lastObs.zScore;
    const startWeight = lastSmoothedPt
      ? lastSmoothedPt.val
      : Math.max(0.2, weightFromWHOLMS(interpolateWHOPoint(rawCurve, startMonth), z1));
    const windowCount = lastSmoothedPt ? lastSmoothedPt.sampleCount : 1;

    const maxForwardDays = Math.max(
      projCfg.minForwardDays,
      Math.min(
        projCfg.maxForwardDays,
        Math.max(totalObsSpan * projCfg.forwardSpanMultiplier, projCfg.defaultForwardDays)
      )
    );
    const endDay = Math.min(xMaxDays, domainMaxDays(), startDay + maxForwardDays);
    if (endDay <= startDay + 0.5) return null;

    // Estimate child's individual tracking channel (Empirical Bayes shrinkage toward WHO population mean 0)
    // using the smoothed Z-score series within the configured window when >= 2 readings exist.
    const windowSmoothed = movingAveragePoints.filter((p) => startDay - p.day <= windowDays);
    let channelZ = 0;
    if (movingAveragePoints.length >= 2) {
      const recentSmoothed = movingAveragePoints.filter(
        (p) => startDay - p.day <= projCfg.recentLookbackDays
      );
      const pool =
        windowSmoothed.length >= 2
          ? windowSmoothed
          : recentSmoothed.length >= 2
            ? recentSmoothed
            : movingAveragePoints;
      let weightedZ = 0;
      let sumW = 0;
      for (const p of pool) {
        const w = coleWeightCorrelation(p.day / DAYS_PER_MONTH, startMonth);
        weightedZ += w * p.zScore;
        sumW += w;
      }
      const meanRecentZ = sumW > 0 ? weightedZ / sumW : z1;
      const shrinkage = sumW / (sumW + projCfg.channelShrinkagePriorWeight);
      channelZ = shrinkage * meanRecentZ;
    }

    // Recent trend of the fitted line (owner's setting, 1 month by default)
    const trend = computeWeightTrend(movingAveragePoints, startDay, trendDays);

    const evaluateAtDay = (day: number): WeightProjectionPoint | null => {
      if (day < startDay - 1e-6 || day > endDay + 1e-6) return null;
      const clampedDay = Math.max(startDay, day);
      const targetMonth = clampedDay / DAYS_PER_MONTH;

      // Cole (1995) conditional expectation and conditional standard error in WHO LMS Z-space:
      // z_hat(t2 | t1) = channelZ + r(t1, t2) * (z1 - channelZ), where z1 is the smoothed weight Z-score
      // SE_z(t2 | t1)  = sqrt(1 - r(t1, t2)^2)
      const r = coleWeightCorrelation(startMonth, targetMonth);
      // plus the recent trend, fading with distance.
      const zHat = channelZ + r * (z1 - channelZ) + trendZShift(trend, clampedDay - startDay, trendDays);
      const seZ = clampedDay <= startDay + 1e-6 ? 0 : Math.sqrt(Math.max(0, 1 - r * r));

      const whoPt = interpolateWHOPoint(rawCurve, targetMonth);
      const val = Math.max(0.2, weightFromWHOLMS(whoPt, zHat));
      const low = Math.max(0.2, weightFromWHOLMS(whoPt, zHat - seZ));
      const high = Math.max(val, weightFromWHOLMS(whoPt, zHat + seZ));

      return {
        day: clampedDay,
        val,
        low,
        high,
        se: (high - low) / 2,
        zHat,
        seZ,
      };
    };

    const steps = 28;
    const points: WeightProjectionPoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const d = startDay + ((endDay - startDay) * i) / steps;
      const pt = evaluateAtDay(d);
      if (pt) points.push(pt);
    }

    const evaluateMovingAverageAtDay = (day: number): MovingAveragePoint | null => {
      if (smoothingMethod === 'none' || movingAveragePoints.length === 0) return null;
      const first = movingAveragePoints[0];
      const last = movingAveragePoints[movingAveragePoints.length - 1];
      if (day < first.day - 1e-6 || day > last.day + 1e-6) return null;
      if (movingAveragePoints.length === 1) {
        return Math.abs(day - first.day) <= 1e-4 ? first : null;
      }
      for (let i = 0; i < movingAveragePoints.length - 1; i++) {
        const a = movingAveragePoints[i];
        const b = movingAveragePoints[i + 1];
        if (day >= a.day - 1e-6 && day <= b.day + 1e-6) {
          const span = b.day - a.day;
          const t = span > 1e-6 ? Math.max(0, Math.min(1, (day - a.day) / span)) : 0;
          return {
            day,
            val: a.val + (b.val - a.val) * t,
            zScore: a.zScore + (b.zScore - a.zScore) * t,
            sampleCount: t >= 0.5 ? b.sampleCount : a.sampleCount,
          };
        }
      }
      return last;
    };

    const endPt = points[points.length - 1];
    const avgSlopeKgPerDay =
      endPt && endDay > startDay ? (endPt.val - startWeight) / (endDay - startDay) : 0;

    return {
      startDay,
      endDay,
      slopeGramsPerDay: Math.round(avgSlopeKgPerDay * 1000),
      channelZ: Number(channelZ.toFixed(2)),
      smoothingMethod,
      smoothingBadgeLabel,
      smoothingFullLabel,
      windowDays,
      windowCount,
      trendDays: trend ? trendDays : 0,
      anchorWeightKg: startWeight,
      movingAveragePoints,
      evaluateMovingAverageAtDay,
      points,
      evaluateAtDay,
    };
  }, [
    metric,
    rawCurve,
    enrichedMeasurements,
    xMaxDays,
    activeGrowthFormulaConfig.growthSmooth,
    activeGrowthFormulaConfig.growthDays,
    trendDays,
  ]);

  // Compute exact, round Y-axis scale in display units so gridlines & tick labels match 100%
  const autoYScale = useMemo(() => {
    const visibleDisplayValues: number[] = [];

    // WHO bands are clipped to the plot area and do not stretch the Y axis, so the logged
    // data fills the chart. They only set the range when no data is in view (below).

    if (metric === 'weight' && showProjection && weightProjection) {
      weightProjection.points.forEach((pt) => {
        if (pt.day >= xMinDays - 1e-6 && pt.day <= xMaxDays + 1e-6) {
          visibleDisplayValues.push(toDisplayY(pt.low), toDisplayY(pt.high));
        }
      });
      weightProjection.movingAveragePoints.forEach((pt) => {
        if (pt.day >= xMinDays - 1e-6 && pt.day <= xMaxDays + 1e-6) {
          visibleDisplayValues.push(toDisplayY(pt.val));
        }
      });
    }

    enrichedMeasurements.forEach((m) => {
      if (m.exactDays < xMinDays - 1e-6 || m.exactDays > xMaxDays + 1e-6) return;
      const val =
        metric === 'weight'
          ? m.weightKg
          : metric === 'length'
          ? m.lengthCm
          : m.headCircumferenceCm;
      if (val !== undefined && Number.isFinite(val) && val > 0) {
        visibleDisplayValues.push(toDisplayY(val));
      }
    });

    // If bands are hidden and there are no points in view, fall back to WHO median range
    if (visibleDisplayValues.length === 0 && curve.length > 0) {
      curve.forEach((d) => {
        visibleDisplayValues.push(toDisplayY(d.p3), toDisplayY(d.p97));
      });
    }

    if (visibleDisplayValues.length === 0) {
      return computeNiceAxisScale(0, 10, { targetTicks: 6, clampMinZero: true });
    }

    const rawMin = Math.min(...visibleDisplayValues);
    const rawMax = Math.max(...visibleDisplayValues);
    const minSpan =
      metric === 'weight'
        ? unitSystem === 'imperial'
          ? 1
          : 0.4
        : unitSystem === 'imperial'
        ? 1
        : 2;

    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 6,
      paddingRatio: 0.08,
      clampMinZero: true,
      minSpan,
    });
  }, [
    curve,
    enrichedMeasurements,
    metric,
    xMinDays,
    xMaxDays,
    showBands,
    showProjection,
    weightProjection,
    toDisplayY,
    unitSystem,
  ]);

  // A vertical pinch overrides the auto-fitted Y range with the user's range
  const { yScale, currentYRangeRef, autoYSpanRef } = useZoomableYScale(autoYScale, customYRange);

  const scaleX = useCallback(
    (day: number) => {
      const usableW = width - padding.left - padding.right;
      return padding.left + ((day - xMinDays) / xSpanDays) * usableW;
    },
    [xMinDays, xSpanDays, width, padding.left, padding.right]
  );

  const scaleYDisplay = useCallback(
    (displayVal: number) => {
      const usableH = height - padding.top - padding.bottom;
      const norm = (displayVal - yScale.min) / Math.max(0.0001, yScale.max - yScale.min);
      return height - padding.bottom - norm * usableH;
    },
    [yScale.min, yScale.max, height, padding.top, padding.bottom]
  );

  const scaleY = useCallback(
    (metricVal: number) => scaleYDisplay(toDisplayY(metricVal)),
    [scaleYDisplay, toDisplayY]
  );

  const isInPlotY = (svgY: number) => svgY >= padding.top - 1 && svgY <= height - padding.bottom + 1;

  // Convert for imperial display if needed
  const displayValue = useCallback(
    (metricVal: number) => {
      if (metric === 'weight') {
        return UnitConverter.formatWeight(metricVal, unitSystem);
      }
      return UnitConverter.formatLength(metricVal, unitSystem);
    },
    [metric, unitSystem]
  );

  // Build SVG path strings for percentile curves with sub-pixel precision
  const makePath = (key: keyof WHODataPoint) => {
    return curve
      .map((pt, i) => {
        const x = scaleX(pt.day);
        const y = scaleY(pt[key] as number);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join(' ');
  };

  // Build area band between two percentile lines (e.g. p3 to p97)
  const makeAreaBand = (keyLow: keyof WHODataPoint, keyHigh: keyof WHODataPoint) => {
    if (curve.length === 0) return '';
    const topPoints = curve.map(
      (pt) => `${scaleX(pt.day).toFixed(2)},${scaleY(pt[keyHigh] as number).toFixed(2)}`
    );
    const bottomPoints = [...curve]
      .reverse()
      .map((pt) => `${scaleX(pt.day).toFixed(2)},${scaleY(pt[keyLow] as number).toFixed(2)}`);
    return `M ${topPoints.join(' L ')} L ${bottomPoints.join(' L ')} Z`;
  };

  // All valid sorted measurements for the active metric (independent of current zoom window)
  const allMetricMeasurements = useMemo(() => {
    return enrichedMeasurements
      .filter((m) => {
        if (metric === 'weight') {
          return typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 0;
        }
        if (metric === 'length') {
          return typeof m.lengthCm === 'number' && Number.isFinite(m.lengthCm) && m.lengthCm > 0;
        }
        if (metric === 'headCircumference') {
          return (
            typeof m.headCircumferenceCm === 'number' &&
            Number.isFinite(m.headCircumferenceCm) &&
            m.headCircumferenceCm > 0
          );
        }
        return false;
      })
      .sort((a, b) => a.exactDays - b.exactDays)
      .map((m) => {
        const rawVal =
          metric === 'weight'
            ? m.weightKg!
            : metric === 'length'
            ? m.lengthCm!
            : m.headCircumferenceCm!;
        const { percentile, zScore } = calculatePercentile(
          rawVal,
          m.exactMonths,
          metric,
          profile.gender
        );
        return {
          ...m,
          val: rawVal,
          percentile,
          zScore,
          x: scaleX(m.exactDays),
          y: scaleY(rawVal),
        };
      });
  }, [enrichedMeasurements, metric, profile.gender, scaleX, scaleY]);

  // Filter measurements within the visible [xMinDays, xMaxDays] range
  const validMeasurements = useMemo(() => {
    return allMetricMeasurements.filter(
      (m) =>
        m.exactDays >= xMinDays - 1e-6 &&
        m.exactDays <= xMaxDays + 1e-6 &&
        (showVisits || !m.pediatricianVisit)
    );
  }, [allMetricMeasurements, xMinDays, xMaxDays, showVisits]);

  // SVG paths for weight projection center line, ±1 SE zone, and the 14-day moving average curve
  const projectionPaths = useMemo(() => {
    if (metric !== 'weight' || !showProjection || !weightProjection) return null;
    const pts = weightProjection.points;
    if (pts.length < 2) return null;

    const centerPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.day).toFixed(2)} ${scaleY(p.val).toFixed(2)}`)
      .join(' ');
    const upperPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.day).toFixed(2)} ${scaleY(p.high).toFixed(2)}`)
      .join(' ');
    const lowerPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.day).toFixed(2)} ${scaleY(p.low).toFixed(2)}`)
      .join(' ');

    const upperCoords = pts.map((p) => `${scaleX(p.day).toFixed(2)},${scaleY(p.high).toFixed(2)}`);
    const lowerCoords = [...pts]
      .reverse()
      .map((p) => `${scaleX(p.day).toFixed(2)},${scaleY(p.low).toFixed(2)}`);
    const seZonePath = `M ${upperCoords.join(' L ')} L ${lowerCoords.join(' L ')} Z`;

    const maPts = weightProjection.movingAveragePoints;
    const showSmoothLine = weightProjection.smoothingMethod !== 'none' && maPts.length >= 2;
    const movingAveragePath = showSmoothLine
      ? maPts
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'} ${scaleX(p.day).toFixed(2)} ${scaleY(p.val).toFixed(2)}`
          )
          .join(' ')
      : '';
    const anchorPt = maPts[maPts.length - 1];
    const lastPt = pts[pts.length - 1];

    return {
      centerPath,
      upperPath,
      lowerPath,
      seZonePath,
      movingAveragePath,
      hasMovingAverageLine: showSmoothLine,
      anchorX: scaleX(anchorPt ? anchorPt.day : pts[0].day),
      anchorY: scaleY(anchorPt ? anchorPt.val : pts[0].val),
      endX: scaleX(lastPt.day),
      endY: scaleY(lastPt.val),
      endVal: lastPt.val,
    };
  }, [metric, showProjection, weightProjection, scaleX, scaleY]);

  // Latest measurement stats across all synced records for this metric
  const latest = allMetricMeasurements[allMetricMeasurements.length - 1];

  // Dynamic X-axis ticks aligned precisely to the active unit (days / weeks / months / years)
  const xTickSpec = useMemo(() => {
    const minInUnit = daysToAgeUnit(xMinDays, effectiveUnit);
    const maxInUnit = daysToAgeUnit(xMaxDays, effectiveUnit);
    const candidateSteps: Record<AgeAxisUnit, number[]> = {
      days: [1, 2, 3, 5, 7, 10, 14, 15, 20, 30, 60, 90, 180],
      weeks: [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 26],
      months: [0.1, 0.25, 0.5, 1, 2, 3, 4, 6],
      years: [0.1, 0.25, 0.5, 1],
    };
    return buildNiceTicksWithStep(minInUnit, maxInUnit, candidateSteps[effectiveUnit], 8);
  }, [xMinDays, xMaxDays, effectiveUnit]);

  const updateScrubberBySvgX = (svgX: number) => {
    const usableW = width - padding.left - padding.right;
    if (svgX < padding.left || svgX > width - padding.right) {
      setScrubberState(null);
      return;
    }
    const ratio = (svgX - padding.left) / usableW;
    const rawDays = xMinDays + ratio * xSpanDays;
    // Snap cleanly in days for high precision
    const snapDays =
      xSpanDays <= 21
        ? 0.5
        : xSpanDays <= 120
        ? 1
        : xSpanDays <= 400
        ? DAYS_PER_WEEK / 2
        : DAYS_PER_WEEK;
    const scrubbedDays = Math.max(
      xMinDays,
      Math.min(xMaxDays, Number((Math.round(rawDays / snapDays) * snapDays).toFixed(2)))
    );
    const curvePt = interpolateWHOPoint(rawCurve, scrubbedDays / DAYS_PER_MONTH);

    // Find closest measurement within proportional tolerance
    const toleranceDays = Math.max(0.6, xSpanDays * 0.04);
    let nearest: (typeof validMeasurements)[number] | undefined;
    let bestDist = Infinity;
    for (const m of validMeasurements) {
      const dist = Math.abs(m.exactDays - scrubbedDays);
      if (dist <= toleranceDays && dist < bestDist) {
        bestDist = dist;
        nearest = m;
      }
    }

    let projected:
      | {
          val: number;
          low: number;
          high: number;
          se: number;
          percentile: number;
          date: string | null;
        }
      | undefined;
    if (
      metric === 'weight' &&
      showProjection &&
      weightProjection &&
      scrubbedDays > weightProjection.startDay + 1e-4 &&
      scrubbedDays <= weightProjection.endDay + 1e-4
    ) {
      const projPt = weightProjection.evaluateAtDay(scrubbedDays);
      if (projPt) {
        const { percentile } = calculatePercentile(
          projPt.val,
          scrubbedDays / DAYS_PER_MONTH,
          'weight',
          profile.gender
        );
        projected = {
          val: projPt.val,
          low: projPt.low,
          high: projPt.high,
          se: projPt.se,
          percentile,
          date: calendarDateFromBirthDays(profile.dateOfEvent, scrubbedDays),
        };
      }
    }

    let movingAverage:
      | {
          val: number;
          percentile: number;
          zScore: number;
          sampleCount: number;
        }
      | undefined;
    if (
      metric === 'weight' &&
      weightProjection &&
      weightProjection.smoothingMethod !== 'none' &&
      scrubbedDays <= weightProjection.startDay + 1e-4
    ) {
      const maPt = weightProjection.evaluateMovingAverageAtDay(scrubbedDays);
      if (maPt) {
        const { percentile } = calculatePercentile(
          maPt.val,
          scrubbedDays / DAYS_PER_MONTH,
          'weight',
          profile.gender
        );
        movingAverage = {
          val: maPt.val,
          percentile,
          zScore: Number(maPt.zScore.toFixed(2)),
          sampleCount: maPt.sampleCount,
        };
      }
    }

    setScrubberState({
      days: scrubbedDays,
      svgX: scaleX(scrubbedDays),
      p3: curvePt.p3,
      p15: curvePt.p15,
      p50: curvePt.p50,
      p85: curvePt.p85,
      p97: curvePt.p97,
      nearestMeasurement: nearest
        ? {
            id: nearest.id,
            exactDays: nearest.exactDays,
            ageLabel: nearest.ageLabel,
            val: nearest.val,
            percentile: nearest.percentile,
            zScore: nearest.zScore,
            date: nearest.date,
            notes: nearest.notes,
            loggedBy: nearest.loggedBy,
            x: nearest.x,
            y: nearest.y,
          }
        : undefined,
      projected,
      movingAverage,
    });
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clientX = e.clientX - rect.left;
    const svgX = (clientX / rect.width) * width;
    updateScrubberBySvgX(svgX);
  };

  const handleSvgTouch = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length !== 1 || pinchStateRef.current || suppressScrubUntilLiftRef.current) {
      return;
    }
    setHoveredPoint(null);
    const touch = e.touches[0];
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clientX = touch.clientX - rect.left;
    const svgX = (clientX / rect.width) * width;
    updateScrubberBySvgX(svgX);
  };

  // Native non-passive two-finger pinch-to-zoom (+ pan) & trackpad pinch-zoom on the SVG chart
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const usableW = width - padding.left - padding.right;
    const MIN_PINCH_SPAN_DAYS = APP_CONFIG.charts.growthMinPinchSpanDays;

    const clientXToPlotRatio = (clientX: number): number => {
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return 0.5;
      const svgX = ((clientX - rect.left) / rect.width) * width;
      return Math.max(0, Math.min(1, (svgX - padding.left) / usableW));
    };

    const usableH = height - padding.top - padding.bottom;
    // 0 = bottom of the plot (Y min), 1 = top (Y max)
    const clientYToPlotRatio = (clientY: number): number => {
      const rect = svg.getBoundingClientRect();
      if (rect.height <= 0) return 0.5;
      const svgY = ((clientY - rect.top) / rect.height) * height;
      return Math.max(0, Math.min(1, (height - padding.bottom - svgY) / usableH));
    };

    const clampRange = (start: number, span: number): [number, number] => {
      const clampedSpan = Math.max(MIN_PINCH_SPAN_DAYS, Math.min(domainMaxDays(), span));
      let nextMin = start;
      let nextMax = nextMin + clampedSpan;
      if (nextMin < 0) {
        nextMin = 0;
        nextMax = Math.min(domainMaxDays(), clampedSpan);
      }
      if (nextMax > domainMaxDays()) {
        nextMax = domainMaxDays();
        nextMin = Math.max(0, domainMaxDays() - clampedSpan);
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
          initialRange: currentXRangeRef.current,
          initialDx: t1.clientX - t0.clientX,
          initialDy: t1.clientY - t0.clientY,
          initialMidYRatio: clientYToPlotRatio((t0.clientY + t1.clientY) / 2),
          initialYRange: currentYRangeRef.current,
        };
        suppressScrubUntilLiftRef.current = true;
        setScrubberState(null);
        setHoveredPoint(null);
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
        const initSpan = Math.max(MIN_PINCH_SPAN_DAYS, initMax - initMin);

        // Spread fingers apart -> zoom in (smaller span); pinch together -> zoom out (larger span).
        // Horizontal finger spread zooms the age axis, vertical spread zooms the value axis.
        const factors = computePinchAxisFactors(
          pinch.initialDx,
          pinch.initialDy,
          t1.clientX - t0.clientX,
          t1.clientY - t0.clientY
        );
        const nextSpan = Math.max(MIN_PINCH_SPAN_DAYS, Math.min(domainMaxDays(), initSpan * factors.x));
        const anchorDay = initMin + pinch.initialMidRatio * initSpan;
        const nextRange = clampRange(anchorDay - currentMidRatio * nextSpan, nextSpan);

        setCustomXRange(nextRange);

        if (factors.y !== 1) {
          const autoSpan = autoYSpanRef.current;
          setCustomYRange(
            zoomRangeAroundAnchor(
              pinch.initialYRange,
              factors.y,
              pinch.initialMidYRatio,
              clientYToPlotRatio((t0.clientY + t1.clientY) / 2),
              { minSpan: autoSpan * 0.05, maxSpan: autoSpan * 4, domainMin: 0 }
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
        const [curMin, curMax] = currentXRangeRef.current;
        const curSpan = Math.max(MIN_PINCH_SPAN_DAYS, curMax - curMin);
        const zoomFactor = Math.exp(e.deltaY * 0.008);
        const nextSpan = Math.max(
          MIN_PINCH_SPAN_DAYS,
          Math.min(domainMaxDays(), curSpan * zoomFactor)
        );
        const focusRatio = clientXToPlotRatio(e.clientX);
        const anchorDay = curMin + focusRatio * curSpan;
        const nextRange = clampRange(anchorDay - focusRatio * nextSpan, nextSpan);
        setScrubberState(null);
        setHoveredPoint(null);
        setCustomXRange(nextRange);
        return;
      }

      if (
        isCustomZoomedRef.current &&
        Math.abs(e.deltaX) > Math.abs(e.deltaY) &&
        Math.abs(e.deltaX) > 0
      ) {
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0) return;
        e.preventDefault();
        const [curMin, curMax] = currentXRangeRef.current;
        const curSpan = Math.max(MIN_PINCH_SPAN_DAYS, curMax - curMin);
        const panDelta = (e.deltaX / rect.width) * curSpan;
        const nextRange = clampRange(curMin + panDelta, curSpan);
        setScrubberState(null);
        setHoveredPoint(null);
        setCustomXRange(nextRange);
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
  }, [width, height, padding.left, padding.right, padding.top, padding.bottom]);

  useEffect(() => {
    setScrubberState(null);
    setHoveredPoint(null);
    setCustomXRange(null);
    setCustomYRange(null);
  }, [metric, zoomMode, timeScaleMode, profile.id, unitSystem]);

  const rangeSummaryLabel = useMemo(() => {
    const minU = daysToAgeUnit(xMinDays, effectiveUnit);
    const maxU = daysToAgeUnit(xMaxDays, effectiveUnit);
    const dec = effectiveUnit === 'days' ? 0 : effectiveUnit === 'years' ? 2 : 1;
    const unitWord = { days: 'days', weeks: 'weeks', months: 'months', years: 'years' }[effectiveUnit];
    return `${formatAgeAxisTick(minU, effectiveUnit, dec).replace(/[a-z]+$/, '')} to ${formatAgeAxisTick(maxU, effectiveUnit, dec).replace(/[a-z]+$/, '')} ${unitWord}`;
  }, [xMinDays, xMaxDays, effectiveUnit]);

  const scrubberAgeLabel = useMemo(() => {
    if (!scrubberState) return '';
    return formatAdaptiveAgeFromDays(scrubberState.days, {
      forcedUnit: timeScaleMode === 'auto' ? undefined : timeScaleMode,
    });
  }, [scrubberState, timeScaleMode]);

  const hasFittedRow =
    metric === 'weight' &&
    Boolean(weightProjection && weightProjection.smoothingMethod !== 'none');

  const hoveredMovingAvg = useMemo(() => {
    if (!hoveredPoint || !hasFittedRow || !weightProjection) return null;
    const maPt = weightProjection.evaluateMovingAverageAtDay(hoveredPoint.exactDays);
    if (!maPt) return null;
    const { percentile } = calculatePercentile(
      maPt.val,
      hoveredPoint.exactDays / DAYS_PER_MONTH,
      'weight',
      profile.gender
    );
    return {
      ...maPt,
      percentile,
      zScore: Number(maPt.zScore.toFixed(2)),
    };
  }, [hoveredPoint, hasFittedRow, weightProjection, profile.gender]);

  const latestFittedMeta = useMemo(() => {
    if (!hasFittedRow || !weightProjection) return null;
    const { percentile } = calculatePercentile(
      weightProjection.anchorWeightKg,
      weightProjection.startDay / DAYS_PER_MONTH,
      'weight',
      profile.gender
    );
    const lastPt =
      weightProjection.movingAveragePoints[weightProjection.movingAveragePoints.length - 1];
    return {
      val: weightProjection.anchorWeightKg,
      percentile,
      zScore: lastPt ? Number(lastPt.zScore.toFixed(2)) : undefined,
    };
  }, [hasFittedRow, weightProjection, profile.gender]);

  return (
    <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-4 md:p-6 shadow-xs transition-colors">
      {/* Header: title, settings, range bar */}
      <GrowthChartHeader
        allMetricMeasurements={allMetricMeasurements}
        controlledMetric={controlledMetric}
        effectiveUnit={effectiveUnit}
        formulaSettings={formulaSettings}
        isCustomZoomed={isCustomZoomed}
        metric={metric}
        onOpenFormulaModal={onOpenFormulaModal}
        profile={profile}
        rangeSummaryLabel={rangeSummaryLabel}
        setCustomXRange={setCustomXRange}
        setCustomYRange={setCustomYRange}
        setMetric={setMetric}
        setShowBands={setShowBands}
        setShowProjection={setShowProjection}
        setShowSettings={setShowSettings}
        setShowVisits={setShowVisits}
        setTimeScaleMode={setTimeScaleMode}
        setZoomMode={setZoomMode}
        showBands={showBands}
        showProjection={showProjection}
        showSettings={showSettings}
        showVisits={showVisits}
        standard={standard}
        timeScaleMode={timeScaleMode}
        updateFormulaSettings={updateFormulaSettings}
        weightProjection={weightProjection}
        zoomMode={zoomMode}
      />

      {/* Static-Height Scrubber / Latest measurement summary strip (zero layout shift) */}
      <GrowthChartSummaryStrip
        displayValue={displayValue}
        hasFittedRow={hasFittedRow}
        hoveredMovingAvg={hoveredMovingAvg}
        hoveredPoint={hoveredPoint}
        latest={latest}
        latestFittedMeta={latestFittedMeta}
        metric={metric}
        scrubberAgeLabel={scrubberAgeLabel}
        scrubberState={scrubberState}
        setHoveredPoint={setHoveredPoint}
        setScrubberState={setScrubberState}
        standard={standard}
        unitSystem={unitSystem}
        weightProjection={weightProjection}
      />

      {/* SVG Interactive Canvas */}
      <GrowthChartCanvas
        chartContainerRef={chartContainerRef}
        curve={curve}
        effectiveUnit={effectiveUnit}
        handleSvgMouseMove={handleSvgMouseMove}
        handleSvgTouch={handleSvgTouch}
        height={height}
        hoveredPoint={hoveredPoint}
        innerHighKey={innerHighKey}
        innerLowKey={innerLowKey}
        isDark={isDark}
        isInPlotY={isInPlotY}
        makeAreaBand={makeAreaBand}
        makePath={makePath}
        metric={metric}
        padding={padding}
        projectionPaths={projectionPaths}
        scaleX={scaleX}
        scaleY={scaleY}
        scaleYDisplay={scaleYDisplay}
        scrubberState={scrubberState}
        setHoveredPoint={setHoveredPoint}
        showBands={showBands}
        svgRef={svgRef}
        validMeasurements={validMeasurements}
        width={width}
        xSpanDays={xSpanDays}
        xTickSpec={xTickSpec}
        yScale={yScale}
        yUnitSuffix={yUnitSuffix}
      />

      {/* Layer toggles & compact key */}
      <div className="mt-3 pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
          <span className="flex items-center gap-1">
            <span className="text-teal-700 dark:text-teal-400 font-bold leading-none" aria-hidden="true">×</span>
            {metric === 'weight' ? 'Daily log' : 'Logged'}
          </span>
          {metric === 'weight' && allMetricMeasurements.some((m) => m.pediatricianVisit) && (
            <span className="flex items-center gap-1">
              <span className="text-black dark:text-stone-100 font-bold leading-none" aria-hidden="true">×</span>
              Pediatrician visit
            </span>
          )}
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-emerald-600 dark:bg-emerald-400 rounded-full"></span>
            {standard.short} median
          </span>
          {projectionPaths?.hasMovingAverageLine && (
            <span className="flex items-center gap-1">
              <span className="w-3 h-0.5 bg-amber-600 dark:bg-amber-400 rounded-full"></span>
              Fitted ({weightProjection?.smoothingBadgeLabel ?? '14-day average'})
            </span>
          )}
          {projectionPaths && (
            <span className="flex items-center gap-1">
              <span className="w-3.5 border-t-2 border-dashed border-indigo-600 dark:border-indigo-400"></span>
              Projection ±1 SE
            </span>
          )}
          {showGestureHint && (
            <span className="flex items-center gap-1 text-stone-500 dark:text-stone-400">
              <Info className="w-3 h-3" />
              Pinch to zoom · tap to inspect
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
