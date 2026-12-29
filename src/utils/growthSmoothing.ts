import { APP_CONFIG } from '../appConfig';
import { getWHOCurve, WHODataPoint } from '../data/growthStandards';
import {
  BabyMeasurement,
  ChildProfile,
  GrowthFormulaConfig,
  GrowthRecord,
  GrowthSmoothingMethod,
} from '../types';
import {
  DAYS_PER_MONTH,
  computeExactAgeFromBirth,
  parseCalendarDateUTC,
} from './ageCalculator';

const LOESS = APP_CONFIG.clinical.weightProjection.loess;

export const DEFAULT_GROWTH_FORMULA_CONFIG: GrowthFormulaConfig = {
  growthSmooth: APP_CONFIG.clinical.weightProjection.defaultGrowthSmooth,
  growthDays: APP_CONFIG.clinical.weightProjection.defaultGrowthDays,
  velocityDays: APP_CONFIG.clinical.weightProjection.defaultVelocityDays,
};

export interface GrowthSmoothingOption {
  id: GrowthSmoothingMethod;
  label: string;
  shortLabel: string;
  description: string;
}

export const GROWTH_SMOOTHING_OPTIONS: GrowthSmoothingOption[] = [
  {
    id: 'moving_average',
    label: 'Days Moving Average',
    shortLabel: 'MA',
    description: 'Trailing rolling average of WHO LMS Z-scores over the last N days.',
  },
  {
    id: 'loess',
    label: 'LOESS (Local Regression)',
    shortLabel: 'LOESS',
    description:
      'Tricube-weighted local linear regression (Cleveland, 1979) using an N-day bandwidth. Readings far off their neighbours count for little.',
  },
  {
    id: 'ewma',
    label: 'Exponential Moving Average (EWMA)',
    shortLabel: 'EWMA',
    description:
      'Time-decayed exponential smoother emphasizing recent weigh-ins with an N-day span.',
  },
  {
    id: 'none',
    label: 'None (Raw Measurements)',
    shortLabel: 'Raw',
    description: 'No smoothing curve; projection anchors directly on the latest measurement.',
  },
];

/**
 * Normalizes arbitrary string values stored in `public."appConfig"."growthSmooth"`
 * into one of the supported smoothing methods.
 */
export function normalizeGrowthSmoothingMethod(
  raw: unknown,
  fallback: GrowthSmoothingMethod = DEFAULT_GROWTH_FORMULA_CONFIG.growthSmooth
): GrowthSmoothingMethod {
  if (raw === null || raw === undefined) return fallback;
  const normalized = String(raw)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (!normalized) return fallback;

  if (
    normalized === 'loess' ||
    normalized === 'lowess' ||
    normalized.includes('loess') ||
    normalized.includes('lowess') ||
    normalized.includes('local_regression') ||
    normalized.includes('locally_weighted')
  ) {
    return 'loess';
  }

  if (
    normalized === 'ewma' ||
    normalized === 'ema' ||
    normalized.includes('ewma') ||
    normalized.includes('exponential')
  ) {
    return 'ewma';
  }

  if (
    normalized === 'none' ||
    normalized === 'off' ||
    normalized === 'raw' ||
    normalized === 'unsmoothed'
  ) {
    return 'none';
  }

  if (
    normalized === 'moving_average' ||
    normalized === 'ma' ||
    normalized === 'sma' ||
    normalized.includes('moving') ||
    normalized.includes('rolling') ||
    normalized.includes('average')
  ) {
    return 'moving_average';
  }

  return fallback;
}

export function clampGrowthWindowDays(
  raw: unknown,
  fallback: number = DEFAULT_GROWTH_FORMULA_CONFIG.growthDays
): number {
  if (raw === null || raw === undefined || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  const minD = APP_CONFIG.clinical.weightProjection.minWindowDays;
  const maxD = APP_CONFIG.clinical.weightProjection.maxWindowDays;
  return Math.max(minD, Math.min(maxD, Math.round(parsed)));
}

export function sanitizeGrowthFormulaConfig(
  raw: Partial<Record<keyof GrowthFormulaConfig, unknown>> | null | undefined
): GrowthFormulaConfig {
  return {
    growthSmooth: normalizeGrowthSmoothingMethod(
      raw?.growthSmooth,
      DEFAULT_GROWTH_FORMULA_CONFIG.growthSmooth
    ),
    growthDays: clampGrowthWindowDays(
      raw?.growthDays,
      DEFAULT_GROWTH_FORMULA_CONFIG.growthDays
    ),
    velocityDays: clampGrowthWindowDays(
      raw?.velocityDays,
      DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays
    ),
  };
}

/**
 * Label shown beside a fitted (smoothed) value in cards, e.g. "Fitted: 4.21 kg".
 * Cards use this generic label; charts keep the method name (getGrowthSmoothingBadgeLabel).
 */
export const FITTED_VALUE_CARD_LABEL = 'Fitted';

export function getGrowthSmoothingBadgeLabel(
  method: GrowthSmoothingMethod,
  growthDays: number
): string {
  switch (method) {
    case 'loess':
      return `${growthDays}-day LOESS`;
    case 'ewma':
      return `${growthDays}-day EWMA`;
    case 'none':
      return 'Raw';
    case 'moving_average':
    default:
      return `${growthDays}-day average`;
  }
}

export function getGrowthSmoothingFullLabel(
  method: GrowthSmoothingMethod,
  growthDays: number
): string {
  switch (method) {
    case 'loess':
      return `${growthDays}-day LOESS`;
    case 'ewma':
      return `${growthDays}-day EWMA`;
    case 'none':
      return 'Unsmoothed';
    case 'moving_average':
    default:
      return `${growthDays}d Moving Avg`;
  }
}

export interface ZScoreObservation {
  /** Age in days on the chart; the fitted value is given for this day. */
  day: number;
  /** The same with the clock time (see `clockDayOffset`), when it was logged. */
  at?: number;
  zScore: number;
}

/**
 * Clock time "HH:MM" as a part of a day from noon, -0.5 to 0.5; 0 when not logged. A newborn gains
 * about 40 g a day, so a morning and an evening weigh-in are not one full day apart in weight.
 */
export function clockDayOffset(time: string | null | undefined): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!m) return 0;
  return (Number(m[1]) * 60 + Number(m[2])) / (24 * 60) - 0.5;
}

export interface SmoothedZPoint {
  day: number;
  zScore: number;
  sampleCount: number;
}

/** Where a reading sits in time: its clock time when known, otherwise its day. */
const at = (p: ZScoreObservation) => p.at ?? p.day;

/**
 * Tricube-weighted local straight line (LOESS, Cleveland 1979) at day `x0`, bandwidth `halfWidthDays`,
 * each reading also weighted by `trust`. Widens when fewer than 3 readings are near, so sparse
 * checkups never give NaN.
 */
function evaluateLoessZAtDay(
  obs: ZScoreObservation[],
  x0: number,
  halfWidthDays: number,
  trust: number[]
): { zScore: number; sampleCount: number } {
  const n = obs.length;
  if (n === 0) return { zScore: 0, sampleCount: 0 };
  if (n === 1) return { zScore: obs[0].zScore, sampleCount: 1 };

  const distances = obs.map((p) => Math.abs(at(p) - x0));
  const sortedDists = [...distances].sort((a, b) => a - b);
  // Ensure at least 3 neighbors (or all points if n < 3) contribute non-zero weight
  const bandwidth = Math.max(halfWidthDays, sortedDists[Math.min(n - 1, 2)] * 1.05, 1e-3);

  let sumW = 0;
  let sumWX = 0;
  let sumWZ = 0;
  let sumWXX: number = LOESS.slopeRidge;
  let sumWXZ = 0;
  let sampleCount = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const u = distances[i] / bandwidth;
    if (u >= 1) continue;
    const t = 1 - u * u * u;
    const w = t * t * t * trust[i]; // Tricube kernel: (1 - |u|^3)^3
    const dx = at(obs[i]) - x0;
    const z = obs[i].zScore;
    sumW += w;
    sumWX += w * dx;
    sumWZ += w * z;
    sumWXX += w * dx * dx;
    sumWXZ += w * dx * z;
    sampleCount += 1;
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }

  if (sumW <= 1e-9) {
    const nearest = distances.indexOf(sortedDists[0]);
    return { zScore: obs[nearest].zScore, sampleCount: 1 };
  }
  // Intercept of the local line at x0, kept within its neighbours' range +/- 1 SD
  const det = sumW * sumWXX - sumWX * sumWX;
  const fit = Math.abs(det) > 1e-9 ? (sumWXX * sumWZ - sumWX * sumWXZ) / det : sumWZ / sumW;
  return { zScore: Math.max(minZ - 1, Math.min(maxZ + 1, fit)), sampleCount };
}

/** How far each reading is trusted, 0 to 1: far off its neighbours counts for little (Cleveland's bisquare). */
function loessTrust(obs: ZScoreObservation[], halfWidthDays: number): number[] {
  let trust = obs.map(() => 1);
  if (obs.length < LOESS.robustMinPoints) return trust;
  for (let pass = 0; pass < LOESS.robustPasses; pass++) {
    const off = obs.map((p) => Math.abs(p.zScore - evaluateLoessZAtDay(obs, at(p), halfWidthDays, trust).zScore));
    const middle = [...off].sort((a, b) => a - b)[Math.floor(off.length / 2)];
    const limit = Math.max(LOESS.minOutlierZ, 6 * middle);
    trust = off.map((d) => (d >= limit ? 1e-4 : (1 - (d / limit) ** 2) ** 2));
  }
  return trust;
}

/**
 * Computes a smoothed WHO LMS Z-score series according to `growthSmooth` and `growthDays`.
 * Assumes `obs` is sorted ascending by `day`.
 */
export function computeSmoothedZSeries(
  obs: ZScoreObservation[],
  method: GrowthSmoothingMethod,
  growthDays: number
): SmoothedZPoint[] {
  if (obs.length === 0) return [];
  const safeDays = clampGrowthWindowDays(growthDays);

  if (method === 'none') {
    return obs.map((o) => ({
      day: o.day,
      zScore: o.zScore,
      sampleCount: 1,
    }));
  }

  if (method === 'loess') {
    const trust = loessTrust(obs, safeDays);
    return obs.map((o) => {
      const { zScore, sampleCount } = evaluateLoessZAtDay(obs, o.day, safeDays, trust);
      return {
        day: o.day,
        zScore,
        sampleCount,
      };
    });
  }

  if (method === 'ewma') {
    // Continuous-time EWMA with time constant tau = (N + 1) / 2 so daily spacing
    // matches standard EWMA alpha = 2 / (N + 1) while handling irregular gaps smoothly.
    const tau = (safeDays + 1) / 2;
    let emaZ = obs[0].zScore;
    let prevDay = obs[0].day;
    return obs.map((o, idx) => {
      if (idx > 0) {
        const dt = Math.max(0, o.day - prevDay);
        const decay = Math.exp(-dt / tau);
        emaZ = decay * emaZ + (1 - decay) * o.zScore;
        prevDay = o.day;
      }
      const inWindow = obs.filter(
        (p) => p.day <= o.day + 1e-6 && o.day - p.day <= safeDays + 1e-6
      ).length;
      return {
        day: o.day,
        zScore: emaZ,
        sampleCount: Math.max(1, inWindow),
      };
    });
  }

  // Default: 'moving_average' (trailing N-day moving average)
  return obs.map((o) => {
    const trailing = obs.filter(
      (p) => p.day <= o.day + 1e-6 && o.day - p.day <= safeDays + 1e-6
    );
    const maZ =
      trailing.length > 0
        ? trailing.reduce((acc, p) => acc + p.zScore, 0) / trailing.length
        : o.zScore;
    return {
      day: o.day,
      zScore: maZ,
      sampleCount: Math.max(1, trailing.length),
    };
  });
}

export function interpolateWHOPointFromCurve(rawCurve: WHODataPoint[], month: number): WHODataPoint {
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

export function weightFromWHOLMS(pt: WHODataPoint, zScore: number): number {
  const { L, M, S } = pt;
  if (!Number.isFinite(M) || M <= 0) return 0;
  if (Math.abs(L) < 1e-4) {
    return M * Math.exp(S * zScore);
  }
  const base = Math.max(0.05, 1 + L * S * zScore);
  return M * Math.pow(base, 1 / L);
}

export function zScoreFromWHOLMS(pt: WHODataPoint, weightKg: number): number {
  const { L, M, S } = pt;
  if (!Number.isFinite(M) || M <= 0 || !Number.isFinite(S) || S <= 0 || weightKg <= 0) return 0;
  if (Math.abs(L) < 1e-4) {
    return Math.log(weightKg / M) / S;
  }
  return (Math.pow(weightKg / M, L) - 1) / (L * S);
}

export interface SmoothedWeightPoint {
  date: string; // YYYY-MM-DD
  utcMs: number;
  day: number; // Exact days since birth (or since earliest reading if no DOB)
  rawWeightKg: number;
  smoothedWeightKg: number;
  rawZScore: number | null;
  smoothedZScore: number | null;
  sampleCount: number;
}

export interface SmoothedWeightTimeline {
  points: SmoothedWeightPoint[];
  latest: SmoothedWeightPoint | null;
  method: GrowthSmoothingMethod;
  growthDays: number;
  usedWhoLmsSpace: boolean;
}

function resolveGrowthRowDate(rec: GrowthRecord): string {
  const raw = (rec.date ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const created = (rec.created_at ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(created)) return created.slice(0, 10);
  return '';
}

/**
 * Computes a chronologically sorted timeline of both raw and smoothed weights (kg)
 * for a profile from birth weight, pediatric measurements, and daily growth logs.
 *
 * When a baby profile with DOB is supplied, smoothing is performed in age-normalized
 * WHO 2006 LMS Z-space (matching `InteractiveGrowthChart` and Cole 1995 weight projection)
 * and transformed back into kg via inverse Box-Cox LMS. Otherwise it smooths directly in kg.
 */
export function computeSmoothedWeightTimeline(
  growthRecords: GrowthRecord[] = [],
  babyMeasurements: BabyMeasurement[] = [],
  profile?: ChildProfile,
  config: GrowthFormulaConfig = DEFAULT_GROWTH_FORMULA_CONFIG
): SmoothedWeightTimeline {
  const safeCfg = sanitizeGrowthFormulaConfig(config);
  const byDate = new Map<string, { weightKg: number; priority: number; createdAt: string; time?: string | null }>();

  const birthDate =
    profile?.type === 'baby' && profile.dateOfEvent
      ? profile.dateOfEvent.slice(0, 10)
      : null;

  if (birthDate && profile?.birthWeightKg && profile.birthWeightKg > 0) {
    byDate.set(birthDate, { weightKg: profile.birthWeightKg, priority: 1, createdAt: '' });
  }

  // Pediatrician-visit weights stay out of smoothing (matching `InteractiveGrowthChart`), unless
  // they are the only weights logged, so milk targets still have a weight to anchor on.
  const isValidWeight = (w: number | null | undefined): w is number =>
    typeof w === 'number' && Number.isFinite(w) && w > 0;
  const hasNonVisitWeights =
    babyMeasurements.some((m) => !m.pediatricianVisit && isValidWeight(m.weightKg)) ||
    growthRecords.some((g) => isValidWeight(g.daily_weight));

  for (const m of babyMeasurements) {
    if (typeof m.weightKg !== 'number' || !Number.isFinite(m.weightKg) || m.weightKg <= 0) continue;
    if (m.pediatricianVisit && hasNonVisitWeights) continue;
    const d = m.date?.slice(0, 10);
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const existing = byDate.get(d);
    if (!existing || existing.priority <= 2) {
      byDate.set(d, { weightKg: m.weightKg, priority: 2, createdAt: '' });
    }
  }

  for (const g of growthRecords) {
    if (g.daily_weight === null || !Number.isFinite(g.daily_weight) || g.daily_weight <= 0) continue;
    const d = resolveGrowthRowDate(g);
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const existing = byDate.get(d);
    const sortStamp = `${g.time ?? ''}T${g.created_at ?? ''}`;
    if (
      !existing ||
      existing.priority < 3 ||
      (existing.priority === 3 && sortStamp >= existing.createdAt)
    ) {
      byDate.set(d, {
        weightKg: g.daily_weight,
        priority: 3,
        createdAt: sortStamp,
        time: g.time,
      });
    }
  }

  const rawTimeline = Array.from(byDate.entries())
    .map(([date, info]) => ({
      date,
      utcMs: parseCalendarDateUTC(date) ?? 0,
      weightKg: info.weightKg,
      offset: clockDayOffset(info.time),
    }))
    .filter((p) => p.utcMs > 0)
    .sort((a, b) => a.utcMs - b.utcMs);

  if (rawTimeline.length === 0) {
    return {
      points: [],
      latest: null,
      method: safeCfg.growthSmooth,
      growthDays: safeCfg.growthDays,
      usedWhoLmsSpace: false,
    };
  }

  const whoCurve =
    profile?.type === 'baby' && birthDate ? getWHOCurve('weight', profile.gender) : [];
  const canUseWho = whoCurve.length > 0 && birthDate !== null;
  const msPerDay = APP_CONFIG.calendar.msPerDay;
  const firstUtcMs = rawTimeline[0].utcMs;

  const obs = rawTimeline.map((item) => {
    let day = (item.utcMs - firstUtcMs) / msPerDay;
    let rawZScore: number | null = null;
    if (canUseWho && birthDate) {
      const exact = computeExactAgeFromBirth(birthDate, item.date);
      day = exact ? Math.max(0, exact.totalDays) : Math.max(0, day);
      const whoPt = interpolateWHOPointFromCurve(whoCurve, Math.max(0, day + item.offset) / DAYS_PER_MONTH);
      rawZScore = zScoreFromWHOLMS(whoPt, item.weightKg);
    }
    return {
      ...item,
      day,
      rawZScore,
    };
  });

  // Smooth in WHO LMS Z-space when available, otherwise smooth directly in kg
  const seriesInput: ZScoreObservation[] = obs.map((o) => ({
    day: o.day,
    at: Math.max(0, o.day + o.offset),
    zScore: canUseWho && o.rawZScore !== null ? o.rawZScore : o.weightKg,
  }));
  const smoothed = computeSmoothedZSeries(seriesInput, safeCfg.growthSmooth, safeCfg.growthDays);

  const points: SmoothedWeightPoint[] = obs.map((o, idx) => {
    const sm = smoothed[idx];
    let smoothedWeightKg = o.weightKg;
    let smoothedZScore: number | null = o.rawZScore;

    if (canUseWho) {
      smoothedZScore = sm ? sm.zScore : o.rawZScore;
      const whoPt = interpolateWHOPointFromCurve(whoCurve, o.day / DAYS_PER_MONTH);
      const inverted =
        smoothedZScore !== null ? weightFromWHOLMS(whoPt, smoothedZScore) : o.weightKg;
      smoothedWeightKg =
        Number.isFinite(inverted) && inverted > 0
          ? Math.max(0.2, Math.round(inverted * 1000) / 1000)
          : o.weightKg;
    } else {
      const val = sm ? sm.zScore : o.weightKg;
      smoothedWeightKg =
        Number.isFinite(val) && val > 0 ? Math.max(0.2, Math.round(val * 1000) / 1000) : o.weightKg;
      smoothedZScore = null;
    }

    return {
      date: o.date,
      utcMs: o.utcMs,
      day: o.day,
      rawWeightKg: o.weightKg,
      smoothedWeightKg,
      rawZScore: o.rawZScore,
      smoothedZScore,
      sampleCount: sm ? sm.sampleCount : 1,
    };
  });

  return {
    points,
    latest: points[points.length - 1] ?? null,
    method: safeCfg.growthSmooth,
    growthDays: safeCfg.growthDays,
    usedWhoLmsSpace: canUseWho,
  };
}

export interface WeightGain {
  /** Grams a day between the two dates, minus when the weight went down. */
  gPerDay: number;
  /** Days between the two dates: the setting, or longer or shorter when no weigh-in fell on that day. */
  days: number;
  fromDate: string;
  toDate: string;
}

/**
 * Where a change is measured from: the earliest of `points` (oldest first) inside the `lookbackDays`
 * before `endDay`, or the nearest one before that. Null when none is at least `minSpanDays` back.
 */
export function findGainStart<T>(
  points: T[],
  dayOf: (p: T) => number,
  endDay: number,
  lookbackDays: number,
  minSpanDays: number
): T | null {
  let before: T | null = null;
  for (const p of points) {
    const back = Math.round(endDay - dayOf(p));
    if (back < minSpanDays) break;
    if (back <= lookbackDays) return p;
    before = p;
  }
  return before;
}

/**
 * Weight gain in grams a day, the one figure shown everywhere: how far the fitted weight moved over
 * the last `velocityDays` before the latest weigh-in.
 *
 * The fitted weight is used because single weigh-ins swing by 50 g or more (a feed, a full diaper, the
 * time of day), which over a week moves the answer by 10 g a day or more. Checked on real daily weigh-ins.
 * It starts at the earliest weigh-in inside the window. With none there far enough back, it starts at the
 * nearest one before. Null under `minGainSpanDays`: the swings are then larger than the gain.
 */
export function computeWeightGain(
  timeline: Pick<SmoothedWeightTimeline, 'points' | 'latest'>,
  velocityDays: number = DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays
): WeightGain | null {
  const { points, latest } = timeline;
  if (!latest) return null;
  const lookback = clampGrowthWindowDays(velocityDays, DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays);
  const dayOf = (p: SmoothedWeightPoint) => p.utcMs / APP_CONFIG.calendar.msPerDay;
  const minSpan = APP_CONFIG.clinical.weightProjection.minGainSpanDays;
  const start = findGainStart(points, dayOf, dayOf(latest), lookback, minSpan);
  if (!start) return null;
  const days = Math.round(dayOf(latest) - dayOf(start));
  return {
    gPerDay: Math.round(((latest.smoothedWeightKg - start.smoothedWeightKg) * 1000) / days),
    days,
    fromDate: start.date,
    toDate: latest.date,
  };
}

/** "+31 g/day", "-12 g/day". */
export const weightGainText = (gPerDay: number): string => `${gPerDay > 0 ? '+' : ''}${gPerDay} g/day`;
