import { APP_CONFIG } from '../appConfig';

/** Average days per month, the same figure the rest of the feeding code uses. */
const DAYS_PER_MONTH = 30.44;

export interface DailyMilkRangeInput {
  weightKg: number;
  /** Baby's age in days on the day the range is for; null when the birth date is unknown. */
  ageDays: number | null;
  /** mL per kg per day range from the milk formula settings (either order). */
  minRateMlPerKg: number;
  maxRateMlPerKg: number;
  /** Where the target sits in the range, 0–100. */
  targetPct: number;
}

export interface DailyMilkRange {
  minMl: number;
  maxMl: number;
  targetMl: number;
  source: 'weight' | 'toddler';
  /** True when the min, target or max was held at the daily cap. */
  capped: boolean;
}

/**
 * Recommended daily milk range for one day. Every place that shows a milk min, max or target
 * uses this, so the card, the trend charts and the summary always agree.
 *
 * - Weight based: weight × mL/kg for min and max, target at targetPct between them.
 * - Daily cap (feeding.maxDailyMilkMl, 1200 mL): a min, target or max above it is held at it.
 *   Owner, Dec 19 2026: the range must match 150–200 × weight, capped only when it reaches 1200;
 *   scaling the whole range down (PR 207) did not.
 * - From feeding.ageBands.toddlerFromMonths a flat range replaces mL per kg, unless the mL per kg
 *   range was changed in the settings.
 */
export function computeDailyMilkRange(input: DailyMilkRangeInput): DailyMilkRange | null {
  const { weightKg, ageDays } = input;
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  const defaults = APP_CONFIG.feeding.defaultMilkFormula;
  const rawMin =
    Number.isFinite(input.minRateMlPerKg) && input.minRateMlPerKg > 0 ? input.minRateMlPerKg : defaults.minMlPerKg;
  const rawMax =
    Number.isFinite(input.maxRateMlPerKg) && input.maxRateMlPerKg > 0 ? input.maxRateMlPerKg : defaults.maxMlPerKg;
  const lowRate = Math.min(rawMin, rawMax);
  const highRate = Math.max(rawMin, rawMax);
  const pct = Number.isFinite(input.targetPct)
    ? Math.min(100, Math.max(0, input.targetPct)) / 100
    : defaults.targetRangePct / 100;

  const ageCfg = APP_CONFIG.feeding.ageBands;
  const userSetRates = lowRate !== defaults.minMlPerKg || highRate !== defaults.maxMlPerKg;
  if (!userSetRates && ageDays !== null && ageDays / DAYS_PER_MONTH >= ageCfg.toddlerFromMonths) {
    const minMl = ageCfg.toddlerDailyMinMl;
    const maxMl = ageCfg.toddlerDailyMaxMl;
    return { minMl, maxMl, targetMl: Math.round(minMl + pct * (maxMl - minMl)), source: 'toddler', capped: false };
  }

  const rawMinMl = weightKg * lowRate;
  const rawMaxMl = weightKg * highRate;
  const rawTargetMl = rawMinMl + pct * (rawMaxMl - rawMinMl);
  // Owner, Dec 19 2026: plain weight × mL/kg; a min, target or max the formula puts over the cap
  // (1200 mL) is held at the cap. Nothing is raised from below.
  const cap = APP_CONFIG.feeding.maxDailyMilkMl;
  const clamp = (v: number) => Math.round(Math.min(cap, v));
  const minMl = clamp(rawMinMl);
  const maxMl = clamp(rawMaxMl);
  const targetMl = clamp(rawTargetMl);
  return {
    minMl,
    maxMl,
    targetMl,
    source: 'weight',
    capped: minMl !== Math.round(rawMinMl) || maxMl !== Math.round(rawMaxMl) || targetMl !== Math.round(rawTargetMl),
  };
}

/** Whole days from the birth date to a YYYY-MM-DD date, or null without a birth date. */
export function ageDaysOnDate(dateYmd: string, birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate.slice(0, 10)}T12:00:00`).getTime();
  const day = new Date(`${dateYmd.slice(0, 10)}T12:00:00`).getTime();
  if (!Number.isFinite(birth) || !Number.isFinite(day)) return null;
  return Math.round((day - birth) / 86_400_000);
}
