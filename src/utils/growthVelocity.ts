import { APP_CONFIG } from '../appConfig';
import { MetricType, getInterpolatedWHOPoint, getWHOCurve } from '../data/growthStandards';
import { BabyMeasurement, ChildProfile, GrowthFormulaConfig, GrowthRecord } from '../types';
import { DAYS_PER_MONTH } from './ageCalculator';
import {
  clampGrowthWindowDays,
  computeSmoothedWeightTimeline,
  computeSmoothedZSeries,
  findGainStart,
  interpolateWHOPointFromCurve,
  weightFromWHOLMS,
  zScoreFromWHOLMS,
} from './growthSmoothing';

/** How fast the baby grew up to one measurement: the change over the days before it. */
export interface VelocityPoint {
  /** Age in days at the end of the stretch, where the point is drawn. */
  day: number;
  date: string;
  /** Days the change was measured over. */
  days: number;
  /** Change a day (kg or cm) between the two values as logged. */
  raw: number;
  /** The same between the two fitted values; null when there is no fitted line. */
  fitted: number | null;
}

export interface GrowthVelocity {
  points: VelocityPoint[];
  /** Days looked back, for the text and for the age the median is taken at. */
  lookbackDays: number;
}

interface Reading {
  day: number;
  date: string;
  value: number;
  fitted: number | null;
}

type SizedMeasurement = BabyMeasurement & { exactDays: number };

function toVelocity(readings: Reading[], lookbackDays: number, minSpanDays: number): GrowthVelocity {
  const points: VelocityPoint[] = [];
  readings.forEach((end) => {
    const start = findGainStart(readings, (r) => r.day, end.day, lookbackDays, minSpanDays);
    if (!start) return;
    const days = Math.round(end.day - start.day);
    points.push({
      day: end.day,
      date: end.date,
      days,
      raw: (end.value - start.value) / days,
      fitted: end.fitted !== null && start.fitted !== null ? (end.fitted - start.fitted) / days : null,
    });
  });
  return { points, lookbackDays };
}

/**
 * Weight velocity at every weigh-in. The last fitted value is the g/day shown on the tiles: same fitted
 * weights, same days back (computeWeightGain). Clinic weights stay out, as in the fitted line.
 */
export function computeWeightVelocity(
  growthRecords: GrowthRecord[],
  babyMeasurements: BabyMeasurement[],
  profile: ChildProfile,
  config: GrowthFormulaConfig
): GrowthVelocity {
  const { points } = computeSmoothedWeightTimeline(growthRecords, babyMeasurements, profile, config);
  const hasFit = config.growthSmooth !== 'none';
  const velocity = toVelocity(
    points.map((p) => ({
      day: p.day,
      date: p.date,
      value: p.rawWeightKg,
      fitted: hasFit ? p.smoothedWeightKg : null,
    })),
    clampGrowthWindowDays(config.velocityDays),
    APP_CONFIG.clinical.weightProjection.minGainSpanDays
  );
  velocity.points.forEach((p) => {
    const fromBirth = Math.round(p.day - p.days) <= 0;
    if (fromBirth && p.day <= APP_CONFIG.clinical.weightProjection.newbornLossDays) p.fitted = null;
  });
  return velocity;
}

/**
 * Length or head size velocity. Checkups count here: they are often the only measurements. The fitted
 * line needs a few readings, because through two or three it would only repeat them.
 */
export function computeSizeVelocity(
  measurements: SizedMeasurement[],
  metric: 'length' | 'headCircumference',
  profile: ChildProfile,
  config: GrowthFormulaConfig
): GrowthVelocity {
  const cfg = APP_CONFIG.clinical.weightProjection.sizeVelocity;
  const byDay = new Map<number, { date: string; sum: number; count: number }>();
  for (const m of measurements) {
    const value = metric === 'length' ? m.lengthCm : m.headCircumferenceCm;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    const seen = byDay.get(m.exactDays);
    if (seen) {
      seen.sum += value;
      seen.count += 1;
    } else {
      byDay.set(m.exactDays, { date: m.date, sum: value, count: 1 });
    }
  }
  const readings: Reading[] = Array.from(byDay, ([day, d]) => ({
    day,
    date: d.date,
    value: d.sum / d.count,
    fitted: null,
  })).sort((a, b) => a.day - b.day);

  const curve = getWHOCurve(metric, profile.gender);
  if (config.growthSmooth !== 'none' && readings.length >= cfg.minFittedReadings && curve.length > 0) {
    const at = (day: number) => interpolateWHOPointFromCurve(curve, day / DAYS_PER_MONTH);
    const fitted = computeSmoothedZSeries(
      readings.map((r) => ({ day: r.day, zScore: zScoreFromWHOLMS(at(r.day), r.value) })),
      config.growthSmooth,
      config.growthDays
    );
    readings.forEach((r, i) => {
      r.fitted = weightFromWHOLMS(at(r.day), fitted[i].zScore);
    });
  }
  return toVelocity(readings, cfg.lookbackDays, cfg.minSpanDays);
}

/**
 * Change a day (kg or cm) of the growth chart's median around an age. Taken over a month, because the
 * chart has one median a month and its slope jumps at each.
 */
export function medianVelocityPerDay(metric: MetricType, gender: ChildProfile['gender'], day: number): number {
  const mid = Math.max(0, day);
  const from = Math.max(0, mid - 15);
  const to = mid + 15;
  const median = (d: number) => getInterpolatedWHOPoint(d / DAYS_PER_MONTH, metric, gender).M;
  return (median(to) - median(from)) / (to - from);
}
