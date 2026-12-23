import type { ActivityRecord, GrowthRecord, RoutineRecord, SleepRecord } from '../types';
import { sleepSpan } from '../utils/sleepSummary';
import { activitySpan } from '../utils/activitySummary';

/**
 * Diaper changes that went with a sleep, bath or activity (Routine Activity card forms, Records card)
 * or with a measure (Growth tab).
 *
 * A diaper logged from one of those forms is an ordinary `routine` row (so every diaper count,
 * chart and summary keeps working) that also carries the record's table and id in
 * `routine.linked_table` / `routine.linked_id`. Diapers saved before those columns existed (or
 * before the owner ran the SQL) are matched by time instead: a diaper-only row whose time falls
 * inside a finished sleep, bath or activity (start and end included) goes with it, the innermost
 * one when several overlap. A measure has no length, so only a saved link ties a diaper to it. Pure functions only, so they can be unit tested.
 */

export type LinkedTable = 'sleep' | 'activities' | 'growth';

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
    row.linked_table === 'sleep' || row.linked_table === 'activities' || row.linked_table === 'growth'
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

/** Which sleep, bath, activity or measure each diaper row went with: routine id → record. */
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
 */
export function diaperDateFor(time: string, startDate: string, endDate: string, endTime: string): string {
  if (!endDate) return startDate;
  if (startDate && startDate !== endDate && time.slice(0, 5) > endTime.slice(0, 5)) return startDate;
  return endDate;
}
