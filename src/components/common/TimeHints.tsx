import React from 'react';
import { useApp } from '../../context/AppContext';
import { doesRecordMatchProfile } from '../../utils/careInterpreter';
import { clashingSleep, feedEndsAhead, sleepClash, startAhead, timedEvents } from '../../utils/timeChecks';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const Hint: React.FC<{ children: React.ReactNode; action?: string; onAction?: () => void }> = ({ children, action, onAction }) => (
  <div
    role="note"
    className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
  >
    <span className="min-w-0 tabular-nums">{children}</span>
    {action && (
      <button
        type="button"
        onClick={onAction}
        className="shrink-0 min-h-11 px-3 rounded-xl bg-amber-700 text-white font-bold tabular-nums cursor-pointer"
      >
        {action}
      </button>
    )}
  </div>
);

/** The date and time are still to come, often a late feed logged after midnight: one tap picks the right day. */
export const StartAheadHint: React.FC<{
  date: string;
  /** Empty for a form with only a date. */
  time: string;
  onStart: (date: string, time: string) => void;
  /** "The end" where a form has more than one time. */
  what?: string;
}> = ({ date, time, onStart, what }) => {
  const ahead = startAhead(date, time, Date.now());
  if (!ahead) return null;
  const day = new Date(ahead.pastMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  if (!time) {
    return (
      <Hint action={`Today, ${day}`} onAction={() => onStart(ymd(ahead.pastMs), '')}>
        {what ?? 'This date'} is still to come. Did you mean today?
      </Hint>
    );
  }
  return (
    <Hint action={`${day}, ${clock(ahead.pastMs)}`} onAction={() => onStart(ymd(ahead.pastMs), clock(ahead.pastMs))}>
      {what ?? 'This time'} is still to come. Did you mean the last {clock(ahead.pastMs)}?
    </Hint>
  );
};

/** New feed whose time and length put its end in the future: one tap makes it end now instead. */
export const FeedEndHint: React.FC<{
  date: string;
  time: string;
  durationMin: string;
  onStart: (date: string, time: string) => void;
}> = ({ date, time, durationMin, onStart }) => {
  const ahead = feedEndsAhead(date, time, parseInt(durationMin, 10) || null, Date.now());
  if (!ahead) return null;
  return (
    <Hint
      action={`Began ${clock(ahead.startedMs)}`}
      onAction={() => onStart(ymd(ahead.startedMs), clock(ahead.startedMs))}
    >
      This feed would end at {clock(ahead.endMs)}, which is still to come. Is it over already?
    </Hint>
  );
};

/** In the feed, bath and activity forms: a sleep is logged over the same time. */
export const DuringSleepHint: React.FC<{ startMs: number | null; endMs: number | null }> = ({ startMs, endMs }) => {
  const { sleep } = useApp();
  const span = clashingSleep(startMs, endMs, sleep.activeRecords);
  if (!span) return null;
  return (
    <Hint>
      A sleep is logged from {clock(span.start)} to {clock(span.end)}, over this time. Check both times.
    </Hint>
  );
};

/** In the sleep form: something else is logged during this sleep. */
export const SleepClashHint: React.FC<{
  startMs: number | null;
  endMs: number | null;
  editingId: number | null;
  onFix: (field: 'start' | 'end', date: string, time: string) => void;
}> = ({ startMs, endMs, editingId, onFix }) => {
  const { activeProfile, routineRecords, activities, sleep } = useApp();
  if (!activeProfile) return null;
  const clash = sleepClash(
    startMs,
    endMs,
    timedEvents(
      routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)),
      activities.activeRecords,
      sleep.activeRecords,
      editingId
    )
  );
  if (!clash) return null;
  const { event, fix } = clash;
  return (
    <Hint
      action={fix ? `${fix.field === 'end' ? 'Woke' : 'Asleep'} ${clock(fix.atMs)}` : undefined}
      onAction={fix ? () => onFix(fix.field, ymd(fix.atMs), clock(fix.atMs)) : undefined}
    >
      {event.what} logged at {clock(event.start)}
      {event.end - event.start > 60_000 ? ` to ${clock(event.end)}` : ''}, during this sleep.
    </Hint>
  );
};
