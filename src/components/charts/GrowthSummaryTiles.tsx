import React, { useMemo } from 'react';
import { BabyMeasurement, ChildProfile, UnitSystem } from '../../types';
import { calculatePercentile, UnitConverter } from '../../data/growthStandards';
import { DAYS_PER_MONTH } from '../../utils/ageCalculator';
import { FITTED_VALUE_CARD_LABEL } from '../../utils/growthSmoothing';

export type GrowthTileMetric = 'weight' | 'length' | 'headCircumference' | 'bmi';

interface GrowthSummaryTilesProps {
  profile: ChildProfile;
  /** Pediatric visits merged with daily `growth` rows (real logged data only). */
  measurements: BabyMeasurement[];
  unitSystem: UnitSystem;
  selected: GrowthTileMetric;
  onSelect: (metric: GrowthTileMetric) => void;
  latestFittedWeightKg: number | null;
  weightVelocityGramsPerDay: number | null;
}

interface TileData {
  id: GrowthTileMetric;
  label: string;
  value: string | null;
  percentile: number | null;
  sub: string;
}

const MAX_BMI_PAIR_GAP_DAYS = 7;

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

const shortDate = (iso: string): string => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { month: 'long', day: 'numeric' });
};

const dayOf = (m: BabyMeasurement): number => m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH;

/**
 * Latest weight / length / head / BMI as tappable tiles. Each tile selects the chart below.
 * Shows an empty state ("No entries yet") instead of any placeholder values.
 */
export const GrowthSummaryTiles: React.FC<GrowthSummaryTilesProps> = ({
  profile,
  measurements,
  unitSystem,
  selected,
  onSelect,
  latestFittedWeightKg,
  weightVelocityGramsPerDay,
}) => {
  const tiles = useMemo<TileData[]>(() => {
    const sorted = [...measurements].sort((a, b) => dayOf(a) - dayOf(b));
    const latestWith = (pick: (m: BabyMeasurement) => number | undefined) => {
      for (let i = sorted.length - 1; i >= 0; i--) {
        const v = pick(sorted[i]);
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) return { m: sorted[i], v };
      }
      return null;
    };
    const pct = (v: number, m: BabyMeasurement, metric: 'weight' | 'length' | 'headCircumference' | 'bmi') =>
      calculatePercentile(v, dayOf(m) / DAYS_PER_MONTH, metric, profile.gender).percentile;

    const w = latestWith((m) => m.weightKg);
    const l = latestWith((m) => m.lengthCm);
    const h = latestWith((m) => m.headCircumferenceCm);

    // BMI pairs the latest length with the weight logged closest to that day
    let bmi: { v: number; m: BabyMeasurement } | null = null;
    if (l) {
      let best: { v: number; gap: number } | null = null;
      for (const m of sorted) {
        if (!m.weightKg || m.weightKg <= 0) continue;
        const gap = Math.abs(dayOf(m) - dayOf(l.m));
        if (gap <= MAX_BMI_PAIR_GAP_DAYS && (!best || gap < best.gap)) best = { v: m.weightKg, gap };
      }
      if (best) bmi = { v: best.v / Math.pow(l.v / 100, 2), m: l.m };
    }

    const weightSubParts: string[] = [];
    if (latestFittedWeightKg !== null) {
      weightSubParts.push(
        `${FITTED_VALUE_CARD_LABEL}: ${UnitConverter.formatFittedWeight(latestFittedWeightKg, unitSystem)}`
      );
    }
    if (weightVelocityGramsPerDay !== null) {
      weightSubParts.push(`${weightVelocityGramsPerDay >= 0 ? '+' : ''}${weightVelocityGramsPerDay} g/day`);
    }
    if (weightSubParts.length === 0 && w) weightSubParts.push(shortDate(w.m.date));

    const visitTag = (m: BabyMeasurement) => (m.pediatricianVisit ? ' · visit' : '');

    return [
      {
        id: 'weight',
        label: 'Weight',
        value: w ? UnitConverter.formatWeight(w.v, unitSystem) : null,
        percentile: w ? pct(latestFittedWeightKg ?? w.v, w.m, 'weight') : null,
        sub: w ? weightSubParts.join(' · ') : 'No entries yet',
      },
      {
        id: 'length',
        label: 'Length',
        value: l ? UnitConverter.formatLength(l.v, unitSystem) : null,
        percentile: l ? pct(l.v, l.m, 'length') : null,
        sub: l ? `${shortDate(l.m.date)}${visitTag(l.m)}` : 'No entries yet',
      },
      {
        id: 'headCircumference',
        label: 'Head',
        value: h ? UnitConverter.formatLength(h.v, unitSystem) : null,
        percentile: h ? pct(h.v, h.m, 'headCircumference') : null,
        sub: h ? `${shortDate(h.m.date)}${visitTag(h.m)}` : 'Log at a pediatrician visit',
      },
      {
        id: 'bmi',
        label: 'BMI',
        value: bmi ? `${bmi.v.toFixed(1)} kg/m²` : null,
        percentile: bmi ? pct(bmi.v, bmi.m, 'bmi') : null,
        sub: bmi ? shortDate(bmi.m.date) : 'Needs weight and length',
      },
    ];
  }, [measurements, profile.gender, unitSystem, latestFittedWeightKg, weightVelocityGramsPerDay]);

  return (
    <div role="group" aria-label="Latest measurements" className="grid grid-cols-2 gap-2.5">
      {tiles.map((t) => {
        const isSelected = t.id === selected;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelect(t.id)}
            aria-pressed={isSelected}
            className={`text-left bg-white dark:bg-stone-900 rounded-2xl p-3.5 flex flex-col gap-1.5 min-h-[6.5rem] min-w-0 transition-colors cursor-pointer ${
              isSelected
                ? 'border-2 border-emerald-600 dark:border-emerald-500'
                : 'border border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
            }`}
          >
            <span className="flex items-center justify-between gap-1.5 w-full">
              <span className="text-[0.8125rem] font-bold text-stone-700 dark:text-stone-200">{t.label}</span>
              {t.percentile !== null && (
                <span className="text-[0.6875rem] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                  {ordinal(t.percentile)} percentile
                </span>
              )}
            </span>
            <span className="font-mono tabular-nums text-xl font-bold text-stone-900 dark:text-white break-words">
              {t.value ?? '—'}
            </span>
            <span className="text-xs text-stone-500 dark:text-stone-400 break-words">{t.sub}</span>
          </button>
        );
      })}
    </div>
  );
};
