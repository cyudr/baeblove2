import { useEffect } from 'react';
import { APP_CONFIG } from '../appConfig';
import type { ChildProfile } from '../types';
import { getProfileNumericId } from '../lib/entriesStorage';
import { announceStorageChange, registerSharedSlot } from '../lib/sharedState';
import { adoptRemoteTimer, readTimer, sleepSlotId, type RunningSleep } from '../lib/sleepTimerStore';
import {
  activitySlotId,
  adoptRemoteActivityTimer,
  readActivityTimer,
  type RunningActivity,
  type TimedActivityKind,
} from '../lib/activityTimerStore';
import { adoptRemoteFeedTimer, feedSlotId, parseFeedTimer, readFeedTimer, type FeedTimerState } from '../lib/feedTimerStore';
import { startTimerDraftSync } from '../lib/timerDrafts';
import { adoptRemotePlan, milkPlanSlotId, parseProfilePlan, readProfilePlan } from '../lib/milkPlanEdits';
import {
  adoptRemoteNursingPart,
  getNursingTimerPart,
  nursingSlotId,
  type NursingTimerForm,
} from '../lib/nursingTimerStore';

export const BOTTLE_PLAN_SLOT_ID = 'bottle-plan';

interface StoredBottlePlan {
  count: number;
  ml: number;
  tickedOn: string;
  ticked: number[];
}

const tables = APP_CONFIG.storage.tables;

function readBottlePlan(): StoredBottlePlan | null {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.breastfeeding.bottlePlan.storageKey);
    const json = raw ? (JSON.parse(raw) as Partial<StoredBottlePlan>) : null;
    if (!json || !Number.isFinite(Number(json.count)) || !Number.isFinite(Number(json.ml))) return null;
    return {
      count: Number(json.count),
      ml: Number(json.ml),
      tickedOn: typeof json.tickedOn === 'string' ? json.tickedOn : '',
      ticked: Array.isArray(json.ticked) ? json.ticked.map(Number).filter(Number.isInteger) : [],
    };
  } catch {
    return null;
  }
}

/**
 * Mirrors the running sleep, bath, activity and feed timers (of the open profile), the nursing timers and the milk stash
 * bottle plan to the database, so a second phone or another caregiver sees the same state.
 * Mounted once, near the top of the app.
 */
export function useSharedStateSync(activeProfile: ChildProfile | undefined): void {
  const profileId = activeProfile?.id;

  // Sleep timer of the open profile.
  useEffect(() => {
    if (!profileId) return;
    return registerSharedSlot<RunningSleep>({
      id: sleepSlotId(profileId),
      table: tables.activeTimers,
      profileId: getProfileNumericId(profileId),
      timerType: 'sleep',
      read: () => readTimer(profileId),
      write: (value) => adoptRemoteTimer(profileId, value),
      toRow: (value) => ({ started_at: new Date(value.startMs).toISOString(), state: value }),
      fromRow: (row) => {
        const s = row.state as Partial<RunningSleep> | null;
        return s && typeof s.startMs === 'number' && (s.type === 'nap' || s.type === 'night')
          ? { startMs: s.startMs, type: s.type, ...(typeof s.place === 'string' ? { place: s.place } : {}) }
          : null;
      },
      pushUntracked: true,
    });
  }, [profileId]);

  // Bath and activity timers of the open profile (Routine Activity card).
  useEffect(() => {
    if (!profileId) return;
    const kinds: TimedActivityKind[] = ['bath', 'activity'];
    const stops = kinds.map((kind) =>
      registerSharedSlot<RunningActivity>({
        id: activitySlotId(profileId, kind),
        table: tables.activeTimers,
        profileId: getProfileNumericId(profileId),
        timerType: kind,
        read: () => readActivityTimer(profileId, kind),
        write: (value) => adoptRemoteActivityTimer(profileId, kind, value),
        toRow: (value) => ({ started_at: new Date(value.startMs).toISOString(), state: value }),
        fromRow: (row) => {
          const s = row.state as Partial<RunningActivity> | null;
          return s && typeof s.startMs === 'number' ? { startMs: s.startMs, activity: String(s.activity ?? '') } : null;
        },
        pushUntracked: true,
      })
    );
    return () => stops.forEach((stop) => stop());
  }, [profileId]);

  // Feed stopwatch of the Routine feed form, per profile.
  useEffect(() => {
    if (!profileId) return;
    return registerSharedSlot<FeedTimerState>({
      id: feedSlotId(profileId),
      table: tables.activeTimers,
      profileId: getProfileNumericId(profileId),
      timerType: 'feed',
      read: () => readFeedTimer(profileId),
      write: (value) => adoptRemoteFeedTimer(profileId, value),
      toRow: (value) => ({ started_at: new Date(value.firstStartMs).toISOString(), state: value }),
      fromRow: (row) => parseFeedTimer(row.state),
      pushUntracked: true,
    });
  }, [profileId]);

  // Planned feeds changed by hand on the Milk intake bar, per profile (owner, Dec 19 2026: keep them in the database).
  useEffect(() => {
    if (!profileId) return;
    return registerSharedSlot<ReturnType<typeof readProfilePlan> & object>({
      id: milkPlanSlotId(profileId),
      table: tables.activeTimers,
      profileId: getProfileNumericId(profileId),
      timerType: 'milk_plan',
      read: () => readProfilePlan(profileId),
      write: (value) => adoptRemotePlan(profileId, value),
      toRow: (value) => ({ state: value }),
      fromRow: (row) => parseProfilePlan(row.state),
      // Changes made before sharing existed are sent once.
      pushUntracked: true,
    });
  }, [profileId]);

  // Draft records of every timer (timer_drafts): send changes made here, load the open ones.
  useEffect(() => startTimerDraftSync(profileId), [profileId]);

  // Nursing timers and the bottle plan belong to the family, not to one profile.
  useEffect(() => {
    // Latch and pump: one row each, so a change to one never overwrites the other.
    const nursingForms: NursingTimerForm[] = ['latch', 'pump'];
    const stopNursing = nursingForms.map((form) =>
      registerSharedSlot<Record<string, unknown>>({
        id: nursingSlotId(form),
        table: tables.activeTimers,
        profileId: null,
        timerType: form,
        read: () => getNursingTimerPart(form),
        write: (value) => adoptRemoteNursingPart(form, value),
        toRow: (value) => ({ state: value }),
        fromRow: (row) => (row.state && typeof row.state === 'object' ? (row.state as Record<string, unknown>) : null),
        pushUntracked: true,
      })
    );
    const stopPlan = registerSharedSlot<StoredBottlePlan>({
      id: BOTTLE_PLAN_SLOT_ID,
      table: tables.bottlePlans,
      profileId: null,
      read: readBottlePlan,
      write: (value) => {
        if (!value) return; // a plan is never removed, only replaced
        const key = APP_CONFIG.breastfeeding.bottlePlan.storageKey;
        try {
          window.localStorage.setItem(key, JSON.stringify(value));
          announceStorageChange(key);
        } catch {
          /* storage blocked */
        }
      },
      toRow: (value) => ({
        bottle_count: Math.round(value.count),
        bottle_ml: value.ml,
        ticked_on: /^\d{4}-\d{2}-\d{2}$/.test(value.tickedOn) ? value.tickedOn : null,
        ticked: value.ticked,
      }),
      fromRow: (row) => {
        const count = Number(row.bottle_count);
        const ml = Number(row.bottle_ml);
        if (!Number.isFinite(count) || !Number.isFinite(ml)) return null;
        return {
          count,
          ml,
          tickedOn: typeof row.ticked_on === 'string' ? row.ticked_on : '',
          ticked: Array.isArray(row.ticked) ? row.ticked.map(Number).filter(Number.isInteger) : [],
        };
      },
      // A plan nobody has touched is just the default: do not write it to the database.
      pushUntracked: false,
    });
    return () => {
      stopNursing.forEach((stop) => stop());
      stopPlan();
    };
  }, []);
}
