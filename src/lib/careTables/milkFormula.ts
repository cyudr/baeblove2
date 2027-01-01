import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { APP_CONFIG } from '../../appConfig';
import { SCREEN_READ_HEADER } from '../unfinishedReads';
import {
  supabase,
  MILK_FORMULA_TABLE,
} from '../supabase';
import type {
  MilkFormulaTableRecord,
  NewMilkFormulaTableRecordInput,
} from '../../types';
import {
  MISSING_SUPABASE_ERROR,
  formatSupabaseError,
  isMissingColumnError,
  isNotNullColumnError,
  nextFallbackId,
  normalizeAlarmTimeForPg,
  normalizeAlarmTimeForUi,
  resolveNumericProfileId,
  toNullableFloat,
  toNullablePositiveOrFiniteFloat,
  toNullableSmallInt,
  toNullableText,
} from './shared';

// Moved out of careTablesStorage.ts with the code unchanged.

// ============================================================================
// MILK FORMULA & SCOOP PREP TABLE CRUD + REALTIME (`public."appConfig"`)
// ============================================================================

let resolvedMilkFormulaTable: string = MILK_FORMULA_TABLE;

const milkFormulaColumnMap = {
  minMlPerKg: 'minMlPerKg' as 'minMlPerKg' | 'minMIPerKg',
  maxMlPerKg: 'maxMlPerKg' as 'maxMlPerKg' | 'maxMIPerKg',
  waterMl: 'waterMl' as 'waterMl' | 'waterMI',
  resultantMl: 'resultantMl' as 'resultantMl' | 'resultantMI',
};

function getMilkFormulaCandidateTables(): string[] {
  const candidates = [
    resolvedMilkFormulaTable,
    MILK_FORMULA_TABLE,
    ...APP_CONFIG.storage.milkFormulaTableFallbacks,
  ];
  return Array.from(new Set(candidates));
}

function isMissingTableError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return (
    combined.includes('could not find the table') ||
    combined.includes('does not exist')
  );
}

function isIntegerSyntaxError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code !== '22P02') return false;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return combined.includes('smallint') || combined.includes('integer') || combined.includes('bigint');
}

function detectMilkFormulaColumnsFromRow(raw: Record<string, unknown>) {
  if ('minMlPerKg' in raw) milkFormulaColumnMap.minMlPerKg = 'minMlPerKg';
  else if ('minMIPerKg' in raw) milkFormulaColumnMap.minMlPerKg = 'minMIPerKg';

  if ('maxMlPerKg' in raw) milkFormulaColumnMap.maxMlPerKg = 'maxMlPerKg';
  else if ('maxMIPerKg' in raw) milkFormulaColumnMap.maxMlPerKg = 'maxMIPerKg';

  if ('waterMl' in raw) milkFormulaColumnMap.waterMl = 'waterMl';
  else if ('waterMI' in raw) milkFormulaColumnMap.waterMl = 'waterMI';

  if ('resultantMl' in raw) milkFormulaColumnMap.resultantMl = 'resultantMl';
  else if ('resultantMI' in raw) milkFormulaColumnMap.resultantMl = 'resultantMI';
}

function adaptMilkFormulaColumnsFromError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`;
  let changed = false;
  if (msg.includes("'minMlPerKg'") || msg.includes('"minMlPerKg"')) {
    milkFormulaColumnMap.minMlPerKg = 'minMIPerKg';
    changed = true;
  } else if (msg.includes("'minMIPerKg'") || msg.includes('"minMIPerKg"')) {
    milkFormulaColumnMap.minMlPerKg = 'minMlPerKg';
    changed = true;
  }
  if (msg.includes("'maxMlPerKg'") || msg.includes('"maxMlPerKg"')) {
    milkFormulaColumnMap.maxMlPerKg = 'maxMIPerKg';
    changed = true;
  } else if (msg.includes("'maxMIPerKg'") || msg.includes('"maxMIPerKg"')) {
    milkFormulaColumnMap.maxMlPerKg = 'maxMlPerKg';
    changed = true;
  }
  if (msg.includes("'waterMl'") || msg.includes('"waterMl"')) {
    milkFormulaColumnMap.waterMl = 'waterMI';
    changed = true;
  } else if (msg.includes("'waterMI'") || msg.includes('"waterMI"')) {
    milkFormulaColumnMap.waterMl = 'waterMl';
    changed = true;
  }
  if (msg.includes("'resultantMl'") || msg.includes('"resultantMl"')) {
    milkFormulaColumnMap.resultantMl = 'resultantMI';
    changed = true;
  } else if (msg.includes("'resultantMI'") || msg.includes('"resultantMI"')) {
    milkFormulaColumnMap.resultantMl = 'resultantMl';
    changed = true;
  }
  return changed;
}

function toNullableBool(value: unknown): boolean | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return null;
}

function normalizeMilkFormulaRow(raw: Record<string, unknown>): MilkFormulaTableRecord {
  detectMilkFormulaColumnsFromRow(raw);
  const rawProfileId = raw.profile_id;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    minMlPerKg: toNullablePositiveOrFiniteFloat(raw.minMlPerKg ?? raw.minMIPerKg),
    maxMlPerKg: toNullablePositiveOrFiniteFloat(raw.maxMlPerKg ?? raw.maxMIPerKg),
    feedsPerDay: toNullablePositiveOrFiniteFloat(raw.feedsPerDay),
    targetRangePct: toNullablePositiveOrFiniteFloat(raw.targetRangePct),
    waterMl: toNullablePositiveOrFiniteFloat(raw.waterMl ?? raw.waterMI),
    scoops: toNullablePositiveOrFiniteFloat(raw.scoops),
    powderG: toNullablePositiveOrFiniteFloat(raw.powderG),
    resultantMl: toNullablePositiveOrFiniteFloat(raw.resultantMl ?? raw.resultantMI),
    prepNote: raw.prepNote !== null && raw.prepNote !== undefined ? String(raw.prepNote) : null,
    caloriesKcal: toNullablePositiveOrFiniteFloat(raw.caloriesKcal),
    default_alarm_sound:
      raw.default_alarm_sound !== null && raw.default_alarm_sound !== undefined
        ? String(raw.default_alarm_sound)
        : null,
    default_alarm_volume: toNullablePositiveOrFiniteFloat(raw.default_alarm_volume),
    default_snooze_minutes: toNullablePositiveOrFiniteFloat(raw.default_snooze_minutes),
    quiet_hours_enabled: toNullableBool(raw.quiet_hours_enabled),
    quiet_hours_start: normalizeAlarmTimeForUi(raw.quiet_hours_start),
    quiet_hours_end: normalizeAlarmTimeForUi(raw.quiet_hours_end),
    quiet_hours_mode:
      raw.quiet_hours_mode !== null && raw.quiet_hours_mode !== undefined
        ? String(raw.quiet_hours_mode)
        : null,
    auto_cleanup_enabled: toNullableBool(raw.auto_cleanup_enabled),
    auto_cleanup_hours: toNullablePositiveOrFiniteFloat(raw.auto_cleanup_hours),
    growthSmooth:
      raw.growthSmooth !== null && raw.growthSmooth !== undefined
        ? String(raw.growthSmooth)
        : raw.growthsmooth !== null && raw.growthsmooth !== undefined
          ? String(raw.growthsmooth)
          : raw.growth_smooth !== null && raw.growth_smooth !== undefined
            ? String(raw.growth_smooth)
            : null,
    growthDays: toNullablePositiveOrFiniteFloat(
      raw.growthDays ?? raw.growthdays ?? raw.growth_days
    ),
    velocityDays: toNullablePositiveOrFiniteFloat(
      raw.velocityDays ?? raw.velocitydays ?? raw.velocity_days
    ),
  };
}

function buildMilkFormulaPayload(
  input: NewMilkFormulaTableRecordInput,
  options: { nonNullProfileId?: boolean; roundDecimalsToInt2?: boolean } = {}
): Record<string, unknown> {
  const { nonNullProfileId = false, roundDecimalsToInt2 = false } = options;
  const numericProfileId = resolveNumericProfileId(input.profile_id);
  const numVal = (v: number | null | undefined) =>
    roundDecimalsToInt2 ? toNullableSmallInt(v) : toNullableFloat(v);

  const payload: Record<string, unknown> = {
    name: toNullableText(input.name),
    profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
    remark: toNullableText(input.remark),
    [milkFormulaColumnMap.minMlPerKg]: numVal(input.minMlPerKg),
    [milkFormulaColumnMap.maxMlPerKg]: numVal(input.maxMlPerKg),
    feedsPerDay: numVal(input.feedsPerDay),
    targetRangePct: numVal(input.targetRangePct),
    [milkFormulaColumnMap.waterMl]: numVal(input.waterMl),
    scoops: numVal(input.scoops),
    powderG: numVal(input.powderG),
    [milkFormulaColumnMap.resultantMl]: numVal(input.resultantMl),
    prepNote: toNullableText(input.prepNote),
    caloriesKcal: numVal(input.caloriesKcal),
  };

  // Only include pre-coded alarm settings columns when explicitly supplied so legacy
  // milk_formula_config / scoop_prep_row writes keep working before user alters appConfig.
  if ('default_alarm_sound' in input) {
    payload.default_alarm_sound = toNullableText(input.default_alarm_sound);
  }
  if ('default_alarm_volume' in input) {
    payload.default_alarm_volume = toNullableSmallInt(input.default_alarm_volume);
  }
  if ('default_snooze_minutes' in input) {
    payload.default_snooze_minutes = toNullableSmallInt(input.default_snooze_minutes);
  }
  if ('quiet_hours_enabled' in input) {
    payload.quiet_hours_enabled = toNullableBool(input.quiet_hours_enabled);
  }
  if ('quiet_hours_start' in input) {
    payload.quiet_hours_start = normalizeAlarmTimeForPg(input.quiet_hours_start);
  }
  if ('quiet_hours_end' in input) {
    payload.quiet_hours_end = normalizeAlarmTimeForPg(input.quiet_hours_end);
  }
  if ('quiet_hours_mode' in input) {
    payload.quiet_hours_mode = toNullableText(input.quiet_hours_mode);
  }
  if ('auto_cleanup_enabled' in input) {
    payload.auto_cleanup_enabled = toNullableBool(input.auto_cleanup_enabled);
  }
  if ('auto_cleanup_hours' in input) {
    payload.auto_cleanup_hours = toNullableSmallInt(input.auto_cleanup_hours);
  }
  if ('growthSmooth' in input) {
    payload.growthSmooth = toNullableText(input.growthSmooth);
  }
  if ('growthDays' in input) {
    payload.growthDays = toNullableSmallInt(input.growthDays);
  }
  if ('velocityDays' in input) {
    payload.velocityDays = toNullableSmallInt(input.velocityDays);
  }

  return payload;
}

export async function fetchMilkFormulaRecords(): Promise<MilkFormulaTableRecord[] | null> {
  if (!supabase) return null;

  const candidates = getMilkFormulaCandidateTables();
  let lastError: { message: string; details?: string | null; hint?: string | null; code?: string | null } | null = null;

  for (const tableName of candidates) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .setHeader(SCREEN_READ_HEADER, '1')
      .order('created_at', { ascending: true });

    if (!error) {
      resolvedMilkFormulaTable = tableName;
      return ((data as Record<string, unknown>[]) ?? []).map(normalizeMilkFormulaRow);
    }

    lastError = error;
    if (!isMissingTableError(error)) {
      break;
    }
  }

  console.error(
    `Failed to fetch "${resolvedMilkFormulaTable}" records from Supabase:`,
    formatSupabaseError(lastError, resolvedMilkFormulaTable)
  );
  return null;
}

export async function insertMilkFormulaRecord(
  input: NewMilkFormulaTableRecordInput
): Promise<{ record: MilkFormulaTableRecord | null; roundedForInt2?: boolean; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  let tableIdx = 0;
  let roundDecimalsToInt2 = false;
  let explicitId = false;
  let nonNullProfileId = false;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const tableName = candidates[tableIdx] ?? resolvedMilkFormulaTable;
    const basePayload = buildMilkFormulaPayload(input, { nonNullProfileId, roundDecimalsToInt2 });
    const rowInput = explicitId ? { id: nextFallbackId(), ...basePayload } : basePayload;

    const res = await supabase.from(tableName).insert([rowInput]).select('*');
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      resolvedMilkFormulaTable = tableName;
      return { record: normalizeMilkFormulaRow(row), roundedForInt2: roundDecimalsToInt2 };
    }

    if (isMissingTableError(res.error) && tableIdx + 1 < candidates.length) {
      tableIdx += 1;
      continue;
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptMilkFormulaColumnsFromError(res.error)) {
        continue;
      }
    }

    if (isIntegerSyntaxError(res.error) && !roundDecimalsToInt2) {
      roundDecimalsToInt2 = true;
      continue;
    }

    if (res.error?.code === '23502' && (!explicitId || !nonNullProfileId)) {
      if (isNotNullColumnError(res.error, 'profile_id')) {
        nonNullProfileId = true;
      } else {
        explicitId = true;
      }
      continue;
    }

    if (!res.error && !row) {
      return {
        record: null,
        error: `Saved to "${tableName}", but no row was returned. Add SELECT/INSERT RLS policies on "${tableName}" in Supabase.`,
      };
    }

    return { record: null, error: formatSupabaseError(res.error, tableName) };
  }

  return { record: null, error: `Unable to save to "${resolvedMilkFormulaTable}".` };
}

export async function insertMilkFormulaRecordsBulk(
  inputs: NewMilkFormulaTableRecordInput[]
): Promise<{ records: MilkFormulaTableRecord[]; roundedForInt2?: boolean; error?: string }> {
  if (inputs.length === 0) return { records: [] };
  if (!supabase) {
    return { records: [], error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  let tableIdx = 0;
  let roundDecimalsToInt2 = false;
  let explicitId = false;
  let nonNullProfileId = false;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const tableName = candidates[tableIdx] ?? resolvedMilkFormulaTable;
    const payloads = inputs.map((inp) => {
      const base = buildMilkFormulaPayload(inp, { nonNullProfileId, roundDecimalsToInt2 });
      return explicitId ? { id: nextFallbackId(), ...base } : base;
    });

    const res = await supabase.from(tableName).insert(payloads).select('*');
    if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
      resolvedMilkFormulaTable = tableName;
      return {
        records: (res.data as Record<string, unknown>[]).map(normalizeMilkFormulaRow),
        roundedForInt2: roundDecimalsToInt2,
      };
    }

    if (isMissingTableError(res.error) && tableIdx + 1 < candidates.length) {
      tableIdx += 1;
      continue;
    }

    if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
      if (adaptMilkFormulaColumnsFromError(res.error)) {
        continue;
      }
    }

    if (isIntegerSyntaxError(res.error) && !roundDecimalsToInt2) {
      roundDecimalsToInt2 = true;
      continue;
    }

    if (res.error?.code === '23502' && (!explicitId || !nonNullProfileId)) {
      if (isNotNullColumnError(res.error, 'profile_id')) {
        nonNullProfileId = true;
      } else {
        explicitId = true;
      }
      continue;
    }

    if (!res.error) {
      return {
        records: [],
        error: `Insert returned 0 rows from "${tableName}". Check INSERT/SELECT RLS policies on "${tableName}".`,
      };
    }

    return { records: [], error: formatSupabaseError(res.error, tableName) };
  }

  return { records: [], error: `Unable to save rows to "${resolvedMilkFormulaTable}".` };
}

export async function updateMilkFormulaRecord(
  id: number,
  updates: NewMilkFormulaTableRecordInput
): Promise<{ record: MilkFormulaTableRecord | null; roundedForInt2?: boolean; error?: string }> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  let tableIdx = 0;
  let roundDecimalsToInt2 = false;

  const buildPartial = () => {
    const numVal = (v: number | null | undefined) =>
      roundDecimalsToInt2 ? toNullableSmallInt(v) : toNullableFloat(v);
    const payload: Record<string, unknown> = {};
    if ('name' in updates) payload.name = toNullableText(updates.name);
    if ('profile_id' in updates) payload.profile_id = resolveNumericProfileId(updates.profile_id);
    if ('remark' in updates) payload.remark = toNullableText(updates.remark);
    if ('minMlPerKg' in updates) payload[milkFormulaColumnMap.minMlPerKg] = numVal(updates.minMlPerKg);
    if ('maxMlPerKg' in updates) payload[milkFormulaColumnMap.maxMlPerKg] = numVal(updates.maxMlPerKg);
    if ('feedsPerDay' in updates) payload.feedsPerDay = numVal(updates.feedsPerDay);
    if ('targetRangePct' in updates) payload.targetRangePct = numVal(updates.targetRangePct);
    if ('waterMl' in updates) payload[milkFormulaColumnMap.waterMl] = numVal(updates.waterMl);
    if ('scoops' in updates) payload.scoops = numVal(updates.scoops);
    if ('powderG' in updates) payload.powderG = numVal(updates.powderG);
    if ('resultantMl' in updates) {
      payload[milkFormulaColumnMap.resultantMl] = numVal(updates.resultantMl);
    }
    if ('prepNote' in updates) payload.prepNote = toNullableText(updates.prepNote);
    if ('caloriesKcal' in updates) payload.caloriesKcal = numVal(updates.caloriesKcal);
    if ('default_alarm_sound' in updates) {
      payload.default_alarm_sound = toNullableText(updates.default_alarm_sound);
    }
    if ('default_alarm_volume' in updates) {
      payload.default_alarm_volume = toNullableSmallInt(updates.default_alarm_volume);
    }
    if ('default_snooze_minutes' in updates) {
      payload.default_snooze_minutes = toNullableSmallInt(updates.default_snooze_minutes);
    }
    if ('quiet_hours_enabled' in updates) {
      payload.quiet_hours_enabled = toNullableBool(updates.quiet_hours_enabled);
    }
    if ('quiet_hours_start' in updates) {
      payload.quiet_hours_start = normalizeAlarmTimeForPg(updates.quiet_hours_start);
    }
    if ('quiet_hours_end' in updates) {
      payload.quiet_hours_end = normalizeAlarmTimeForPg(updates.quiet_hours_end);
    }
    if ('quiet_hours_mode' in updates) {
      payload.quiet_hours_mode = toNullableText(updates.quiet_hours_mode);
    }
    if ('auto_cleanup_enabled' in updates) {
      payload.auto_cleanup_enabled = toNullableBool(updates.auto_cleanup_enabled);
    }
    if ('auto_cleanup_hours' in updates) {
      payload.auto_cleanup_hours = toNullableSmallInt(updates.auto_cleanup_hours);
    }
    if ('growthSmooth' in updates) {
      payload.growthSmooth = toNullableText(updates.growthSmooth);
    }
    if ('growthDays' in updates) {
      payload.growthDays = toNullableSmallInt(updates.growthDays);
    }
    if ('velocityDays' in updates) {
      payload.velocityDays = toNullableSmallInt(updates.velocityDays);
    }
    return payload;
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const tableName = candidates[tableIdx] ?? resolvedMilkFormulaTable;
    const payload = buildPartial();
    const { data, error } = await supabase
      .from(tableName)
      .update(payload)
      .eq('id', id)
      .select('*');

    if (isMissingTableError(error) && tableIdx + 1 < candidates.length) {
      tableIdx += 1;
      continue;
    }

    if (error && (error.code === 'PGRST204' || error.code === '42703')) {
      if (adaptMilkFormulaColumnsFromError(error)) {
        continue;
      }
    }

    if (isIntegerSyntaxError(error) && !roundDecimalsToInt2) {
      roundDecimalsToInt2 = true;
      continue;
    }

    if (error) {
      const msg = formatSupabaseError(error, tableName);
      console.error(`Failed to update "${tableName}" record ${id}:`, msg);
      return { record: null, error: msg };
    }

    resolvedMilkFormulaTable = tableName;
    const savedRow = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : undefined;
    return {
      record: savedRow ? normalizeMilkFormulaRow(savedRow) : null,
      roundedForInt2: roundDecimalsToInt2,
    };
  }

  return { record: null, error: `Unable to update "${resolvedMilkFormulaTable}" record ${id}.` };
}

export async function deleteMilkFormulaRecordsByIds(ids: number[]): Promise<{ error?: string }> {
  if (ids.length === 0) return {};
  if (!supabase) {
    return { error: MISSING_SUPABASE_ERROR };
  }

  const candidates = getMilkFormulaCandidateTables();
  for (const tableName of candidates) {
    const { error } = await supabase.from(tableName).delete().in('id', ids);
    if (!error) {
      resolvedMilkFormulaTable = tableName;
      return {};
    }
    if (!isMissingTableError(error)) {
      const msg = formatSupabaseError(error, tableName);
      console.error(`Failed to delete "${tableName}" records:`, msg);
      return { error: msg };
    }
  }

  return { error: `Unable to delete from "${resolvedMilkFormulaTable}".` };
}

export function subscribeToMilkFormula(handlers: {
  onUpsert: (record: MilkFormulaTableRecord) => void;
  onDelete: (id: number) => void;
}): () => void {
  if (!supabase) return () => {};

  const client = supabase;
  const channel = client
    .channel('milk-formula-realtime')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: resolvedMilkFormulaTable,
      },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          if (payload.new && 'id' in payload.new) {
            handlers.onUpsert(normalizeMilkFormulaRow(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          if (payload.old && 'id' in payload.old) {
            handlers.onDelete(Number(payload.old.id));
          }
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}


/**
 * Pre-coded persistence for profile AlarmPreferences in `public."appConfig"`
 * (`remark = 'alarm_settings'`). Gracefully returns `columnsMissing: true` if
 * the user has not yet added the alarm-settings columns to `public."appConfig"`.
 */
export async function upsertAppConfigAlarmSettingsRecord(
  existingId: number | null,
  input: NewMilkFormulaTableRecordInput
): Promise<{
  record: MilkFormulaTableRecord | null;
  columnsMissing?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const tableName = resolvedMilkFormulaTable || MILK_FORMULA_TABLE;
  const payload: Record<string, unknown> = {
    name: toNullableText(input.name),
    profile_id: resolveNumericProfileId(input.profile_id),
    remark: 'alarm_settings',
    default_alarm_sound: toNullableText(input.default_alarm_sound),
    default_alarm_volume: toNullableSmallInt(input.default_alarm_volume),
    default_snooze_minutes: toNullableSmallInt(input.default_snooze_minutes),
    quiet_hours_enabled: toNullableBool(input.quiet_hours_enabled),
    quiet_hours_start: normalizeAlarmTimeForPg(input.quiet_hours_start),
    quiet_hours_end: normalizeAlarmTimeForPg(input.quiet_hours_end),
    quiet_hours_mode: toNullableText(input.quiet_hours_mode),
    auto_cleanup_enabled: toNullableBool(input.auto_cleanup_enabled),
    auto_cleanup_hours: toNullableSmallInt(input.auto_cleanup_hours),
  };

  if (existingId !== null) {
    const { data, error } = await supabase
      .from(tableName)
      .update(payload)
      .eq('id', existingId)
      .select('*');

    if (error) {
      if (isMissingColumnError(error)) {
        return { record: null, columnsMissing: true };
      }
      return { record: null, error: formatSupabaseError(error, tableName) };
    }
    const row = Array.isArray(data)
      ? (data[0] as Record<string, unknown> | undefined)
      : undefined;
    return { record: row ? normalizeMilkFormulaRow(row) : null };
  }

  const res = await supabase.from(tableName).insert([payload]).select('*');
  const row = Array.isArray(res.data)
    ? (res.data[0] as Record<string, unknown> | undefined)
    : undefined;

  if (!res.error && row) {
    return { record: normalizeMilkFormulaRow(row) };
  }
  if (isMissingColumnError(res.error)) {
    return { record: null, columnsMissing: true };
  }
  if (res.error?.code === '23502') {
    const retryPayload = {
      ...payload,
      profile_id: isNotNullColumnError(res.error, 'profile_id')
        ? (payload.profile_id ?? 0)
        : payload.profile_id,
    };
    const rowInput = isNotNullColumnError(res.error, 'id')
      ? { id: nextFallbackId(), ...retryPayload }
      : retryPayload;
    const retryRes = await supabase.from(tableName).insert([rowInput]).select('*');
    const retryRow = Array.isArray(retryRes.data)
      ? (retryRes.data[0] as Record<string, unknown> | undefined)
      : undefined;
    if (!retryRes.error && retryRow) {
      return { record: normalizeMilkFormulaRow(retryRow) };
    }
    if (isMissingColumnError(retryRes.error)) {
      return { record: null, columnsMissing: true };
    }
    return { record: null, error: formatSupabaseError(retryRes.error, tableName) };
  }

  return { record: null, error: formatSupabaseError(res.error, tableName) };
}

/**
 * Persistence for GrowthFormulaConfig (`growthSmooth`, `growthDays`, `velocityDays`)
 * in `public."appConfig"`.
 * - If `existingId` is provided and `preserveExistingRowMeta` is true, updates ONLY
 *   the three growth formula columns so an existing row (e.g. `milk_formula_config`)
 *   keeps its own remark and formula values intact.
 * - Otherwise writes a dedicated `remark = 'growth_formula_config'` row.
 */
export async function upsertAppConfigGrowthFormulaRecord(
  existingId: number | null,
  input: {
    name?: string | null;
    profile_id?: string | number | null;
    growthSmooth: string | null;
    growthDays: number | null;
    velocityDays: number | null;
  },
  options: { preserveExistingRowMeta?: boolean } = {}
): Promise<{
  record: MilkFormulaTableRecord | null;
  columnsMissing?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { record: null, error: MISSING_SUPABASE_ERROR };
  }

  const tableName = resolvedMilkFormulaTable || MILK_FORMULA_TABLE;
  const { preserveExistingRowMeta = false } = options;

  const buildPayload = (
    useLowercaseCols: boolean,
    nonNullProfileId = false
  ): Record<string, unknown> => {
    const smoothCol = useLowercaseCols ? 'growthsmooth' : 'growthSmooth';
    const growthDaysCol = useLowercaseCols ? 'growthdays' : 'growthDays';
    const velocityDaysCol = useLowercaseCols ? 'velocitydays' : 'velocityDays';

    const core: Record<string, unknown> = {
      [smoothCol]: toNullableText(input.growthSmooth),
      [growthDaysCol]: toNullableSmallInt(input.growthDays),
      [velocityDaysCol]: toNullableSmallInt(input.velocityDays),
    };

    if (existingId !== null && preserveExistingRowMeta) {
      return core;
    }

    const numericProfileId = resolveNumericProfileId(input.profile_id);
    return {
      name: toNullableText(input.name),
      profile_id: nonNullProfileId ? (numericProfileId ?? 0) : numericProfileId,
      remark: 'growth_formula_config',
      ...core,
    };
  };

  let useLowercaseCols = false;
  let nonNullProfileId = false;
  let explicitId = false;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const payload = buildPayload(useLowercaseCols, nonNullProfileId);

    if (existingId !== null) {
      const { data, error } = await supabase
        .from(tableName)
        .update(payload)
        .eq('id', existingId)
        .select('*');

      if (!error) {
        const row = Array.isArray(data)
          ? (data[0] as Record<string, unknown> | undefined)
          : undefined;
        return { record: row ? normalizeMilkFormulaRow(row) : null };
      }

      if (isMissingColumnError(error)) {
        if (!useLowercaseCols) {
          useLowercaseCols = true;
          continue;
        }
        return { record: null, columnsMissing: true };
      }

      return { record: null, error: formatSupabaseError(error, tableName) };
    }

    const rowInput = explicitId ? { id: nextFallbackId(), ...payload } : payload;
    const res = await supabase.from(tableName).insert([rowInput]).select('*');
    const row = Array.isArray(res.data)
      ? (res.data[0] as Record<string, unknown> | undefined)
      : undefined;

    if (!res.error && row) {
      return { record: normalizeMilkFormulaRow(row) };
    }

    if (isMissingColumnError(res.error)) {
      if (!useLowercaseCols) {
        useLowercaseCols = true;
        continue;
      }
      return { record: null, columnsMissing: true };
    }

    if (res.error?.code === '23502' && (!explicitId || !nonNullProfileId)) {
      if (isNotNullColumnError(res.error, 'profile_id')) {
        nonNullProfileId = true;
      } else {
        explicitId = true;
      }
      continue;
    }

    return { record: null, error: formatSupabaseError(res.error, tableName) };
  }

  return { record: null, error: `Unable to save growth formula config to "${tableName}".` };
}
