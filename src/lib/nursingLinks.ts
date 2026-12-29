import type { BreastfeedingSession, NewRoutineRecordInput, RoutineRecord } from '../types';
import { normalizeFeedingMethod } from '../utils/care/routineValues';
import { weighingOf } from './weighedLatch';

/**
 * The Routine feed that belongs to a nursing session ("Also log in Routine" on the Nursing tab).
 *
 * The feed is an ordinary `routine` row that carries the session's id in `routine.linked_table`
 * ('nursing') / `routine.linked_id`. Feeds logged before Dec 28 2026 have no link: they are found by
 * the same date and time and the shape the Nursing tab saved them in. Pure functions, unit tested.
 */

export const NURSING_LINK_TABLE = 'nursing';
const FRESH_REMARK = 'Fresh EBM';

const hhmm = (t: string | null | undefined) => (t ?? '').slice(0, 5);
const sideWord = (s: Pick<BreastfeedingSession, 'side'>) => (s.side === 'left' ? 'Left' : s.side === 'right' ? 'Right' : 'Both');

type SessionValues = Omit<BreastfeedingSession, 'id' | 'profileId'>;

/** Only a latch, or milk pumped and fed fresh, is a feed. */
export const canLogInRoutine = (s: Pick<SessionValues, 'sessionType' | 'durationMin' | 'storageLocation' | 'volumeMl'>): boolean =>
  s.sessionType === 'latch' ? s.durationMin > 0 : s.storageLocation === 'fed-fresh' && (s.volumeMl ?? 0) > 0;

/** The remark the Nursing tab gives the feed it logs. */
const routineRemark = (s: SessionValues): string => {
  const base = s.sessionType === 'latch' ? `Latch (${sideWord(s)})` : FRESH_REMARK;
  return s.notes ? `${base} · ${s.notes}` : base;
};

/** Milk of a latch weighed before and after, mL; null when it was not weighed or nothing was gained. */
const weighedMl = (s: { notes?: string }): number | null => weighingOf(s.notes)?.ml || null;

const linkTo = (dbId: number | undefined): Pick<NewRoutineRecordInput, 'linked_table' | 'linked_id'> =>
  dbId !== undefined && dbId > 0 ? { linked_table: NURSING_LINK_TABLE, linked_id: dbId } : {};

/** The feed to add in Routine for a session, or null when the session is not a feed. */
export function routineFeedFor(s: SessionValues, dbId: number | undefined, profileId: string | null): NewRoutineRecordInput | null {
  if (!canLogInRoutine(s)) return null;
  return {
    profile_id: profileId,
    date: s.date,
    time: s.time,
    ...(s.sessionType === 'latch'
      ? { feed_duration_min: s.durationMin, feeding_method: 'latch', ...(weighedMl(s) ? { emb_mL: weighedMl(s) } : {}) }
      : { emb_mL: s.volumeMl ?? 0, feeding_method: 'bottle' }),
    name: s.loggedBy ?? null,
    remark: routineRemark(s),
    ...linkTo(dbId),
  };
}

/** The Routine row logged with this session: its saved link first, else (older rows) the same time and kind. */
export function linkedRoutineRow(s: BreastfeedingSession, rows: RoutineRecord[]): RoutineRecord | null {
  if (s.dbId !== undefined) {
    const linked = rows.find((r) => r.linked_table === NURSING_LINK_TABLE && Number(r.linked_id) === s.dbId);
    if (linked) return linked;
  }
  if (!canLogInRoutine(s)) return null;
  return (
    rows.find((r) => {
      if (r.linked_table || r.date !== s.date || hhmm(r.time) !== hhmm(s.time)) return false;
      return s.sessionType === 'latch'
        ? normalizeFeedingMethod(r.feeding_method) === 'latch'
        : r.emb_mL === s.volumeMl && (r.remark ?? '').startsWith(FRESH_REMARK);
    }) ?? null
  );
}

/**
 * What to change on the linked feed after its session was edited, or null when nothing. A value the
 * person changed in Routine itself (it no longer matches the session's old one) is left alone.
 */
export function followSessionEdit(before: BreastfeedingSession, after: SessionValues, row: RoutineRecord): NewRoutineRecordInput | null {
  const out: NewRoutineRecordInput = {};
  if ((after.date !== before.date || hhmm(after.time) !== hhmm(before.time)) && row.date === before.date && hhmm(row.time) === hhmm(before.time)) {
    out.date = after.date;
    out.time = after.time;
  }
  if (before.sessionType === 'latch') {
    if (after.durationMin !== before.durationMin && row.feed_duration_min === before.durationMin) out.feed_duration_min = after.durationMin;
    const ml = weighedMl(after);
    if (ml !== weighedMl(before) && (row.emb_mL || null) === weighedMl(before)) out.emb_mL = ml;
  } else if ((after.volumeMl ?? 0) > 0 && after.volumeMl !== before.volumeMl && row.emb_mL === before.volumeMl) {
    out.emb_mL = after.volumeMl;
  }
  if (after.loggedBy !== before.loggedBy && (row.name ?? '') === (before.loggedBy ?? '')) out.name = after.loggedBy ?? null;
  const remark = routineRemark(after);
  if (remark !== routineRemark(before) && row.remark === routineRemark(before)) out.remark = remark;
  if (Object.keys(out).length === 0) return null;
  return { ...out, ...(row.linked_table ? {} : linkTo(before.dbId)) };
}

/**
 * How to take the feed out of Routine while its session stays: 'delete' for a row that holds nothing
 * else, or the values to clear when it also holds a diaper or other milk added in Routine.
 */
export function removeFeedFromRow(s: Pick<BreastfeedingSession, 'sessionType' | 'notes'>, row: RoutineRecord): 'delete' | NewRoutineRecordInput {
  const latch = s.sessionType === 'latch';
  const weighed = latch && row.emb_mL !== null && row.emb_mL === weighedMl(s);
  const otherMilk = (row.formula_mL ?? 0) > 0 || (latch && !weighed && (row.emb_mL ?? 0) > 0);
  if (!otherMilk && !row.diaper && !row.stool) return 'delete';
  const remark = (row.remark ?? '').replace(latch ? /^Latch \([^)]*\)(?: · )?/ : /^Fresh EBM(?: · )?/, '');
  return {
    ...(latch && !weighed ? {} : { emb_mL: null }),
    ...(latch || !otherMilk ? { feed_duration_min: null, feeding_method: null } : {}),
    remark: remark || null,
    linked_table: null,
    linked_id: null,
  };
}

/** Ids of the sessions that also have a feed in Routine, for the Records list. */
export function sessionsInRoutine(sessions: BreastfeedingSession[], rows: RoutineRecord[]): Set<string> {
  const byId = new Set(rows.filter((r) => r.linked_table === NURSING_LINK_TABLE).map((r) => Number(r.linked_id)));
  const byTime = new Map<string, RoutineRecord[]>();
  for (const r of rows) {
    if (r.linked_table) continue;
    const key = `${r.date}T${hhmm(r.time)}`;
    byTime.set(key, [...(byTime.get(key) ?? []), r]);
  }
  const out = new Set<string>();
  for (const s of sessions) {
    if (s.dbId !== undefined && byId.has(s.dbId)) out.add(s.id);
    else if (linkedRoutineRow(s, byTime.get(`${s.date}T${hhmm(s.time)}`) ?? [])) out.add(s.id);
  }
  return out;
}
