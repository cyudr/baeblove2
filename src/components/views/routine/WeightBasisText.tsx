import React from 'react';
import type { ResolvedDailyWeight } from '../../../utils/careInterpreter';
import { formatRecentDate } from '../../../utils/formatDate';
import { UnitConverter } from '../../../data/growthStandards';

interface WeightBasisTextProps {
  /** The current weight, behind today's and tomorrow's target. */
  current: {
    weightKg: number | null;
    rawWeightKg: number | null;
    smoothingLabel: string | null;
    date: string | null;
    sourceLabel: string | null;
  };
  /** The weight behind a past day's target; undefined on today and tomorrow, null when there is none. */
  pastDayWeight: ResolvedDailyWeight | null | undefined;
}

/** Weight basis on the Milk intake card: follows the day in view (owner, Dec 22 2026). */
export const WeightBasisText: React.FC<WeightBasisTextProps> = ({ current, pastDayWeight }) => {
  const info =
    pastDayWeight === undefined
      ? current
      : pastDayWeight === null
        ? { weightKg: null, rawWeightKg: null, smoothingLabel: null, date: null, sourceLabel: null }
        : {
            weightKg: pastDayWeight.weightKg,
            rawWeightKg: pastDayWeight.measuredKg,
            // Between two weigh-ins the day's weight is worked out even when smoothing is off.
            smoothingLabel:
              current.smoothingLabel ??
              (Math.abs(pastDayWeight.weightKg - pastDayWeight.measuredKg) >= 0.005 ? 'Estimated' : null),
            date: pastDayWeight.measuredDate,
            sourceLabel: null,
          };
  const basisLabel = info.date ? formatRecentDate(info.date) : info.sourceLabel;

  return (
    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 min-w-0 flex-1">
      <span className="block">
        Weight basis
        {info.weightKg !== null && basisLabel && (
          <span className="text-stone-500 dark:text-stone-400"> ({basisLabel})</span>
        )}
      </span>
      {info.weightKg !== null ? (
        <>
          <span className="block mt-0.5">
            Measured:{' '}
            <strong className="font-mono text-stone-800 dark:text-stone-200">
              {UnitConverter.formatKgValue(info.rawWeightKg ?? info.weightKg)} kg
            </strong>
          </span>
          {info.smoothingLabel && (
            <span className="block text-[0.625rem] font-mono font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
              {info.smoothingLabel}: {info.weightKg.toFixed(2)} kg
            </span>
          )}
        </>
      ) : (
        <span className="block mt-0.5">
          {pastDayWeight === null ? 'No weight for this day' : 'No current weight logged yet'}
        </span>
      )}
    </p>
  );
};
