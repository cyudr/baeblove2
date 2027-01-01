import { APP_CONFIG } from '../appConfig';
import type { DataKind } from './dataKinds';
import { toActiveZone } from './gmtTimes';

/** What a deleted row was and when it happened, for the Recently deleted lists. Pure, unit tested. */
type Row = Record<string, unknown>;
type DeletedRow = { table: string; row: Row };

/** Where a deleted record came from: its table, or `entries:<type>` for the ones kept in `entries`. */
export type DeletedSource = string;

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
const num = (v: unknown): number => Number(v) || 0;
const hhmm = (v: unknown): string => text(v).slice(0, 5);
const cut = (v: string): string => (v.length > 60 ? `${v.slice(0, 57).trimEnd()}...` : v);

/** The JSON of a record kept in `entries`. */
function entryOf(row: Row): { type: string; data: Row } {
  let payload = row.payload;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = null;
    }
  }
  const p = (payload ?? {}) as { __entry_type?: unknown; data?: unknown };
  return { type: text(p.__entry_type), data: (p.data && typeof p.data === 'object' ? p.data : {}) as Row };
}

const isQuestion = (row: Row): boolean => text(row.remark).startsWith('Question for the doctor');

/** Questions for the doctor are notes that Growth lists, so they have a source of their own. */
export const sourceOf = ({ table, row }: DeletedRow): DeletedSource =>
  table === APP_CONFIG.storage.tables.entries ? `entries:${entryOf(row).type}` : table === 'notes' && isQuestion(row) ? 'notes:question' : table;

/** The profile a deleted record belongs to, or null for the whole family's (the milk stash, or none given). */
export const ownerOf = ({ table, row }: DeletedRow): string | null => {
  if (table !== APP_CONFIG.storage.tables.entries) return text(row.profile_id ?? row.profileID) || null;
  const { type, data } = entryOf(row);
  return type === 'milk_stash_item' ? null : text(data.profileId) || null;
};

export interface DeletedText {
  kind: DataKind;
  title: string;
  /** The record's own day (YYYY-MM-DD) and time (HH:MM), empty when it has none. */
  date: string;
  time: string;
  detail: string;
}

const say = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' · ');
const amount = (n: number, unit: string): string => (n > 0 ? `${Math.round(n * 100) / 100} ${unit}` : '');

/** Words for one deleted record. `milestoneTitle` names a built-in milestone by its id. */
export function describeDeleted(deleted: DeletedRow, milestoneTitle?: (id: string) => string | undefined): DeletedText {
  const { table } = deleted;
  const r = toActiveZone(table, deleted.row);
  const base = { date: text(r.date).slice(0, 10), time: hhmm(r.time), detail: '' };
  switch (table) {
    case 'routine': {
      const ml = num(r.emb_mL) + num(r.formula_mL);
      const feed = ml > 0 || num(r.feed_duration_min) > 0;
      const diaper = text(r.diaper) || (text(r.stool) ? 'Stool' : '');
      return {
        ...base,
        kind: feed ? 'milk' : 'diaper',
        title: feed ? 'Feed' : 'Diaper',
        detail: say(amount(ml, 'mL'), amount(num(r.feed_duration_min), 'min'), diaper),
      };
    }
    case 'sleep':
      return { ...base, kind: 'sleep', title: r.sleep_type === 'night' ? 'Night sleep' : 'Nap', detail: amount(num(r.duration_min), 'min') };
    case 'activities': {
      const kind = r.kind === 'bath' || r.kind === 'fussy' ? r.kind : 'activity';
      const title = kind === 'fussy' ? 'Fussy' : text(r.activity) || (kind === 'bath' ? 'Bath' : 'Activity');
      return { ...base, kind, title, detail: amount(num(r.duration_min), 'min') };
    }
    case 'meals':
      return { ...base, kind: 'meal', title: text(r.food) || 'Meal', detail: text(r.amount) };
    case 'health':
      return {
        ...base,
        kind: 'medicine',
        title: text(r.medicine) || text(r.symptom) || 'Medicine',
        detail: say(amount(num(r.dose), text(r.dose_unit))),
      };
    case 'nursing': {
      const latch = r.sessionType === 'latch';
      const ml = num(r.volumeMl ?? r.volumeMI ?? r.volume_ml);
      return {
        ...base,
        kind: latch ? 'latch' : 'pump',
        title: latch ? 'Latch' : r.method === 'hand' ? 'Hand expression' : 'Pump',
        detail: say(amount(num(r.durationMin), 'min'), amount(ml, 'mL')),
      };
    }
    case 'growth':
      return {
        ...base,
        kind: 'growth',
        title: 'Measure',
        detail: say(amount(num(r.daily_weight), 'kg'), amount(num(r.daily_length), 'cm'), amount(num(r.temperature), '°C')),
      };
    case 'immunisations':
      return {
        ...base,
        kind: 'immunisation',
        title: text(r.vaccine) || 'Vaccine',
        date: text(r.given_date || r.due_date).slice(0, 10),
        detail: text(r.dose_label),
      };
    case 'notes':
      return {
        ...base,
        kind: 'note',
        title: isQuestion(r) ? 'Question for the doctor' : 'Note',
        date: text(r.created_at).slice(0, 10),
        detail: cut(text(r.notes)),
      };
    case 'songs':
      return { ...base, kind: 'note', title: text(r.songName) || 'Song' };
    case 'alarms':
      return { ...base, kind: 'note', title: text(r.alarm_label) || 'Reminder', date: text(r.alarm_date).slice(0, 10), time: hhmm(r.alarm_time) };
    default:
      return describeEntry(deleted.row, milestoneTitle);
  }
}

function describeEntry(row: Row, milestoneTitle?: (id: string) => string | undefined): DeletedText {
  const { type, data: d } = entryOf(row);
  const base = { date: text(d.date).slice(0, 10), time: hhmm(d.time), detail: '' };
  switch (type) {
    case 'milk_stash_item':
      return {
        kind: 'stash',
        title: text(d.containerType) === 'storage-bag' ? 'Milk bag' : 'Stored milk',
        date: text(d.expressedDate).slice(0, 10),
        time: hhmm(d.expressedTime),
        detail: amount(num(d.remainingVolumeMl), 'mL'),
      };
    case 'breastfeeding_session':
      return {
        ...base,
        kind: d.sessionType === 'latch' ? 'latch' : 'pump',
        title: d.sessionType === 'latch' ? 'Latch' : 'Pump',
        detail: say(amount(num(d.durationMin), 'min'), amount(num(d.volumeMl), 'mL')),
      };
    case 'baby_measurement':
      return { ...base, kind: 'visit', title: 'Checkup', detail: say(amount(num(d.weightKg), 'kg'), amount(num(d.lengthCm), 'cm')) };
    case 'fetal_measurement':
      return { ...base, kind: 'visit', title: 'Ultrasound scan', detail: amount(num(d.efwGrams), 'g') };
    case 'medicine_course':
      return { ...base, kind: 'medicine', title: `${text(d.medicine) || 'Medicine'} course`, date: text(d.startDate).slice(0, 10) };
    case 'completed_milestone':
      return {
        ...base,
        kind: 'note',
        title: text(d.customTitle) || milestoneTitle?.(text(d.milestoneId)) || 'Milestone',
        date: text(d.dateAchieved).slice(0, 10),
        detail: cut(text(d.notes)),
      };
    case 'kick_session':
      return { ...base, kind: 'note', title: 'Kick count', time: hhmm(d.startTime), detail: `${num(d.kicksCount)} kicks` };
    case 'love_note':
      return { ...base, kind: 'note', title: text(d.author) ? `Wish from ${text(d.author)}` : 'Wish', detail: cut(text(d.content)) };
    default:
      return { ...base, kind: 'note', title: 'Record' };
  }
}

/** "3 days left", "5 hours left": how long a deleted record is still kept. */
export function keptFor(deletedAtMs: number, nowMs: number, keepDays: number = APP_CONFIG.recentlyDeleted.keepDays): string {
  // The list's clock ticks once a minute, so it can be a little behind a delete just made.
  const hours = Math.max(1, Math.ceil((keepDays * 86_400_000 - Math.max(0, nowMs - deletedAtMs)) / 3_600_000));
  const [n, word] = hours > 24 ? [Math.ceil(hours / 24), 'day'] : [hours, 'hour'];
  return `${n} ${word}${n === 1 ? '' : 's'} left`;
}

/**
 * The row to insert again. A row from before the time zone column keeps counting as the older rows'
 * zone; without this, the save would stamp it with the zone in use now and move its time.
 */
export const restoredRow = (row: Row): Row =>
  'time_zone' in row && !row.time_zone ? { ...row, time_zone: APP_CONFIG.storage.gmtTimes.olderRowsZone } : row;

/** Postgres refuses a row that brings its own id (the table was made with "generated always"). */
export const isMissingIdentity = (error: { code?: string | null } | null): boolean => error?.code === '428C9';
