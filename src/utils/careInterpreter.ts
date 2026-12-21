import {
  APP_CONFIG,
  type DailySpanOption,
  type MilkFormulaConfig,
  type MonthlySpanOption,
  type RoutineChartGranularity,
  type WeeklySpanOption,
} from '../appConfig';
import { formatRecentDate } from './formatDate';
import { clampPerFeedRange, sanitizeFeedSizeLimits } from './feedSizeLimits';
import { calculatePercentile, UnitConverter, getActiveGrowthStandard } from '../data/growthStandards';
import { getAllProfileNumericIds } from '../lib/entriesStorage';
import {
  computeExactAgeFromBirth,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  parseCalendarDateUTC,
} from './ageCalculator';
import type {
  BabyMeasurement,
  ChildProfile,
  GrowthFormulaConfig,
  GrowthRecord,
  NoteRecord,
  RoutineRecord,
} from '../types';
import {
  computeSmoothedWeightTimeline,
  computeWeightVelocity,
  DEFAULT_GROWTH_FORMULA_CONFIG,
} from './growthSmoothing';
import { roundMl } from './mlAmount';
import { computeDailyMilkRange } from './milkTargets';

export type {
  DailySpanOption,
  MilkFormulaConfig,
  MonthlySpanOption,
  RoutineChartGranularity,
  WeeklySpanOption,
};

export function doesRecordMatchProfile(
  record: { profile_id?: string | number | null; name?: string | null } | null | undefined,
  profile: ChildProfile | undefined
): boolean {
  if (!profile) return true;
  if (!record) return false;

  const recordProfileId =
    record.profile_id !== null && record.profile_id !== undefined
      ? String(record.profile_id).trim()
      : '';
  if (recordProfileId) {
    const profileIdTrimmed = profile.id.trim();
    if (recordProfileId === profileIdTrimmed) return true;
    const numericCandidateIds = getAllProfileNumericIds(profileIdTrimmed);
    if (numericCandidateIds.some((id) => String(id) === recordProfileId)) return true;
    if (profileIdTrimmed === `profile-${recordProfileId}`) return true;
    const strippedRecord = recordProfileId.replace(/^profile-/i, '');
    const strippedProfile = profileIdTrimmed.replace(/^profile-/i, '');
    if (strippedRecord && strippedRecord === strippedProfile) return true;
    return false;
  }

  // Fallback for legacy rows created before profile_id was added
  const legacyName = (record.name ?? '').trim().toLowerCase();
  if (!legacyName) return false;
  const fullName = profile.name.trim().toLowerCase();
  const firstName = fullName.split(/\s+/)[0];
  return legacyName === fullName || (firstName.length > 0 && legacyName === firstName);
}

export function doesNoteMatchProfile(
  note: Pick<NoteRecord, 'profile_id'> | null | undefined,
  profile: ChildProfile | undefined
): boolean {
  if (!profile) return true;
  if (!note) return false;
  if (note.profile_id === null || note.profile_id === undefined) return true;
  const noteProfileNum = Number(note.profile_id);
  return getAllProfileNumericIds(profile.id).includes(noteProfileNum);
}

function formatCreatedAtLocalDate(iso: string): string {
  const parsed = new Date(iso);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return iso.slice(0, 10);
}

export function getGrowthRecordDate(record: GrowthRecord): string {
  if (record.date && /^\d{4}-\d{2}-\d{2}/.test(record.date)) {
    return record.date.slice(0, 10);
  }
  return formatCreatedAtLocalDate(record.created_at);
}

function parseOptionalPositiveMetric(value: number | null | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

export function mergeProfileGrowthMeasurements(
  profile: ChildProfile | undefined,
  babyMeasurements: BabyMeasurement[],
  growthRecords: GrowthRecord[]
): BabyMeasurement[] {
  if (!profile || profile.type !== 'baby') return babyMeasurements;

  // Recalculate exact age from birthday for all retrieved baby measurements when date is valid
  const mergedWithOrder: Array<{ item: BabyMeasurement; sortKey: string }> = babyMeasurements.map(
    (m, idx) => {
      const normalizedDate =
        m.date && /^\d{4}-\d{2}-\d{2}/.test(m.date) ? m.date.slice(0, 10) : m.date;
      const exact = computeExactAgeFromBirth(profile.dateOfEvent, normalizedDate);
      const item: BabyMeasurement = {
        ...m,
        date: normalizedDate,
        weightKg: parseOptionalPositiveMetric(m.weightKg),
        lengthCm: parseOptionalPositiveMetric(m.lengthCm),
        headCircumferenceCm: parseOptionalPositiveMetric(m.headCircumferenceCm),
        ageInDays: exact ? exact.totalDays : (m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH),
        ageInMonths: exact ? exact.exactMonths : m.ageInMonths,
        ageInWeeks: exact ? exact.exactWeeks : m.ageInWeeks,
      };
      return {
        item,
        sortKey: `${normalizedDate}T00:00:00-${String(idx).padStart(5, '0')}`,
      };
    }
  );

  const matchingGrowth = growthRecords
    .filter((g) => {
      const hasValidWeight = parseOptionalPositiveMetric(g.daily_weight) !== undefined;
      const hasValidLength = parseOptionalPositiveMetric(g.daily_length) !== undefined;
      if (!hasValidWeight && !hasValidLength) return false;
      return doesRecordMatchProfile(g, profile);
    })
    .sort((a, b) => {
      const aKey = `${getGrowthRecordDate(a)}T${a.time ?? a.created_at.slice(11, 19)}`;
      const bKey = `${getGrowthRecordDate(b)}T${b.time ?? b.created_at.slice(11, 19)}`;
      if (aKey !== bKey) return aKey.localeCompare(bKey);
      return a.id - b.id;
    });

  for (const g of matchingGrowth) {
    const dateStr = getGrowthRecordDate(g);
    const weightKg = parseOptionalPositiveMetric(g.daily_weight);
    const lengthCm = parseOptionalPositiveMetric(g.daily_length);
    if (weightKg === undefined && lengthCm === undefined) continue;

    const alreadyExists = mergedWithOrder.some(
      ({ item: m }) =>
        m.date.slice(0, 10) === dateStr &&
        (weightKg === undefined || m.weightKg === weightKg) &&
        (lengthCm === undefined || m.lengthCm === lengthCm)
    );
    if (alreadyExists) continue;

    const exact = computeExactAgeFromBirth(profile.dateOfEvent, dateStr);
    const totalDays = exact ? exact.totalDays : 0;
    const timeKey = g.time ? g.time.slice(0, 8).padEnd(8, ':00') : g.created_at.slice(11, 19);

    mergedWithOrder.push({
      item: {
        id: `supabase-growth-${g.id}`,
        profileId: profile.id,
        date: dateStr,
        ageInDays: totalDays,
        ageInMonths: totalDays / DAYS_PER_MONTH,
        ageInWeeks: totalDays / DAYS_PER_WEEK,
        weightKg,
        lengthCm,
        notes: g.remark ?? undefined,
        loggedBy: g.name ?? undefined,
      },
      sortKey: `${dateStr}T${timeKey}-${String(g.id).padStart(12, '0')}`,
    });
  }

  // If no length data exists in checkups or daily growth logs, include the profile's birth length
  const hasAnyLength = mergedWithOrder.some(
    ({ item: m }) => typeof m.lengthCm === 'number' && Number.isFinite(m.lengthCm) && m.lengthCm > 0
  );
  if (
    !hasAnyLength &&
    typeof profile.birthLengthCm === 'number' &&
    Number.isFinite(profile.birthLengthCm) &&
    profile.birthLengthCm > 0
  ) {
    const birthDateStr = profile.dateOfEvent?.slice(0, 10) || '';
    const existingBirthIdx = mergedWithOrder.findIndex(
      ({ item: m }) =>
        (m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH) === 0 ||
        (birthDateStr && m.date.slice(0, 10) === birthDateStr)
    );
    if (existingBirthIdx >= 0) {
      mergedWithOrder[existingBirthIdx] = {
        ...mergedWithOrder[existingBirthIdx],
        item: {
          ...mergedWithOrder[existingBirthIdx].item,
          lengthCm: profile.birthLengthCm,
        },
      };
    } else if (birthDateStr) {
      mergedWithOrder.push({
        item: {
          id: `profile-birth-length-${profile.id}`,
          profileId: profile.id,
          date: birthDateStr,
          ageInDays: 0,
          ageInMonths: 0,
          ageInWeeks: 0,
          lengthCm: profile.birthLengthCm,
          notes: 'Birth length (from profile)',
        },
        sortKey: `${birthDateStr}T00:00:00-00000`,
      });
    }
  }

  // If no weight data exists in checkups or daily growth logs, include the profile's birth weight
  const hasAnyWeight = mergedWithOrder.some(
    ({ item: m }) => typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 0
  );
  if (
    !hasAnyWeight &&
    typeof profile.birthWeightKg === 'number' &&
    Number.isFinite(profile.birthWeightKg) &&
    profile.birthWeightKg > 0
  ) {
    const birthDateStr = profile.dateOfEvent?.slice(0, 10) || '';
    const existingBirthIdx = mergedWithOrder.findIndex(
      ({ item: m }) =>
        (m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH) === 0 ||
        (birthDateStr && m.date.slice(0, 10) === birthDateStr)
    );
    if (existingBirthIdx >= 0) {
      mergedWithOrder[existingBirthIdx] = {
        ...mergedWithOrder[existingBirthIdx],
        item: {
          ...mergedWithOrder[existingBirthIdx].item,
          weightKg: profile.birthWeightKg,
        },
      };
    } else if (birthDateStr) {
      mergedWithOrder.push({
        item: {
          id: `profile-birth-weight-${profile.id}`,
          profileId: profile.id,
          date: birthDateStr,
          ageInDays: 0,
          ageInMonths: 0,
          ageInWeeks: 0,
          weightKg: profile.birthWeightKg,
          notes: 'Birth weight (from profile)',
        },
        sortKey: `${birthDateStr}T00:00:00-00000`,
      });
    }
  }

  // If no head circumference data exists in checkups, include the profile's birth head circumference
  const hasAnyHc = mergedWithOrder.some(
    ({ item: m }) =>
      typeof m.headCircumferenceCm === 'number' &&
      Number.isFinite(m.headCircumferenceCm) &&
      m.headCircumferenceCm > 0
  );
  if (
    !hasAnyHc &&
    typeof profile.birthHeadCircumferenceCm === 'number' &&
    Number.isFinite(profile.birthHeadCircumferenceCm) &&
    profile.birthHeadCircumferenceCm > 0
  ) {
    const birthDateStr = profile.dateOfEvent?.slice(0, 10) || '';
    const existingBirthIdx = mergedWithOrder.findIndex(
      ({ item: m }) =>
        (m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH) === 0 ||
        (birthDateStr && m.date.slice(0, 10) === birthDateStr)
    );
    if (existingBirthIdx >= 0) {
      mergedWithOrder[existingBirthIdx] = {
        ...mergedWithOrder[existingBirthIdx],
        item: {
          ...mergedWithOrder[existingBirthIdx].item,
          headCircumferenceCm: profile.birthHeadCircumferenceCm,
        },
      };
    } else if (birthDateStr) {
      mergedWithOrder.push({
        item: {
          id: `profile-birth-hc-${profile.id}`,
          profileId: profile.id,
          date: birthDateStr,
          ageInDays: 0,
          ageInMonths: 0,
          ageInWeeks: 0,
          headCircumferenceCm: profile.birthHeadCircumferenceCm,
          notes: 'Birth head circumference (from profile)',
        },
        sortKey: `${birthDateStr}T00:00:00-00000`,
      });
    }
  }

  return mergedWithOrder
    .sort((a, b) => {
      const aDays = a.item.ageInDays ?? a.item.ageInMonths * DAYS_PER_MONTH;
      const bDays = b.item.ageInDays ?? b.item.ageInMonths * DAYS_PER_MONTH;
      if (aDays !== bDays) return aDays - bDays;
      return a.sortKey.localeCompare(b.sortKey);
    })
    .map((entry) => entry.item);
}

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

export interface DailyFeedEntry {
  sortKey: string;
  time: string;
  ebmMl: number;
  formulaMl: number;
  totalMl: number;
  /** How long the feed took, in minutes (0 when not logged). Feed marks stretch over it. */
  durationMin?: number;
  /** Caregivers who logged the feeds in this session ("Logged by" in the bar tip). */
  loggedBy?: string[];
  /** Routine row ids merged into this feed (tap a Milk intake bar slice to edit them). */
  recordIds?: number[];
}

export interface DailyRoutineBucket {
  date: string;
  ebmMl: number;
  formulaMl: number;
  totalMl: number;
  feedCount: number;
  feedEntries: DailyFeedEntry[];
  /** Breastfeeds (latch, no millilitres): counted in feedCount but not in any mL total. */
  breastfeedCount: number;
  breastfeedMin: number;
  breastfeedEntries: { sortKey: string; time: string; durationMin: number }[];
  /** Feeds logged with only how long they took (no millilitres, not a latch): amount not known. */
  unmeasuredFeedEntries?: { sortKey: string; time: string; durationMin: number }[];
  totalDurationMin: number;
  avgDurationMin: number | null;
  wetDiapers: number;
  dirtyDiapers: number;
  mixedDiapers: number;
  totalDiapers: number;
  /**
   * Diapers with stool, by stool colour code ('Y', 'BR', ...). Key '' = stool with no colour
   * logged. Wet-only diapers are not in here. Drives the stool colour stacks on the Diapers trend.
   */
  stoolByColour: Record<string, number>;
}

export const DEFAULT_MILK_FORMULA: MilkFormulaConfig = APP_CONFIG.feeding.defaultMilkFormula;

export const MIN_MILK_TARGET_AGE_DAYS = APP_CONFIG.feeding.minMilkTargetAgeDays;

export function getAgeDaysOnDate(
  dateStr: string,
  birthDate?: string | null
): number | null {
  if (!birthDate) return null;
  const dateUtc = parseCalendarDateUTC(dateStr);
  const birthUtc = parseCalendarDateUTC(birthDate);
  if (dateUtc === null || birthUtc === null) return null;
  return Math.round((dateUtc - birthUtc) / APP_CONFIG.calendar.msPerDay);
}

export function isMilkTargetEligibleOnDate(
  dateStr: string,
  birthDate?: string | null
): boolean {
  const ageDays = getAgeDaysOnDate(dateStr, birthDate);
  if (ageDays === null) return true;
  return ageDays >= MIN_MILK_TARGET_AGE_DAYS;
}

export interface RoutineInterpretation {
  activeDateLabel: string;
  isToday: boolean;
  todayBucket: DailyRoutineBucket;
  sevenDayAvgMl: number | null;
  ebmSharePct: number;
  formulaSharePct: number;
  avgMlPerFeed: number | null;
  milkTargetEligible: boolean;
  focusAgeDays: number | null;
  minRateMlPerKg: number;
  maxRateMlPerKg: number;
  effectiveTargetMlPerKg: number | null;
  estimatedTargetMl: number | null;
  targetMinMl: number | null;
  targetMaxMl: number | null;
  perFeedMinMl: number | null;
  perFeedMaxMl: number | null;
  /** The user's minimum and maximum feed size (mL) from the milk formula settings; null = not set. */
  minFeedSettingMl: number | null;
  maxFeedSettingMl: number | null;
  /** Suggested mL per feed: the baby's own recent median kept inside the per-feed range, else the target share. */
  recommendedFeedMl: number | null;
  recommendedFeedSource: 'own' | 'target' | null;
  /** Daily target divided by feeds a day. */
  targetFeedMl: number | null;
  /** 'toddler': flat daily range by age instead of weight × mL per kg. */
  dailyTargetSource: 'weight' | 'toddler';
  /** True when the daily min, target or max was held at the daily cap (feeding.maxDailyMilkMl). */
  dailyTargetCapped: boolean;
  /** Median of recent bottle-only feeds (mL), before clamping; null with too few feeds. */
  ownMedianFeedMl: number | null;
  /** Feeds a day from the milk formula settings, used for the per-feed amount and timing cadence. */
  feedsPerDay: number;
  targetProgressPct: number | null;
  lastFeedLabel: string | null;
  dailySeries: DailyRoutineBucket[];
  insights: string[];
}



export interface BoxPlotStats {
  count: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean: number;
  total: number;
}

export interface RoutinePeriodBoxPlotBucket {
  key: string;
  label: string;
  rangeLabel: string;
  daysWithFeeds: number;
  daysWithDiapers: number;
  milkStats: BoxPlotStats | null;
  diaperStats: BoxPlotStats | null;
  ebmTotalMl: number;
  formulaTotalMl: number;
  avgFeedsPerDay: number | null;
  wetTotal: number;
  mixedTotal: number;
  dirtyTotal: number;
  avgWetPerDay: number | null;
}

export function getRoutineRecordDate(record: RoutineRecord): string {
  if (record.date && /^\d{4}-\d{2}-\d{2}/.test(record.date)) {
    return record.date.slice(0, 10);
  }
  return record.created_at.slice(0, 10);
}

export const STOOL_TYPE_OPTIONS = APP_CONFIG.diaper.stoolTypeOptions;

export const FEEDING_METHOD_OPTIONS = APP_CONFIG.feeding.methodOptions;

export type FeedingMethodValue = (typeof FEEDING_METHOD_OPTIONS)[number]['value'];

export function normalizeFeedingMethod(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'bottle' || lower.includes('bottle')) return 'bottle';
  if (
    lower === 'latch' ||
    lower.includes('latch') ||
    lower === 'breast' ||
    lower === 'breastfeed' ||
    lower === 'breastfeeding' ||
    lower === 'nursing' ||
    lower === 'direct'
  ) {
    return 'latch';
  }
  if (lower === 'cup' || lower.includes('cup')) return 'cup';
  if (lower === 'stringe' || lower === 'syringe' || lower.includes('stringe') || lower.includes('syringe')) {
    return 'stringe';
  }
  return trimmed;
}

export function formatFeedingMethodLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return '';
  const normalized = normalizeFeedingMethod(raw);
  const found = FEEDING_METHOD_OPTIONS.find((opt) => opt.value === normalized);
  if (found) return found.label;
  return raw.trim();
}

function parsePositiveMetric(value: number | string | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

/**
 * Auto-detect default feeding method from feeding inputs:
 * - EBM (mL) or Formula (mL) detected -> "bottle"
 * - Otherwise -> "" (a duration alone is how long the feed took, not a sign of breastfeeding;
 *   only a method the user picks, or a Nursing latch session, makes a feed a breastfeed)
 */
export function detectDefaultFeedingMethod(params: {
  ebmMl?: number | string | null;
  formulaMl?: number | string | null;
  feedDurationMin?: number | string | null;
}): FeedingMethodValue | '' {
  const hasEbm = parsePositiveMetric(params.ebmMl) > 0;
  const hasFormula = parsePositiveMetric(params.formulaMl) > 0;

  if (hasEbm || hasFormula) return 'bottle';
  return '';
}

export function normalizeRoutineTimeHHMM(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const DEFAULT_DIAPER_LOAD = APP_CONFIG.diaper.defaultLoad;

export type StoolTypeCode = (typeof STOOL_TYPE_OPTIONS)[number]['code'];

export interface ParsedStoolValue {
  type: StoolTypeCode | '';
  custom: string;
}

export function parseStoolValue(raw: string | null | undefined): ParsedStoolValue {
  if (!raw || !raw.trim()) {
    return { type: '', custom: '' };
  }
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  let type: StoolTypeCode | '' = '';
  if (/\bp\b/i.test(trimmed) || lower.includes('pale') || lower.includes('white') || lower.includes('clay')) {
    type = 'P';
  } else if (/\bbl\b/i.test(trimmed) || lower.includes('black')) {
    type = 'BL';
  } else if (/\bbr\b/i.test(trimmed) || lower.includes('brown')) {
    type = 'BR';
  } else if (/\br\b/i.test(trimmed) || /\bred\b/i.test(lower) || lower.includes('bloody')) {
    type = 'R';
  } else if (
    /\bgy\b/i.test(trimmed) ||
    lower.includes('greenish yellow') ||
    lower.includes('green-yellow') ||
    lower.includes('green yellow')
  ) {
    type = 'GY';
  } else if (/\bm\b/i.test(trimmed) || lower.includes('meconium')) {
    type = 'M';
  } else if (/\bg\b/i.test(trimmed) || lower.includes('greenish') || /\bgreen\b/i.test(lower)) {
    type = 'G';
  } else if (/\by\b/i.test(trimmed) || lower.includes('yellow')) {
    type = 'Y';
  }

  if (type) {
    return { type, custom: '' };
  }

  const strippedCount = trimmed.replace(/\b(?:\d+\s*x|x\s*\d+)\b/gi, '').trim();
  return { type: '', custom: strippedCount || trimmed };
}

export function normalizeStoolValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const parsed = parseStoolValue(trimmed);
  return parsed.type || parsed.custom;
}

export function parseDiaperLoadCount(raw: unknown, fallback = 1): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const match = trimmed.match(/(?:^|\b)(?:x\s*(\d+)|(\d+)\s*x|(\d+))(?:\b|$)/i);
  if (!match) return fallback;
  const parsed = Number(match[1] || match[2] || match[3]);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : fallback;
}

/** On-screen diaper load: "×2" (H9). Imports and AI prompts keep formatDiaperLoad's "x2". */
export function formatDiaperLoadText(count: number): string {
  return formatDiaperLoad(count).replace(/^x/, '×');
}

export function formatDiaperLoad(count: number): string {
  const safe = Number.isFinite(count) && count >= 1 ? Math.round(count) : 1;
  return `x${safe}`;
}

export function getDiaperLoadBadgeClass(raw: unknown): string {
  const count = parseDiaperLoadCount(raw, 1);
  if (count <= 1) {
    return 'text-emerald-700 dark:text-emerald-300 [text-shadow:0_0_10px_rgba(16,185,129,0.55)] dark:[text-shadow:0_0_12px_rgba(52,211,153,0.75)]';
  }
  if (count === 2) {
    return 'text-sky-700 dark:text-sky-300 [text-shadow:0_0_10px_rgba(14,165,233,0.6)] dark:[text-shadow:0_0_12px_rgba(56,189,248,0.8)]';
  }
  if (count === 3) {
    return 'text-amber-700 dark:text-amber-300 [text-shadow:0_0_10px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_12px_rgba(251,191,36,0.85)]';
  }
  if (count === 4) {
    return 'text-orange-700 dark:text-orange-300 [text-shadow:0_0_10px_rgba(249,115,22,0.65)] dark:[text-shadow:0_0_12px_rgba(251,146,60,0.85)]';
  }
  return 'text-rose-700 dark:text-rose-300 [text-shadow:0_0_10px_rgba(244,63,94,0.65)] dark:[text-shadow:0_0_12px_rgba(251,113,133,0.85)]';
}

export function getFeedingMethodBadgeClass(raw: string | null | undefined): string {
  const normalized = normalizeFeedingMethod(raw);
  switch (normalized) {
    case 'bottle':
      return 'text-sky-700 dark:text-sky-300 [text-shadow:0_0_10px_rgba(14,165,233,0.6)] dark:[text-shadow:0_0_12px_rgba(56,189,248,0.8)]';
    case 'latch':
      return 'text-rose-700 dark:text-rose-300 [text-shadow:0_0_10px_rgba(244,63,94,0.6)] dark:[text-shadow:0_0_12px_rgba(251,113,133,0.8)]';
    case 'cup':
      return 'text-violet-700 dark:text-violet-300 [text-shadow:0_0_10px_rgba(139,92,246,0.6)] dark:[text-shadow:0_0_12px_rgba(167,139,250,0.85)]';
    case 'stringe':
      return 'text-teal-700 dark:text-teal-300 [text-shadow:0_0_10px_rgba(20,184,166,0.6)] dark:[text-shadow:0_0_12px_rgba(45,212,191,0.8)]';
    default:
      return 'text-indigo-700 dark:text-indigo-300 [text-shadow:0_0_10px_rgba(99,102,241,0.6)] dark:[text-shadow:0_0_12px_rgba(129,140,248,0.8)]';
  }
}

export function getDiaperBadgeClass(diaper: string | null | undefined): string {
  const kind = classifyDiaperValue(diaper ?? null);
  switch (kind) {
    case 'wet':
      return 'text-blue-700 dark:text-blue-300 [text-shadow:0_0_10px_rgba(59,130,246,0.6)] dark:[text-shadow:0_0_12px_rgba(96,165,250,0.85)]';
    case 'dirty':
      return 'text-amber-700 dark:text-amber-300 [text-shadow:0_0_10px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_12px_rgba(251,191,36,0.85)]';
    case 'mixed':
      return 'text-purple-700 dark:text-purple-300 [text-shadow:0_0_10px_rgba(168,85,247,0.6)] dark:[text-shadow:0_0_12px_rgba(192,132,252,0.85)]';
    default:
      return 'text-stone-600 dark:text-stone-300 [text-shadow:0_0_8px_rgba(120,113,108,0.35)] dark:[text-shadow:0_0_10px_rgba(168,162,158,0.45)]';
  }
}

/** Plain word for a stool value ('Y' becomes 'Yellow'); free text is returned as typed. */
export function formatStoolWord(raw: string | null | undefined): string {
  const parsed = parseStoolValue(raw);
  if (parsed.type) return APP_CONFIG.diaper.stoolTypeWords[parsed.type] ?? parsed.type;
  return parsed.custom;
}

/** True when the stool value is one the doctor should hear about (pale, red, black). */
export function isStoolWarning(raw: string | null | undefined): boolean {
  const parsed = parseStoolValue(raw);
  return Boolean(parsed.type) && APP_CONFIG.diaper.stoolWarningCodes.includes(parsed.type);
}

export function getStoolBadgeClass(raw: string | null | undefined): string {
  const parsed = parseStoolValue(raw);
  switch (parsed.type) {
    case 'BR':
      return 'text-amber-800 dark:text-amber-300';
    case 'P':
    case 'R':
    case 'BL':
      return 'text-red-700 dark:text-red-300 underline decoration-dotted';
    case 'M':
      return 'text-zinc-800 dark:text-zinc-200 [text-shadow:0_0_10px_rgba(63,63,70,0.55)] dark:[text-shadow:0_0_12px_rgba(212,212,216,0.65)]';
    case 'G':
      return 'text-green-700 dark:text-green-300 [text-shadow:0_0_10px_rgba(34,197,94,0.6)] dark:[text-shadow:0_0_12px_rgba(74,222,128,0.8)]';
    case 'GY':
      return 'text-lime-700 dark:text-lime-300 [text-shadow:0_0_10px_rgba(132,204,22,0.65)] dark:[text-shadow:0_0_12px_rgba(163,230,53,0.85)]';
    case 'Y':
      return 'text-yellow-700 dark:text-yellow-300 [text-shadow:0_0_10px_rgba(234,179,8,0.7)] dark:[text-shadow:0_0_12px_rgba(250,204,21,0.85)]';
    default:
      return 'text-orange-700 dark:text-orange-300 [text-shadow:0_0_10px_rgba(249,115,22,0.6)] dark:[text-shadow:0_0_12px_rgba(251,146,60,0.8)]';
  }
}

export function normalizeDiaperLoad(raw: unknown, fallback = ''): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return formatDiaperLoad(raw);
  }
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const match = raw.trim().match(/(?:^|\b)(?:x\s*(\d+)|(\d+)\s*x|(\d+))(?:\b|$)/i);
  if (!match) return fallback;
  const parsed = Number(match[1] || match[2] || match[3]);
  return Number.isFinite(parsed) && parsed >= 1 ? formatDiaperLoad(parsed) : fallback;
}

export function extractDiaperLoadFromText(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const match = raw.trim().match(/\b(?:x\s*(\d+)|(\d+)\s*x)\b/i);
  if (!match) return '';
  const parsed = Number(match[1] || match[2]);
  return Number.isFinite(parsed) && parsed >= 1 ? formatDiaperLoad(parsed) : '';
}

export function classifyDiaperValue(diaper: string | null): 'wet' | 'dirty' | 'mixed' | 'other' | null {
  if (!diaper) return null;
  const val = diaper.trim().toLowerCase();
  if (!val || val === 'none' || val === '-' || val === 'dry') return 'other';

  const hasWet = /\b(wet|pee|urine|u|w)\b/.test(val) || val.includes('wet') || val.includes('pee');
  const hasDirty =
    /\b(dirty|poop|poo|stool|bm|soiled|d|p)\b/.test(val) ||
    val.includes('poop') ||
    val.includes('dirty') ||
    val.includes('stool');
  const isMixed = val.includes('mix') || val.includes('both') || (hasWet && hasDirty);

  if (isMixed) return 'mixed';
  if (hasWet) return 'wet';
  if (hasDirty) return 'dirty';
  return 'other';
}

function emptyBucket(date: string): DailyRoutineBucket {
  return {
    date,
    ebmMl: 0,
    formulaMl: 0,
    totalMl: 0,
    feedCount: 0,
    feedEntries: [],
    breastfeedCount: 0,
    breastfeedMin: 0,
    breastfeedEntries: [],
    totalDurationMin: 0,
    avgDurationMin: null,
    wetDiapers: 0,
    dirtyDiapers: 0,
    mixedDiapers: 0,
    totalDiapers: 0,
    stoolByColour: {},
  };
}

function formatLocalDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDateYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date();
  }
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export const FEED_SESSION_MERGE_GAP_MIN = APP_CONFIG.feeding.sessionMergeGapMin;
const FEED_SESSION_MERGE_GAP_MS = FEED_SESSION_MERGE_GAP_MIN * 60_000;

export interface ClusteredFeedSession {
  startMs: number | null;
  lastRawMs: number | null;
  dateKey: string;
  time: string;
  ebmMl: number;
  formulaMl: number;
  totalMl: number;
  durationMin: number;
  recordCount: number;
  sortKey: string;
  /** True when the session holds a breastfeed: a record whose feeding method is latch (picked
   *  in the form, or a Nursing latch session). A duration alone never makes a breastfeed. */
  hasBreastfeed: boolean;
  /** True when the session holds a feed with minutes but no millilitres (amount not known):
   *  a breastfeed, or a feed logged with only how long it took. Amount maths leaves these out. */
  hasUnmeasuredFeed: boolean;
  /** Caregiver name of each record merged into the session (empty names left out). */
  loggedBy?: string[];
  /** Ids of the routine rows merged into the session, oldest first. */
  recordIds: number[];
}

function formatLocalHHMMFromDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Clusters consecutive feed records logged within APP_CONFIG.feeding.sessionMergeGapMin (<= gap)
 * into a single feeding session anchored at the session's start time and date.
 */
export function clusterFeedSessions(records: RoutineRecord[]): ClusteredFeedSession[] {
  interface RawFeedEvent {
    ts: number;
    ebmMl: number;
    formulaMl: number;
    durationMin: number;
    isLatch: boolean;
    createdAt: string;
    id: number;
    name: string;
  }

  const timedEvents: RawFeedEvent[] = [];
  const untimedSessions: ClusteredFeedSession[] = [];

  for (const r of records) {
    const ebmMl = Math.max(0, r.emb_mL ?? 0);
    const formulaMl = Math.max(0, r.formula_mL ?? 0);
    const durationMin = Math.max(0, r.feed_duration_min ?? 0);
    const totalMl = roundMl(ebmMl + formulaMl);
    if (totalMl <= 0 && durationMin <= 0) continue;

    const isLatch = normalizeFeedingMethod(r.feeding_method) === 'latch';
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts !== null) {
      timedEvents.push({
        ts,
        ebmMl,
        formulaMl,
        durationMin,
        isLatch,
        createdAt: r.created_at || '',
        id: r.id,
        name: (r.name ?? '').trim(),
      });
    } else {
      const dateKey = getRoutineRecordDate(r);
      const fallbackTime =
        normalizeRoutineTimeHHMM(r.time) || (r.created_at ? r.created_at.slice(11, 16) : '');
      untimedSessions.push({
        startMs: null,
        lastRawMs: null,
        dateKey,
        time: fallbackTime,
        ebmMl,
        formulaMl,
        totalMl,
        durationMin,
        recordCount: 1,
        recordIds: [r.id],
        hasBreastfeed: isLatch,
        hasUnmeasuredFeed: totalMl <= 0 && durationMin > 0,
        ...((r.name ?? '').trim() ? { loggedBy: [(r.name ?? '').trim()] } : {}),
        sortKey: `9999999999999999|${dateKey}|${fallbackTime || '99:99'}|${r.created_at || ''}|${String(r.id).padStart(10, '0')}`,
      });
    }
  }

  timedEvents.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
    return a.id - b.id;
  });

  const sessions: ClusteredFeedSession[] = [];
  let prevRawTs: number | null = null;

  for (const ev of timedEvents) {
    if (prevRawTs === null || ev.ts - prevRawTs > FEED_SESSION_MERGE_GAP_MS) {
      const startDate = new Date(ev.ts);
      const dateKey = formatLocalDateYMD(startDate);
      const time = formatLocalHHMMFromDate(startDate);
      sessions.push({
        startMs: ev.ts,
        lastRawMs: ev.ts,
        dateKey,
        time,
        ebmMl: ev.ebmMl,
        formulaMl: ev.formulaMl,
        totalMl: roundMl(ev.ebmMl + ev.formulaMl),
        durationMin: ev.durationMin,
        recordCount: 1,
        recordIds: [ev.id],
        hasBreastfeed: ev.isLatch,
        hasUnmeasuredFeed: ev.ebmMl + ev.formulaMl <= 0 && ev.durationMin > 0,
        ...(ev.name ? { loggedBy: [ev.name] } : {}),
        sortKey: `${String(ev.ts).padStart(16, '0')}|${String(ev.id).padStart(10, '0')}`,
      });
    } else {
      const current = sessions[sessions.length - 1];
      current.ebmMl = roundMl(current.ebmMl + ev.ebmMl);
      current.formulaMl = roundMl(current.formulaMl + ev.formulaMl);
      current.totalMl = roundMl(current.totalMl + ev.ebmMl + ev.formulaMl);
      current.durationMin += ev.durationMin;
      current.recordCount += 1;
      current.recordIds.push(ev.id);
      if (ev.isLatch) current.hasBreastfeed = true;
      if (ev.ebmMl + ev.formulaMl <= 0 && ev.durationMin > 0) current.hasUnmeasuredFeed = true;
      if (ev.name) current.loggedBy = [...(current.loggedBy ?? []), ev.name];
      current.lastRawMs = ev.ts;
    }
    prevRawTs = ev.ts;
  }

  return [...sessions, ...untimedSessions];
}

/**
 * Adds latch sessions from the Nursing tab as breastfeeds (duration, no millilitres) so Routine
 * and Overview count every feed. A latch that already has a Routine "latch" row within the
 * feed merge gap (the Nursing "also log to Routine" copy) is skipped, so nothing counts twice.
 * The extra rows are for calculations only (negative ids); they are never saved or listed.
 */
export function withNursingLatchFeeds(
  records: RoutineRecord[],
  sessions: { sessionType: string; date: string; time: string; durationMin: number; id: string }[]
): RoutineRecord[] {
  const latchRowTimes: number[] = [];
  for (const r of records) {
    const method = (r.feeding_method ?? '').toLowerCase();
    if (!method.includes('latch')) continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts !== null) latchRowTimes.push(ts);
  }
  const extra: RoutineRecord[] = [];
  let syntheticId = -1;
  for (const s of sessions) {
    if (s.sessionType !== 'latch' || !s.date || !(s.durationMin > 0)) continue;
    const time = (s.time || '').slice(0, 5);
    const row: RoutineRecord = {
      id: syntheticId--,
      created_at: '',
      profile_id: null,
      date: s.date,
      time: time ? `${time}:00` : null,
      emb_mL: null,
      formula_mL: null,
      diaper: null,
      'diaper load': null,
      stool: null,
      name: null,
      remark: null,
      feed_duration_min: Math.round(s.durationMin),
      feeding_method: 'latch',
    };
    const ts = parseRoutineRecordLocalTimestamp(row);
    if (ts !== null && latchRowTimes.some((t) => Math.abs(t - ts) <= FEED_SESSION_MERGE_GAP_MS)) continue;
    extra.push(row);
  }
  return extra.length > 0 ? [...records, ...extra] : records;
}

export function buildDailyRoutineBucketMap(records: RoutineRecord[]): Map<string, DailyRoutineBucket> {
  const bucketMap = new Map<string, DailyRoutineBucket>();

  // 1. Aggregate diaper outputs per calendar date (independent of feed session merging)
  for (const r of records) {
    const dateKey = getRoutineRecordDate(r);
    const bucket = bucketMap.get(dateKey) ?? emptyBucket(dateKey);

    const diaperKind = classifyDiaperValue(r.diaper);
    const hasStool = Boolean(r.stool && r.stool.trim().length > 0);
    let hasDiaper = false;
    if (diaperKind === 'wet') {
      if (hasStool) {
        bucket.mixedDiapers += 1;
      } else {
        bucket.wetDiapers += 1;
      }
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (diaperKind === 'dirty') {
      bucket.dirtyDiapers += 1;
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (diaperKind === 'mixed') {
      bucket.mixedDiapers += 1;
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (r.diaper && r.diaper.trim().length > 0 && r.diaper.trim().toLowerCase() !== 'dry') {
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (hasStool) {
      bucket.dirtyDiapers += 1;
      bucket.totalDiapers += 1;
      hasDiaper = true;
    }

    // Stool colour for the trend stacks: a logged colour always counts; a dirty or mixed
    // diaper without one counts as "colour not logged".
    if (hasDiaper) {
      const stoolCode = parseStoolValue(r.stool).type;
      if (stoolCode || hasStool || diaperKind === 'dirty' || diaperKind === 'mixed') {
        bucket.stoolByColour[stoolCode] = (bucket.stoolByColour[stoolCode] ?? 0) + 1;
      }
    }

    if (hasDiaper || bucketMap.has(dateKey)) {
      bucketMap.set(dateKey, bucket);
    }
  }

  // 2. Aggregate merged 60-minute feed sessions into their session start date
  const feedSessions = clusterFeedSessions(records);
  for (const session of feedSessions) {
    const bucket = bucketMap.get(session.dateKey) ?? emptyBucket(session.dateKey);

    bucket.ebmMl = roundMl(bucket.ebmMl + session.ebmMl);
    bucket.formulaMl = roundMl(bucket.formulaMl + session.formulaMl);
    bucket.totalMl = roundMl(bucket.totalMl + session.totalMl);
    bucket.feedCount += 1;

    // Only a latch feed is a breastfeed; a duration alone is just how long a feed took.
    if (!session.hasBreastfeed && session.totalMl <= 0 && session.durationMin > 0) {
      (bucket.unmeasuredFeedEntries ??= []).push({
        sortKey: session.sortKey,
        time: session.time,
        durationMin: session.durationMin,
      });
    }
    if (session.hasBreastfeed && session.totalMl <= 0 && session.durationMin > 0) {
      bucket.breastfeedCount += 1;
      bucket.breastfeedMin += session.durationMin;
      bucket.breastfeedEntries.push({
        sortKey: session.sortKey,
        time: session.time,
        durationMin: session.durationMin,
      });
    }
    if (session.totalMl > 0) {
      bucket.feedEntries.push({
        sortKey: session.sortKey,
        time: session.time,
        ebmMl: session.ebmMl,
        formulaMl: session.formulaMl,
        totalMl: session.totalMl,
        durationMin: session.durationMin,
        ...(session.loggedBy ? { loggedBy: session.loggedBy } : {}),
        recordIds: session.recordIds,
      });
    }
    if (session.durationMin > 0) {
      bucket.totalDurationMin += session.durationMin;
    }

    bucketMap.set(session.dateKey, bucket);
  }

  for (const bucket of bucketMap.values()) {
    bucket.feedEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    bucket.breastfeedEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    bucket.avgDurationMin =
      bucket.feedCount > 0 && bucket.totalDurationMin > 0
        ? Math.round(bucket.totalDurationMin / bucket.feedCount)
        : null;
  }

  return bucketMap;
}

function interpolateQuantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

export function computeBoxPlotStats(values: number[]): BoxPlotStats | null {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  const total = sorted.reduce((sum, v) => sum + v, 0);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    count: sorted.length,
    min: round1(sorted[0]),
    q1: round1(interpolateQuantile(sorted, 0.25)),
    median: round1(interpolateQuantile(sorted, 0.5)),
    q3: round1(interpolateQuantile(sorted, 0.75)),
    max: round1(sorted[sorted.length - 1]),
    mean: round1(total / sorted.length),
    total: round1(total),
  };
}

function resolveRoutineFocusDate(bucketMap: Map<string, DailyRoutineBucket>, explicitFocus?: string): string {
  if (explicitFocus) return explicitFocus;
  const todayStr = formatLocalDateYMD(new Date());
  if (bucketMap.has(todayStr)) return todayStr;
  const allDatesDesc = Array.from(bucketMap.keys()).sort((a, b) => b.localeCompare(a));
  return allDatesDesc[0] ?? todayStr;
}

export function buildDailyRoutineSeries(
  records: RoutineRecord[],
  span: DailySpanOption = 7,
  focusDate?: string
): DailyRoutineBucket[] {
  const bucketMap = buildDailyRoutineBucketMap(records);
  const endDateStr = resolveRoutineFocusDate(bucketMap, focusDate);
  const endDate = parseLocalDateYMD(endDateStr);

  let totalDays: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      totalDays = 7;
    } else {
      const startDate = parseLocalDateYMD(allDatesAsc[0]);
      const diff = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
      totalDays = Math.max(7, Math.min(365, diff));
    }
  } else {
    totalDays = Math.max(1, span);
  }

  const series: DailyRoutineBucket[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(endDate);
    d.setDate(d.getDate() - i);
    const key = formatLocalDateYMD(d);
    series.push(bucketMap.get(key) ?? emptyBucket(key));
  }
  return series;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getMondayOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

export function buildWeeklyRoutineBoxPlots(
  records: RoutineRecord[],
  span: WeeklySpanOption = 4,
  focusDate?: string
): RoutinePeriodBoxPlotBucket[] {
  const bucketMap = buildDailyRoutineBucketMap(records);
  const endDateStr = resolveRoutineFocusDate(bucketMap, focusDate);
  const endMonday = getMondayOfWeek(parseLocalDateYMD(endDateStr));

  let weekCount: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      weekCount = 4;
    } else {
      const startMonday = getMondayOfWeek(parseLocalDateYMD(allDatesAsc[0]));
      const diffWeeks = Math.round((endMonday.getTime() - startMonday.getTime()) / (7 * 86_400_000)) + 1;
      weekCount = Math.max(4, Math.min(52, diffWeeks));
    }
  } else {
    weekCount = Math.max(1, span);
  }

  const periods: RoutinePeriodBoxPlotBucket[] = [];

  for (let w = weekCount - 1; w >= 0; w--) {
    const start = new Date(endMonday);
    start.setDate(start.getDate() - w * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);

    const milkDailyValues: number[] = [];
    const diaperDailyValues: number[] = [];
    const feedCounts: number[] = [];
    const wetDailyValues: number[] = [];
    let ebmTotalMl = 0;
    let formulaTotalMl = 0;
    let wetTotal = 0;
    let mixedTotal = 0;
    let dirtyTotal = 0;

    const liveTodayStr = formatLocalDateYMD(new Date());

    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const d = new Date(start);
      d.setDate(d.getDate() + dayIdx);
      const dayKey = formatLocalDateYMD(d);
      // Exclude live current date (partial day) from weekly daily-total averages & distributions
      if (dayKey === liveTodayStr) continue;
      const bucket = bucketMap.get(dayKey);
      if (!bucket) continue;

      if (bucket.totalMl > 0) {
        milkDailyValues.push(bucket.totalMl);
        ebmTotalMl += bucket.ebmMl;
        formulaTotalMl += bucket.formulaMl;
      }
      if (bucket.feedCount > 0) {
        feedCounts.push(bucket.feedCount);
      }
      if (bucket.totalDiapers > 0) {
        diaperDailyValues.push(bucket.totalDiapers);
        wetTotal += bucket.wetDiapers;
        mixedTotal += bucket.mixedDiapers;
        dirtyTotal += bucket.dirtyDiapers;
        wetDailyValues.push(bucket.wetDiapers + bucket.mixedDiapers);
      }
    }

    const startLabel = `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}`;
    const endLabel = `${SHORT_MONTHS[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
    const key = formatLocalDateYMD(start);

    periods.push({
      key,
      label: startLabel,
      rangeLabel: `${startLabel} – ${endLabel}`,
      daysWithFeeds: milkDailyValues.length,
      daysWithDiapers: diaperDailyValues.length,
      milkStats: computeBoxPlotStats(milkDailyValues),
      diaperStats: computeBoxPlotStats(diaperDailyValues),
      ebmTotalMl,
      formulaTotalMl,
      avgFeedsPerDay:
        feedCounts.length > 0
          ? Math.round((feedCounts.reduce((s, n) => s + n, 0) / feedCounts.length) * 10) / 10
          : null,
      wetTotal,
      mixedTotal,
      dirtyTotal,
      avgWetPerDay:
        wetDailyValues.length > 0
          ? Math.round((wetDailyValues.reduce((s, n) => s + n, 0) / wetDailyValues.length) * 10) / 10
          : null,
    });
  }

  return periods;
}

export function buildMonthlyRoutineBoxPlots(
  records: RoutineRecord[],
  span: MonthlySpanOption = 6,
  focusDate?: string
): RoutinePeriodBoxPlotBucket[] {
  const bucketMap = buildDailyRoutineBucketMap(records);
  const endDateStr = resolveRoutineFocusDate(bucketMap, focusDate);
  const endDate = parseLocalDateYMD(endDateStr);
  const endYear = endDate.getFullYear();
  const endMonth = endDate.getMonth();

  let monthCount: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      monthCount = 3;
    } else {
      const startDate = parseLocalDateYMD(allDatesAsc[0]);
      const diffMonths =
        (endYear - startDate.getFullYear()) * 12 + (endMonth - startDate.getMonth()) + 1;
      monthCount = Math.max(3, Math.min(24, diffMonths));
    }
  } else {
    monthCount = Math.max(1, span);
  }

  const bucketsByMonth = new Map<string, DailyRoutineBucket[]>();
  for (const [dateKey, bucket] of bucketMap.entries()) {
    const ym = dateKey.slice(0, 7);
    const list = bucketsByMonth.get(ym) ?? [];
    list.push(bucket);
    bucketsByMonth.set(ym, list);
  }

  const startAnchor = new Date(endYear, endMonth - (monthCount - 1), 1, 12, 0, 0, 0);
  const spansMultipleYears = startAnchor.getFullYear() !== endYear;

  const periods: RoutinePeriodBoxPlotBucket[] = [];

  for (let m = monthCount - 1; m >= 0; m--) {
    const monthDate = new Date(endYear, endMonth - m, 1, 12, 0, 0, 0);
    const y = monthDate.getFullYear();
    const mo = monthDate.getMonth();
    const key = `${y}-${String(mo + 1).padStart(2, '0')}`;
    const monthBuckets = bucketsByMonth.get(key) ?? [];

    const milkDailyValues: number[] = [];
    const diaperDailyValues: number[] = [];
    const feedCounts: number[] = [];
    const wetDailyValues: number[] = [];
    let ebmTotalMl = 0;
    let formulaTotalMl = 0;
    let wetTotal = 0;
    let mixedTotal = 0;
    let dirtyTotal = 0;

    const liveTodayStr = formatLocalDateYMD(new Date());

    for (const bucket of monthBuckets) {
      // Exclude live current date (partial day) from monthly daily-total averages & distributions
      if (bucket.date === liveTodayStr) continue;
      if (bucket.totalMl > 0) {
        milkDailyValues.push(bucket.totalMl);
        ebmTotalMl += bucket.ebmMl;
        formulaTotalMl += bucket.formulaMl;
      }
      if (bucket.feedCount > 0) {
        feedCounts.push(bucket.feedCount);
      }
      if (bucket.totalDiapers > 0) {
        diaperDailyValues.push(bucket.totalDiapers);
        wetTotal += bucket.wetDiapers;
        mixedTotal += bucket.mixedDiapers;
        dirtyTotal += bucket.dirtyDiapers;
        wetDailyValues.push(bucket.wetDiapers + bucket.mixedDiapers);
      }
    }

    const label = spansMultipleYears
      ? `${SHORT_MONTHS[mo]} '${String(y).slice(-2)}`
      : SHORT_MONTHS[mo];

    periods.push({
      key,
      label,
      rangeLabel: `${FULL_MONTHS[mo]} ${y}`,
      daysWithFeeds: milkDailyValues.length,
      daysWithDiapers: diaperDailyValues.length,
      milkStats: computeBoxPlotStats(milkDailyValues),
      diaperStats: computeBoxPlotStats(diaperDailyValues),
      ebmTotalMl,
      formulaTotalMl,
      avgFeedsPerDay:
        feedCounts.length > 0
          ? Math.round((feedCounts.reduce((s, n) => s + n, 0) / feedCounts.length) * 10) / 10
          : null,
      wetTotal,
      mixedTotal,
      dirtyTotal,
      avgWetPerDay:
        wetDailyValues.length > 0
          ? Math.round((wetDailyValues.reduce((s, n) => s + n, 0) / wetDailyValues.length) * 10) / 10
          : null,
    });
  }

  return periods;
}

export interface ResolvedDailyWeight {
  weightKg: number;
  isExact: boolean;
}

/**
/**
 * Builds a date-indexed **smoothed weight** resolver for a profile by combining daily `growth`
 * logs, pediatric `babyMeasurements`, and birth weight, then applying the active smoothing
 * formula (`growthSmooth`, `growthDays` from `appConfig`) in WHO 2006 LMS Z-space.
 * - Exact date match -> returns that day's smoothed weight (`isExact: true`)
 * - Between two weigh-ins -> linearly interpolates smoothed weights by calendar days
 * - After latest weigh-in -> carries forward latest smoothed weight
 * - Before earliest weigh-in (on or after birth date) -> uses earliest smoothed weight
 */
export function buildDailyWeightResolver(
  growthRecords: GrowthRecord[] = [],
  babyMeasurements: BabyMeasurement[] = [],
  profile?: ChildProfile,
  growthFormulaConfig: GrowthFormulaConfig = DEFAULT_GROWTH_FORMULA_CONFIG
): (dateStr: string) => ResolvedDailyWeight | null {
  const birthDate =
    profile?.type === 'baby' && profile.dateOfEvent
      ? profile.dateOfEvent.slice(0, 10)
      : null;

  const scopedGrowth = profile
    ? growthRecords.filter((g) => doesRecordMatchProfile(g, profile))
    : growthRecords;

  const smoothedTimeline = computeSmoothedWeightTimeline(
    scopedGrowth,
    babyMeasurements,
    profile,
    growthFormulaConfig
  );

  const timeline = smoothedTimeline.points.map((p) => ({
    date: p.date,
    utc: parseLocalDateYMD(p.date).getTime(),
    weightKg: p.smoothedWeightKg,
  }));

  if (timeline.length === 0) {
    return () => null;
  }

  const exactMap = new Map(timeline.map((p) => [p.date, p.weightKg]));

  return (dateStr: string): ResolvedDailyWeight | null => {
    const clean = dateStr.slice(0, 10);
    const exact = exactMap.get(clean);
    if (exact !== undefined) {
      return { weightKg: exact, isExact: true };
    }

    if (birthDate && clean < birthDate) {
      return null;
    }

    const targetUtc = parseLocalDateYMD(clean).getTime();

    if (targetUtc < timeline[0].utc) {
      return { weightKg: timeline[0].weightKg, isExact: false };
    }

    const last = timeline[timeline.length - 1];
    if (targetUtc > last.utc) {
      return { weightKg: last.weightKg, isExact: false };
    }

    for (let i = 0; i < timeline.length - 1; i++) {
      const prev = timeline[i];
      const next = timeline[i + 1];
      if (targetUtc >= prev.utc && targetUtc <= next.utc) {
        const span = next.utc - prev.utc;
        if (span <= 0) return { weightKg: next.weightKg, isExact: false };
        const t = (targetUtc - prev.utc) / span;
        const interp = prev.weightKg + (next.weightKg - prev.weightKg) * t;
        return { weightKg: Math.round(interp * 1000) / 1000, isExact: false };
      }
    }

    return { weightKg: last.weightKg, isExact: false };
  };
}

export function interpretRoutineTable(
  records: RoutineRecord[],
  latestWeightKg: number | null,
  formulaConfig: MilkFormulaConfig = DEFAULT_MILK_FORMULA,
  birthDate?: string | null
): RoutineInterpretation {
  const todayStr = formatLocalDateYMD(new Date());
  const bucketMap = buildDailyRoutineBucketMap(records);

  const allDatesDesc = Array.from(bucketMap.keys()).sort((a, b) => b.localeCompare(a));
  const hasToday = bucketMap.has(todayStr);
  // Just after midnight nothing is logged yet today: still show today (a new, empty day), not
  // yesterday as if it were still running. Older gaps in logging keep showing the last day logged.
  const yesterdayStr = formatLocalDateYMD(
    new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - 1, 12)
  );
  const focusDate =
    hasToday || allDatesDesc[0] === yesterdayStr ? todayStr : allDatesDesc[0] ?? todayStr;
  const todayBucket = bucketMap.get(focusDate) ?? emptyBucket(focusDate);

  const focusAgeDays = getAgeDaysOnDate(focusDate, birthDate);
  const milkTargetEligible =
    focusAgeDays === null || focusAgeDays >= MIN_MILK_TARGET_AGE_DAYS;

  // Build 7-day series ending on focusDate
  const dailySeries = buildDailyRoutineSeries(records, 7, focusDate);

  // Exclude live current date (partial day) from multi-day average milk calculation
  const daysWithFeeds = dailySeries.filter((d) => d.date !== todayStr && d.totalMl > 0);
  const sevenDayAvgMl =
    daysWithFeeds.length > 0
      ? Math.round(daysWithFeeds.reduce((sum, d) => sum + d.totalMl, 0) / daysWithFeeds.length)
      : null;

  const ebmSharePct =
    todayBucket.totalMl > 0 ? Math.round((todayBucket.ebmMl / todayBucket.totalMl) * 100) : 0;
  const formulaSharePct =
    todayBucket.totalMl > 0 ? 100 - ebmSharePct : 0;
  // Average over feeds with millilitres only: breastfeeds and duration-only feeds have none.
  const bottleFeedCount = todayBucket.feedEntries.length;
  const avgMlPerFeed =
    bottleFeedCount > 0 && todayBucket.totalMl > 0
      ? Math.round(todayBucket.totalMl / bottleFeedCount)
      : null;

  // Weight-based milk intake formula: x to y mL/kg/day (defaults 150–200), target at z% in [x, y] (default 50%)
  // Applies from Day 6 onwards only.
  const rawMin = Number.isFinite(formulaConfig.minMlPerKg) && formulaConfig.minMlPerKg > 0
    ? formulaConfig.minMlPerKg
    : DEFAULT_MILK_FORMULA.minMlPerKg;
  const rawMax = Number.isFinite(formulaConfig.maxMlPerKg) && formulaConfig.maxMlPerKg > 0
    ? formulaConfig.maxMlPerKg
    : DEFAULT_MILK_FORMULA.maxMlPerKg;
  const lowRate = Math.min(rawMin, rawMax);
  const highRate = Math.max(rawMin, rawMax);
  // Feeds a day is the number in the milk formula settings, as set (6 included). The dynamic part
  // is the next feed's amount and time (computeNextFeedRecommendation), not this count.
  const feedsPerDay =
    Number.isFinite(formulaConfig.feedsPerDay) && formulaConfig.feedsPerDay > 0
      ? formulaConfig.feedsPerDay
      : DEFAULT_MILK_FORMULA.feedsPerDay;
  const allSessions = clusterFeedSessions(records);
  const clampedZ = Number.isFinite(formulaConfig.targetRangePct)
    ? Math.min(100, Math.max(0, formulaConfig.targetRangePct))
    : DEFAULT_MILK_FORMULA.targetRangePct;

  const hasValidWeight = latestWeightKg !== null && Number.isFinite(latestWeightKg) && latestWeightKg > 0;
  const effectiveTargetMlPerKg =
    Math.round((lowRate + (clampedZ / 100) * (highRate - lowRate)) * 10) / 10;

  const canComputeMilkTargets = hasValidWeight && milkTargetEligible;
  // Shared rules (daily cap, toddler range): src/utils/milkTargets.ts.
  const dailyRange = canComputeMilkTargets
    ? computeDailyMilkRange({
        weightKg: latestWeightKg as number,
        ageDays: focusAgeDays,
        minRateMlPerKg: lowRate,
        maxRateMlPerKg: highRate,
        targetPct: clampedZ,
      })
    : null;
  const targetMinMl = dailyRange ? dailyRange.minMl : null;
  const targetMaxMl = dailyRange ? dailyRange.maxMl : null;
  const estimatedTargetMl = dailyRange ? dailyRange.targetMl : null;

  // The user's minimum and maximum feed size are an additional clamp on the range (owner, Dec 21 2026).
  const feedSizeLimits = sanitizeFeedSizeLimits(formulaConfig);
  const perFeedRange = clampPerFeedRange(
    targetMinMl !== null ? Math.round(targetMinMl / feedsPerDay) : null,
    targetMaxMl !== null ? Math.round(targetMaxMl / feedsPerDay) : null,
    feedSizeLimits
  );
  const perFeedMinMl = perFeedRange.minMl;
  const perFeedMaxMl = perFeedRange.maxMl;
  const targetFeedMl =
    estimatedTargetMl !== null ? Math.round(estimatedTargetMl / feedsPerDay) : null;
  // What the baby actually drinks: median of recent bottle-only feeds (today left out),
  // kept inside the per-feed range so a few big or small feeds can't push it out of bounds.
  const ownCfg = APP_CONFIG.feeding.ownFeedAmount;
  const ownFromDate = formatLocalDateYMD(
    new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - ownCfg.lookbackDays, 12)
  );
  const ownAmounts = allSessions
    .filter((sn) => !sn.hasUnmeasuredFeed && sn.totalMl > 0 && sn.dateKey >= ownFromDate && sn.dateKey < todayStr)
    .map((sn) => sn.totalMl)
    .sort((a, b) => a - b);
  const ownMedianMl =
    ownAmounts.length >= ownCfg.minFeeds ? Math.round(interpolateQuantile(ownAmounts, 0.5)) : null;
  const recommendedFeedMl =
    targetFeedMl !== null && ownMedianMl !== null && perFeedMinMl !== null && perFeedMaxMl !== null
      ? Math.min(perFeedMaxMl, Math.max(perFeedMinMl, Math.round(ownMedianMl / 5) * 5))
      : targetFeedMl;
  const recommendedFeedSource: 'own' | 'target' | null =
    recommendedFeedMl === null ? null : targetFeedMl !== null && ownMedianMl !== null ? 'own' : 'target';

  const targetProgressPct =
    estimatedTargetMl && estimatedTargetMl > 0
      ? Math.min(200, Math.round((todayBucket.totalMl / estimatedTargetMl) * 100))
      : null;

  // Latest feeding session label (merged within 60-minute gap)
  const clusteredSessions = clusterFeedSessions(records);
  let lastFeedLabel: string | null = null;
  if (clusteredSessions.length > 0) {
    const timedSessions = clusteredSessions.filter((s) => s.startMs !== null);
    const latestSession =
      timedSessions.length > 0
        ? timedSessions[timedSessions.length - 1]
        : [...clusteredSessions].sort((a, b) =>
            `${b.dateKey}T${b.time}`.localeCompare(`${a.dateKey}T${a.time}`)
          )[0];
    const detailText =
      latestSession.totalMl > 0
        ? ` (${latestSession.totalMl} mL)`
        : latestSession.durationMin > 0
          ? ` (${latestSession.durationMin} min)`
          : '';
    lastFeedLabel = `${latestSession.dateKey} · ${latestSession.time || '—'}${detailText}`;
  }

  const insights: string[] = [];
  const effectiveWetCount = todayBucket.wetDiapers + todayBucket.mixedDiapers;

  if (todayBucket.totalMl > 0) {
    const dayPrefix = hasToday ? 'Today' : `On ${focusDate}`;
    const splitText =
      todayBucket.ebmMl > 0 && todayBucket.formulaMl > 0
        ? ` (${ebmSharePct}% EBM, ${formulaSharePct}% Formula)`
        : todayBucket.ebmMl > 0
          ? ' (100% EBM)'
          : ' (100% Formula)';
    insights.push(
      `${dayPrefix}'s total milk intake is ${todayBucket.totalMl} mL across ${todayBucket.feedCount} feed${todayBucket.feedCount === 1 ? '' : 's'}${splitText}${avgMlPerFeed ? `, averaging ${avgMlPerFeed} mL/feed` : ''}.`
    );

    if (estimatedTargetMl && targetMinMl && targetMaxMl && recommendedFeedMl && perFeedMinMl && perFeedMaxMl) {
      if (todayBucket.totalMl >= targetMinMl && todayBucket.totalMl <= targetMaxMl) {
        insights.push(
          `Intake is within your ${lowRate}–${highRate} mL/kg daily range (${targetMinMl}–${targetMaxMl} mL/day; ${clampedZ}% target is ${estimatedTargetMl} mL/day or ~${recommendedFeedMl} mL/feed across ${feedsPerDay} feeds for ${latestWeightKg !== null ? UnitConverter.formatKgValue(latestWeightKg) : '—'} kg).`
        );
      } else if (todayBucket.totalMl < targetMinMl) {
        insights.push(
          `Currently at ${targetProgressPct}% of your ${estimatedTargetMl} mL daily target (${clampedZ}% of ${targetMinMl}–${targetMaxMl} mL/day; recommended ~${recommendedFeedMl} mL/feed, range ${perFeedMinMl}–${perFeedMaxMl} mL/feed).`
        );
      } else {
        insights.push(
          `Intake exceeds your ${targetMaxMl} mL daily upper range (${highRate} mL/kg) — common during growth spurts.`
        );
      }
    }
  } else if (estimatedTargetMl && targetMinMl && targetMaxMl && recommendedFeedMl && perFeedMinMl && perFeedMaxMl) {
    insights.push(
      `Based on ${latestWeightKg !== null ? UnitConverter.formatKgValue(latestWeightKg) : '—'} kg at ${lowRate}–${highRate} mL/kg/day (${clampedZ}% target = ${effectiveTargetMlPerKg} mL/kg), daily target is ${estimatedTargetMl} mL (${targetMinMl}–${targetMaxMl} mL) and recommended feed target is ${recommendedFeedMl} mL/feed (${perFeedMinMl}–${perFeedMaxMl} mL across ${feedsPerDay} feeds/day).`
    );
  }

  if (!milkTargetEligible && focusAgeDays !== null && focusAgeDays >= 0) {
    insights.push(
      `Weight-based recommended milk intake targets start from Day ${MIN_MILK_TARGET_AGE_DAYS} onwards (currently Day ${focusAgeDays}).`
    );
  }

  if (todayBucket.totalDiapers > 0) {
    const wetBenchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
    const hydrationNote =
      effectiveWetCount >= wetBenchmark
        ? `Healthy hydration output (${effectiveWetCount}/${wetBenchmark} wet + mixed diapers).`
        : `Hydration output is ${effectiveWetCount}/${wetBenchmark} wet + mixed diapers — continue monitoring toward the ≥${wetBenchmark} wet + mixed/day benchmark.`;
    insights.push(
      `${hasToday ? 'Today' : focusDate}: ${todayBucket.totalDiapers} diaper change${todayBucket.totalDiapers === 1 ? '' : 's'} logged (${todayBucket.wetDiapers} wet, ${todayBucket.dirtyDiapers} dirty, ${todayBucket.mixedDiapers} mixed). ${hydrationNote}`
    );
  }

  if (todayBucket.avgDurationMin !== null) {
    insights.push(
      `Average feeding session duration is ${todayBucket.avgDurationMin} min (total ${todayBucket.totalDurationMin} min).`
    );
  }

  if (insights.length === 0) {
    insights.push('Log EBM, Formula, feeding duration, or diaper changes to see daily intake totals, EBM/Formula ratio, and hydration insights.');
  }

  return {
    // Words, never a raw 2026-12-13: "Yesterday" or "13 December".
    activeDateLabel: focusDate === todayStr ? 'Today' : formatRecentDate(focusDate),
    isToday: focusDate === todayStr,
    todayBucket,
    sevenDayAvgMl,
    ebmSharePct,
    formulaSharePct,
    avgMlPerFeed,
    milkTargetEligible,
    focusAgeDays,
    minRateMlPerKg: lowRate,
    maxRateMlPerKg: highRate,
    effectiveTargetMlPerKg,
    estimatedTargetMl,
    targetMinMl,
    targetMaxMl,
    perFeedMinMl,
    perFeedMaxMl,
    minFeedSettingMl: feedSizeLimits.minFeedMl,
    maxFeedSettingMl: feedSizeLimits.maxFeedMl,
    recommendedFeedMl,
    recommendedFeedSource,
    targetFeedMl,
    dailyTargetSource: dailyRange?.source === 'toddler' ? 'toddler' : 'weight',
    dailyTargetCapped: dailyRange?.capped ?? false,
    ownMedianFeedMl: ownMedianMl,
    feedsPerDay,
    targetProgressPct,
    lastFeedLabel,
    dailySeries,
    insights,
  };
}

export interface NextFeedRecommendation {
  recommendedTime: string;
  recommendedDate: string;
  recommendedTimestampMs: number;
  isToday: boolean;
  isTomorrow: boolean;
  isDue: boolean;
  intervalMin: number;
  intervalLabel: string;
  subsequentIntervalMin: number;
  rhythmIntervalMin: number;
  rhythmIntervalLabel: string;
  cadenceIntervalMin: number;
  cadenceIntervalLabel: string;
  baselineIntervalMin: number;
  baselineIntervalLabel: string;
  feedsPerDayUsed: number;
  todayFeedCount: number;
  remainingFeedsCount: number;
  gapAdjustmentMin: number;
  dailyGapMl: number | null;
  sampleCount: number;
  rhythmSource: 'time-of-day' | 'recent-median' | 'formula-cadence';
  lastFeedTime: string;
  lastFeedDate: string;
  lastFeedIsToday: boolean;
  lastFeedMl: number;
  lastFeedDurationMin: number;
  elapsedSinceLastMin: number | null;
  elapsedSinceLastLabel: string | null;
  /** Interval from the last feed to the recommended next feed, e.g. "3h 10m gap". */
  gapFromLastLabel: string | null;
  /** Start times (ms) of logged feeds counted as treats: small and well before the usual gap. */
  treatStartMs: number[];
  /** Minutes a treat since the last full feed moved the next feed later (by its timing and size). */
  treatShiftMin: number;
  /**
   * Suggested amount for the next feed (mL): a blend of the usual feed, what is left of today's
   * target over the feeds that still fit today, and the moving 24 hour balance; then part of
   * yesterday's shortfall or surplus, and the last feed's size. Kept in the per-feed range.
   */
  recommendedMl: number | null;
  /** The usual per-feed amount the next feed amount starts from. */
  baseFeedMl: number | null;
  /** Feeds that fit between the next feed and midnight at the current rhythm. */
  feedsLeftToday: number;
  /** Yesterday's bottle total minus the daily target (mL; positive = over). Null when unknown. */
  yesterdayDiffMl: number | null;
  /** Bottle millilitres over the last 24 hours (to the latest feed). Null when not judged. */
  rolling24Ml: number | null;
  /** The moving 24 hour pace per feed used in the amount (mL). Null when not judged. */
  rollingPaceMl: number | null;
  /** Logged so far on the next feed's day plus the feeds that still fit at the suggested amount. */
  projectedDayTotalMl: number | null;
  /** Diaper output signal (wet diapers in 24 hours, time since stool) used for the amount and timing. */
  output: OutputSignal;
  /** The inputs the next feed amount was worked out from (for the How it works example). */
  amountInputs: FeedAmountInputs | null;
  /** This time of day's gap ÷ the baby's usual gap (1 = same, above 1 = longer, as at night). */
  dayShapeRatio: number;
  /** Share of the baby's own rhythm in the blended gap (the rest is the setting's shaped gap). */
  rhythmWeight: number;
}

function parseRoutineRecordLocalTimestamp(record: RoutineRecord): number | null {
  const dateStr = getRoutineRecordDate(record);
  const dateParts = dateStr.split('-').map((n) => parseInt(n, 10));
  if (dateParts.length !== 3 || dateParts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [y, m, d] = dateParts;

  let hhmm = normalizeRoutineTimeHHMM(record.time);
  if (!hhmm && record.created_at) {
    const createdDate = new Date(record.created_at);
    if (!Number.isNaN(createdDate.getTime())) {
      hhmm = `${String(createdDate.getHours()).padStart(2, '0')}:${String(
        createdDate.getMinutes()
      ).padStart(2, '0')}`;
    } else {
      hhmm = normalizeRoutineTimeHHMM(record.created_at.slice(11, 16));
    }
  }
  if (!hhmm) return null;

  const [hh, mm] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;

  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function formatDurationHm(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

function circularHourDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 24;
  return Math.min(diff, 24 - diff);
}

export interface FeedAmountInputs {
  /** The baby's usual feed (mL): recent median kept in the per-feed range. */
  usualMl: number;
  /** What is left of the day's target over the feeds that still fit in it (null: not used). */
  dayPaceMl: number | null;
  /** Per-feed target plus the moving 24 hour shortfall spread over a day's feeds (null: not used). */
  rollingPaceMl: number | null;
  /** The previous day's total minus the target (mL; positive = over). Null: not used. */
  previousDayDiffMl: number | null;
  feedsPerDay: number;
  /** Size of the last feed (mL); null leaves out the last feed nudge. */
  lastFeedMl: number | null;
  minMl: number | null;
  maxMl: number | null;
  /** Diaper output nudge (0.05 = 5% more); see computeOutputSignal. */
  outputBoostPct?: number | null;
}

export interface OutputSignal {
  /** Wet and mixed diapers in the last 24 hours, counted by diaper load; null when not enough logged. */
  wetLoad24h: number | null;
  benchmark: number;
  /** Hours since the last dirty or mixed diaper (any stool); null when none logged. */
  hoursSinceStool: number | null;
  /** Share added to the next feed amount (0 to maxBoostPct). */
  boostPct: number;
  /** Minutes the next feed is brought forward (0 or more). */
  earlierMin: number;
  /** Load (x1, x2...) of the latest stool since the last feed, or null. */
  recentStoolLoad: number | null;
  /** Minutes since that stool, or null. */
  recentStoolMinutesAgo: number | null;
  /** Minutes the next feed is brought forward for that stool (before the night factor). */
  stoolPullMin: number;
  /** Short plain note for the status line, or null when output looks fine. */
  note: string | null;
}

/**
 * Diaper output as a sign of intake (APP_CONFIG.feeding.outputSignal): few wet diapers over the
 * last 24 hours, or in the first weeks a long time without stool, nudge the next feed up and a
 * little earlier. Plenty of output never lowers a feed.
 */
export function computeOutputSignal(
  records: RoutineRecord[],
  nowMs: number,
  ageDays?: number | null,
  lastFeedMs?: number | null,
  lastFeedDurationMin?: number | null
): OutputSignal {
  const cfg = APP_CONFIG.feeding.outputSignal;
  const benchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
  const windowStart = nowMs - 24 * 3_600_000;
  let wetLoad = 0;
  let inWindow = 0;
  let covered = false;
  let lastStoolMs: number | null = null;
  let recentStoolMs: number | null = null;
  let recentStoolLoad: number | null = null;
  for (const r of records) {
    const kind = classifyDiaperValue(r.diaper);
    const hasStool = Boolean(r.stool && r.stool.trim());
    if (!kind && !hasStool) continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts === null || ts > nowMs) continue;
    if (kind && kind !== 'other' && ts <= nowMs - cfg.coveredHours * 3_600_000) covered = true;
    const isStool = kind === 'dirty' || kind === 'mixed' || hasStool;
    if (isStool && (lastStoolMs === null || ts > lastStoolMs)) lastStoolMs = ts;
    // A stool during the feed is normal: only a stool logged on its own record after the feed
    // ended (start + duration) counts.
    const isFeedRecord = (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
    if (
      isStool &&
      !isFeedRecord &&
      typeof lastFeedMs === 'number' &&
      ts > lastFeedMs + Math.max(0, lastFeedDurationMin ?? 0) * 60_000 &&
      (recentStoolMs === null || ts > recentStoolMs)
    ) {
      recentStoolMs = ts;
      recentStoolLoad = parseDiaperLoadCount(r['diaper load'], 1);
    }
    if (ts > windowStart && kind && kind !== 'other') {
      inWindow += 1;
      if (kind === 'wet' || kind === 'mixed') wetLoad += parseDiaperLoadCount(r['diaper load'], 1);
    }
  }
  const wetLoad24h = covered && inWindow > 0 ? wetLoad : null;
  const hoursSinceStool = lastStoolMs !== null ? Math.round(((nowMs - lastStoolMs) / 3_600_000) * 10) / 10 : null;
  let boostPct = 0;
  const notes: string[] = [];
  if (wetLoad24h !== null && wetLoad24h < benchmark) {
    const deficit = (benchmark - wetLoad24h) / benchmark;
    boostPct += cfg.maxBoostPct * Math.min(1, deficit * 2);
    notes.push(`${wetLoad24h} wet diaper${wetLoad24h === 1 ? '' : 's'} in the last 24 hours`);
  }
  const isNewborn = typeof ageDays === 'number' && ageDays >= 0 && ageDays < cfg.newbornStoolDays;
  if (isNewborn && covered && (hoursSinceStool === null || hoursSinceStool >= cfg.newbornStoolGapHours)) {
    boostPct += cfg.stoolBoostPct;
    notes.push(hoursSinceStool === null ? 'no stool logged' : `no stool for ${Math.floor(hoursSinceStool)} hours`);
  }
  boostPct = Math.min(cfg.maxBoostPct, boostPct);
  const earlierMin = boostPct > 0 ? Math.round((cfg.maxEarlierMin * boostPct) / cfg.maxBoostPct / 5) * 5 : 0;
  // A stool since the last feed: bigger and more recent brings the next feed earlier.
  const pull = cfg.stoolPull;
  const recentStoolMinutesAgo = recentStoolMs !== null ? Math.round((nowMs - recentStoolMs) / 60_000) : null;
  let stoolPullMin = 0;
  if (recentStoolMinutesAgo !== null && recentStoolLoad !== null) {
    const hours = recentStoolMinutesAgo / 60;
    const fade =
      hours <= pull.freshHours ? 1 : hours >= pull.fadeHours ? 0 : (pull.fadeHours - hours) / (pull.fadeHours - pull.freshHours);
    stoolPullMin = Math.round((Math.min(pull.maxPullMin, pull.perLoadMin * recentStoolLoad) * fade) / 5) * 5;
    if (stoolPullMin > 0) {
      const ago = recentStoolMinutesAgo < 60 ? `${recentStoolMinutesAgo} min` : formatDurationHm(recentStoolMinutesAgo);
      notes.push(`stool ${formatDiaperLoadText(recentStoolLoad)} ${ago} ago`);
    }
  }
  return {
    recentStoolLoad,
    recentStoolMinutesAgo,
    stoolPullMin,
    wetLoad24h,
    benchmark,
    hoursSinceStool,
    boostPct: Math.round(boostPct * 1000) / 1000,
    earlierMin,
    note: notes.length > 0 ? notes.join(', ') : null,
  };
}

/**
 * One feed amount calculation shared by the next feed suggestion and tomorrow's forecast
 * (APP_CONFIG.feeding.nextFeedAmount): weighted blend of the usual amount, the day's pace and
 * the moving 24 hour pace; minus part of the previous day's surplus (plus part of its
 * shortfall) per feed; plus the last feed nudge. Kept in [minMl, maxMl], rounded to 5 mL.
 */
export interface FeedAmountSteps {
  /** Weighted mix of the usual feed, today's pace and the 24 hour pace. */
  blendMl: number;
  /** Taken off for yesterday over target (negative adds for under). */
  yesterdayMl: number;
  /** Added for a last feed smaller than usual (negative for bigger). */
  lastFeedMl: number;
  /** After the diaper boost. */
  boostedMl: number;
  /** Lower and upper limits applied (usual ± maxChangePct and the per feed range). */
  lowMl: number;
  highMl: number;
  /** Final amount, rounded to 5 mL. */
  finalMl: number;
}

/** The steps of blendFeedAmount, for the How it works example (same numbers, same order). */
export function explainFeedAmount(i: FeedAmountInputs): FeedAmountSteps {
  const cfg = APP_CONFIG.feeding.nextFeedAmount;
  const parts: Array<{ ml: number; weight: number }> = [{ ml: i.usualMl, weight: cfg.usualWeight }];
  if (i.dayPaceMl !== null) parts.push({ ml: i.dayPaceMl, weight: cfg.todayWeight });
  if (i.rollingPaceMl !== null) parts.push({ ml: i.rollingPaceMl, weight: cfg.rollingWeight });
  const weightSum = parts.reduce((sum, pt) => sum + pt.weight, 0);
  const blendMl = parts.reduce((sum, pt) => sum + pt.ml * pt.weight, 0) / Math.max(0.0001, weightSum);
  const yesterdayMl =
    i.previousDayDiffMl !== null && i.feedsPerDay > 0 ? (cfg.yesterdayCarry * i.previousDayDiffMl) / i.feedsPerDay : 0;
  const lastFeedMl = i.lastFeedMl !== null ? cfg.lastFeedWeight * (i.usualMl - i.lastFeedMl) : 0;
  let amount = blendMl - yesterdayMl + lastFeedMl;
  if (i.outputBoostPct && i.outputBoostPct > 0) amount *= 1 + i.outputBoostPct;
  const boostedMl = amount;
  // The same shortfall shows in today's pace, the last 24 hours and yesterday: keep the feed near
  // the usual amount and let the timing do the catching up.
  const lo = i.minMl ?? i.usualMl * 0.75;
  const hi = i.maxMl ?? i.usualMl * 1.25;
  const lowMl = Math.max(i.usualMl * (1 - cfg.maxChangePct), Math.min(lo, hi));
  const highMl = Math.min(i.usualMl * (1 + cfg.maxChangePct), Math.max(lo, hi));
  amount = Math.min(i.usualMl * (1 + cfg.maxChangePct), Math.max(i.usualMl * (1 - cfg.maxChangePct), amount));
  amount = Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), amount));
  return { blendMl, yesterdayMl, lastFeedMl, boostedMl, lowMl, highMl, finalMl: Math.round(amount / 5) * 5 };
}

/**
 * One feed amount calculation shared by the next feed suggestion and tomorrow's forecast
 * (APP_CONFIG.feeding.nextFeedAmount); the steps are in explainFeedAmount.
 */
export function blendFeedAmount(i: FeedAmountInputs): number {
  return explainFeedAmount(i).finalMl;
}

/**
 * Start times (ms) of the feed sessions that are treats: a small bottle feed (under
 * treatFeed.maxAmountRatio of the usual feed) logged well inside the usual gap (closer than
 * treatFeed.maxGapRatio of 24 hours / feeds a day to the feed before it or after it). A treat's
 * milk still counts towards the day; its gaps are left out of the rhythm and the next feed time.
 * Breastfeeds and feeds without millilitres are never treats.
 */
export function findTreatFeedStarts(
  sessions: Array<{ startMs: number; totalMl: number; hasUnmeasuredFeed?: boolean; hasBreastfeed?: boolean }>,
  usualFeedMl: number | null,
  feedsPerDay: number | null | undefined
): Set<number> {
  const cfg = APP_CONFIG.feeding.nextFeedPrediction.treatFeed;
  const treats = new Set<number>();
  if (!cfg.enabled || sessions.length < 2) return treats;
  const measured = sessions.filter((s) => !s.hasUnmeasuredFeed && !s.hasBreastfeed && s.totalMl > 0);
  let usual = usualFeedMl !== null && usualFeedMl > 0 ? usualFeedMl : 0;
  if (!usual && measured.length >= 3) {
    const sorted = measured.map((s) => s.totalMl).sort((a, b) => a - b);
    usual = sorted[Math.floor(sorted.length / 2)];
  }
  if (!usual) return treats;
  const perDay = feedsPerDay && feedsPerDay > 0 ? feedsPerDay : DEFAULT_MILK_FORMULA.feedsPerDay;
  const shortGapMs = cfg.maxGapRatio * (24 / perDay) * 3_600_000;
  const smallMl = cfg.maxAmountRatio * usual;
  const isSmall = (s: { totalMl: number; hasUnmeasuredFeed?: boolean; hasBreastfeed?: boolean }) => !s.hasUnmeasuredFeed && !s.hasBreastfeed && s.totalMl > 0 && s.totalMl < smallMl;
  let prevMainMs: number | null = null;
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const next = sessions[i + 1];
    const closeBefore = prevMainMs !== null && s.startMs - prevMainMs < shortGapMs;
    // Close to the next feed only counts when that one is a full feed (two snacks are not a pair of treats).
    const closeAfter = !!next && next.startMs - s.startMs < shortGapMs && !isSmall(next);
    if (isSmall(s) && (closeBefore || closeAfter)) {
      treats.add(s.startMs);
    } else {
      prevMainMs = s.startMs;
    }
  }
  return treats;
}

export interface NextFeedTargetGapContext {
  dailyTargetMl?: number | null;
  /** No longer used: pacing compares the last 24 hours, worked out from the records. */
  todayTotalMl?: number | null;
  /** Baby's age in days; the first weeks get a maximum gap between feeds. */
  ageDays?: number | null;
  /** Per-feed range (mL); the next feed amount stays inside it. */
  perFeedMinMl?: number | null;
  perFeedMaxMl?: number | null;
}

/**
 * Predicts the next feeding time from the baby's past feeding rhythm, configured target feed count
 * (feedsPerDay that the per-feed volume target is derived from), latest feed, and current feed target gap,
 * paired with the existing calculated per-feed recommended milk volume (mL).
 * - Clusters split/top-up logs within sessionMergeGapMin into a single feed session (start-to-start).
 * - Uses valid inter-feed gaps (sessionMergeGapMin to 10 hours) from recent history (14-day window, up to 30 gaps).
 * - Blends observed rhythm (time-of-day matched or recent median) with the configured feedsPerDay cadence
 *   (24h / feedsPerDay) so timing and per-feed mL target stay aligned with the chosen daily feed count.
 * - Adjusts timing gently using today's remaining feed count (feedsPerDay - todayFeedCount),
 *   milk over the last 24 hours vs dailyTargetMl (bottle share only on mixed feeding), and last feed volume vs recommendedFeedMl.
 * - In the first weeks (APP_CONFIG.feeding.nextFeedPrediction.newbornDays) no gap is longer than newbornMaxGapMin.
 */
export function computeNextFeedRecommendation(
  records: RoutineRecord[],
  recommendedFeedMl: number | null,
  feedsPerDay: number = DEFAULT_MILK_FORMULA.feedsPerDay,
  now: Date = new Date(),
  targetGapContext?: NextFeedTargetGapContext
): NextFeedRecommendation | null {
  const allSessions = clusterFeedSessions(records).filter(
    (s): s is ClusteredFeedSession & { startMs: number } => s.startMs !== null
  );

  if (allSessions.length === 0) return null;

  // Small feeds squeezed in well before the usual gap are treats: their milk still counts, but
  // they are not feeds for the rhythm, the next feed time or the day's feed count (owner, Dec 21 2026).
  const treatStartMs = findTreatFeedStarts(allSessions, recommendedFeedMl, feedsPerDay);
  const mainSessions = allSessions.filter((s) => !treatStartMs.has(s.startMs));
  const sessions = mainSessions.length > 0 ? mainSessions : allSessions;

  const latestSession = sessions[sessions.length - 1];
  const latestSessionMs = latestSession.startMs;
  const latestSessionDate = new Date(latestSessionMs);

  // Extract valid inter-feed intervals (from APP_CONFIG.feeding.nextFeedPrediction)
  const predCfg = APP_CONFIG.feeding.nextFeedPrediction;
  const MIN_INTERVAL_MIN = FEED_SESSION_MERGE_GAP_MIN;
  const MAX_INTERVAL_MIN = predCfg.maxIntervalMin;
  const allIntervals: Array<{ startHour: number; diffMin: number; endMs: number }> = [];

  for (let i = 1; i < sessions.length; i++) {
    const diffMin = (sessions[i].startMs - sessions[i - 1].startMs) / 60_000;
    if (diffMin >= MIN_INTERVAL_MIN && diffMin <= MAX_INTERVAL_MIN) {
      const startDate = new Date(sessions[i - 1].startMs);
      const startHour = startDate.getHours() + startDate.getMinutes() / 60;
      allIntervals.push({ startHour, diffMin, endMs: sessions[i].startMs });
    }
  }

  const recentWindowMs = predCfg.recentWindowDays * APP_CONFIG.calendar.msPerDay;
  const recentWindow = allIntervals.filter((iv) => latestSessionMs - iv.endMs <= recentWindowMs);
  const activePool = (
    recentWindow.length >= predCfg.minTimeOfDaySamples ? recentWindow : allIntervals
  ).slice(-predCfg.maxRecentIntervals);

  const safeFeedsPerDay =
    Number.isFinite(feedsPerDay) && feedsPerDay > 0
      ? feedsPerDay
      : DEFAULT_MILK_FORMULA.feedsPerDay;

  const rawCadenceMin = Math.max(
    MIN_INTERVAL_MIN,
    Math.min(MAX_INTERVAL_MIN, (24 / safeFeedsPerDay) * 60)
  );
  const cadenceIntervalMin = Math.max(MIN_INTERVAL_MIN, Math.round(rawCadenceMin / 5) * 5);

  let rawRhythmMin: number;
  let sampleCount: number;
  let rhythmSource: NextFeedRecommendation['rhythmSource'];

  // Weighted median: recent gaps count more (half weight every recencyHalfLifeDays).
  const recencyWeight = (endMs: number) =>
    Math.pow(0.5, Math.max(0, latestSessionMs - endMs) / (predCfg.recencyHalfLifeDays * APP_CONFIG.calendar.msPerDay));
  const weightedMedian = (pool: Array<{ diffMin: number; endMs: number }>) => {
    const sorted = pool.map((iv) => ({ v: iv.diffMin, w: recencyWeight(iv.endMs) })).sort((a, b) => a.v - b.v);
    const total = sorted.reduce((sum, x) => sum + x.w, 0);
    let acc = 0;
    for (const x of sorted) {
      acc += x.w;
      if (acc >= total / 2) return x.v;
    }
    return sorted[sorted.length - 1].v;
  };
  // How this time of day compares with the baby's usual gap (1 = same; above 1 = longer, as at night).
  let dayShapeRatio = 1;
  // The baby's gap over the whole day (no time-of-day shape); the feeds after the next one use it.
  let overallRhythmMin: number | null = null;

  if (activePool.length > 0) {
    const overallMedian = weightedMedian(activePool);
    overallRhythmMin = overallMedian;

    const lastHour = latestSessionDate.getHours() + latestSessionDate.getMinutes() / 60;
    const sameWindow = activePool.filter(
      (iv) => circularHourDistance(iv.startHour, lastHour) <= predCfg.timeOfDayWindowHours
    );

    if (sameWindow.length >= predCfg.minTimeOfDaySamples) {
      const todMedian = weightedMedian(sameWindow);
      if (predCfg.keepDayShape && overallMedian > 0) {
        // Softened (dayShapeStrength) so 24 hours ÷ feeds a day keeps most of its weight.
        const shape = 1 + (todMedian / overallMedian - 1) * predCfg.dayShapeStrength;
        dayShapeRatio = Math.min(2.5, Math.max(0.4, shape));
      }
      rawRhythmMin =
        todMedian * predCfg.timeOfDayMedianWeight +
        overallMedian * (1 - predCfg.timeOfDayMedianWeight);
      sampleCount = sameWindow.length;
      rhythmSource = 'time-of-day';
    } else {
      rawRhythmMin = overallMedian;
      sampleCount = activePool.length;
      rhythmSource = 'recent-median';
    }
  } else {
    rawRhythmMin = rawCadenceMin;
    sampleCount = 0;
    rhythmSource = 'formula-cadence';
  }

  const rhythmIntervalMin = Math.max(MIN_INTERVAL_MIN, Math.round(rawRhythmMin / 5) * 5);

  // Blend observed past rhythm with the configured feed-count cadence (24h / feedsPerDay)
  // so that next-feed timing always reflects the feed count used for per-feed target volume.
  const rhythmWeight =
    activePool.length >= predCfg.minTimeOfDaySamples
      ? predCfg.rhythmWeightHighSamples
      : activePool.length > 0
        ? predCfg.rhythmWeightLowSamples
        : 0;
  // The setting's even gap, stretched to this time of day's shape (long night gaps stay long).
  const shapedCadenceMin = Math.max(MIN_INTERVAL_MIN, Math.min(MAX_INTERVAL_MIN, rawCadenceMin * dayShapeRatio));
  const rawBaselineMin = rhythmWeight * rawRhythmMin + (1 - rhythmWeight) * shapedCadenceMin;
  const baselineIntervalMin = Math.max(MIN_INTERVAL_MIN, Math.round(rawBaselineMin / 5) * 5);

  const todayStr = formatLocalDateYMD(now);
  const lastFeedDate = formatLocalDateYMD(latestSessionDate);
  const lastFeedIsToday = lastFeedDate === todayStr;

  const todayFeedCount = sessions.filter((s) => s.dateKey === todayStr).length;
  const remainingFeedsCount = Math.max(0, Number((safeFeedsPerDay - todayFeedCount).toFixed(1)));

  const dailyTargetMl =
    targetGapContext?.dailyTargetMl && targetGapContext.dailyTargetMl > 0
      ? targetGapContext.dailyTargetMl
      : null;

  // Rolling 24 hours (ending at the latest feed) instead of since midnight, so late evening
  // feeds are not squeezed to "finish the day". A breastfeed has no millilitres: on mixed
  // feeding only the bottle share of the target is compared with the bottle millilitres.
  const windowStartMs = latestSessionMs - 24 * 3_600_000;
  const windowSessions = allSessions.filter((s) => s.startMs > windowStartMs);
  const windowBottleSessions = windowSessions.filter((s) => !s.hasUnmeasuredFeed && s.totalMl > 0);
  const windowBottleMl = windowBottleSessions.reduce((sum, s) => sum + s.totalMl, 0);
  const bottleShare = windowSessions.length > 0 ? windowBottleSessions.length / windowSessions.length : 0;
  // Only judge a full window: the oldest logged feed must reach back at least 20 hours.
  const windowCovered = allSessions.some((s) => s.startMs <= latestSessionMs - 20 * 3_600_000);
  const dailyGapMl =
    dailyTargetMl !== null && windowCovered && bottleShare > 0
      ? Math.round(dailyTargetMl * bottleShare - windowBottleMl)
      : null;

  // Pace against the rolling 24 hours: behind brings the next feed a little earlier, ahead lets
  // it wait a little longer. Without millilitres the feed count over 24 hours is used.
  let rawDailyGapAdjMin = 0;
  if (windowCovered) {
    if (dailyGapMl !== null && dailyTargetMl !== null) {
      const ratio = dailyGapMl / Math.max(1, dailyTargetMl * bottleShare);
      rawDailyGapAdjMin =
        ratio > 0.05
          ? Math.max(-45, -ratio * baselineIntervalMin * 0.5)
          : ratio < -0.05
            ? Math.min(25, -ratio * baselineIntervalMin * 0.5)
            : 0;
    } else {
      const countRatio = (safeFeedsPerDay - windowSessions.length) / safeFeedsPerDay;
      if (countRatio > 0.15) rawDailyGapAdjMin = Math.max(-35, -countRatio * baselineIntervalMin * 0.35);
    }
  }

  // Night guard: never bring a feed forward to catch up on the day's total overnight.
  const { nightStartHour, nightEndHour } = predCfg;
  const isNightHour = (h: number) =>
    nightStartHour > nightEndHour
      ? h >= nightStartHour || h < nightEndHour
      : h >= nightStartHour && h < nightEndHour;
  const baselineNextHour = new Date(latestSessionMs + baselineIntervalMin * 60_000).getHours();
  if (rawDailyGapAdjMin < 0 && (isNightHour(latestSessionDate.getHours()) || isNightHour(baselineNextHour))) {
    rawDailyGapAdjMin = 0;
  }

  let rawLastFeedAdjMin = 0;
  if (
    !latestSession.hasUnmeasuredFeed &&
    latestSession.totalMl > 0 &&
    recommendedFeedMl !== null &&
    recommendedFeedMl > 0
  ) {
    const perFeedRatio = (latestSession.totalMl - recommendedFeedMl) / recommendedFeedMl;
    rawLastFeedAdjMin = Math.max(
      -30,
      Math.min(25, perFeedRatio * baselineIntervalMin * 0.25)
    );
  }

  // Diaper output: few wet diapers (or, in the first weeks, no stool for a day) brings the
  // next feed a little earlier, except at night.
  const output = computeOutputSignal(records, now.getTime(), targetGapContext?.ageDays ?? null, latestSessionMs, latestSession.durationMin);
  const nightNow = isNightHour(latestSessionDate.getHours()) || isNightHour(baselineNextHour);
  const outputAdjMin =
    (output.earlierMin > 0 && !nightNow ? -output.earlierMin : 0) -
    Math.round((output.stoolPullMin * (nightNow ? APP_CONFIG.feeding.outputSignal.stoolPull.nightFactor : 1)) / 5) * 5;

  const combinedRawAdj = Math.max(
    predCfg.minAdjustmentMin,
    Math.min(predCfg.maxAdjustmentMin, rawDailyGapAdjMin + rawLastFeedAdjMin + outputAdjMin)
  );
  const minSafeInterval = Math.min(
    baselineIntervalMin,
    Math.max(MIN_INTERVAL_MIN, predCfg.minSafeIntervalMin)
  );
  // Newborns should not go long between feeds: cap the gap in the first weeks.
  const ageDays = targetGapContext?.ageDays;
  const maxGapMin =
    typeof ageDays === 'number' && ageDays >= 0 && ageDays < predCfg.newbornDays
      ? predCfg.newbornMaxGapMin
      : MAX_INTERVAL_MIN;
  const adjustedIntervalMin = Math.max(
    minSafeInterval,
    Math.min(maxGapMin, Math.round((baselineIntervalMin + combinedRawAdj) / 5) * 5)
  );
  // The feeds after the next one happen at other times of day, so they use the whole-day gap:
  // the baby's overall rhythm blended with plain 24 hours ÷ feeds a day. The time-of-day shape of
  // the last feed (for example a long early-morning stretch) only belongs to the next feed; using
  // it for every later feed planned the whole day too far apart (owner, Dec 21 2026).
  const dayBaselineMin = Math.max(
    MIN_INTERVAL_MIN,
    Math.round(
      (overallRhythmMin !== null ? rhythmWeight * overallRhythmMin + (1 - rhythmWeight) * rawCadenceMin : rawCadenceMin) / 5
    ) * 5
  );
  const subsequentIntervalMin = Math.max(
    Math.min(dayBaselineMin, minSafeInterval),
    Math.min(
      maxGapMin,
      Math.round((dayBaselineMin + Math.max(-45, Math.min(25, rawDailyGapAdjMin))) / 5) * 5
    )
  );
  const gapAdjustmentMin = adjustedIntervalMin - baselineIntervalMin;

  // A treat since the last full feed moves the next feed a little later, by its timing and size:
  // a full-size feed would restart the gap from its own time; a treat does so only in part
  // (treatFeed.nextFeedWeight × its share of the usual feed), owner Dec 21 2026.
  let treatShiftMin = 0;
  const treatsSince = allSessions.filter((s) => s.startMs > latestSessionMs && treatStartMs.has(s.startMs));
  if (treatsSince.length > 0) {
    const tCfg = APP_CONFIG.feeding.nextFeedPrediction.treatFeed;
    const lastTreat = treatsSince[treatsSince.length - 1];
    const treatMl = treatsSince.reduce((sum, s) => sum + s.totalMl, 0);
    const usualMl = recommendedFeedMl !== null && recommendedFeedMl > 0 ? recommendedFeedMl : latestSession.totalMl;
    const sizeShare = usualMl > 0 ? Math.min(1, treatMl / usualMl) : 0;
    const sinceFeedMin = (lastTreat.startMs - latestSessionMs) / 60_000;
    treatShiftMin = Math.round((tCfg.nextFeedWeight * sizeShare * sinceFeedMin) / 5) * 5;
    treatShiftMin = Math.max(0, Math.min(treatShiftMin, maxGapMin - adjustedIntervalMin));
  }

  const nextFeedMs = latestSessionMs + (adjustedIntervalMin + treatShiftMin) * 60_000;

  // Next feed amount: dynamic, from the usual amount (recommendedFeedMl), what is left of today's
  // target over the feeds that still fit before midnight at the current rhythm, and the last feed.
  const endOfNextDayMs = (() => {
    const d = new Date(nextFeedMs);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
  })();
  let feedsLeftToday = 0;
  for (let ts = nextFeedMs; ts < endOfNextDayMs && feedsLeftToday < 48; ts += subsequentIntervalMin * 60_000) {
    feedsLeftToday += 1;
  }
  let nextAmountMl: number | null = recommendedFeedMl;
  let yesterdayDiffMl: number | null = null;
  let rolling24Ml: number | null = null;
  let rollingPaceMl: number | null = null;
  let projectedDayTotalMl: number | null = null;
  let amountInputs: FeedAmountInputs | null = null;
  if (recommendedFeedMl !== null && recommendedFeedMl > 0) {
    const nextDayKey = formatLocalDateYMD(new Date(nextFeedMs));
    const daySessions = allSessions.filter((s) => s.dateKey === nextDayKey);
    const breastfedThatDay = daySessions.some((s) => s.hasUnmeasuredFeed);
    const dayLoggedMl = daySessions.reduce((sum, s) => sum + s.totalMl, 0);
    let dayPaceMl: number | null = null;
    if (dailyTargetMl !== null) {
      if (!breastfedThatDay && feedsLeftToday > 0) dayPaceMl = Math.max(0, (dailyTargetMl - dayLoggedMl) / feedsLeftToday);
      if (dailyGapMl !== null && bottleShare > 0) {
        rolling24Ml = Math.round(windowBottleMl);
        rollingPaceMl = Math.max(
          0,
          dailyTargetMl / safeFeedsPerDay + dailyGapMl / Math.max(1, safeFeedsPerDay * bottleShare)
        );
      }
      const nd = new Date(nextFeedMs);
      const yKey = formatLocalDateYMD(new Date(nd.getFullYear(), nd.getMonth(), nd.getDate() - 1, 12));
      const ySessions = allSessions.filter((s) => s.dateKey === yKey);
      if (ySessions.length > 0 && !ySessions.some((s) => s.hasUnmeasuredFeed)) {
        yesterdayDiffMl = Math.round(ySessions.reduce((sum, s) => sum + s.totalMl, 0) - dailyTargetMl);
      }
    }
    amountInputs = {
      usualMl: recommendedFeedMl,
      dayPaceMl,
      rollingPaceMl,
      previousDayDiffMl: yesterdayDiffMl,
      feedsPerDay: safeFeedsPerDay,
      lastFeedMl: !latestSession.hasUnmeasuredFeed && latestSession.totalMl > 0 ? latestSession.totalMl : null,
      minMl: targetGapContext?.perFeedMinMl ?? null,
      maxMl: targetGapContext?.perFeedMaxMl ?? null,
      outputBoostPct: output.boostPct,
    };
    nextAmountMl = blendFeedAmount(amountInputs);
    // Where the day is heading: logged so far plus the feeds that still fit at this amount.
    if (!breastfedThatDay) projectedDayTotalMl = Math.round(dayLoggedMl + nextAmountMl * feedsLeftToday);
  }
  const nextFeedDateObj = new Date(nextFeedMs);

  const formatHHMM = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  const recommendedDate = formatLocalDateYMD(nextFeedDateObj);
  const recommendedTime = formatHHMM(nextFeedDateObj);
  const lastFeedTime = formatHHMM(latestSessionDate);

  const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0, 0);
  const tomorrowStr = formatLocalDateYMD(tomorrowDate);

  const isToday = recommendedDate === todayStr;
  const isTomorrow = recommendedDate === tomorrowStr;
  const isDue = now.getTime() >= nextFeedMs && now.getTime() - latestSessionMs <= 24 * 3_600_000;

  const rawElapsedMin = Math.floor((now.getTime() - latestSessionMs) / 60_000);
  const elapsedSinceLastMin =
    rawElapsedMin >= 0 && rawElapsedMin <= 48 * 60 ? rawElapsedMin : null;
  const elapsedSinceLastLabel =
    elapsedSinceLastMin !== null
      ? elapsedSinceLastMin < 1
        ? 'just now'
        : `${formatDurationHm(elapsedSinceLastMin)} ago`
      : null;

  const gapFromLastMin = Math.round((nextFeedMs - latestSessionMs) / 60_000);
  const gapFromLastLabel =
    gapFromLastMin >= 1 && gapFromLastMin <= 48 * 60 ? `${formatDurationHm(gapFromLastMin)} gap` : null;

  return {
    recommendedTime,
    recommendedDate,
    recommendedTimestampMs: nextFeedMs,
    isToday,
    isTomorrow,
    isDue,
    intervalMin: adjustedIntervalMin,
    intervalLabel: formatDurationHm(adjustedIntervalMin),
    subsequentIntervalMin,
    rhythmIntervalMin,
    rhythmIntervalLabel: formatDurationHm(rhythmIntervalMin),
    cadenceIntervalMin,
    cadenceIntervalLabel: formatDurationHm(cadenceIntervalMin),
    baselineIntervalMin,
    baselineIntervalLabel: formatDurationHm(baselineIntervalMin),
    feedsPerDayUsed: safeFeedsPerDay,
    todayFeedCount,
    remainingFeedsCount,
    gapAdjustmentMin,
    dailyGapMl,
    sampleCount,
    rhythmSource,
    lastFeedTime,
    lastFeedDate,
    lastFeedIsToday,
    lastFeedMl: latestSession.totalMl,
    lastFeedDurationMin: latestSession.durationMin,
    treatStartMs: [...treatStartMs].sort((x, y) => x - y),
    treatShiftMin,
    elapsedSinceLastMin,
    elapsedSinceLastLabel,
    gapFromLastLabel,
    recommendedMl: nextAmountMl,
    baseFeedMl: recommendedFeedMl,
    feedsLeftToday,
    yesterdayDiffMl,
    rolling24Ml,
    rollingPaceMl,
    projectedDayTotalMl,
    output,
    amountInputs,
    dayShapeRatio,
    rhythmWeight,
  };
}

export interface DailyRoutineIntervalBucket {
  date: string;
  feedIntervalsHours: number[];
  diaperIntervalsHours: number[];
  feedStats: BoxPlotStats | null;
  diaperStats: BoxPlotStats | null;
}

export interface PeriodRoutineIntervalBucket {
  key: string;
  label: string;
  rangeLabel: string;
  daysWithFeedIntervals: number;
  daysWithDiaperIntervals: number;
  feedStats: BoxPlotStats | null;
  diaperStats: BoxPlotStats | null;
}

export interface RoutineIntervalSummary {
  dailyMap: Map<string, DailyRoutineIntervalBucket>;
  latestFeedIntervalHours: number | null;
  latestDiaperIntervalHours: number | null;
}

function isDiaperChangeRecord(r: RoutineRecord): boolean {
  const diaperKind = classifyDiaperValue(r.diaper);
  const hasStool = Boolean(r.stool && r.stool.trim().length > 0);
  if (diaperKind === 'wet' || diaperKind === 'dirty' || diaperKind === 'mixed') {
    return true;
  }
  if (r.diaper && r.diaper.trim().length > 0 && r.diaper.trim().toLowerCase() !== 'dry') {
    return true;
  }
  return hasStool;
}

export interface LastDiaperSummary {
  lastDiaperTime: string;
  lastDiaperDate: string;
  lastDiaperIsToday: boolean;
  diaperKind: 'wet' | 'dirty' | 'mixed' | 'other';
  diaperLabel: string;
  rawDiaper: string | null;
  diaperLoadCount: number | null;
  diaperLoadLabel: string | null;
  stool: string | null;
  elapsedSinceLastMin: number | null;
  elapsedSinceLastLabel: string | null;
}

/**
 * Finds the latest diaper change chronologically and returns its timestamp,
 * diaper type, load, stool code, and human-readable elapsed time ago.
 */
export function computeLastDiaperSummary(
  records: RoutineRecord[],
  now: Date = new Date()
): LastDiaperSummary | null {
  let latestRecord: RoutineRecord | null = null;
  let latestTs = -Infinity;

  for (const r of records) {
    if (!isDiaperChangeRecord(r)) continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts === null) continue;
    if (ts > latestTs || (ts === latestTs && latestRecord && r.id > latestRecord.id)) {
      latestTs = ts;
      latestRecord = r;
    }
  }

  if (!latestRecord || !Number.isFinite(latestTs)) return null;

  const latestDateObj = new Date(latestTs);
  const lastDiaperDate = formatLocalDateYMD(latestDateObj);
  const lastDiaperTime = `${String(latestDateObj.getHours()).padStart(2, '0')}:${String(
    latestDateObj.getMinutes()
  ).padStart(2, '0')}`;
  const todayStr = formatLocalDateYMD(now);
  const lastDiaperIsToday = lastDiaperDate === todayStr;

  const classified = classifyDiaperValue(latestRecord.diaper);
  const normalizedStool = normalizeStoolValue(latestRecord.stool) || null;
  const rawDiaper = latestRecord.diaper?.trim() || null;

  let diaperKind: LastDiaperSummary['diaperKind'] = 'other';
  let diaperLabel = rawDiaper ?? '';
  if (classified === 'wet') {
    diaperKind = 'wet';
    diaperLabel = 'Wet';
  } else if (classified === 'dirty') {
    diaperKind = 'dirty';
    diaperLabel = 'Dirty';
  } else if (classified === 'mixed') {
    diaperKind = 'mixed';
    diaperLabel = 'Mixed';
  } else if (!diaperLabel && normalizedStool) {
    diaperKind = 'dirty';
    diaperLabel = 'Dirty';
  }

  const parsedLoad = parseDiaperLoadCount(latestRecord['diaper load']);
  const diaperLoadCount = parsedLoad !== null && parsedLoad >= 1 ? parsedLoad : null;
  const diaperLoadLabel = diaperLoadCount !== null ? formatDiaperLoadText(diaperLoadCount) : null;

  const rawElapsedMin = Math.floor((now.getTime() - latestTs) / 60_000);
  const elapsedSinceLastMin =
    rawElapsedMin >= 0 && rawElapsedMin <= 48 * 60 ? rawElapsedMin : null;
  const elapsedSinceLastLabel =
    elapsedSinceLastMin !== null
      ? elapsedSinceLastMin < 1
        ? 'just now'
        : `${formatDurationHm(elapsedSinceLastMin)} ago`
      : null;

  return {
    lastDiaperTime,
    lastDiaperDate,
    lastDiaperIsToday,
    diaperKind,
    diaperLabel,
    rawDiaper: rawDiaper ?? (diaperLabel || null),
    diaperLoadCount,
    diaperLoadLabel,
    stool: normalizedStool,
    elapsedSinceLastMin,
    elapsedSinceLastLabel,
  };
}

function emptyIntervalBucket(date: string): DailyRoutineIntervalBucket {
  return {
    date,
    feedIntervalsHours: [],
    diaperIntervalsHours: [],
    feedStats: null,
    diaperStats: null,
  };
}

/**
 * Extracts consecutive time intervals (in hours) between feeding sessions and between diaper
 * changes, bucketed by the local calendar date on which each interval completes.
 * - Feeding sessions cluster split/top-up entries within sessionMergeGapMin (matching next-feed rhythm)
 *   and keep intervals between sessionMergeGapMin and 18 hours.
 * - Diaper changes ignore sub-5-minute duplicate timestamps and keep intervals up to 24 hours.
 */
export function buildDailyRoutineIntervalSummary(records: RoutineRecord[]): RoutineIntervalSummary {
  const diaperTimestamps: number[] = [];

  for (const r of records) {
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts === null) continue;
    if (isDiaperChangeRecord(r)) {
      diaperTimestamps.push(ts);
    }
  }

  diaperTimestamps.sort((a, b) => a - b);

  const dailyMap = new Map<string, DailyRoutineIntervalBucket>();
  const ensureBucket = (dateKey: string): DailyRoutineIntervalBucket => {
    let bucket = dailyMap.get(dateKey);
    if (!bucket) {
      bucket = emptyIntervalBucket(dateKey);
      dailyMap.set(dateKey, bucket);
    }
    return bucket;
  };

  // Cluster feeds within configured gap into sessions anchored at session start
  const FEED_MIN_INTERVAL_MIN = FEED_SESSION_MERGE_GAP_MIN;
  const FEED_MAX_INTERVAL_MIN = APP_CONFIG.feeding.intervalSummary.feedMaxIntervalMin;
  let latestFeedIntervalHours: number | null = null;

  const feedSessions = clusterFeedSessions(records).filter(
    (s): s is ClusteredFeedSession & { startMs: number } => s.startMs !== null
  );

  if (feedSessions.length >= 2) {
    for (let i = 1; i < feedSessions.length; i++) {
      const diffMin = (feedSessions[i].startMs - feedSessions[i - 1].startMs) / 60_000;
      if (diffMin >= FEED_MIN_INTERVAL_MIN && diffMin <= FEED_MAX_INTERVAL_MIN) {
        const hours = Math.round((diffMin / 60) * 100) / 100;
        const dateKey = feedSessions[i].dateKey;
        ensureBucket(dateKey).feedIntervalsHours.push(hours);
        latestFeedIntervalHours = hours;
      }
    }
  }

  // Diaper intervals: ignore near-duplicate timestamps within configured gap
  const DIAPER_MIN_INTERVAL_MIN = APP_CONFIG.feeding.intervalSummary.diaperClusterGapMin;
  const DIAPER_CLUSTER_GAP_MS = DIAPER_MIN_INTERVAL_MIN * 60_000;
  const DIAPER_MAX_INTERVAL_MIN = APP_CONFIG.feeding.intervalSummary.diaperMaxIntervalMin;
  let latestDiaperIntervalHours: number | null = null;

  if (diaperTimestamps.length >= 2) {
    const diaperSessions: number[] = [diaperTimestamps[0]];
    let prevRawTs = diaperTimestamps[0];
    for (let i = 1; i < diaperTimestamps.length; i++) {
      const ts = diaperTimestamps[i];
      if (ts - prevRawTs >= DIAPER_CLUSTER_GAP_MS) {
        diaperSessions.push(ts);
      }
      prevRawTs = ts;
    }

    for (let i = 1; i < diaperSessions.length; i++) {
      const diffMin = (diaperSessions[i] - diaperSessions[i - 1]) / 60_000;
      if (diffMin >= DIAPER_MIN_INTERVAL_MIN && diffMin <= DIAPER_MAX_INTERVAL_MIN) {
        const hours = Math.round((diffMin / 60) * 100) / 100;
        const dateKey = formatLocalDateYMD(new Date(diaperSessions[i]));
        ensureBucket(dateKey).diaperIntervalsHours.push(hours);
        latestDiaperIntervalHours = hours;
      }
    }
  }

  for (const bucket of dailyMap.values()) {
    bucket.feedStats = computeBoxPlotStats(bucket.feedIntervalsHours);
    bucket.diaperStats = computeBoxPlotStats(bucket.diaperIntervalsHours);
  }

  return {
    dailyMap,
    latestFeedIntervalHours,
    latestDiaperIntervalHours,
  };
}

export function buildDailyRoutineIntervalSeries(
  records: RoutineRecord[],
  span: DailySpanOption = 7,
  focusDate?: string
): DailyRoutineIntervalBucket[] {
  const routineBucketMap = buildDailyRoutineBucketMap(records);
  const { dailyMap } = buildDailyRoutineIntervalSummary(records);
  const endDateStr = resolveRoutineFocusDate(routineBucketMap, focusDate);
  const endDate = parseLocalDateYMD(endDateStr);

  let totalDays: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(
      new Set([...routineBucketMap.keys(), ...dailyMap.keys()])
    ).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      totalDays = 7;
    } else {
      const startDate = parseLocalDateYMD(allDatesAsc[0]);
      const diff = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
      totalDays = Math.max(7, Math.min(365, diff));
    }
  } else {
    totalDays = Math.max(1, span);
  }

  const series: DailyRoutineIntervalBucket[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(endDate);
    d.setDate(d.getDate() - i);
    const key = formatLocalDateYMD(d);
    series.push(dailyMap.get(key) ?? emptyIntervalBucket(key));
  }
  return series;
}

export function buildWeeklyRoutineIntervalBoxPlots(
  records: RoutineRecord[],
  span: WeeklySpanOption = 4,
  focusDate?: string
): PeriodRoutineIntervalBucket[] {
  const routineBucketMap = buildDailyRoutineBucketMap(records);
  const { dailyMap } = buildDailyRoutineIntervalSummary(records);
  const endDateStr = resolveRoutineFocusDate(routineBucketMap, focusDate);
  const endMonday = getMondayOfWeek(parseLocalDateYMD(endDateStr));

  let weekCount: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(
      new Set([...routineBucketMap.keys(), ...dailyMap.keys()])
    ).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      weekCount = 4;
    } else {
      const startMonday = getMondayOfWeek(parseLocalDateYMD(allDatesAsc[0]));
      const diffWeeks =
        Math.round((endMonday.getTime() - startMonday.getTime()) / (7 * 86_400_000)) + 1;
      weekCount = Math.max(4, Math.min(52, diffWeeks));
    }
  } else {
    weekCount = Math.max(1, span);
  }

  const periods: PeriodRoutineIntervalBucket[] = [];

  for (let w = weekCount - 1; w >= 0; w--) {
    const start = new Date(endMonday);
    start.setDate(start.getDate() - w * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);

    const feedVals: number[] = [];
    const diaperVals: number[] = [];
    let daysWithFeedIntervals = 0;
    let daysWithDiaperIntervals = 0;

    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const d = new Date(start);
      d.setDate(d.getDate() + dayIdx);
      const bucket = dailyMap.get(formatLocalDateYMD(d));
      if (!bucket) continue;

      if (bucket.feedIntervalsHours.length > 0) {
        feedVals.push(...bucket.feedIntervalsHours);
        daysWithFeedIntervals += 1;
      }
      if (bucket.diaperIntervalsHours.length > 0) {
        diaperVals.push(...bucket.diaperIntervalsHours);
        daysWithDiaperIntervals += 1;
      }
    }

    const startLabel = `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}`;
    const endLabel = `${SHORT_MONTHS[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
    const key = formatLocalDateYMD(start);

    periods.push({
      key,
      label: startLabel,
      rangeLabel: `${startLabel} – ${endLabel}`,
      daysWithFeedIntervals,
      daysWithDiaperIntervals,
      feedStats: computeBoxPlotStats(feedVals),
      diaperStats: computeBoxPlotStats(diaperVals),
    });
  }

  return periods;
}

export function buildMonthlyRoutineIntervalBoxPlots(
  records: RoutineRecord[],
  span: MonthlySpanOption = 6,
  focusDate?: string
): PeriodRoutineIntervalBucket[] {
  const routineBucketMap = buildDailyRoutineBucketMap(records);
  const { dailyMap } = buildDailyRoutineIntervalSummary(records);
  const endDateStr = resolveRoutineFocusDate(routineBucketMap, focusDate);
  const endDate = parseLocalDateYMD(endDateStr);
  const endYear = endDate.getFullYear();
  const endMonth = endDate.getMonth();

  let monthCount: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(
      new Set([...routineBucketMap.keys(), ...dailyMap.keys()])
    ).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      monthCount = 3;
    } else {
      const startDate = parseLocalDateYMD(allDatesAsc[0]);
      const diffMonths =
        (endYear - startDate.getFullYear()) * 12 + (endMonth - startDate.getMonth()) + 1;
      monthCount = Math.max(3, Math.min(24, diffMonths));
    }
  } else {
    monthCount = Math.max(1, span);
  }

  const bucketsByMonth = new Map<string, DailyRoutineIntervalBucket[]>();
  for (const [dateKey, bucket] of dailyMap.entries()) {
    const ym = dateKey.slice(0, 7);
    const list = bucketsByMonth.get(ym) ?? [];
    list.push(bucket);
    bucketsByMonth.set(ym, list);
  }

  const startAnchor = new Date(endYear, endMonth - (monthCount - 1), 1, 12, 0, 0, 0);
  const spansMultipleYears = startAnchor.getFullYear() !== endYear;

  const periods: PeriodRoutineIntervalBucket[] = [];

  for (let m = monthCount - 1; m >= 0; m--) {
    const monthDate = new Date(endYear, endMonth - m, 1, 12, 0, 0, 0);
    const y = monthDate.getFullYear();
    const mo = monthDate.getMonth();
    const key = `${y}-${String(mo + 1).padStart(2, '0')}`;
    const monthBuckets = bucketsByMonth.get(key) ?? [];

    const feedVals: number[] = [];
    const diaperVals: number[] = [];
    let daysWithFeedIntervals = 0;
    let daysWithDiaperIntervals = 0;

    for (const bucket of monthBuckets) {
      if (bucket.feedIntervalsHours.length > 0) {
        feedVals.push(...bucket.feedIntervalsHours);
        daysWithFeedIntervals += 1;
      }
      if (bucket.diaperIntervalsHours.length > 0) {
        diaperVals.push(...bucket.diaperIntervalsHours);
        daysWithDiaperIntervals += 1;
      }
    }

    const label = spansMultipleYears
      ? `${SHORT_MONTHS[mo]} '${String(y).slice(-2)}`
      : SHORT_MONTHS[mo];

    periods.push({
      key,
      label,
      rangeLabel: `${FULL_MONTHS[mo]} ${y}`,
      daysWithFeedIntervals,
      daysWithDiaperIntervals,
      feedStats: computeBoxPlotStats(feedVals),
      diaperStats: computeBoxPlotStats(diaperVals),
    });
  }

  return periods;
}



