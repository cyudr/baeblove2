import { APP_CONFIG } from '../appConfig';
import { announceStorageChange, sharedSlotChanged } from './sharedState';
import { timerDraftEnded, timerDraftProgress, type DraftEnd } from './timerDrafts';

/**
 * Feed stopwatch of the Routine feed form, per profile. Kept in localStorage so a refresh or a
 * locked phone does not lose it, mirrored to `active_timers` (timer_type 'feed') like the other
 * timers, and tracked as a draft record (timerDrafts.ts, form 'feed').
 */
export interface FeedTimerState {
  /** When the clock last started (ms), or null while paused. */
  startedAt: number | null;
  /** Time counted before that start. */
  baseMs: number;
  /** When the first start of this run happened (ms). */
  firstStartMs: number;
  /** The saved feed this timer carries on with (timerResume.ts): saving changes that record. */
  resumeOf?: number;
}

type Stored = Record<string, FeedTimerState>;

function readAll(): Stored {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.feedTimer.storageKey);
    const parsed = raw ? (JSON.parse(raw) as Stored) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function parseFeedTimer(raw: unknown): FeedTimerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Partial<FeedTimerState>;
  const baseMs = Number(v.baseMs);
  const startedAt = v.startedAt === null || v.startedAt === undefined ? null : Number(v.startedAt);
  if (!Number.isFinite(baseMs) || (startedAt !== null && !Number.isFinite(startedAt))) return null;
  if (startedAt === null && baseMs <= 0) return null;
  const firstStartMs = Number(v.firstStartMs);
  return {
    startedAt,
    baseMs: Math.max(0, baseMs),
    firstStartMs: Number.isFinite(firstStartMs) ? firstStartMs : startedAt ?? Date.now() - baseMs,
    ...(typeof v.resumeOf === 'number' ? { resumeOf: v.resumeOf } : {}),
  };
}

export function readFeedTimer(profileId: string | undefined): FeedTimerState | null {
  if (!profileId) return null;
  return parseFeedTimer(readAll()[profileId]);
}

export const feedSlotId = (profileId: string) => `feed:${profileId}`;

export const feedElapsedMs = (s: FeedTimerState | null, nowMs: number = Date.now()): number =>
  s ? s.baseMs + (s.startedAt !== null ? Math.max(0, nowMs - s.startedAt) : 0) : 0;

function store(profileId: string, value: FeedTimerState | null) {
  const all = readAll();
  if (value) all[profileId] = value;
  else delete all[profileId];
  try {
    window.localStorage.setItem(APP_CONFIG.feedTimer.storageKey, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the timer still runs until the page reloads.
  }
}

/** Starts, pauses or clears the feed timer here, and keeps its draft record. */
export function writeFeedTimer(profileId: string, value: FeedTimerState | null, end: DraftEnd = { status: 'discarded' }) {
  const before = readFeedTimer(profileId);
  store(profileId, value);
  sharedSlotChanged(feedSlotId(profileId));
  announceStorageChange(APP_CONFIG.feedTimer.storageKey);
  if (value) {
    timerDraftProgress('feed', profileId, {
      startedAtMs: value.firstStartMs,
      state: value,
      durationSec: Math.floor(feedElapsedMs(value) / 1000),
    });
  } else if (before) {
    timerDraftEnded('feed', profileId, end);
  }
}

/** Takes over the feed timer another device started, paused or cleared. */
export function adoptRemoteFeedTimer(profileId: string, value: FeedTimerState | null) {
  store(profileId, value);
  announceStorageChange(APP_CONFIG.feedTimer.storageKey);
}
