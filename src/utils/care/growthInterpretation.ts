import {
  APP_CONFIG,
} from '../../appConfig';
import { calculatePercentile, UnitConverter, getActiveGrowthStandard } from '../../data/growthStandards';
import {
  computeExactAgeFromBirth,
} from '../ageCalculator';
import type {
  ChildProfile,
  GrowthRecord,
} from '../../types';
import {
  computeWeightVelocity,
  DEFAULT_GROWTH_FORMULA_CONFIG,
} from '../growthSmoothing';
import { getGrowthRecordDate } from './growthRecords';

// Moved out of careInterpreter.ts with the code unchanged.

export type TempSeverity = 'low' | 'normal' | 'elevated' | 'fever';

export interface TempClassification {
  severity: TempSeverity;
  label: string;
  guidance: string;
  fahrenheit: number;
  /** True when the reading needs urgent medical help for the baby's age. */
  urgent?: boolean;
}

/** `ageDays` (age on the day of the reading) makes the fever advice depend on age. */
export function classifyTemperature(tempC: number, ageDays?: number | null): TempClassification {
  const f = Math.round(((tempC * 9) / 5 + 32) * 10) / 10;
  const { lowMaxExclusive, normalMaxInclusive, feverMinInclusive } = APP_CONFIG.clinical.temperatureC;

  if (tempC < lowMaxExclusive) {
    return {
      severity: 'low',
      label: 'Low Temp',
      guidance: `Below normal infant range (${lowMaxExclusive.toFixed(1)}–${normalMaxInclusive.toFixed(1)}°C). Re-check temperature and ensure warm layering.`,
      fahrenheit: f,
    };
  }
  if (tempC <= normalMaxInclusive) {
    return {
      severity: 'normal',
      label: 'Normal',
      guidance: `Within healthy infant baseline temperature range (${lowMaxExclusive.toFixed(1)}–${normalMaxInclusive.toFixed(1)}°C).`,
      fahrenheit: f,
    };
  }
  if (tempC < feverMinInclusive) {
    return {
      severity: 'elevated',
      label: 'Mildly Elevated',
      guidance: `Borderline elevation (${(normalMaxInclusive + 0.1).toFixed(1)}–${(feverMinInclusive - 0.1).toFixed(1)}°C). Re-check in 30–60 minutes and keep baby comfortably hydrated.`,
      fahrenheit: f,
    };
  }
  if (ageDays !== undefined && ageDays !== null && ageDays >= 0) {
    const rule = APP_CONFIG.clinical.temperatureC.urgentByAge.find((r) => ageDays < r.underDays);
    if (rule && tempC >= rule.minC) {
      return {
        severity: 'fever',
        label: 'Fever: get help now',
        guidance: `${rule.minC.toFixed(0)}°C or higher in a baby ${rule.ageText} needs urgent medical help. Call your doctor now or go to a children's emergency department.`,
        fahrenheit: f,
        urgent: true,
      };
    }
    if (rule) {
      return {
        severity: 'fever',
        label: 'Fever',
        guidance: `Fever. For a baby ${rule.ageText}, ${rule.minC.toFixed(0)}°C or higher needs urgent medical help. Re-check soon, and call your doctor if your baby seems unwell or you are worried.`,
        fahrenheit: f,
      };
    }
    return {
      severity: 'fever',
      label: 'Fever',
      guidance: 'Fever. Offer plenty of fluids and watch how your child is acting. Call your doctor if your child seems unwell or you are worried.',
      fahrenheit: f,
    };
  }
  return {
    severity: 'fever',
    label: 'Fever',
    guidance: `Temperature ≥ ${feverMinInclusive.toFixed(1)}°C (100.4°F). Contact your pediatrician promptly, especially for infants under 3 months.`,
    fahrenheit: f,
  };
}

export interface GrowthInterpretation {
  totalRecords: number;
  latestWeightKg: number | null;
  latestWeightDate: string | null;
  weightDeltaGrams: number | null;
  weightVelocityGramsPerDay: number | null;
  weightVelocityLookbackDays: number;
  weightVelocityActualDays: number | null;
  weightPercentile: number | null;
  latestLengthCm: number | null;
  latestLengthDate: string | null;
  lengthDeltaCm: number | null;
  lengthPercentile: number | null;
  lengthIsFromBirth: boolean;
  latestTempC: number | null;
  latestTempDate: string | null;
  tempClass: TempClassification | null;
  minTempC: number | null;
  maxTempC: number | null;
  feverEpisodes: number;
  insights: string[];
}

function getProfileAgeMonths(profile: ChildProfile | undefined, referenceIso?: string): number | null {
  if (!profile || profile.type !== 'baby') return null;
  const exact = computeExactAgeFromBirth(profile.dateOfEvent, referenceIso);
  return exact ? exact.exactMonths : null;
}

export function interpretGrowthTable(
  records: GrowthRecord[],
  profile?: ChildProfile,
  velocityDays: number = DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays
): GrowthInterpretation {
  // Sort chronological ascending by recorded date & time (falling back to created_at)
  const sorted = [...records].sort((a, b) => {
    const aKey = `${getGrowthRecordDate(a)}T${a.time ?? a.created_at.slice(11, 19)}`;
    const bKey = `${getGrowthRecordDate(b)}T${b.time ?? b.created_at.slice(11, 19)}`;
    return aKey.localeCompare(bKey);
  });

  const weightRows = sorted.filter((r) => r.daily_weight !== null && r.daily_weight > 0);
  const lengthRows = sorted.filter((r) => r.daily_length !== null && r.daily_length > 0);
  const tempRows = sorted.filter((r) => r.temperature !== null && r.temperature > 0);

  const latestWeightRow = weightRows[weightRows.length - 1];
  const prevWeightRow = weightRows.length >= 2 ? weightRows[weightRows.length - 2] : undefined;

  const latestWeightKg = latestWeightRow?.daily_weight ?? null;
  const latestWeightDate = latestWeightRow ? getGrowthRecordDate(latestWeightRow) : null;
  let weightDeltaGrams: number | null = null;
  let weightVelocityGramsPerDay: number | null = null;
  let weightVelocityActualDays: number | null = null;

  if (latestWeightRow && prevWeightRow && latestWeightRow.daily_weight !== null && prevWeightRow.daily_weight !== null) {
    weightDeltaGrams = Math.round((latestWeightRow.daily_weight - prevWeightRow.daily_weight) * 1000);
  }

  const velocityResult = computeWeightVelocity(
    weightRows.map((r) => ({
      date: getGrowthRecordDate(r),
      weightKg: r.daily_weight as number,
    })),
    velocityDays
  );
  if (velocityResult) {
    weightVelocityGramsPerDay = velocityResult.gPerDay;
    weightVelocityActualDays = velocityResult.actualDays;
  }

  const ageMonthsForWeight = latestWeightRow
    ? getProfileAgeMonths(profile, `${getGrowthRecordDate(latestWeightRow)}T12:00:00`)
    : null;
  const weightPercentile =
    latestWeightKg !== null && ageMonthsForWeight !== null && profile?.type === 'baby'
      ? calculatePercentile(latestWeightKg, ageMonthsForWeight, 'weight', profile.gender).percentile
      : null;

  const latestLengthRow = lengthRows[lengthRows.length - 1];
  const prevLengthRow = lengthRows.length >= 2 ? lengthRows[lengthRows.length - 2] : undefined;
  const profileBirthLength =
    profile?.type === 'baby' &&
    typeof profile.birthLengthCm === 'number' &&
    Number.isFinite(profile.birthLengthCm) &&
    profile.birthLengthCm > 0
      ? profile.birthLengthCm
      : null;

  const lengthIsFromBirth = !latestLengthRow && profileBirthLength !== null;
  const latestLengthCm = latestLengthRow?.daily_length ?? profileBirthLength ?? null;
  const latestLengthDate = latestLengthRow
    ? getGrowthRecordDate(latestLengthRow)
    : lengthIsFromBirth && profile?.dateOfEvent
      ? profile.dateOfEvent.slice(0, 10)
      : null;
  const lengthDeltaCm =
    latestLengthRow && prevLengthRow && latestLengthRow.daily_length !== null && prevLengthRow.daily_length !== null
      ? Math.round((latestLengthRow.daily_length - prevLengthRow.daily_length) * 10) / 10
      : latestLengthRow && latestLengthRow.daily_length !== null && profileBirthLength !== null
        ? Math.round((latestLengthRow.daily_length - profileBirthLength) * 10) / 10
        : null;

  const ageMonthsForLength = latestLengthRow
    ? getProfileAgeMonths(profile, `${getGrowthRecordDate(latestLengthRow)}T12:00:00`)
    : lengthIsFromBirth
      ? 0
      : null;
  const lengthPercentile =
    latestLengthCm !== null && ageMonthsForLength !== null && profile?.type === 'baby'
      ? calculatePercentile(latestLengthCm, ageMonthsForLength, 'length', profile.gender).percentile
      : null;

  const latestTempRow = tempRows[tempRows.length - 1];
  const latestTempC = latestTempRow?.temperature ?? null;
  const latestTempDate = latestTempRow ? getGrowthRecordDate(latestTempRow) : null;
  const tempClass = latestTempC !== null ? classifyTemperature(latestTempC) : null;

  const tempValues = tempRows.map((r) => r.temperature as number);
  const minTempC = tempValues.length > 0 ? Math.min(...tempValues) : null;
  const maxTempC = tempValues.length > 0 ? Math.max(...tempValues) : null;
  const feverEpisodes = tempValues.filter(
    (t) => t >= APP_CONFIG.clinical.temperatureC.feverMinInclusive
  ).length;

  const insights: string[] = [];

  if (latestWeightKg !== null) {
    const pctText = weightPercentile !== null ? ` (~${weightPercentile}th ${getActiveGrowthStandard().short} percentile)` : '';
    if (weightDeltaGrams !== null) {
      const sign = weightDeltaGrams >= 0 ? '+' : '';
      const velText =
        weightVelocityGramsPerDay !== null
          ? ` (${weightVelocityGramsPerDay >= 0 ? '+' : ''}${weightVelocityGramsPerDay} g/day)`
          : '';
      insights.push(
        `Latest daily weight is ${UnitConverter.formatKgValue(latestWeightKg)} kg${pctText}, changing ${sign}${weightDeltaGrams} g since the prior entry${velText}.`
      );
    } else {
      insights.push(`Latest daily weight is ${UnitConverter.formatKgValue(latestWeightKg)} kg${pctText}.`);
    }
  }

  if (latestLengthCm !== null) {
    const pctText = lengthPercentile !== null ? ` (~${lengthPercentile}th ${getActiveGrowthStandard().short} percentile)` : '';
    if (lengthIsFromBirth) {
      insights.push(
        `Birth length is ${latestLengthCm.toFixed(1)} cm${pctText} (used until a newer length measurement is logged).`
      );
    } else {
      const deltaText =
        lengthDeltaCm !== null
          ? ` (${lengthDeltaCm >= 0 ? '+' : ''}${lengthDeltaCm} cm from previous)`
          : '';
      insights.push(`Latest recorded length is ${latestLengthCm.toFixed(1)} cm${pctText}${deltaText}.`);
    }
  }

  if (latestTempC !== null && tempClass) {
    insights.push(
      `Latest temperature is ${latestTempC.toFixed(1)}°C (${tempClass.fahrenheit}°F) — ${tempClass.label}. ${tempClass.guidance}`
    );
  }

  if (insights.length === 0) {
    insights.push(
      profile?.type === 'fetal'
        ? 'Log ultrasound scans or daily maternal/fetal check-ins to generate fetal growth trend interpretations.'
        : 'Log daily weight, length, or temperature entries to generate trend and WHO percentile interpretations.'
    );
  }

  return {
    totalRecords: records.length,
    latestWeightKg,
    latestWeightDate,
    weightDeltaGrams,
    weightVelocityGramsPerDay,
    weightVelocityLookbackDays: velocityResult?.lookbackDays ?? velocityDays,
    weightVelocityActualDays,
    weightPercentile,
    latestLengthCm,
    latestLengthDate,
    lengthDeltaCm,
    lengthPercentile,
    lengthIsFromBirth,
    latestTempC,
    latestTempDate,
    tempClass,
    minTempC,
    maxTempC,
    feverEpisodes,
    insights,
  };
}
