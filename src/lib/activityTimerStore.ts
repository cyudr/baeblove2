import { APP_CONFIG } from '../appConfig';
import { announceStorageChange, sharedSlotChanged } from './sharedState';
import { timerDraftEnded, timerDraftProgress, type DraftEnd } from './timerDrafts';

/**
 * Running bath, activity and fussy timers per profile (Routine Activity card), kept in localStorage so they
 * survive refresh and a locked phone, and mirrored to `active_timers` (timer_type 'bath',
 * 'activity' or 'fussy') so other devices see them, the same way as the sleep timer (sleepTimerStore.ts).
 */
export type TimedActivityKind = 'bath' | 'activity' | 'fussy';
export const TIMED_ACTIVITY_KINDS: TimedActivityKind[] = ['bath', 'activity', 'fussy'];

export interface RunningActivity {
  startMs: number;
  /** What it is, for example "Tummy time" (empty until picked). */
  activity: string;
  /** The saved record this timer carries on with (timerResume.ts): saving changes that record. */
  resumeOf?: number;
}

type Stored = Record<string, Partial<Record<TimedActivityKind, RunningActivity>>>;

function readAll(): Stored {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.activities.timerStorageKey);
    const parsed = raw ? (JSON.parse(raw) as Stored) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readActivityTimer(profileId: string | undefined, kind: TimedActivityKind): RunningActivity | null {
  if (!profileId) return null;
  const value = readAll()[profileId]?.[kind];
  return parseActivityTimer(value);
}

export function parseActivityTimer(raw: unknown): RunningActivity | null {
  const v = raw as Partial<RunningActivity> | null | undefined;
  if (!v || typeof v.startMs !== 'number') return null;
  return {
    startMs: v.startMs,
    activity: String(v.activity ?? ''),
    ...(typeof v.resumeOf === 'number' ? { resumeOf: v.resumeOf } : {}),
  };
}

export const activitySlotId = (profileId: string, kind: TimedActivityKind) => `${kind}:${profileId}`;

function store(profileId: string, kind: TimedActivityKind, value: RunningActivity | null) {
  const all = readAll();
  const mine = { ...(all[profileId] ?? {}) };
  if (value) mine[kind] = value;
  else delete mine[kind];
  if (Object.keys(mine).length > 0) all[profileId] = mine;
  else delete all[profileId];
  try {
    window.localStorage.setItem(APP_CONFIG.activities.timerStorageKey, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the timer still runs until the page reloads.
  }
}

/** Starts, changes or clears a timer on this device, and keeps its draft record (timerDrafts.ts). */
export function writeActivityTimer(
  profileId: string,
  kind: TimedActivityKind,
  value: RunningActivity | null,
  end: DraftEnd = { status: 'discarded' }
) {
  const before = readActivityTimer(profileId, kind);
  store(profileId, kind, value);
  sharedSlotChanged(activitySlotId(profileId, kind));
  // Same-page listeners (the floating pill, the resumed record in the lists) update at once.
  announceStorageChange(APP_CONFIG.activities.timerStorageKey);
  if (value) {
    if (!before || before.startMs !== value.startMs || before.activity !== value.activity) {
      timerDraftProgress(kind, profileId, { startedAtMs: value.startMs, state: value, fields: { activity: value.activity } });
    }
  } else if (before) {
    timerDraftEnded(kind, profileId, end);
  }
}

/** Takes over the timer another device started, changed or stopped. */
export function adoptRemoteActivityTimer(profileId: string, kind: TimedActivityKind, value: RunningActivity | null) {
  store(profileId, kind, value);
  announceStorageChange(APP_CONFIG.activities.timerStorageKey);
}
