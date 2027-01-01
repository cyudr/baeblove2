import { APP_CONFIG } from '../../appConfig';
import {
  supabase,
} from '../supabase';
import { getProfileNumericId } from '../entriesStorage';
import { toActiveZone } from '../gmtTimes';
import { SCREEN_READ_HEADER } from '../unfinishedReads';
import { roundMl } from '../../utils/mlAmount';
import type {
  GrowthRecord,
  RoutineRecord,
  NoteRecord,
} from '../../types';

// Moved out of careTablesStorage.ts with the code unchanged.

export function toNullableFloat(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  return Number(value);
}

export function toNullableInt(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  return Math.round(Number(value));
}

/**
 * mL amounts (routine "emb_mL" / "formula_mL", nursing volumes) keep one decimal place
 * once the owner has run the SQL that turns those columns into numeric(6,1). Until then
 * the columns hold whole numbers and Postgres rejects 92.5 ("invalid input syntax for type
 * integer"); the first such rejection switches that table to whole mL for this session.
 */
export const mlWholeOnly = { routine: false, nursing: false };

export function toNullableMl(value: number | null | undefined, table: keyof typeof mlWholeOnly): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return mlWholeOnly[table] ? Math.round(n) : roundMl(n);
}

/** True when Postgres refused a decimal because the mL column is still a whole-number type. */
export function isWholeNumberColumnError(
  error: { code?: string; message?: string } | null | undefined,
  table: keyof typeof mlWholeOnly
): boolean {
  if (mlWholeOnly[table] || !error || error.code !== '22P02') return false;
  if (!/type (integer|smallint|bigint)/i.test(error.message ?? '')) return false;
  mlWholeOnly[table] = true;
  return true;
}

export function toNullableDiaperLoadInt(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 1) return null;
    return Math.min(32767, Math.round(value));
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const match = trimmed.match(/(?:^|\b)(?:x\s*(\d+)|(\d+)\s*x|(\d+))(?:\b|$)/i);
  if (!match) return null;
  const parsed = Number(match[1] || match[2] || match[3]);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return Math.min(32767, Math.round(parsed));
}

export function toNullableText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Converts a profile identifier (e.g. "profile-1795580368030", "1795580368030", or custom id)
 * into a Postgres bigint (`int8`) value so tables with `profile_id bigint` (growth, routine, notes)
 * never throw 22P02 invalid input syntax for type bigint.
 */
export function resolveNumericProfileId(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : null;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  const prefixed = trimmed.match(/^profile-(\d+)$/i);
  if (prefixed) {
    const parsed = Number(prefixed[1]);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return getProfileNumericId(trimmed);
}

export function toNullableDate(value: string | null | undefined): string | null {
  const cleaned = toNullableText(value);
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function toNullableTime(value: string | null | undefined): string | null {
  const cleaned = toNullableText(value);
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = match[3] !== undefined ? Number(match[3]) : 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
  const hhStr = String(hh).padStart(2, '0');
  const mmStr = String(mm).padStart(2, '0');
  return match[3] !== undefined ? `${hhStr}:${mmStr}:${String(ss).padStart(2, '0')}` : `${hhStr}:${mmStr}`;
}

export let lastFallbackId = 0;
export function nextFallbackId(): number {
  const now = Date.now();
  lastFallbackId = now > lastFallbackId ? now : lastFallbackId + 1;
  return lastFallbackId;
}

export function isNotNullColumnError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined,
  columnName: string
): boolean {
  if (!error || error.code !== '23502') return false;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return combined.includes(`"${columnName.toLowerCase()}"`) || combined.includes(`column ${columnName.toLowerCase()}`);
}

export function toNullablePositiveOrFiniteFloat(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function normalizeGrowthRow(saved: Record<string, unknown>): GrowthRecord {
  const raw = toActiveZone('growth', saved);
  const rawWeight = raw.daily_weight ?? raw.weight_kg ?? raw.weight;
  const rawLength = raw.daily_length ?? raw.length_cm ?? raw.length;
  const rawTemp = raw.temperature ?? raw.temp_c ?? raw.temp;
  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    profile_id: toNullableText(raw.profile_id !== null && raw.profile_id !== undefined ? String(raw.profile_id) : null),
    date: raw.date !== null && raw.date !== undefined ? toNullableText(String(raw.date)) : null,
    time: raw.time !== null && raw.time !== undefined ? toNullableText(String(raw.time)) : null,
    daily_weight: toNullablePositiveOrFiniteFloat(rawWeight),
    raw_weight: toNullablePositiveOrFiniteFloat(raw.raw_weight),
    clothes_weight: toNullablePositiveOrFiniteFloat(raw.clothes_weight),
    daily_length: toNullablePositiveOrFiniteFloat(rawLength),
    temperature: toNullablePositiveOrFiniteFloat(rawTemp),
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
  };
}

export function normalizeRoutineRow(saved: Record<string, unknown>): RoutineRecord {
  const raw = toActiveZone('routine', saved);
  const rawEmb = raw.emb_mL ?? raw['EBM (mL)'] ?? raw.ebm_mL ?? raw.ebm_ml;
  const rawFormula = raw.formula_mL ?? raw['Formula (mL)'] ?? raw.formula_ml;
  const rawDiaper = raw.diaper ?? raw.Diaper;
  const rawDiaperLoad = raw['diaper load'] ?? raw.diaper_load;
  const rawDuration = raw.feed_duration_min ?? raw['feed duration (min)'];
  const rawMethod = raw.feeding_method ?? raw.method;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    profile_id: toNullableText(raw.profile_id !== null && raw.profile_id !== undefined ? String(raw.profile_id) : null),
    date: raw.date !== null && raw.date !== undefined ? String(raw.date) : null,
    time: raw.time !== null && raw.time !== undefined ? String(raw.time) : null,
    emb_mL: rawEmb !== null && rawEmb !== undefined ? Number(rawEmb) : null,
    formula_mL: rawFormula !== null && rawFormula !== undefined ? Number(rawFormula) : null,
    diaper: rawDiaper !== null && rawDiaper !== undefined ? String(rawDiaper) : null,
    'diaper load': toNullableDiaperLoadInt(
      rawDiaperLoad !== null && rawDiaperLoad !== undefined
        ? (typeof rawDiaperLoad === 'number' ? rawDiaperLoad : String(rawDiaperLoad))
        : null
    ),
    stool: raw.stool !== null && raw.stool !== undefined ? String(raw.stool) : null,
    stool_texture: raw.stool_texture !== null && raw.stool_texture !== undefined ? toNullableText(String(raw.stool_texture)) : null,
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    feed_duration_min:
      rawDuration !== null && rawDuration !== undefined ? Number(rawDuration) : null,
    feeding_method:
      rawMethod !== null && rawMethod !== undefined ? toNullableText(String(rawMethod)) : null,
    linked_table: toNullableText(raw.linked_table !== null && raw.linked_table !== undefined ? String(raw.linked_table) : null),
    linked_id: raw.linked_id !== null && raw.linked_id !== undefined && Number.isFinite(Number(raw.linked_id)) ? Number(raw.linked_id) : null,
  };
}

export function normalizeNoteRow(raw: Record<string, unknown>): NoteRecord {
  const rawProfileId = raw.profile_id;
  const parsedProfileId =
    rawProfileId !== null && rawProfileId !== undefined && String(rawProfileId).trim() !== ''
      ? Number(rawProfileId)
      : null;

  return {
    id: Number(raw.id),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    name: raw.name !== null && raw.name !== undefined ? String(raw.name) : null,
    notes: raw.notes !== null && raw.notes !== undefined ? String(raw.notes) : null,
    remark: raw.remark !== null && raw.remark !== undefined ? String(raw.remark) : null,
    profile_id:
      parsedProfileId !== null && !Number.isNaN(parsedProfileId) ? parsedProfileId : null,
  };
}

export function formatSupabaseError(
  error: { message: string; details?: string | null; hint?: string | null; code?: string | null } | null | undefined,
  tableName: string
): string {
  if (!error) {
    return `Unable to save to "${tableName}".`;
  }
  if (error.code === '42501') {
    return `Row Level Security (RLS) blocked access to "${tableName}". Add read/insert/update/delete policies in Supabase SQL Editor (see supabase/schema.sql).`;
  }
  const parts = [error.message];
  if (error.details && !error.message.includes(error.details)) {
    parts.push(error.details);
  }
  if (error.hint) {
    parts.push(error.hint);
  }
  if (error.code) {
    parts.push(`(${error.code})`);
  }
  return parts.join(' — ');
}

export const MISSING_SUPABASE_ERROR =
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUB_KEY).';

export function sortByDateTimeDesc<T extends { date: string | null; time: string | null; created_at: string }>(
  rows: T[]
): T[] {
  return rows.sort((a, b) => {
    const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
    const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
    return bKey.localeCompare(aKey);
  });
}

/** Pages read at different moments can overlap by a row: keep the first of each id. */
export function uniqueById<R extends Record<string, unknown>>(rows: R[]): R[] {
  const seen = new Set<unknown>();
  return rows.filter((r) => r.id == null || (!seen.has(r.id) && seen.add(r.id)));
}

export async function fetchAllTableRowsPaginated(
  tableName: string,
  orderings: Array<Array<{ column: string; ascending: boolean; nullsFirst?: boolean }>>,
  /** Only rows dated on or after this day (YYYY-MM-DD); rows without a date always come. */
  sinceYmd?: string | null
): Promise<Record<string, unknown>[] | null> {
  if (!supabase) return null;

  const PAGE_SIZE = APP_CONFIG.storage.pageSize;
  let lastError: { message: string; details?: string | null; hint?: string | null; code?: string | null } | null = null;

  for (const orderSpec of orderings) {
    const rows: Record<string, unknown>[] = [];
    let from = 0;
    let failed = false;

    while (true) {
      let query = supabase.from(tableName).select('*').setHeader(SCREEN_READ_HEADER, '1');
      if (sinceYmd) query = query.or(`date.gte.${sinceYmd},date.is.null`);
      for (const o of orderSpec) {
        query = query.order(o.column, {
          ascending: o.ascending,
          ...(o.nullsFirst !== undefined ? { nullsFirst: o.nullsFirst } : {}),
        });
      }
      const { data, error } = await query.range(from, from + PAGE_SIZE - 1);

      if (error) {
        lastError = error;
        failed = true;
        break;
      }

      const batch = (data as Record<string, unknown>[]) ?? [];
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    if (!failed) {
      return uniqueById(rows);
    }
    // No code = no answer from the database: another order would not help.
    if (!lastError?.code) break;
  }

  // The date window was refused (not a lost connection, which gives no code): better to
  // load everything than to show an empty table.
  if (sinceYmd && lastError?.code) {
    console.warn(`"${tableName}": the recent-history filter was refused, loading everything instead.`);
    return fetchAllTableRowsPaginated(tableName, orderings, null);
  }

  console.error(`Failed to fetch "${tableName}" records from Supabase:`, formatSupabaseError(lastError, tableName));
  return null;
}

export function isMissingColumnError(
  error: { message?: string; details?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === 'PGRST204' || error.code === '42703') return true;
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return combined.includes('could not find the') && combined.includes('column');
}

export function toNullableSmallInt(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  const rounded = Math.round(Number(value));
  if (!Number.isFinite(rounded)) return null;
  return Math.max(-32768, Math.min(32767, rounded));
}

export function normalizeAlarmTimeForPg(rawTime: string | null | undefined): string | null {
  if (!rawTime) return null;
  const trimmed = rawTime.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return trimmed;
  const hh = String(Math.max(0, Math.min(23, parseInt(match[1], 10)))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, parseInt(match[2], 10)))).padStart(2, '0');
  const ss = match[3] ? String(Math.max(0, Math.min(59, parseInt(match[3], 10)))).padStart(2, '0') : '00';
  return `${hh}:${mm}:${ss}`;
}

export function normalizeAlarmTimeForUi(rawTime: unknown): string | null {
  if (rawTime === null || rawTime === undefined) return null;
  const trimmed = String(rawTime).trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return trimmed;
  const hh = String(Math.max(0, Math.min(23, parseInt(match[1], 10)))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, parseInt(match[2], 10)))).padStart(2, '0');
  return `${hh}:${mm}`;
}
