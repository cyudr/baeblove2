import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  MetricType,
  WHODataPoint,
  getWHOCurve,
  getActiveGrowthStandard,
  GROWTH_STANDARD_META,
  calculatePercentile,
  UnitConverter,
  getGrowthChartMaxMonths,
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
  formatCompactNumber,
} from '../../utils/chartZoom';
import { useZoomableYScale } from '../../hooks/useZoomableYScale';
import {
  AgeAxisScaleMode,
  AgeAxisUnit,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  ageUnitToDays,
  computeExactAgeFromBirth,
  daysToAgeUnit,
  calendarDateFromBirthDays,
  formatAdaptiveAgeFromDays,
  formatAgeAxisTick,
  getAgeAxisLabel,
  selectAutoAgeUnit,
} from '../../utils/ageCalculator';
import { APP_CONFIG } from '../../appConfig';
import { GrowthSmoothingMethod } from '../../types';
import {
  computeSmoothedZSeries,
  getGrowthSmoothingBadgeLabel,
  getGrowthSmoothingFullLabel,
  interpolateWHOPointFromCurve,
  weightFromWHOLMS,
  zScoreFromWHOLMS,
} from '../../utils/growthSmoothing';
import { Info, TrendingUp, Sliders, BookOpen, Calendar, Settings2, Stethoscope } from 'lucide-react';
import { formatDateWords } from '../../utils/formatDate';
import { formatPercentile } from '../../utils/formatNumber';

/** Auto, recent windows ending at the latest reading, first year from birth, or all logged data. */
type GrowthZoomMode = 'auto' | '2w' | '1m' | '3m' | '1y' | 'all';

const ZOOM_OPTIONS: ReadonlyArray<{ id: GrowthZoomMode; label: string; title: string }> = [
  { id: 'auto', label: 'Auto', title: 'Fit to the logged data' },
  { id: '2w', label: '2W', title: 'Last 2 weeks' },
  { id: '1m', label: '1M', title: 'Last month' },
  { id: '3m', label: '3M', title: 'Last 3 months' },
  { id: '1y', label: '1Y', title: 'Birth to 1 year' },
  { id: 'all', label: 'All', title: 'Birth to the latest reading' },
];

const RECENT_WINDOW_DAYS: Partial<Record<GrowthZoomMode, number>> = {
  '2w': 14,
  '1m': 30,
  '3m': 91,
};

const METRIC_TITLES: Record<MetricType, string> = {
  weight: 'Weight for age',
  length: 'Length for age',
  headCircumference: 'Head circumference for age',
};

/** Oldest age the chart may show, in days. Read at use: it follows the active growth standard. */
const domainMaxDays = () => getGrowthChartMaxMonths(APP_CONFIG.charts.growthDomainMaxMonths) * DAYS_PER_MONTH;

const interpolateWHOPoint = interpolateWHOPointFromCurve;

// Cole (1995) / Argyle (2003) log-age weight Z-score autocorrelation kernel for infants & toddlers:
// r(t1, t2) = [(t1 + t0) / (t2 + t0)]^k, where t1 <= t2 in months, t0 = 1.0 mo, k = 0.42.
// Matches Cole TJ, Arch Dis Child 1995;73(1):8-16 empirical infant weight correlations.
const COLE_LOG_AGE_OFFSET_MONTHS = APP_CONFIG.clinical.weightProjection.coleLogAgeOffsetMonths;
const COLE_AUTOCORR_DECAY_K = APP_CONFIG.clinical.weightProjection.coleAutocorrDecayK;

function coleWeightCorrelation(t1Months: number, t2Months: number): number {
  const a = Math.max(0, Math.min(t1Months, t2Months));
  const b = Math.max(0, Math.max(t1Months, t2Months));
  if (b <= a + 1e-9) return 1;
  return Math.pow(
    (a + COLE_LOG_AGE_OFFSET_MONTHS) / (b + COLE_LOG_AGE_OFFSET_MONTHS),
    COLE_AUTOCORR_DECAY_K
  );
}

interface MovingAveragePoint {
  day: number;
  val: number;
  zScore: number;
  sampleCount: number;
}

interface WeightProjectionPoint {
  day: number;
  val: number;
  low: number;
  high: number;
  se: number;
  zHat: number;
  seZ: number;
}

interface WeightProjectionResult {
  startDay: number;
  endDay: number;
  slopeGramsPerDay: number;
  channelZ: number;
  smoothingMethod: GrowthSmoothingMethod;
  smoothingBadgeLabel: string;
  smoothingFullLabel: string;
  windowDays: number;
  windowCount: number;
  anchorWeightKg: number;
  movingAveragePoints: MovingAveragePoint[];
  evaluateMovingAverageAtDay: (day: number) => MovingAveragePoint | null;
  points: WeightProjectionPoint[];
  evaluateAtDay: (day: number) => WeightProjectionPoint | null;
}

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

    const evaluateAtDay = (day: number): WeightProjectionPoint | null => {
      if (day < startDay - 1e-6 || day > endDay + 1e-6) return null;
      const clampedDay = Math.max(startDay, day);
      const targetMonth = clampedDay / DAYS_PER_MONTH;

      // Cole (1995) conditional expectation and conditional standard error in WHO LMS Z-space:
      // z_hat(t2 | t1) = channelZ + r(t1, t2) * (z1 - channelZ), where z1 is the smoothed weight Z-score
      // SE_z(t2 | t1)  = sqrt(1 - r(t1, t2)^2)
      const r = coleWeightCorrelation(startMonth, targetMonth);
      const zHat = channelZ + r * (z1 - channelZ);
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
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-stone-900 dark:text-white">
              {METRIC_TITLES[metric]}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {standard.short} {profile.gender === 'boy' ? 'boys' : 'girls'} · {rangeSummaryLabel}
              {isCustomZoomed ? ' · Zoomed' : ''}
              {metric === 'weight' && weightProjection
                ? ' · fitted from daily logs (visits excluded)'
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isCustomZoomed && (
              <button
                type="button"
                onClick={() => {
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                title="Reset pinch zoom back to selected range"
                className="h-9 px-2.5 text-xs font-semibold rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer"
              >
                Reset zoom
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              aria-expanded={showSettings}
              aria-label="Chart settings"
              title="Chart settings: age unit, growth standard"
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                showSettings
                  ? 'bg-stone-100 dark:bg-stone-800 border-stone-300 dark:border-stone-600 text-stone-900 dark:text-white'
                  : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              <Settings2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showSettings && (
          <div className="flex flex-col gap-2.5 p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Age axis</span>
              <div className="inline-flex p-0.5 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'days', label: 'Days' },
                    { id: 'weeks', label: 'Weeks' },
                    { id: 'months', label: 'Months' },
                    { id: 'years', label: 'Years' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTimeScaleMode(opt.id)}
                    title={
                      opt.id === 'auto'
                        ? `Automatically picks Days/Weeks/Months/Years (currently ${effectiveUnit})`
                        : `Show X-axis in ${opt.label}`
                    }
                    className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 cursor-pointer ${
                      timeScaleMode === opt.id
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.id === 'auto' && <Calendar className="w-3 h-3" />}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Standard</span>
              <div className="inline-flex p-0.5 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                {(['who', 'sg'] as const).map((id) => {
                  const isActive = (formulaSettings.growthStandard === 'sg' ? 'sg' : 'who') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateFormulaSettings({ growthStandard: id })}
                      aria-pressed={isActive}
                      title={GROWTH_STANDARD_META[id].name}
                      className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      {GROWTH_STANDARD_META[id].short}
                    </button>
                  );
                })}
              </div>
              {onOpenFormulaModal && (
                <button
                  type="button"
                  onClick={onOpenFormulaModal}
                  title="View the growth standard formulas and sources"
                  className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Formula Math</span>
                </button>
              )}
            </div>
            <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Age calculated from birthday ({profile.dateOfEvent}) against the {standard.name}.
            </p>
          </div>
        )}

        {controlledMetric === undefined && (
          <div
            role="group"
            aria-label="Metric"
            className="grid grid-cols-3 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl"
          >
            {(
              [
                { id: 'weight', label: 'Weight' },
                { id: 'length', label: 'Length' },
                { id: 'headCircumference', label: 'Head' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                aria-pressed={metric === opt.id}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  metric === opt.id
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <div
          role="group"
          aria-label="Time range"
          className="grid grid-cols-6 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl"
        >
          {ZOOM_OPTIONS.map((opt) => {
            const active = !isCustomZoomed && zoomMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={active}
                onClick={() => {
                  setZoomMode(opt.id);
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Static-Height Scrubber / Latest measurement summary strip (zero layout shift) */}
      <div
        className={`mt-3 ${hasFittedRow ? 'h-[6.125rem]' : 'h-[4.75rem]'} px-3.5 py-2 rounded-xl flex flex-col justify-between border text-xs overflow-hidden transition-colors ${
          hoveredPoint || scrubberState
            ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-stone-800 dark:text-stone-200'
            : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200/60 dark:border-stone-700/60 text-stone-700 dark:text-stone-300'
        }`}
      >
        {hoveredPoint ? (
          <>
            {/* Row 1: Selected Point Age + Latest reset */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-emerald-950 dark:text-emerald-200 truncate">
                Measured Age: {hoveredPoint.ageLabel}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={() => {
                    setScrubberState(null);
                    setHoveredPoint(null);
                  }}
                  className="text-[0.625rem] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            {/* Row 2: Logged value & Date */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap shrink-0">
                Logged: {displayValue(hoveredPoint.value)} ({hoveredPoint.percentile}%)
              </span>
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                {hoveredPoint.date}
              </span>
            </div>

            {/* Row 3: Fitted (smoothing/LOESS) value on its own row */}
            {hasFittedRow && weightProjection && (
              <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
                {hoveredMovingAvg ? (
                  <>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                      {weightProjection.smoothingBadgeLabel}: {metric === 'weight' ? UnitConverter.formatFittedWeight(hoveredMovingAvg.val, unitSystem) : displayValue(hoveredMovingAvg.val)} ({hoveredMovingAvg.percentile}%)
                    </span>
                    <span className="text-[0.625rem] font-mono tabular-nums text-amber-800/80 dark:text-amber-300/80 shrink-0 whitespace-nowrap">
                      Z: {hoveredMovingAvg.zScore > 0 ? `+${hoveredMovingAvg.zScore}` : hoveredMovingAvg.zScore}
                    </span>
                  </>
                ) : (
                  <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 truncate">
                    {weightProjection.smoothingBadgeLabel}: —
                  </span>
                )}
              </div>
            )}

            {/* Row 4: Percentile & Z-score */}
            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              <span className="shrink-0">
                {formatPercentile(hoveredPoint.percentile)}
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">|</span>
              <span className="shrink-0">
                Z-score: {hoveredPoint.zScore > 0 ? `+${hoveredPoint.zScore}` : hoveredPoint.zScore}
              </span>
            </div>
          </>
        ) : scrubberState ? (
          <>
            {/* Row 1: Inspecting Age + Latest reset */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-emerald-950 dark:text-emerald-200 truncate">
                Inspecting Age: {scrubberAgeLabel}
              </span>
              {scrubberState.projected?.date && !scrubberState.nearestMeasurement && (
                <span className="ml-auto text-[0.625rem] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                  {scrubberState.projected.date}
                </span>
              )}
              {latest && (
                <button
                  type="button"
                  onClick={() => {
                    setScrubberState(null);
                    setHoveredPoint(null);
                  }}
                  className="text-[0.625rem] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            {/* Row 2: Logged measurement (or Projection when no fitted row) */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              {scrubberState.nearestMeasurement ? (
                <>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap shrink-0">
                    Logged: {displayValue(scrubberState.nearestMeasurement.val)} ({scrubberState.nearestMeasurement.percentile}%)
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                    {scrubberState.nearestMeasurement.date}
                  </span>
                </>
              ) : !hasFittedRow && scrubberState.projected ? (
                <>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                    Projected: {displayValue(scrubberState.projected.val)} ({scrubberState.projected.percentile}%)
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                    ±SE: {displayValue(scrubberState.projected.low)}–{displayValue(scrubberState.projected.high)}
                  </span>
                </>
              ) : (
                <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                  Logged: —
                </span>
              )}
            </div>

            {/* Row 3: Fitted (smoothing/LOESS) or Projected on its own row */}
            {hasFittedRow && weightProjection && (
              <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
                {scrubberState.movingAverage ? (
                  <>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                      {weightProjection.smoothingBadgeLabel}: {metric === 'weight' ? UnitConverter.formatFittedWeight(scrubberState.movingAverage.val, unitSystem) : displayValue(scrubberState.movingAverage.val)} ({scrubberState.movingAverage.percentile}%)
                    </span>
                    <span className="text-[0.625rem] font-mono tabular-nums text-amber-800/80 dark:text-amber-300/80 shrink-0 whitespace-nowrap">
                      Z: {scrubberState.movingAverage.zScore > 0 ? `+${scrubberState.movingAverage.zScore}` : scrubberState.movingAverage.zScore}
                    </span>
                  </>
                ) : scrubberState.projected ? (
                  <>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                      Projected: {displayValue(scrubberState.projected.val)} ({scrubberState.projected.percentile}%)
                    </span>
                    <span className="text-[0.625rem] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                      ±SE: {displayValue(scrubberState.projected.low)}–{displayValue(scrubberState.projected.high)}
                    </span>
                  </>
                ) : (
                  <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 truncate">
                    {weightProjection.smoothingBadgeLabel}: —
                  </span>
                )}
              </div>
            )}

            {/* Row 4: Median & Band */}
            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums">
              <span className="shrink-0">
                <span className="font-sans text-stone-600 dark:text-stone-400">Median: </span>
                <strong className="text-stone-900 dark:text-white">{displayValue(scrubberState.p50)}</strong>
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">|</span>
              <span className="text-stone-600 dark:text-stone-400 truncate">
                <span className="font-sans">Band: </span>
                {displayValue(scrubberState.p3)}–{displayValue(scrubberState.p97)}
              </span>
            </div>
          </>
        ) : latest ? (
          <>
            {/* Row 1: Age & interaction hint */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="truncate text-[0.6875rem]">
                Age: <strong className="text-stone-900 dark:text-white">{latest.ageLabel}</strong>
              </span>
              <span className="hidden sm:inline text-[0.625rem] text-stone-400 dark:text-stone-500 shrink-0 whitespace-nowrap">
                Pinch to zoom · Hover or touch to inspect
              </span>
            </div>

            {/* Row 2: Latest logged value & Percentile */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="inline-flex items-center gap-1 font-bold text-stone-900 dark:text-white whitespace-nowrap shrink-0">
                <span>Latest:</span>
                <span className="font-mono tabular-nums">{displayValue(latest.val)}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[0.6875rem] font-bold text-emerald-800 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{formatPercentile(latest.percentile)}</span>
              </span>
            </div>

            {/* Row 3: Fitted (smoothing/LOESS) value on its own row */}
            {hasFittedRow && weightProjection && latestFittedMeta && (
              <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                  {weightProjection.smoothingBadgeLabel}: {metric === 'weight' ? UnitConverter.formatFittedWeight(latestFittedMeta.val, unitSystem) : displayValue(latestFittedMeta.val)}
                </span>
                <span className="text-[0.625rem] font-mono tabular-nums text-amber-800/80 dark:text-amber-300/80 shrink-0 whitespace-nowrap">
                  {formatPercentile(latestFittedMeta.percentile)}
                  {latestFittedMeta.zScore !== undefined
                    ? ` · Z: ${latestFittedMeta.zScore > 0 ? `+${latestFittedMeta.zScore}` : latestFittedMeta.zScore}`
                    : ''}
                </span>
              </div>
            )}

            {/* Row 4: Date & Z-score */}
            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-500 dark:text-stone-400">
              <span className="truncate">Date: {formatDateWords(latest.date)}</span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">|</span>
              <span className="shrink-0">
                Z-score: {latest.zScore > 0 ? `+${latest.zScore}` : latest.zScore}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="min-h-[1.125rem] flex items-center font-bold text-stone-800 dark:text-stone-200 leading-tight break-words">
              {standard.short} Growth Reference Curve
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              No measurements logged yet
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              Pinch to zoom · Hover or touch along the chart to inspect median and band values
            </div>
          </>
        )}
      </div>

      {/* SVG Interactive Canvas */}
      <div ref={chartContainerRef} className="relative mt-3 w-full min-w-0 overflow-hidden select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block cursor-crosshair touch-pan-y"
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => {
            setHoveredPoint(null);
          }}
          onTouchStart={handleSvgTouch}
          onTouchMove={handleSvgTouch}
        >
          <defs>
            {/* Soft gradient for 15th-85th percentile band */}
            <linearGradient id="bandInnerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isDark ? '#064e3b' : '#dcfce7'} stopOpacity={isDark ? '0.55' : '0.75'} />
              <stop offset="100%" stopColor={isDark ? '#064e3b' : '#dcfce7'} stopOpacity={isDark ? '0.22' : '0.35'} />
            </linearGradient>
            {/* Softer outer gradient for 3rd-97th */}
            <linearGradient id="bandOuterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isDark ? '#292524' : '#f4f4f5'} stopOpacity={isDark ? '0.75' : '0.8'} />
              <stop offset="100%" stopColor={isDark ? '#292524' : '#f4f4f5'} stopOpacity={isDark ? '0.35' : '0.4'} />
            </linearGradient>
            {/* Soft gradient for ±1 SE weight projection standard error zone */}
            <linearGradient id="projSeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isDark ? '#818cf8' : '#6366f1'} stopOpacity={isDark ? '0.26' : '0.22'} />
              <stop offset="100%" stopColor={isDark ? '#818cf8' : '#6366f1'} stopOpacity={isDark ? '0.12' : '0.10'} />
            </linearGradient>
            <clipPath id="whoPlotAreaClip">
              <rect
                x={padding.left}
                y={padding.top}
                width={width - padding.left - padding.right}
                height={height - padding.top - padding.bottom}
              />
            </clipPath>
          </defs>

          {/* Exact Y-axis Grid Lines & Ticks (1:1 aligned in display unit) */}
          {yScale.ticks.map((tickVal, i) => {
            const y = scaleYDisplay(tickVal);
            return (
              <g key={`y-${i}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke={isDark ? '#292524' : '#e7e5e4'}
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <line
                  x1={padding.left - 4}
                  y1={y}
                  x2={padding.left}
                  y2={y}
                  stroke={isDark ? '#57534e' : '#a8a29e'}
                  strokeWidth="1"
                />
                <text
                  x={padding.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="text-[0.625rem] fill-stone-500 dark:fill-stone-400 font-mono"
                >
                  {tickVal.toFixed(yScale.decimals)} {yUnitSuffix}
                </text>
              </g>
            );
          })}

          {/* Exact X-axis Grid Lines & Ticks (1:1 aligned to Days / Weeks / Months / Years) */}
          {xTickSpec.ticks.map((tickVal) => {
            const tickDay = ageUnitToDays(tickVal, effectiveUnit);
            const x = scaleX(tickDay);
            return (
              <g key={`x-${tickVal}`}>
                <line
                  x1={x}
                  y1={padding.top}
                  x2={x}
                  y2={height - padding.bottom}
                  stroke={isDark ? '#292524' : '#f5f5f4'}
                  strokeWidth="1"
                />
                <line
                  x1={x}
                  y1={height - padding.bottom}
                  x2={x}
                  y2={height - padding.bottom + 4}
                  stroke={isDark ? '#57534e' : '#a8a29e'}
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={height - padding.bottom + 18}
                  textAnchor="middle"
                  className="text-[0.625rem] fill-stone-500 dark:fill-stone-400 font-mono"
                >
                  {formatAgeAxisTick(tickVal, effectiveUnit, xTickSpec.decimals)}
                </text>
              </g>
            );
          })}

          {/* Crisp X and Y axis baseline rules */}
          <line
            x1={padding.left}
            y1={padding.top}
            x2={padding.left}
            y2={height - padding.bottom}
            stroke={isDark ? '#44403c' : '#d6d3d1'}
            strokeWidth="1"
          />
          <line
            x1={padding.left}
            y1={height - padding.bottom}
            x2={width - padding.right}
            y2={height - padding.bottom}
            stroke={isDark ? '#44403c' : '#d6d3d1'}
            strokeWidth="1"
          />

          {/* Percentile Bands (3rd-97th and the standard's inner band: WHO 15th-85th, Singapore 10th-90th) */}
          {showBands && curve.length > 0 && (
            <>
              <g clipPath="url(#whoPlotAreaClip)">
                <path
                  d={makeAreaBand('p3', 'p97')}
                  fill="url(#bandOuterGrad)"
                  opacity="0.8"
                />
                <path
                  d={makeAreaBand(innerLowKey, innerHighKey)}
                  fill="url(#bandInnerGrad)"
                />
                <path
                  d={makePath('p97')}
                  fill="none"
                  stroke={isDark ? '#78716c' : '#a8a29e'}
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <path
                  d={makePath(innerHighKey)}
                  fill="none"
                  stroke={isDark ? '#059669' : '#86efac'}
                  strokeWidth="1"
                />
                <path
                  d={makePath('p50')}
                  fill="none"
                  stroke={isDark ? '#34d399' : '#15803d'}
                  strokeWidth="2"
                />
                <path
                  d={makePath(innerLowKey)}
                  fill="none"
                  stroke={isDark ? '#059669' : '#86efac'}
                  strokeWidth="1"
                />
                <path
                  d={makePath('p3')}
                  fill="none"
                  stroke={isDark ? '#78716c' : '#a8a29e'}
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
              </g>

              {/* End of curve labels (97th, 50th, 3rd); hidden when a vertical pinch moves the curve out of view */}
              {isInPlotY(scaleY(curve[curve.length - 1].p97)) && (
                <text
                  x={width - padding.right + 4}
                  y={scaleY(curve[curve.length - 1].p97) + 3}
                  className="text-[0.5625rem] fill-stone-400 dark:fill-stone-400 font-sans font-medium"
                >
                  97th
                </text>
              )}
              {isInPlotY(scaleY(curve[curve.length - 1].p50)) && (
                <text
                  x={width - padding.right + 4}
                  y={scaleY(curve[curve.length - 1].p50) + 3}
                  className="text-[0.5625rem] fill-emerald-800 dark:fill-emerald-400 font-sans font-semibold"
                >
                  50th
                </text>
              )}
              {isInPlotY(scaleY(curve[curve.length - 1].p3)) && (
                <text
                  x={width - padding.right + 4}
                  y={scaleY(curve[curve.length - 1].p3) + 3}
                  className="text-[0.5625rem] fill-stone-400 dark:fill-stone-400 font-sans font-medium"
                >
                  3rd
                </text>
              )}
            </>
          )}

          {/* Weight Projection Line & ±1 SE Standard Error Zone */}
          {projectionPaths && (
            <g clipPath="url(#whoPlotAreaClip)" className="pointer-events-none">
              <path d={projectionPaths.seZonePath} fill="url(#projSeGrad)" />
              <path
                d={projectionPaths.upperPath}
                fill="none"
                stroke={isDark ? '#818cf8' : '#6366f1'}
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.65"
              />
              <path
                d={projectionPaths.lowerPath}
                fill="none"
                stroke={isDark ? '#818cf8' : '#6366f1'}
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.65"
              />
              <path
                d={projectionPaths.centerPath}
                fill="none"
                stroke={isDark ? '#818cf8' : '#4f46e5'}
                strokeWidth="2"
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <circle
                cx={projectionPaths.endX}
                cy={projectionPaths.endY}
                r="2.4"
                fill={isDark ? '#1c1917' : '#ffffff'}
                stroke={isDark ? '#818cf8' : '#4f46e5'}
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* 14-Day Moving Average Curve & Projection Anchor Point */}
          {projectionPaths && projectionPaths.hasMovingAverageLine && (
            <g clipPath="url(#whoPlotAreaClip)" className="pointer-events-none">
              <path
                d={projectionPaths.movingAveragePath}
                fill="none"
                stroke={isDark ? '#fbbf24' : '#d97706'}
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.92"
              />
              {/* Subtle halo + anchor dot showing where 14d MA launches the Cole projection */}
              <circle
                cx={projectionPaths.anchorX}
                cy={projectionPaths.anchorY}
                r="4.5"
                fill={isDark ? '#fbbf24' : '#d97706'}
                opacity="0.22"
              />
              <circle
                cx={projectionPaths.anchorX}
                cy={projectionPaths.anchorY}
                r="2.6"
                fill={isDark ? '#fbbf24' : '#d97706'}
                stroke={isDark ? '#1c1917' : '#ffffff'}
                strokeWidth="1.25"
              />
            </g>
          )}

          {/* Hover Point Precision Crosshair Guides to X and Y axes */}
          {hoveredPoint && (
            <g className="pointer-events-none">
              <line
                x1={padding.left}
                y1={hoveredPoint.y}
                x2={hoveredPoint.x}
                y2={hoveredPoint.y}
                stroke={isDark ? '#2dd4bf' : '#0f766e'}
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
              />
              <line
                x1={hoveredPoint.x}
                y1={hoveredPoint.y}
                x2={hoveredPoint.x}
                y2={height - padding.bottom}
                stroke={isDark ? '#2dd4bf' : '#0f766e'}
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
              />
            </g>
          )}

          {/* User Data Points */}
          {validMeasurements.map((m) => {
            const isHovered = hoveredPoint?.id === m.id;
            return (
              <g
                key={m.id}
                className="cursor-pointer"
                onMouseEnter={() =>
                  setHoveredPoint({
                    id: m.id,
                    exactDays: m.exactDays,
                    ageLabel: m.ageLabel,
                    value: m.val,
                    percentile: m.percentile,
                    zScore: m.zScore,
                    date: m.date,
                    notes: m.notes,
                    x: m.x,
                    y: m.y,
                  })
                }
                onMouseLeave={() => setHoveredPoint(null)}
                onClick={() =>
                  setHoveredPoint({
                    id: m.id,
                    exactDays: m.exactDays,
                    ageLabel: m.ageLabel,
                    value: m.val,
                    percentile: m.percentile,
                    zScore: m.zScore,
                    date: m.date,
                    notes: m.notes,
                    x: m.x,
                    y: m.y,
                  })
                }
              >
                {/* Invisible comfortable hit target */}
                <circle cx={m.x} cy={m.y} r={9} fill="transparent" />
                {/* Raw logged value: "x" marker, no outline (pediatrician-visit weights in black) */}
                <path
                  d={(() => {
                    // Daily weight logs get the smallest x; pediatrician visits and other metrics a bit larger
                    const isDailyWeight = metric === 'weight' && !m.pediatricianVisit;
                    const h = isDailyWeight ? (isHovered ? 2.4 : 1.5) : isHovered ? 3 : 2.1;
                    return `M ${m.x - h} ${m.y - h} L ${m.x + h} ${m.y + h} M ${m.x - h} ${m.y + h} L ${m.x + h} ${m.y - h}`;
                  })()}
                  fill="none"
                  stroke={
                    metric === 'weight' && m.pediatricianVisit
                      ? isDark
                        ? '#f5f5f4'
                        : '#000000'
                      : isDark
                      ? '#2dd4bf'
                      : '#0f766e'
                  }
                  strokeWidth={
                    metric === 'weight' && !m.pediatricianVisit
                      ? isHovered ? 1.5 : 1.1
                      : isHovered ? 1.7 : 1.3
                  }
                  strokeOpacity={metric === 'weight' && !m.pediatricianVisit ? 0.6 : 1}
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* Real-time Vertical Guideline when scrubbing (details shown in top strip) */}
          {scrubberState && !hoveredPoint && (
            <g className="pointer-events-none">
              <line
                x1={scrubberState.svgX}
                y1={padding.top}
                x2={scrubberState.svgX}
                y2={height - padding.bottom}
                stroke="#10b981"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              {scrubberState.movingAverage && (
                <circle
                  cx={scrubberState.svgX}
                  cy={scaleY(scrubberState.movingAverage.val)}
                  r="3.2"
                  fill={isDark ? '#fbbf24' : '#d97706'}
                  stroke={isDark ? '#1c1917' : '#ffffff'}
                  strokeWidth="1.25"
                />
              )}
              {scrubberState.projected && (
                <circle
                  cx={scrubberState.svgX}
                  cy={scaleY(scrubberState.projected.val)}
                  r="3.2"
                  fill={isDark ? '#818cf8' : '#4f46e5'}
                  stroke={isDark ? '#1c1917' : '#ffffff'}
                  strokeWidth="1.25"
                />
              )}
            </g>
          )}

          {/* Axis Label */}
          <text
            x={(padding.left + width - padding.right) / 2}
            y={height - 10}
            textAnchor="middle"
            className="text-[0.6875rem] fill-stone-500 dark:fill-stone-400 font-sans font-medium"
          >
            {getAgeAxisLabel(effectiveUnit)}
            {effectiveUnit !== 'days' && xSpanDays <= 35
              ? ` · ${formatCompactNumber(xSpanDays, 0)}d span`
              : ''}
          </text>
        </svg>
      </div>

      {/* Layer toggles & compact key */}
      <div className="mt-3 pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-col gap-2.5">
        <div role="group" aria-label="Chart layers" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowBands((prev) => !prev)}
            aria-pressed={showBands}
            title={`Show or hide the ${standard.short} ${standard.innerBandLabel} and 3rd–97th percentile bands`}
            className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${showBands ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300' : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'}`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{standard.short} bands</span>
          </button>
          {metric === 'weight' && weightProjection && (
            <button
              type="button"
              onClick={() => setShowProjection((prev) => !prev)}
              aria-pressed={showProjection}
              title={`Fitted line (${weightProjection.smoothingFullLabel}) and Cole (1995) conditional WHO LMS projection with ±1 SE zone, ~${weightProjection.slopeGramsPerDay >= 0 ? '+' : ''}${weightProjection.slopeGramsPerDay} g/day expected`}
              className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${showProjection ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300' : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'}`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Fitted &amp; projection</span>
            </button>
          )}
          {allMetricMeasurements.some((m) => m.pediatricianVisit) && (
            <button
              type="button"
              onClick={() => setShowVisits((prev) => !prev)}
              aria-pressed={showVisits}
              title="Show or hide pediatrician-visit measurements (never used for the fitted line or projection)"
              className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${showVisits ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300' : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:hover:text-stone-300'}`}
            >
              <Stethoscope className="w-3.5 h-3.5" />
              <span>Visits</span>
            </button>
          )}
        </div>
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
          <span className="flex items-center gap-1 text-stone-400 dark:text-stone-500">
            <Info className="w-3 h-3" />
            Pinch to zoom · tap to inspect
          </span>
        </div>
      </div>
    </div>
  );
};
