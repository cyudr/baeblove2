import React, { useMemo } from 'react';
import { TrendingUp, TrendingDown, MoveRight } from 'lucide-react';
import { BabyMeasurement, ChildProfile } from '../../types';
import { calculatePercentile, getInterpolatedWHOPoint, getActiveGrowthStandard } from '../../data/growthStandards';
import { type WeightGain, weightGainText } from '../../utils/growthSmoothing';
import { formatRecentDate } from '../../utils/formatDate';
import { DAYS_PER_MONTH } from '../../utils/ageCalculator';

interface GrowthTrendCardProps {
  profile: ChildProfile;
  /** Pediatric visits merged with daily `growth` rows (real logged data only). */
  measurements: BabyMeasurement[];
  weightGain: WeightGain | null;
}

/** How far back the percentile trend looks. */
const TREND_WINDOW_DAYS = 42;
/** Percentile change (points) that counts as moving up or down rather than steady. */
const TREND_SHIFT_POINTS = 15;
const MIN_TREND_SPAN_DAYS = 7;

const ordinal = (n: number): string => {
  const r = Math.round(n);
  const mod100 = r % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${r}th`;
  switch (r % 10) {
    case 1:
      return `${r}st`;
    case 2:
      return `${r}nd`;
    case 3:
      return `${r}rd`;
    default:
      return `${r}th`;
  }
};

const dayOf = (m: BabyMeasurement): number => m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Weight percentile trend over the last weeks plus recent gain against the WHO median gain
 * for this age. Renders nothing until enough real weights are logged.
 */
export const GrowthTrendCard: React.FC<GrowthTrendCardProps> = ({
  profile,
  measurements,
  weightGain,
}) => {
  const trend = useMemo(() => {
    const weights = measurements
      .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 0)
      .sort((a, b) => dayOf(a) - dayOf(b));
    if (weights.length < 3) return null;
    const lastDay = dayOf(weights[weights.length - 1]);
    const inWindow = weights.filter((m) => dayOf(m) >= lastDay - TREND_WINDOW_DAYS);
    if (inWindow.length < 3) return null;
    const spanDays = lastDay - dayOf(inWindow[0]);
    if (spanDays < MIN_TREND_SPAN_DAYS) return null;

    const pcts = inWindow.map(
      (m) => calculatePercentile(m.weightKg!, dayOf(m) / DAYS_PER_MONTH, 'weight', profile.gender).percentile
    );
    const third = Math.max(1, Math.floor(pcts.length / 3));
    const startPct = avg(pcts.slice(0, third));
    const endPct = avg(pcts.slice(-third));
    const shift = endPct - startPct;
    const weeks = Math.max(1, Math.round(spanDays / 7));

    // Median gain (g/day) of the chart at the age the gain was measured (the middle of its days). Taken
    // over a month, because the chart has one median a month and its slope jumps at each.
    const ageMonths = Math.max(0, lastDay - (weightGain?.days ?? 0) / 2) / DAYS_PER_MONTH;
    const halfSpanMonths = 15 / DAYS_PER_MONTH;
    const mBefore = getInterpolatedWHOPoint(Math.max(0, ageMonths - halfSpanMonths), 'weight', profile.gender).M;
    const mAfter = getInterpolatedWHOPoint(ageMonths + halfSpanMonths, 'weight', profile.gender).M;
    const spanUsedDays = (ageMonths + halfSpanMonths - Math.max(0, ageMonths - halfSpanMonths)) * DAYS_PER_MONTH;
    const medianGain = Math.round(((mAfter - mBefore) * 1000) / spanUsedDays);

    return {
      direction: shift >= TREND_SHIFT_POINTS ? 'up' : shift <= -TREND_SHIFT_POINTS ? 'down' : 'steady',
      startPct,
      endPct,
      weeks,
      medianGain,
    } as const;
  }, [measurements, profile.gender, weightGain]);

  if (!trend) return null;

  const title =
    trend.direction === 'steady'
      ? `Tracking steadily near the ${ordinal(trend.endPct)} percentile`
      : trend.direction === 'up'
        ? `Moving up: ${ordinal(trend.startPct)} to ${ordinal(trend.endPct)} percentile`
        : `Moving down: ${ordinal(trend.startPct)} to ${ordinal(trend.endPct)} percentile`;
  const sub =
    trend.direction === 'steady'
      ? `Weight percentile has held within ${TREND_SHIFT_POINTS} points over ${trend.weeks} week${trend.weeks === 1 ? '' : 's'}`
      : `Weight percentile over the last ${trend.weeks} week${trend.weeks === 1 ? '' : 's'}`;

  const Icon = trend.direction === 'up' ? TrendingUp : trend.direction === 'down' ? TrendingDown : MoveRight;
  const iconTone =
    trend.direction === 'down'
      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400';

  const gain = trend.medianGain > 0 ? weightGain : null;
  const barMax = trend.medianGain * 2;
  const markerPct = gain ? Math.max(2, Math.min(98, (gain.gPerDay / barMax) * 100)) : 0;

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 flex flex-col gap-3 transition-colors">
      <div className="flex items-center gap-2.5">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}>
          <Icon className="w-4.5 h-4.5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">{title}</h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">{sub}</p>
        </div>
      </div>
      {gain && (
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-xs text-stone-500 dark:text-stone-400">
            <span>Gain, {gain.days} days to {formatRecentDate(gain.toDate).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}</span>
            <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-white">
              {weightGainText(gain.gPerDay)}
            </span>
          </div>
          <div
            className="relative h-2.5 rounded-full bg-stone-200 dark:bg-stone-700"
            role="img"
            aria-label={`${gain.gPerDay} grams per day against a ${getActiveGrowthStandard().short} median of ${trend.medianGain} grams per day at this age`}
          >
            <div className="absolute top-0 bottom-0 left-1/2 w-0.5 -ml-px bg-stone-400 dark:bg-stone-500" />
            <div
              className="absolute -top-1 h-[1.125rem] w-1 -ml-0.5 rounded-sm bg-emerald-700 dark:bg-emerald-400"
              style={{ left: `${markerPct}%` }}
            />
          </div>
          <div className="flex justify-between font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">
            <span>0</span>
            <span>{getActiveGrowthStandard().short} median {trend.medianGain} g/day</span>
            <span>{barMax}</span>
          </div>
        </div>
      )}
    </div>
  );
};
