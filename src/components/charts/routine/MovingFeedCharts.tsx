import React, { useCallback, useMemo } from 'react';
import type { MealRecord, RoutineRecord } from '../../../types';
import { APP_CONFIG } from '../../../appConfig';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { clusterFeedSessions, formatDurationHm } from '../../../utils/careInterpreter';
import { formatMl } from '../../../utils/mlAmount';
import { buildMovingTotal, feedingTimes, mealAmounts, mealMs, milkAmounts } from '../../../utils/movingTotal';
import { MovingTotalChart, type MovingTotalColours } from './MovingTotalChart';
import { type DailyMilkTargetInputs, type SharedChartControls, resolveDailyMilkTarget } from './routineChartShared';

const MILK_COLOURS: MovingTotalColours = {
  chart: DATA_KINDS.milk.chart,
  line: 'stroke-emerald-600 dark:stroke-emerald-400',
  thinLine: 'stroke-emerald-600/45 dark:stroke-emerald-400/45',
  dot: 'fill-emerald-600 dark:fill-emerald-400',
  legendLine: 'border-emerald-600 dark:border-emerald-400',
  legendThinLine: 'border-emerald-600/45 dark:border-emerald-400/45',
};

const MEAL_COLOURS: MovingTotalColours = {
  chart: DATA_KINDS.meal.chart,
  line: 'stroke-orange-600 dark:stroke-orange-400',
  thinLine: 'stroke-orange-600/45 dark:stroke-orange-400/45',
  dot: 'fill-orange-600 dark:fill-orange-400',
  legendLine: 'border-orange-600 dark:border-orange-400',
  legendThinLine: 'border-orange-600/45 dark:border-orange-400/45',
};

const milkText = (ml: number) => `${formatMl(ml)} mL`;
const wholeMilkText = (ml: number) => `${Math.round(ml)} mL`;
const mealText = (n: number) => `${Math.round(n * 10) / 10} ${n === 1 ? 'meal' : 'meals'}`;

/** Milk (EBM and formula, mL) in the 24 hours before each moment, with the daily target lines. */
export const MovingMilkChart: React.FC<
  DailyMilkTargetInputs & { records: RoutineRecord[]; controls: SharedChartControls }
> = ({
  records,
  controls,
  birthDate = null,
  resolveWeightForDate,
  effectiveTargetMlPerKg,
  minRateMlPerKg,
  maxRateMlPerKg,
  estimatedTargetMl,
  targetMinMl,
  targetMaxMl,
}) => {
  const amounts = useMemo(() => milkAmounts(records), [records]);
  /** Minutes spent feeding in the 24 hours before a moment. */
  const feedingTime = useMemo(
    () => buildMovingTotal(feedingTimes(records), APP_CONFIG.charts.movingTotal.windowHours * 3_600_000, Date.now()),
    [records]
  );
  const feedStarts = useMemo(
    () => clusterFeedSessions(records).flatMap((s) => (s.startMs === null ? [] : [s.startMs])),
    [records]
  );
  const targetFor = useCallback(
    (date: string) =>
      resolveDailyMilkTarget(date, {
        birthDate,
        resolveWeightForDate,
        effectiveTargetMlPerKg,
        minRateMlPerKg,
        maxRateMlPerKg,
        estimatedTargetMl,
        targetMinMl,
        targetMaxMl,
      }),
    [birthDate, resolveWeightForDate, effectiveTargetMlPerKg, minRateMlPerKg, maxRateMlPerKg, estimatedTargetMl, targetMinMl, targetMaxMl]
  );
  return (
    <MovingTotalChart
      title="Moving 24-hour milk"
      hint="Each point adds up the 24 hours before it, across midnight. A feed's milk is spread over its duration. Tap for details."
      emptyText="The line starts 24 hours after the first feed with an amount."
      amounts={amounts}
      records={records}
      birthDate={birthDate}
      controls={controls}
      colours={MILK_COLOURS}
      format={milkText}
      formatAverage={wholeMilkText}
      axisMinStep={50}
      legend={{ smoothed: 'Milk in 24 hours, smoothed', every: 'Every feed' }}
      tipRows={(t, [ebmMl = 0, formulaMl = 0], inWindow) => {
        const feedingMin = Math.round(feedingTime.at(t).total);
        return [
          { label: 'EBM', value: milkText(ebmMl) },
          { label: 'Formula', value: milkText(formulaMl) },
          { label: 'Milk feeds', value: String(feedStarts.filter(inWindow).length) },
          ...(feedingMin > 0 ? [{ label: 'Time feeding', value: formatDurationHm(feedingMin) }] : []),
        ];
      }}
      targetFor={targetFor}
    />
  );
};

/**
 * Solid food in the 24 hours before each moment. It counts meals: their amounts are words
 * ("Half portion"), listed in the tip.
 */
export const MovingMealsChart: React.FC<{
  meals: MealRecord[];
  records: RoutineRecord[];
  birthDate?: string | null;
  controls: SharedChartControls;
}> = ({ meals, records, birthDate, controls }) => {
  const amounts = useMemo(() => mealAmounts(meals), [meals]);
  return (
    <MovingTotalChart
      title="Moving 24-hour solid food"
      hint="Each point counts the meals in the 24 hours before it. Tap it for the foods."
      emptyText="The line starts 24 hours after the first meal."
      amounts={amounts}
      records={records}
      birthDate={birthDate}
      controls={controls}
      colours={MEAL_COLOURS}
      format={mealText}
      formatAverage={mealText}
      axisMinStep={1}
      showStoolLegend={false}
      legend={{ smoothed: 'Meals in 24 hours, smoothed', every: 'Every meal' }}
      tipRows={(_t, _parts, inWindow) =>
        meals
          .map((meal) => ({ meal, ms: mealMs(meal) }))
          .filter((m): m is { meal: MealRecord; ms: number } => m.ms !== null && inWindow(m.ms))
          .sort((a, b) => a.ms - b.ms)
          .map(({ meal }) => ({ label: meal.food?.trim() || 'Meal', value: meal.amount?.trim() || undefined }))
      }
    />
  );
};
