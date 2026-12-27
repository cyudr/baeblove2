import { APP_CONFIG } from '../appConfig';
import type { GrowthSmoothingMethod } from '../types';
import { DAYS_PER_MONTH } from './ageCalculator';
import { computeSmoothedZSeries, type SmoothedZPoint, type ZScoreObservation } from './growthSmoothing';
import { computeWeightTrend, trendZShift, type WeightTrend } from './weightTrend';

/**
 * The weight projection of the Growth chart, in z-scores of the growth standard. Three parts:
 *  1. Cole (1995): from the fitted level, drifting slowly towards the baby's own usual line.
 *  2. The recent trend of the fitted weight (weightTrend.ts), which fades within weeks.
 *  3. A likely range (about 2 in 3 weigh-ins) sized by how well this same method would have
 *     predicted this baby's earlier weigh-ins. Without enough history it is Cole's range for
 *     babies in general, which is much wider.
 */

const cfg = APP_CONFIG.clinical.weightProjection;

/**
 * Cole (1995) / Argyle (2003) log-age autocorrelation of infant weight z-scores:
 * r(t1, t2) = [(t1 + t0) / (t2 + t0)]^k, ages in months. Arch Dis Child 1995;73(1):8-16.
 */
export function coleWeightCorrelation(t1Months: number, t2Months: number): number {
  const a = Math.max(0, Math.min(t1Months, t2Months));
  const b = Math.max(0, Math.max(t1Months, t2Months));
  if (b <= a + 1e-9) return 1;
  return Math.pow((a + cfg.coleLogAgeOffsetMonths) / (b + cfg.coleLogAgeOffsetMonths), cfg.coleAutocorrDecayK);
}

export interface ProjectionSettings {
  method: GrowthSmoothingMethod;
  /** Smoothing window, days. */
  smoothingDays: number;
  /** Days of fitted trend followed; 0 = off. */
  trendDays: number;
}

interface CentreLine {
  fitted: SmoothedZPoint[];
  startDay: number;
  channelZ: number;
  trend: WeightTrend | null;
  zAt: (day: number) => number;
}

export interface WeightZProjection extends CentreLine {
  /** Half the width of the likely range, in z-scores. */
  seAt: (day: number) => number;
  /** Earlier weigh-ins the range was checked against. */
  checkedAgainst: number;
}

function correlation(fromDay: number, toDay: number): number {
  return coleWeightCorrelation(fromDay / DAYS_PER_MONTH, toDay / DAYS_PER_MONTH);
}

function coleSe(fromDay: number, toDay: number): number {
  const r = correlation(fromDay, toDay);
  return Math.sqrt(Math.max(0, 1 - r * r));
}

/** Parts 1 and 2. `obs` sorted by day, not empty. */
function projectCentre(obs: ZScoreObservation[], settings: ProjectionSettings): CentreLine {
  const fitted = computeSmoothedZSeries(obs, settings.method, settings.smoothingDays);
  const last = fitted[fitted.length - 1];
  const startDay = last.day;

  // The baby's own usual line: recent fitted points, held towards the average when there are few.
  let channelZ = 0;
  if (fitted.length >= 2) {
    const within = (days: number) => fitted.filter((p) => startDay - p.day <= days);
    const inWindow = within(settings.smoothingDays);
    const recent = within(cfg.recentLookbackDays);
    const pool = inWindow.length >= 2 ? inWindow : recent.length >= 2 ? recent : fitted;
    let sum = 0;
    let weights = 0;
    for (const p of pool) {
      const w = correlation(p.day, startDay);
      sum += w * p.zScore;
      weights += w;
    }
    channelZ = sum / (weights + cfg.channelShrinkagePriorWeight);
  }

  const trend = computeWeightTrend(fitted, startDay, settings.trendDays);
  const zAt = (day: number) => {
    const r = correlation(startDay, day);
    return channelZ + r * (last.zScore - channelZ) + trendZShift(trend, day - startDay);
  };
  return { fitted, startDay, channelZ, trend, zAt };
}

/** Usual scatter of single weigh-ins around the fitted line (z-scores): feeds, diapers, the scale. */
function weighInScatter(obs: ZScoreObservation[], fitted: SmoothedZPoint[], startDay: number): number {
  let sum = 0;
  let n = 0;
  obs.forEach((o, i) => {
    if (startDay - o.day > cfg.range.historyDays) return;
    sum += (o.zScore - fitted[i].zScore) ** 2;
    n += 1;
  });
  return n > 0 ? Math.sqrt(sum / n) : 0;
}

/**
 * Projects the weight z-score forward. `obs` must be sorted by day, one per day.
 * The centre line for each earlier day uses only the weigh-ins known on that day.
 */
export function projectWeightZ(obs: ZScoreObservation[], settings: ProjectionSettings): WeightZProjection | null {
  if (obs.length === 0) return null;
  const centre = projectCentre(obs, settings);
  const { startDay, fitted } = centre;
  const range = cfg.range;
  const scatter = weighInScatter(obs, fitted, startDay);

  // Replay: how far off was this method, compared with Cole's range for babies in general?
  const since = startDay - range.historyDays;
  const need = Math.max(settings.trendDays, settings.smoothingDays * 2) + settings.smoothingDays;
  let ratioSum = 0;
  let checkedAgainst = 0;
  for (let i = range.minHistoryPoints - 1; i < obs.length - 1; i++) {
    if (obs[i].day < since) continue;
    const targets = obs.filter((o) => {
      const ahead = o.day - obs[i].day;
      return ahead >= range.checkAheadDays[0] && ahead <= range.checkAheadDays[1];
    });
    if (targets.length === 0) continue;
    const known = obs.slice(0, i + 1).filter((o) => obs[i].day - o.day <= need);
    const past = projectCentre(known, settings);
    for (const o of targets) {
      const missed = (o.zScore - past.zAt(o.day)) ** 2 - scatter ** 2;
      ratioSum += missed / coleSe(obs[i].day, o.day) ** 2;
      checkedAgainst += 1;
    }
  }
  // Neighbouring checks share most of their weigh-ins, so together they count for far fewer.
  const independent = checkedAgainst / range.overlap;
  const scale = Math.sqrt(
    Math.max(range.minScale ** 2, (range.priorChecks + Math.max(0, ratioSum) / range.overlap) / (range.priorChecks + independent))
  );

  const seAt = (day: number) =>
    day <= startDay ? scatter : Math.sqrt(scatter ** 2 + (scale * coleSe(startDay, day)) ** 2);
  return { ...centre, seAt, checkedAgainst };
}
