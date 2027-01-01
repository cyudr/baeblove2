import React, { useState } from 'react';
import { Moon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { readTimer, writeTimer, type RunningSleep } from '../../lib/sleepTimerStore';
import { clearBabyUp, type UpEvent } from '../../lib/wakePrompt';
import { startQuickLog } from './QuickLogButton';

const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const timeOf = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;

const buttonClass = 'min-h-11 px-3 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-60';

/**
 * Shown in place of the Asleep pill after a feed or diaper is logged during a running sleep: one tap
 * ends the sleep at that time and saves it (owner, Dec 27 2026).
 */
export const WakePrompt: React.FC<{
  event: UpEvent;
  running: RunningSleep;
  positionClass: string;
  onNavigate: (tab: string) => void;
}> = ({ event, running, positionClass, onNavigate }) => {
  const { activeProfile, sleep } = useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const time = timeOf(event.atMs);

  const endSleep = async () => {
    setSaving(true);
    setError(null);
    const ended = {
      date: dateOf(running.startMs),
      time: timeOf(running.startMs),
      end_date: dateOf(event.atMs),
      end_time: time,
      duration_min: Math.max(1, Math.floor(event.atMs / 60_000) - Math.floor(running.startMs / 60_000)),
      sleep_type: running.type,
      place: running.place?.trim() || null,
    };
    // A sleep whose timer was resumed is changed, not added again.
    const was = sleep.resumed.find((r) => r.id === running.resumeOf);
    const res = was
      ? await sleep.edit(was.id, ended)
      : await sleep.add({ ...ended, name: event.caregiver || null, remark: null });
    setSaving(false);
    if (!res.record) {
      setError(res.error ?? 'Could not save this sleep.');
      return;
    }
    // Only the sleep that was asked about is stopped, not one started meanwhile on another device.
    if (readTimer(event.profileId)?.startMs === running.startMs) {
      writeTimer(event.profileId, null, { status: 'completed', recordTable: 'sleep', recordId: res.record.id });
    }
    clearBabyUp();
  };

  return (
    <div
      role="region"
      aria-label="Did baby wake up?"
      className={`fixed z-40 left-1/2 -translate-x-1/2 ${positionClass} w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl shadow-lg bg-indigo-700 text-white p-3 space-y-2.5`}
    >
      <div className="flex items-start gap-2">
        <Moon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-sm font-bold">
            Did {activeProfile?.name || 'baby'} wake at <span className="tabular-nums">{time}</span>?
          </div>
          <div className="text-xs text-indigo-100">
            A {event.kind} was logged then, and the sleep timer is still running.
          </div>
          {error && (
            <div role="alert" className="text-xs font-semibold mt-1">
              {error}
            </div>
          )}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={() => void endSleep()} disabled={saving} className={`${buttonClass} bg-white text-indigo-800`}>
          {saving ? 'Saving' : `Yes, ${time}`}
        </button>
        <button
          type="button"
          onClick={() => {
            clearBabyUp();
            startQuickLog('sleep', onNavigate);
          }}
          disabled={saving}
          className={`${buttonClass} bg-indigo-600 text-white`}
        >
          Other time
        </button>
        <button type="button" onClick={clearBabyUp} disabled={saving} className={`${buttonClass} bg-indigo-600 text-white`}>
          Still asleep
        </button>
      </div>
    </div>
  );
};
