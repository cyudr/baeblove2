import type { ActivityRecord, GrowthRecord, NewRoutineRecordInput, RoutineRecord, SleepRecord } from '../types';
import { sleepSpan } from '../utils/sleepSummary';
import { activitySpan } from '../utils/activitySummary';

/**
 * Diaper changes that went with a sleep, bath or activity (Routine Activity card forms, Records card)
 * with a measure (Growth tab), or with a feed when the diaper has a time of its own.
 *
 * A diaper logged from one of those forms is an ordinary `routine` row (so every diaper count,
 * chart and summary keeps working) that also carries the record's table and id in
 * `routine.linked_table` / `routine.linked_id`. Diapers saved before those columns existed (or
 * before the owner ran the SQL) are matched by time instead: a diaper-only row whose time falls
 * inside a finished sleep, bath or activity (start and end included) goes with it, the innermost
 * one when several overlap. A measure or feed is never matched by time: only a saved link ties a
 * diaper to it. Pure functions only, so they can be unit tested.
 */

export type LinkedTable = 'sleep' | 'activities' | 'growth' | 'routine';

export interface LinkedRef {
  table: LinkedTable;
  id: number;
}

export const linkedKey = (ref: LinkedRef): string => `${ref.table}:${ref.id}`;

const isFeed = (r: RoutineRecord) =>
  (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
export const isDiaperOnly = (r: RoutineRecord) => Boolean(r.diaper || r.stool) && !isFeed(r);

/** The record a diaper was saved with, from its own columns (null for an ordinary diaper). */
export function explicitLinkedRef(row: Pick<RoutineRecord, 'linked_table' | 'linked_id'>): LinkedRef | null {
  const table =
    row.linked_table === 'sleep' ||
    row.linked_table === 'activities' ||
    row.linked_table === 'growth' ||
    row.linked_table === 'routine'
      ? row.linked_table
      : null;
  const id = Number(row.linked_id);
  return table && Number.isFinite(id) && id > 0 ? { table, id } : null;
}

const rowMs = (date: string | null, time: string | null): number | null => {
  if (!date || !time) return null;
  const ms = new Date(`${date}T${time.slice(0, 5)}`).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/** Which sleep, bath, activity, measure or feed each diaper row went with: routine id → record. */
export function linkDiapers(
  routineRows: RoutineRecord[],
  sleeps: SleepRecord[],
  activities: ActivityRecord[],
  measures: Pick<GrowthRecord, 'id'>[] = []
): Map<number, LinkedRef> {
  const out = new Map<number, LinkedRef>();
  const spans: Array<{ ref: LinkedRef; start: number; end: number }> = [];
  for (const s of sleeps) {
    const span = sleepSpan(s);
    if (span) spans.push({ ref: { table: 'sleep', id: s.id }, ...span });
  }
  for (const a of activities) {
    const span = activitySpan(a);
    if (span) spans.push({ ref: { table: 'activities', id: a.id }, ...span });
  }
  const known = new Set([
    ...sleeps.map((s) => linkedKey({ table: 'sleep', id: s.id })),
    ...activities.map((a) => linkedKey({ table: 'activities', id: a.id })),
    ...measures.map((g) => linkedKey({ table: 'growth', id: g.id })),
    ...routineRows.filter(isFeed).map((r) => linkedKey({ table: 'routine', id: r.id })),
  ]);

  for (const row of routineRows) {
    const ref = explicitLinkedRef(row);
    if (ref) {
      if (known.has(linkedKey(ref))) out.set(row.id, ref);
      continue;
    }
    if (!isDiaperOnly(row)) continue;
    const at = rowMs(row.date, row.time);
    if (at === null) continue;
    let best: { ref: LinkedRef; start: number; end: number } | null = null;
    for (const s of spans) {
      if (at < s.start || at > s.end) continue;
      // Innermost: the shortest span holding the diaper (a bath during a long night sleep wins).
      if (!best || s.end - s.start < best.end - best.start) best = s;
    }
    if (best) out.set(row.id, best.ref);
  }
  return out;
}

/** The same links grouped by record (linkedKey → diaper rows, in time order). */
export function diapersByRecord(routineRows: RoutineRecord[], links: Map<number, LinkedRef>): Map<string, RoutineRecord[]> {
  const out = new Map<string, RoutineRecord[]>();
  for (const row of routineRows) {
    const ref = links.get(row.id);
    if (!ref) continue;
    const key = linkedKey(ref);
    const list = out.get(key) ?? [];
    list.push(row);
    out.set(key, list);
  }
  for (const list of out.values()) {
    list.sort((a, b) => `${a.date}T${(a.time ?? '').slice(0, 5)}`.localeCompare(`${b.date}T${(b.time ?? '').slice(0, 5)}`));
  }
  return out;
}

/**
 * Date for a diaper logged with a record: the record's end date, unless the picked time is later
 * than the end time (a sleep that crossed midnight, diaper changed before it), then the start date.
 * On one date, times just either side of midnight are the day before or after, as with a feed.
 */
export function diaperDateFor(time: string, startDate: string, endDate: string, endTime: string): string {
  if (!endDate) return startDate;
  if (startDate && startDate !== endDate) return time.slice(0, 5) > endTime.slice(0, 5) ? startDate : endDate;
  return time && endTime ? diaperDateNearFeed(time, endDate, endTime) : endDate;
}

/** Hours around midnight in which a diaper time belongs to the day before or after its feed. */
const NEAR_MIDNIGHT_HOURS = 3;

/**
 * Date for a diaper changed around a feed: the feed's date, unless the two times sit just either
 * side of midnight (feed 00:10, diaper 23:55: the day before).
 */
export function diaperDateNearFeed(diaperTime: string, feedDate: string, feedTime: string): string {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const diff = minutes(diaperTime) - minutes(feedTime);
  const edge = (24 - NEAR_MIDNIGHT_HOURS) * 60;
  const shift = diff >= edge ? -1 : diff <= -edge ? 1 : 0;
  if (!shift || !feedDate) return feedDate;
  const [y, m, d] = feedDate.slice(0, 10).split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1, d + shift));
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${at.getUTCFullYear()}-${p2(at.getUTCMonth() + 1)}-${p2(at.getUTCDate())}`;
}

/**
 * Splits a feed form's row when its diaper has a time of its own: the feed keeps its time, the
 * diaper becomes a second row (to be linked to the feed). Same or no diaper time: one row, as
 * always. A row without a feed (diaper logged with a meal) simply moves to the diaper's time.
 */
export function splitFeedDiaper(
  row: NewRoutineRecordInput,
  diaperTime: string
): { main: NewRoutineRecordInput; diaper: NewRoutineRecordInput | null } {
  const time = (row.time ?? '').slice(0, 5);
  if (!diaperTime || diaperTime === time || !(row.diaper || row.stool)) return { main: row, diaper: null };
  const date = time && row.date ? diaperDateNearFeed(diaperTime, row.date, time) : row.date;
  const hasFeed =
    (row.emb_mL ?? 0) > 0 || (row.formula_mL ?? 0) > 0 || (row.feed_duration_min ?? 0) > 0 || Boolean(row.feeding_method);
  if (!hasFeed) return { main: { ...row, date, time: diaperTime }, diaper: null };
  return {
    main: { ...row, diaper: null, 'diaper load': null, stool: null, ...('stool_texture' in row ? { stool_texture: null } : {}) },
    diaper: {
      profile_id: row.profile_id,
      date,
      time: diaperTime,
      diaper: row.diaper,
      'diaper load': row['diaper load'],
      stool: row.stool,
      ...(row.stool_texture ? { stool_texture: row.stool_texture } : {}),
      name: row.name,
    },
  };
}
