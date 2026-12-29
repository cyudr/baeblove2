import React from 'react';
import { KindToggle } from '../../common/KindToggle';
import type { LinkedDiaperDraft } from '../../common/LinkedDiaperFields';
import { TIMED_ACTIVITY_KINDS, type TimedActivityKind } from '../../../lib/activityTimerStore';

/** What the Routine Activity card logs, in the order of its sub tabs. */
export type ActivityLogKind = 'sleep' | TimedActivityKind;

export const ACTIVITY_LOG_KINDS: ActivityLogKind[] = ['sleep', ...TIMED_ACTIVITY_KINDS];

/** What was already entered in a past log form, kept when switching to another kind. */
export interface PastLogCarry {
  /** Only when the times were changed by hand; otherwise the new kind uses its own usual length. */
  times: { startDate: string; startTime: string; endDate: string; endTime: string } | null;
  caregiver: string;
  remark: string;
  diaper: LinkedDiaperDraft;
}

/** Asks a panel of the Activity card to open its past log form; a new `nonce` is a new request. */
export interface PastLogRequest {
  kind: ActivityLogKind;
  nonce: number;
  carry?: PastLogCarry;
}

/** The part of the sleep, bath and activity forms that all of them share. */
interface PastLogFields {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  caregiver: string;
  remark: string;
  diaper: LinkedDiaperDraft;
  timesTouched?: boolean;
}

export const pastLogCarry = (f: PastLogFields): PastLogCarry => ({
  times: f.timesTouched
    ? { startDate: f.startDate, startTime: f.startTime, endDate: f.endDate, endTime: f.endTime }
    : null,
  caregiver: f.caregiver,
  remark: f.remark,
  diaper: f.diaper,
});

/** "What to log" at the top of the form opened by the Activity card's "Log an activity" button. */
export const ActivityLogToggle: React.FC<{
  selected: ActivityLogKind;
  onSwitch: (kind: ActivityLogKind) => void;
}> = ({ selected, onSwitch }) => (
  <KindToggle
    label="What to log"
    className="flex-wrap"
    dense
    items={ACTIVITY_LOG_KINDS.map((kind) => ({ kind }))}
    selected={[selected]}
    onToggle={(kind) => {
      if (kind !== selected) onSwitch(kind as ActivityLogKind);
    }}
  />
);
