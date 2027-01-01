import { APP_CONFIG } from '../src/appConfig.ts';
import { careDayOf, careDayStartMs, getActiveDayTimes, sanitizeDayTimes, setActiveDayTimes } from '../src/lib/dayTimes.ts';
import { entryPayloadToActiveZone, toActiveZone } from '../src/lib/gmtTimes.ts';
import { logicalKeyToInt8 } from '../src/lib/logicalKey.ts';
import { applyTimeZone, isValidTimeZone, utcMsToZoned } from '../src/lib/timeZone.ts';
import type { DayTimes, RoutineRecord, SleepRecord } from '../src/types/index.ts';
import { computeExactAgeFromBirth, formatAgeWords } from '../src/utils/ageCalculator.ts';
import { buildDailyRoutineBucketMap } from '../src/utils/care/routineBuckets.ts';
import { formatStoolWord } from '../src/utils/care/routineValues.ts';
import { getSleepSpans, joinSleeps } from '../src/utils/sleepSummary.ts';
import { getPushConfig } from './_push.ts';

/**
 * What the Claude connector (api/mcp.ts) can read.
 *
 * READ ONLY, and it must stay so: `readRows` is the only call to the database and it always sends
 * GET, which Supabase runs in a read-only transaction. Do not add another request here.
 *
 * It covers everything the app loads from the database (owner, Dec 27 2026): RECORD_KINDS, the
 * profiles and the settings. A new table in APP_CONFIG.storage.tables needs a kind here;
 * tests/mcpConnector.test.ts fails until it has one. The server-only table push_subscriptions
 * and the recycle bin are not loaded by the app and stay out.
 *
 * Daily numbers come from the same functions the app's own charts use, so both always agree.
 */

type Row = Record<string, unknown>;

const PAGE = 1000;
const MAX_ROWS = 50_000;

async function readRows(table: string, filters: Array<[string, string]>): Promise<Row[]> {
  const cfg = getPushConfig();
  const rows: Row[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const query = new URLSearchParams([
      ['select', '*'], ...filters, ['order', 'id.asc'], ['limit', String(PAGE)], ['offset', String(offset)],
    ]);
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${encodeURIComponent(table)}?${query}`, {
      method: 'GET',
      headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const problem = (await res.json().catch(() => null)) as { code?: string } | null;
      // The owner has not made this table yet: nothing is logged in it.
      if (problem?.code === 'PGRST205' || problem?.code === '42P01') return [];
      throw new Error(`The database did not answer the question about "${table}" (status ${res.status}). Try again in a moment.`);
    }
    const page = (await res.json()) as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
  throw new Error('That is too many records at once. Ask for a shorter period.');
}

// ---------------------------------------------------------------------------
// `entries`: profiles, settings and other records kept as JSON
// ---------------------------------------------------------------------------

const asObject = (value: unknown): Row | null => {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : null;
};

const readEntries = (type: string) => readRows('entries', [['payload->>__entry_type', `eq.${type}`]]);

const entryData = (row: Row): Row | null => asObject(asObject(row.payload)?.data);

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export interface Child {
  id: string;
  name: string;
  type: 'baby' | 'fetal';
  archived: boolean;
  /** Numbers this child has in the `profile_id` column of the tables. */
  numericIds: string[];
  details: Row;
}

function toChild(row: Row): Child | null {
  const payload = asObject(row.payload);
  // Profiles added by hand in Supabase hold the profile itself, without the envelope.
  const data = payload?.__entry_type === 'profile' ? asObject(payload.data) : payload;
  if (!data || (data.type !== 'baby' && data.type !== 'fetal')) return null;
  const name = text(data.name) || text(row['profile name']);
  if (!name || typeof data.dateOfEvent !== 'string') return null;
  const id = text(data.id) || text(row.profile_id) || `profile-${String(row.id)}`;
  const digits = /^(?:profile-)?(\d+)$/i.exec(id)?.[1];
  return {
    id,
    name,
    type: data.type,
    archived: data.archived === true || data.isArchivedFetus === true,
    numericIds: [...new Set([String(row.id), String(logicalKeyToInt8(`profile:${id}`)), String(logicalKeyToInt8(id)), ...(digits ? [digits] : [])])],
    details: data,
  };
}

export interface Family {
  children: Child[];
  activeChildId: string;
  dayTimes: DayTimes;
  /** Zone every date and time in an answer is in. */
  zone: string;
}

export async function loadFamily(): Promise<Family> {
  const [profileRows, settingRows] = await Promise.all([
    readRows('entries', [['or', '(payload->>__entry_type.eq.profile,payload->>type.in.(baby,fetal))']]),
    readEntries('setting'),
  ]);
  const setting = (key: string): unknown =>
    settingRows
      .map(entryData)
      .find((d) => d?.key === key)?.value;
  const dayTimes = sanitizeDayTimes(asObject(setting('day_times')) as Partial<DayTimes> | null);
  // On "auto" every phone uses its own zone, which the server cannot know: use the home zone.
  const fallback = [process.env.PUSH_TIMEZONE?.trim(), APP_CONFIG.storage.gmtTimes.olderRowsZone].find(isValidTimeZone) ?? 'UTC';
  const active = setting('active_profile');
  return {
    children: profileRows.map(toChild).filter((c): c is Child => c !== null),
    activeChildId: typeof active === 'string' ? active : '',
    dayTimes,
    zone: isValidTimeZone(dayTimes.timeZone) ? dayTimes.timeZone : fallback,
  };
}

/** The child a question is about: by name, else the one open in the app, else the only one. */
export function pickChild(family: Family, name?: string): Child {
  const shown = family.children.filter((c) => !c.archived);
  const wanted = name?.trim().toLowerCase();
  if (wanted) {
    const by = (test: (n: string) => boolean) => family.children.filter((c) => test(c.name.toLowerCase()));
    for (const found of [by((n) => n === wanted), by((n) => n.split(/\s+/)[0] === wanted), by((n) => n.includes(wanted))]) {
      const visible = found.filter((c) => !c.archived);
      if (visible.length === 1) return visible[0];
      if (found.length === 1) return found[0];
      if (found.length > 1) throw new Error(`More than one child matches "${name}": ${found.map((c) => c.name).join(', ')}. Use the full name.`);
    }
    throw new Error(`No child is called "${name}". Children: ${family.children.map((c) => c.name).join(', ') || 'none'}.`);
  }
  const babies = shown.filter((c) => c.type === 'baby');
  const child = shown.find((c) => c.id === family.activeChildId) ?? (babies.length === 1 ? babies[0] : shown.length === 1 ? shown[0] : null);
  if (child) return child;
  throw new Error(
    shown.length ? `Say which child: ${shown.map((c) => c.name).join(', ')}.` : 'No child profile is saved in baeblove yet.'
  );
}

/** Same rule as doesRecordMatchProfile in the app. `shared`: rows without a child belong to everyone. */
function belongsTo(row: Row, child: Child, shared: boolean): boolean {
  if (row.profile_id !== null && row.profile_id !== undefined && String(row.profile_id) !== '') {
    return child.numericIds.includes(String(row.profile_id));
  }
  if (shared) return true;
  const legacy = text(row.name).toLowerCase();
  const full = child.name.toLowerCase();
  return legacy !== '' && (legacy === full || legacy === full.split(/\s+/)[0]);
}

const childFilter = (child: Child): [string, string] => ['or', `(profile_id.in.(${child.numericIds.join(',')}),profile_id.is.null)`];

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const nowIn = (zone: string) => utcMsToZoned(Date.now(), zone);

/**
 * Runs the app's own calculations with the family's zone and day settings. They read the clock
 * through `Date`, so the zone is switched on around them and off again. `work` must not wait for
 * anything (no async), so no other request can see the switch.
 */
function asTheApp<T>(family: Family, work: () => T extends Promise<unknown> ? never : T): T {
  const before = getActiveDayTimes();
  setActiveDayTimes(family.dayTimes);
  applyTimeZone(family.zone);
  try {
    return work() as T;
  } finally {
    applyTimeZone('auto');
    setActiveDayTimes(before);
  }
}

/** The day being counted now (from the daily breakpoint in Settings). */
export const today = (family: Family): string => asTheApp<string>(family, () => careDayOf(Date.now()));

// ---------------------------------------------------------------------------
// Children
// ---------------------------------------------------------------------------

const SHOWN_DETAILS = new Set(['name', 'type', 'gender', 'dateOfEvent', 'birthWeightKg', 'birthLengthCm', 'birthHeadCircumferenceCm', 'notes', 'archived']);
const TIMER_KINDS = ['sleep', 'bath', 'activity', 'fussy', 'feed', 'latch', 'pump'];

export async function describeFamily(family: Family): Promise<Row> {
  const timers = await readRows('active_timers', [['timer_type', `in.(${TIMER_KINDS.join(',')})`]]);
  const now = nowIn(family.zone);
  return {
    now: `${now.date} ${now.time.slice(0, 5)}`,
    time_zone: family.zone,
    current_day: today(family),
    daily_totals_restart_at: family.dayTimes.dayBreak,
    night: `${family.dayTimes.nightStart} to ${family.dayTimes.dayStart}`,
    children: family.children.map((c) => {
      const d = c.details;
      const date = String(d.dateOfEvent).slice(0, 10);
      const age = c.type === 'baby' ? computeExactAgeFromBirth(date, now.date) : null;
      return tidy({
        name: c.name,
        type: c.type === 'baby' ? 'child' : 'pregnancy',
        archived: c.archived || null,
        open_in_app: c.id === family.activeChildId || null,
        sex: d.gender,
        [c.type === 'baby' ? 'birth_date' : 'due_date']: date,
        age: age ? formatAgeWords(age) : null,
        age_days: age?.totalDays,
        birth_weight_kg: d.birthWeightKg,
        birth_length_cm: d.birthLengthCm,
        birth_head_circumference_cm: d.birthHeadCircumferenceCm,
        notes: d.notes,
        other_details: Object.fromEntries(Object.entries(d).filter(([key]) => !SHOWN_DETAILS.has(key))),
        timers_open_now: timers
          .filter((t) => belongsTo(t, c, true))
          .map((t) => {
            const state = asObject(t.state) ?? {};
            const start = [state.startMs, state.firstStartMs, Date.parse(String(t.started_at ?? ''))].map(Number).find((n) => n > 0);
            const at = start ? utcMsToZoned(start, family.zone) : null;
            return tidy({ timer: t.timer_type, started: at ? `${at.date} ${at.time.slice(0, 5)}` : null });
          }),
      });
    }),
  };
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

interface KindSpec {
  about: string;
  table: string;
  /** Kept as JSON in `entries`. */
  entryType?: string;
  /** Rows without a child belong to the whole family. */
  shared?: boolean;
  /** The table has no `profile_id`: its rows are about the app, not about a child. */
  noChild?: boolean;
  /** Many rows a day: without a period, only the last week is read. */
  busy?: boolean;
  /** No clock columns: the day and time are the ones of this time stamp. */
  stamp?: string;
  /** Rows of the table that are something else. */
  only?: (r: Row) => boolean;
  date: (r: Row) => unknown;
}

const byDate = (r: Row) => r.date;
/** `appConfig` holds the formula preparation table and several kinds of settings, told apart by `remark`. */
const isPrepRow = (r: Row) =>
  r.remark === 'scoop_prep_row' ||
  // Older rows without the mark: the same rule as isScoopPrepTableRow in AppContext.
  (!['alarm_settings', 'growth_formula_config', 'milk_formula_config'].includes(String(r.remark)) &&
    [r.scoops, r.waterMl, r.powderG, r.resultantMl, r.caloriesKcal].some((v) => v !== null && v !== undefined));

export const RECORD_KINDS = {
  feeds_and_diapers: { table: 'routine', busy: true, date: byDate, about: 'milk feeds (ebm_mL = expressed breast milk, formula_mL) and diaper changes; one row can hold both' },
  nursing: { table: 'nursing', busy: true, shared: true, date: byDate, about: 'breastfeeding (latch) and pumping (expression) sessions' },
  sleep: { table: 'sleep', busy: true, date: byDate, about: 'naps and night sleeps' },
  activities: { table: 'activities', busy: true, date: byDate, about: 'baths, tummy time, play, reading, and fussy or crying spells (kind fussy; activity then says what helped)' },
  meals: { table: 'meals', busy: true, date: byDate, about: 'solid food, first tries, allergens and reactions' },
  medicine_and_symptoms: { table: 'health', date: byDate, about: 'medicine doses given and symptoms' },
  medicine_courses: { table: 'entries', entryType: 'medicine_course', date: (r) => r.startDate, about: 'medicines set up with dose, times and dates' },
  growth: { table: 'growth', date: byDate, about: 'weight, length and temperature measured at home' },
  doctor_checkups: { table: 'entries', entryType: 'baby_measurement', date: byDate, about: 'weight, length and head size from checkups' },
  vaccines: { table: 'immunisations', date: (r) => r.given_date ?? r.due_date, about: 'vaccines the family recorded (given_date empty = not given yet); the standard schedule is not in here' },
  milestones: { table: 'entries', entryType: 'completed_milestone', date: (r) => r.dateAchieved, about: 'milestones reached' },
  notes: { table: 'notes', shared: true, stamp: 'created_at', date: byDate, about: 'journal notes' },
  wishes: { table: 'entries', entryType: 'love_note', date: byDate, about: 'wishes and messages to the child' },
  milk_stash: { table: 'entries', entryType: 'milk_stash_item', shared: true, date: (r) => r.expressedDate, about: 'stored breast milk, with place and what is left' },
  reminders: { table: 'alarms', shared: true, date: (r) => r.alarm_date, about: 'reminders and alarms' },
  pregnancy_scans: { table: 'entries', entryType: 'fetal_measurement', date: byDate, about: 'scan measurements in pregnancy' },
  kick_counts: { table: 'entries', entryType: 'kick_session', date: byDate, about: 'baby kick counting in pregnancy' },
  older_nursing: { table: 'entries', entryType: 'breastfeeding_session', date: byDate, about: 'nursing sessions saved before the nursing kind existed' },
  timer_history: { table: 'timer_drafts', shared: true, stamp: 'started_at', date: byDate, about: 'every timer run (sleep, bath, activity, fussy, feed, latch, pump) and whether it is running, stopped and unfinished, completed or discarded' },
  running_timers_and_feed_plan: { table: 'active_timers', shared: true, stamp: 'updated_at', date: byDate, about: 'timers open now, and the planned feeds changed by hand (timer_type milk_plan); numbers ending in Ms are milliseconds since 1970 GMT' },
  bottle_plan: { table: 'bottle_plans', shared: true, stamp: 'updated_at', date: byDate, about: 'the "Bottles for tomorrow" plan' },
  milk_prep_table: { table: 'appConfig', shared: true, stamp: 'created_at', only: isPrepRow, date: byDate, about: 'water, scoops and powder amounts for making formula' },
  lullabies: { table: 'songs', shared: true, stamp: 'created_at', date: byDate, about: 'songs with link, volume and labels' },
  ask_gemini_chats: { table: 'ai_messages', shared: true, stamp: 'created_at', date: byDate, about: 'messages of the Ask Gemini chats in the app' },
  app_versions: { table: 'app_versions', shared: true, noChild: true, stamp: 'released_at', date: byDate, about: 'version history of the app itself: number, what changed and when' },
} satisfies Record<string, KindSpec>;

export type RecordKind = keyof typeof RECORD_KINDS;

/** Internal columns that say nothing to a reader. */
const HIDDEN = new Set([
  'id', 'profile_id', 'profileId', 'client_id', 'created_at', 'createdAt', 'updated_at', 'time_zone', 'timeZone', 'logged_at', 'loggedAt',
  'ended_at', 'alarm_at', 'expressedAt', 'push_sent_at', 'linked_id', 'feed_id', 'recipe_id', 'stashItemId', 'sourceSessionId', 'photoUrl',
  'started_at', 'draft_key', 'record_id', 'movementHistory', 'alarm_sound', 'alarmVolume', 'snooze_minutes',
]);

const NAMES: Record<string, string> = {
  emb_mL: 'ebm_mL', name: 'logged_by', loggedBy: 'logged_by', 'diaper load': 'diaper_load', daily_weight: 'weight_kg', raw_weight: 'scale_weight_kg',
  clothes_weight: 'clothes_weight_kg', daily_length: 'length_cm', temperature: 'temperature_c', linked_table: 'logged_together_with',
};

const stampText = (stamp: string, zone: string): string => {
  const at = utcMsToZoned(Date.parse(stamp), zone);
  return `${at.date} ${at.time.slice(0, 5)}`;
};

/** Without empty fields. */
function tidy(row: Row): Row {
  return Object.fromEntries(
    Object.entries(row).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0))
  );
}

const isStamp = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.test(v);

/** Every saved column under its own name, only without empty ones. Time stamps stay in GMT, as saved. */
const allFields = (row: Row): Row => tidy(row);

function toReadable(row: Row, zone: string): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (HIDDEN.has(key)) continue;
    const isClock = /(^|_)time$/i.test(key) && typeof value === 'string' && /^\d{2}:\d{2}:\d{2}/.test(value);
    out[NAMES[key] ?? key] = key === 'stool' ? formatStoolWord(String(value ?? '')) : isClock ? value.slice(0, 5) : isStamp(value) ? stampText(value, zone) : value;
  }
  return tidy(out);
}

async function readKind(family: Family, child: Child, spec: KindSpec, from?: string, to?: string): Promise<Row[]> {
  if (spec.entryType) {
    const type = spec.entryType;
    return (await readEntries(type))
      .map((row): Row | null => {
        const data = asObject(entryPayloadToActiveZone(type, entryData(row), family.zone));
        return data && { ...data, id: row.id, loggedBy: text(data.loggedBy) || row.name };
      })
      .filter((d): d is Row => d !== null && (spec.shared === true || d.profileId === child.id));
  }
  const filters = spec.noChild ? [] : [childFilter(child)];
  // One day wider on both sides: a row saved in another time zone can move to the next day.
  if (spec.busy && from) filters.push(['date', `gte.${addDays(from, -1)}`]);
  if (spec.busy && to) filters.push(['date', `lte.${addDays(to, 1)}`]);
  return (await readRows(spec.table, filters))
    .filter((r) => belongsTo(r, child, spec.shared === true) && (!spec.only || spec.only(r)))
    .map((r) => {
      if (!spec.stamp) return toActiveZone(spec.table, r, family.zone);
      const ms = Date.parse(String(r[spec.stamp] ?? r.created_at));
      return Number.isNaN(ms) ? r : { ...utcMsToZoned(ms, family.zone), ...r, ...(r.ended_at ? { ended: r.ended_at } : {}) };
    });
}

const dayOf = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');

export interface RecordQuery {
  kind: RecordKind;
  child?: string;
  from?: string;
  to?: string;
  allFields?: boolean;
  limit: number;
  offset: number;
}

const DEFAULT_DAYS = 7;
/** Longest answer, in characters, well under what Claude accepts. */
const MAX_ANSWER = 60_000;

export async function getRecords(q: RecordQuery): Promise<Row> {
  const spec: KindSpec = RECORD_KINDS[q.kind];
  const family = await loadFamily();
  const child = pickChild(family, q.child);
  const to = q.to;
  const from = q.from ?? (spec.busy ? addDays(to ?? nowIn(family.zone).date, 1 - DEFAULT_DAYS) : undefined);
  if (from && to && from > to) throw new Error('"from" is after "to".');

  const clock = (r: Row) => text(r.time ?? r.expressedTime ?? r.alarm_time ?? r.startTime);
  const found = (await readKind(family, child, spec, from, to))
    .map((row) => ({ row, day: dayOf(spec.date(row)) }))
    .filter(({ day }) => (!from && !to) || (day !== '' && (!from || day >= from) && (!to || day <= to)))
    .sort((a, b) => b.day.localeCompare(a.day) || clock(b.row).localeCompare(clock(a.row)) || Number(b.row.id) - Number(a.row.id));

  const records: Row[] = [];
  let size = 0;
  for (const { row } of found.slice(q.offset, q.offset + q.limit)) {
    const readable = q.allFields ? allFields(row) : toReadable(row, family.zone);
    size += JSON.stringify(readable).length;
    if (records.length > 0 && size > MAX_ANSWER) break;
    records.push(readable);
  }
  const next = q.offset + records.length;
  return tidy({
    kind: q.kind,
    child: spec.shared ? `${child.name} (and records shared by the family)` : child.name,
    from,
    to,
    time_zone: family.zone,
    total: found.length,
    order: 'newest first',
    records: records.length ? records : 'No records in this period.',
    next_offset: next < found.length ? next : null,
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSettings(childName?: string): Promise<Row> {
  const [family, settingRows] = await Promise.all([loadFamily(), readEntries('setting')]);
  const child = pickChild(family, childName);
  const rows = (await readRows('appConfig', [childFilter(child)])).filter((r) => belongsTo(r, child, true) && !isPrepRow(r));
  return {
    time_zone: family.zone,
    family_settings: Object.fromEntries(
      settingRows
        .map(entryData)
        .filter((d): d is Row => d !== null && typeof d.key === 'string')
        .map((d) => [d.key, d.value])
    ),
    child: child.name,
    child_settings: rows.map((r) => ({ setting: r.remark ?? 'other', ...toReadable({ ...r, remark: null }, family.zone) })),
  };
}

// ---------------------------------------------------------------------------
// Daily totals
// ---------------------------------------------------------------------------

export const MAX_TOTAL_DAYS = 92;

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

const toRoutineRecord = (r: Row): RoutineRecord => ({
  id: Number(r.id),
  created_at: String(r.created_at ?? ''),
  profile_id: str(r.profile_id),
  date: str(r.date),
  time: str(r.time),
  emb_mL: num(r.emb_mL),
  formula_mL: num(r.formula_mL),
  diaper: str(r.diaper),
  'diaper load': num(r['diaper load']),
  stool: str(r.stool),
  name: str(r.name),
  remark: str(r.remark),
  feed_duration_min: num(r.feed_duration_min),
  feeding_method: str(r.feeding_method),
});

const round1 = (n: number) => Math.round(n * 10) / 10;
const average = (values: number[]) => (values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null);

export async function getDailyTotals(q: { child?: string; from?: string; to?: string }): Promise<Row> {
  const family = await loadFamily();
  const child = pickChild(family, q.child);
  const current = today(family);
  const to = q.to && q.to < current ? q.to : current;
  const from = q.from ?? addDays(to, 1 - DEFAULT_DAYS);
  if (from > to) throw new Error('"from" is after "to", or in the future.');
  if (addDays(from, MAX_TOTAL_DAYS - 1) < to) throw new Error(`Ask for at most ${MAX_TOTAL_DAYS} days at a time.`);

  // Two days wider: a feed can belong to the one before it, and a sleep can start the day before.
  const read = (kind: RecordKind) => readKind(family, child, RECORD_KINDS[kind], addDays(from, -2), addDays(to, 2));
  const [routine, nursing, sleep, activities, meals, health, legacy] = await Promise.all([
    read('feeds_and_diapers'), read('nursing'), read('sleep'), read('activities'), read('meals'), read('medicine_and_symptoms'),
    // Nursing sessions from before the `nursing` table.
    readKind(family, child, { about: '', table: 'entries', entryType: 'breastfeeding_session', date: byDate }),
  ]);

  const days = asTheApp<Row[]>(family, () => {
    const sessions = [...nursing, ...legacy].map((r) => ({
      id: String(r.id),
      sessionType: String(r.sessionType ?? ''),
      date: dayOf(r.date),
      time: text(r.time),
      durationMin: num(r.durationMin) ?? 0,
      volumeMl: num(r.volumeMl ?? r.volumeMI) ?? 0,
    }));
    const buckets = buildDailyRoutineBucketMap(routine.map(toRoutineRecord));
    const spans = getSleepSpans(sleep as unknown as SleepRecord[]);
    const joined = joinSleeps(spans);
    const dayOfRow = (r: { date?: unknown; time?: unknown }): string => {
      const day = dayOf(r.date);
      const time = text(r.time).slice(0, 5);
      return day && time ? careDayOf(new Date(`${day}T${time.padStart(5, '0')}`)) : day;
    };
    const now = Date.now();
    const out: Row[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const b = buckets.get(day);
      const start = careDayStartMs(day);
      const end = Math.min(careDayStartMs(day, 1), now);
      let sleepMs = 0;
      for (const { span } of spans) sleepMs += Math.max(0, Math.min(span.end, end) - Math.max(span.start, start));
      const naps = joined.filter((s) => s.nap && careDayOf(s.start) === day).length;
      const pumped = sessions.filter((s) => s.sessionType === 'expression' && dayOfRow(s) === day);
      const acts = activities.filter((r) => dayOfRow(r) === day);
      const count = (rows: Row[]) => rows.filter((r) => dayOfRow(r) === day).length || null;
      const row = tidy({
        feeds: b?.feedCount || null,
        milk_mL: b?.totalMl || null,
        ebm_mL: b?.ebmMl || null,
        formula_mL: b?.formulaMl || null,
        breastfeeds: b?.breastfeedCount || null,
        breastfeeding_min: b?.breastfeedMin || null,
        feeds_without_amount: b?.unmeasuredFeedEntries?.length || null,
        diapers: b?.totalDiapers || null,
        wet_only: b?.wetDiapers || null,
        dirty_only: b?.dirtyDiapers || null,
        wet_and_dirty: b?.mixedDiapers || null,
        sleep_min: Math.round(sleepMs / 60_000) || null,
        naps: naps || null,
        meals: count(meals),
        medicine_doses: count(health.filter((r) => r.kind !== 'symptom')),
        baths: acts.filter((r) => r.kind === 'bath').length || null,
        activity_min: acts.filter((r) => r.kind !== 'bath' && r.kind !== 'fussy').reduce((sum, r) => sum + (num(r.duration_min) ?? 0), 0) || null,
        fussy_min: acts.filter((r) => r.kind === 'fussy').reduce((sum, r) => sum + (num(r.duration_min) ?? 0), 0) || null,
        pumping_sessions: pumped.length || null,
        pumped_mL: round1(pumped.reduce((sum, s) => sum + s.volumeMl, 0)) || null,
      });
      if (Object.keys(row).length) out.push({ date: day, ...(day === current ? { still_running: true } : {}), ...row });
    }
    return out;
  });

  const full = days.filter((d) => !d.still_running);
  const averages = Object.fromEntries(
    ['feeds', 'milk_mL', 'ebm_mL', 'formula_mL', 'breastfeeds', 'diapers', 'sleep_min', 'naps', 'pumped_mL'].map((key) => [
      key,
      average(full.map((d) => num(d[key])).filter((n): n is number => n !== null)),
    ])
  );
  return tidy({
    child: child.name,
    from,
    to,
    time_zone: family.zone,
    days_run_from: `${family.dayTimes.dayBreak} to ${family.dayTimes.dayBreak} the next day`,
    days: days.length ? days : 'Nothing was logged in this period.',
    average_per_day: full.length ? tidy(averages) : null,
    averages_note: full.length ? 'Each average covers full days with that item logged; today is left out.' : null,
  });
}
