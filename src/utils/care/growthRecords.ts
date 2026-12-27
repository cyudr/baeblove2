import { getAllProfileNumericIds } from '../../lib/entriesStorage';
import {
  computeExactAgeFromBirth,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
} from '../ageCalculator';
import type {
  BabyMeasurement,
  ChildProfile,
  GrowthRecord,
  NoteRecord,
} from '../../types';

// Moved out of careInterpreter.ts with the code unchanged.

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
        time: g.time ?? undefined,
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
