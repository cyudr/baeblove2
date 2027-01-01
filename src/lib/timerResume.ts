/**
 * Carrying on with the timer of a record (owner, Jan 1 2027): a saved one, a deleted one (put back
 * first) or a cancelled timer.
 *
 * - Sleep, bath, activity and fussy timers only hold a start, so they go on from the record's start
 *   as if they had never been stopped.
 * - Feed, latch and pump clocks go on from the minutes already counted; the time in between is not added.
 *
 * The saved record is not touched while its timer runs. The timer carries the record's id
 * (`resumeOf`), so Finish changes that record instead of adding a second one, and Cancel leaves it as it was.
 */
import { APP_CONFIG } from '../appConfig';
import type { ActivityRecord, BreastfeedingSession, RoutineRecord, SleepRecord } from '../types';
import { activityKindOf } from '../utils/activitySummary';
import { formatSleepMinutes, parseLocal } from '../utils/sleepSummary';
import { readActivityTimer, writeActivityTimer, type TimedActivityKind } from './activityTimerStore';
import { feedElapsedMs, parseFeedTimer, readFeedTimer, writeFeedTimer } from './feedTimerStore';
import {
  isNursingDraftActive,
  nursingDraftSeconds,
  putBackNursingTimer,
  resumeNursingTimer,
  type NursingTimerForm,
  type TimerClock,
  type TimerSides,
} from './nursingTimerStore';
import { readTimer, writeTimer } from './sleepTimerStore';
import { nursingRecordToSession } from '../context/appContextHelpers';
import { normalizeNursingRow } from './careTables/nursing';
import type { DeletedRecord } from './recentlyDeleted';
import { toActiveZone } from './gmtTimes';
import { reopenTimerDraft, type DraftForm, type TimerDraft } from './timerDrafts';

/** What happened, in words for the person. `ok` false: nothing was changed. */
export interface ResumeResult {
  ok: boolean;
  text: string;
}

const WORDS: Record<DraftForm, string> = {
  sleep: 'sleep',
  bath: 'bath',
  activity: 'activity',
  fussy: 'fussy',
  feed: 'feed',
  latch: 'latch',
  pump: 'pump',
};

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;
const capital = (w: string) => w[0].toUpperCase() + w.slice(1);

/** True for a record that started recently enough to carry on with. */
export function canResumeFrom(startMs: number | null, nowMs: number = Date.now()): startMs is number {
  return startMs !== null && startMs <= nowMs && nowMs - startMs <= APP_CONFIG.timerResume.maxAgeHours * 3_600_000;
}

/** Why this timer cannot start now, or null. One timer of a kind runs at a time. */
export function resumeBlocked(form: DraftForm, profileId: string | undefined): string | null {
  const busy =
    form === 'latch' || form === 'pump'
      ? isNursingDraftActive(form)
      : !profileId ||
        (form === 'feed'
          ? readFeedTimer(profileId) !== null
          : form === 'sleep'
            ? readTimer(profileId) !== null
            : readActivityTimer(profileId, form) !== null);
  return busy ? `A ${WORDS[form]} timer is already in use. Finish or cancel it first.` : null;
}

const since = (form: DraftForm, startMs: number): ResumeResult => ({
  ok: true,
  text: `${capital(WORDS[form])} timer running again, from ${clock(startMs)}.`,
});
const counted = (form: DraftForm, ms: number, paused = false): ResumeResult => ({
  ok: true,
  text: `${capital(WORDS[form])} timer ${paused ? 'back, paused' : 'running again'} at ${formatSleepMinutes(Math.floor(ms / 60_000))}.${
    paused ? ' Tap the side to go on.' : ''
  }`,
});
const TOO_OLD: ResumeResult = {
  ok: false,
  text: `Only records from the last ${APP_CONFIG.timerResume.maxAgeHours} hours can be resumed.`,
};

export const recordStartMs = (r: { date: string | null; time: string | null }): number | null => (r.time ? parseLocal(r.date, r.time) : null);

export function resumeSleep(profileId: string, r: SleepRecord): ResumeResult {
  const startMs = recordStartMs(r);
  if (!canResumeFrom(startMs)) return TOO_OLD;
  const blocked = resumeBlocked('sleep', profileId);
  if (blocked) return { ok: false, text: blocked };
  writeTimer(profileId, {
    startMs,
    type: r.sleep_type === 'night' ? 'night' : 'nap',
    ...(r.place ? { place: r.place } : {}),
    resumeOf: r.id,
  });
  return since('sleep', startMs);
}

export function resumeActivity(profileId: string, r: ActivityRecord): ResumeResult {
  const startMs = recordStartMs(r);
  const kind: TimedActivityKind = activityKindOf(r);
  if (!canResumeFrom(startMs)) return TOO_OLD;
  const blocked = resumeBlocked(kind, profileId);
  if (blocked) return { ok: false, text: blocked };
  writeActivityTimer(profileId, kind, { startMs, activity: (r.activity ?? '').trim(), resumeOf: r.id });
  return since(kind, startMs);
}

export function resumeFeed(profileId: string, r: RoutineRecord): ResumeResult {
  const startMs = recordStartMs(r);
  if (!canResumeFrom(startMs)) return TOO_OLD;
  const blocked = resumeBlocked('feed', profileId);
  if (blocked) return { ok: false, text: blocked };
  const baseMs = Math.max(0, r.feed_duration_min ?? 0) * 60_000;
  writeFeedTimer(profileId, { startedAt: Date.now(), baseMs, firstStartMs: startMs, resumeOf: r.id });
  return counted('feed', baseMs);
}

/** A saved latch or pump as its timer would have kept it, with the clocks standing still. */
export function timerPartOf(s: BreastfeedingSession, startMs: number): Record<string, unknown> {
  const at = (sec: number | undefined, min: number | undefined): TimerClock => ({
    accumMs: sec !== undefined ? sec * 1000 : Math.max(0, min ?? 0) * 60_000,
    runningSince: null,
  });
  const total = at(s.durationSec, s.durationMin);
  const startedAt = { date: s.date, time: s.time, atMs: startMs };
  let left = at(s.leftDurationSec, s.leftDurationMin);
  let right = at(s.rightDurationSec, s.rightDurationMin);
  const side: TimerSides = s.side;
  if (s.sessionType === 'latch') {
    // Only the total is known: it belongs to the side used, or is shared by both.
    if (left.accumMs + right.accumMs === 0) {
      const half = { accumMs: total.accumMs / 2, runningSince: null };
      left = side === 'left' ? total : side === 'both' ? half : left;
      right = side === 'right' ? total : side === 'both' ? half : right;
    }
    return { latchLeft: left, latchRight: right, latchStartedAt: startedAt, latchLead: null, latchLast: side === 'both' ? null : side, latchResumeOf: s.id };
  }
  // Pump sides run together, so each side counted the whole time unless the timer knew better.
  if (left.accumMs === 0 && side !== 'right') left = total;
  if (right.accumMs === 0 && side !== 'left') right = total;
  return {
    exprLeft: left,
    exprRight: right,
    exprTotal: total,
    exprStartedAt: startedAt,
    exprLead: null,
    exprLast: side,
    exprResumeOf: s.id,
    power: null,
    exprWasPower: (s.notes ?? '').includes(APP_CONFIG.breastfeeding.powerPump.noteTag),
  };
}

export function resumeNursing(s: BreastfeedingSession): ResumeResult {
  const form: NursingTimerForm = s.sessionType === 'latch' ? 'latch' : 'pump';
  const startMs = recordStartMs(s);
  if (!canResumeFrom(startMs)) return TOO_OLD;
  const blocked = resumeBlocked(form, undefined);
  if (blocked) return { ok: false, text: blocked };
  putBackNursingTimer(form, timerPartOf(s, startMs), Date.now());
  // A latch on both sides: nothing says which side goes on, and the app never picks one.
  const choose = form === 'latch' && s.side === 'both';
  if (!choose) resumeNursingTimer(form);
  return counted(form, nursingDraftSeconds(form) * 1000, choose);
}

/** Feed, latch and pump clocks go on from their counted minutes, so their age does not matter. */
const countsMinutes = (form: DraftForm) => form === 'feed' || form === 'latch' || form === 'pump';

/** Can this stopped or cancelled timer be carried on with? */
export const canResumeDraft = (d: TimerDraft, nowMs: number = Date.now()): boolean =>
  countsMinutes(d.form) || canResumeFrom(d.startedAtMs, nowMs);

/** Carries on with a cancelled timer, or one stopped with "Finish later". */
export function resumeDraft(d: TimerDraft, profileId: string | undefined): ResumeResult {
  if (!canResumeDraft(d)) return TOO_OLD;
  const blocked = resumeBlocked(d.form, profileId);
  if (blocked) return { ok: false, text: blocked };
  const stoppedAt = d.endedAtMs ?? d.updatedAtMs;
  const state = (d.state ?? {}) as { resumeOf?: unknown; place?: unknown };
  const keep = typeof state.resumeOf === 'number' ? { resumeOf: state.resumeOf } : {};
  reopenTimerDraft(d.key, 'running');
  if (d.form === 'latch' || d.form === 'pump') {
    putBackNursingTimer(d.form, (d.state ?? {}) as Record<string, unknown>, stoppedAt);
    resumeNursingTimer(d.form);
    return counted(d.form, nursingDraftSeconds(d.form) * 1000);
  }
  const pid = profileId as string;
  if (d.form === 'feed') {
    const kept = parseFeedTimer(d.state);
    const baseMs = feedElapsedMs(kept, stoppedAt);
    writeFeedTimer(pid, { startedAt: Date.now(), baseMs, firstStartMs: kept?.firstStartMs ?? d.startedAtMs, ...keep });
    return counted('feed', baseMs);
  }
  const f = d.fields;
  if (d.form === 'sleep') {
    const place = typeof f.place === 'string' ? f.place : state.place;
    writeTimer(pid, {
      startMs: d.startedAtMs,
      type: f.type === 'night' ? 'night' : 'nap',
      ...(typeof place === 'string' ? { place } : {}),
      ...keep,
    });
  } else {
    writeActivityTimer(pid, d.form, { startMs: d.startedAtMs, activity: typeof f.activity === 'string' ? f.activity : '', ...keep });
  }
  return since(d.form, d.startedAtMs);
}

/** The saved record an unfinished (stopped) timer was carrying on with, or null. */
export const resumedIdOf = (d: TimerDraft): number | null => {
  const id = (d.state as { resumeOf?: unknown } | null)?.resumeOf;
  return typeof id === 'number' ? id : null;
};

/** How to carry on with the timer of a deleted record once it is put back, or null when it has none. */
export interface DeletedTimer {
  form: DraftForm;
  /** `id`: the number the record has after it was put back. */
  resume: (id: number) => ResumeResult;
}

export function timerOfDeleted(deleted: DeletedRecord, profileId: string | undefined, nowMs: number = Date.now()): DeletedTimer | null {
  if (!profileId) return null;
  const row = toActiveZone(deleted.table, deleted.row);
  const at = { date: row.date ? String(row.date).slice(0, 10) : null, time: row.time ? String(row.time) : null };
  if (!canResumeFrom(recordStartMs(at), nowMs)) return null;
  if (deleted.table === 'sleep') {
    return { form: 'sleep', resume: (id) => resumeSleep(profileId, { ...(row as unknown as SleepRecord), id }) };
  }
  if (deleted.table === 'activities') {
    const record = row as unknown as ActivityRecord;
    return { form: activityKindOf(record), resume: (id) => resumeActivity(profileId, { ...record, id }) };
  }
  if (deleted.table === 'routine' && Number(row.feed_duration_min) > 0) {
    const record = { ...row, feed_duration_min: Number(row.feed_duration_min) } as unknown as RoutineRecord;
    return { form: 'feed', resume: (id) => resumeFeed(profileId, { ...record, id }) };
  }
  if (deleted.table === 'nursing') {
    const session = (id: number | string) => nursingRecordToSession(normalizeNursingRow({ ...row, id }), profileId);
    return { form: session(deleted.id).sessionType === 'latch' ? 'latch' : 'pump', resume: (id) => resumeNursing(session(id)) };
  }
  return null;
}
