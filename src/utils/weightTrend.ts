import { APP_CONFIG } from '../appConfig';

/**
 * The recent trend of the fitted weight, for the weight projection on the Growth chart.
 *
 * The slope is measured in WHO z-score per day, not grams per day, so normal slowing of growth with
 * age is already accounted for: 0 means the baby follows their own percentile line, above 0 means
 * they are moving up through the percentiles.
 */

export interface FittedZPoint {
  day: number;
  zScore: number;
}

export interface WeightTrend {
  /** Change of the fitted z-score per day, after the caution for few or short records. */
  zPerDay: number;
  /** Fitted points inside the window. */
  sampleCount: number;
  /** Days between the first and last of them. */
  spanDays: number;
}

const cfg = APP_CONFIG.clinical.weightProjection.trend;

/** Days looked back; 0 = trend not used. Missing or unreadable values give the default. */
export function sanitizeTrendDays(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return cfg.defaultDays;
  const days = Math.round(Number(raw));
  if (!Number.isFinite(days) || days < 0) return cfg.defaultDays;
  return days === 0 ? 0 : Math.max(cfg.minSpanDays, Math.min(cfg.maxDays, days));
}

/** "Last month", "Last 2 weeks", "Last 45 days". */
export function trendWindowLabel(days: number): string {
  return cfg.choices.find((c) => c.days === days)?.label ?? `Last ${days} days`;
}

/** Choices for a window picker, with the saved value among them when it is not one of the usual ones. */
export function trendOptions(current: number): { days: number; text: string }[] {
  const days: number[] = cfg.choices.map((c) => c.days);
  return (days.includes(current) ? days : [...days, current].sort((a, b) => a - b)).map((d) => ({
    days: d,
    text: d === 0 ? 'Off (current level only)' : `${trendWindowLabel(d)} of fitted weight`,
  }));
}

/**
 * Straight line (least squares, newer points counting for more) through the fitted z-scores of the last `windowDays` before `atDay`.
 * Null when the trend is off or there is too little to go on: the projection then uses the level only.
 */
export function computeWeightTrend(points: FittedZPoint[], atDay: number, windowDays: number): WeightTrend | null {
  if (windowDays <= 0) return null;
  const recent = points.filter((p) => p.day <= atDay + 1e-6 && atDay - p.day <= windowDays + 1e-6);
  if (recent.length < cfg.minPoints) return null;

  const days = recent.map((p) => p.day);
  const spanDays = Math.max(...days) - Math.min(...days);
  if (spanDays < cfg.minSpanDays) return null;

  // Newer points count for more: a baby's pace changes within weeks.
  const weights = days.map((d) => Math.pow(0.5, (atDay - d) / cfg.halfLifeDays));
  const total = weights.reduce((a, w) => a + w, 0);
  const meanDay = recent.reduce((a, p, i) => a + weights[i] * p.day, 0) / total;
  const meanZ = recent.reduce((a, p, i) => a + weights[i] * p.zScore, 0) / total;
  let sxx = 0;
  let sxz = 0;
  recent.forEach((p, i) => {
    sxx += weights[i] * (p.day - meanDay) ** 2;
    sxz += weights[i] * (p.day - meanDay) * (p.zScore - meanZ);
  });
  // Few weigh-ins, or records covering only part of the window, count for less.
  const trust =
    (recent.length / (recent.length + cfg.priorPoints)) * Math.min(1, spanDays / windowDays);
  return { zPerDay: (sxz / sxx) * trust, sampleCount: recent.length, spanDays };
}

/**
 * What the trend adds to the projected z-score `daysAhead` days on. It fades within weeks (a damped
 * trend): on real daily weigh-ins, a trend carried on for longer predicted worse.
 */
export function trendZShift(trend: WeightTrend | null, daysAhead: number): number {
  if (!trend || daysAhead <= 0) return 0;
  const shift = trend.zPerDay * cfg.fadeDays * (1 - Math.exp(-daysAhead / cfg.fadeDays));
  return Math.max(-cfg.maxShiftZ, Math.min(cfg.maxShiftZ, shift));
}
