import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { KindToggle } from '../../common/KindToggle';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { readTimer } from '../../../lib/sleepTimerStore';
import { readActivityTimer, type TimedActivityKind } from '../../../lib/activityTimerStore';
import { useRecordEditIntent } from '../../../lib/recordEditIntent';
import { useQuickLogIntent } from '../../../lib/quickLogIntent';
import type { ActivityRecord } from '../../../types';
import { activityKindOf } from '../../../utils/activitySummary';
import { SleepCard } from './SleepCard';
import { TimedActivityPanel } from './TimedActivityPanel';

type ActivityTab = 'sleep' | TimedActivityKind;
const TABS: ActivityTab[] = ['sleep', 'bath', 'activity'];

function readSavedTab(): ActivityTab {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.activities.tabStorageKey);
    return TABS.includes(raw as ActivityTab) ? (raw as ActivityTab) : 'sleep';
  } catch {
    return 'sleep';
  }
}

/**
 * Routine Activity card (Dec 2026): Sleep, Bath and Activity sub tabs. Sleep is the sleep timer and
 * log as before (`sleep` table); Bath and Activity have the same timer and log, saved to the
 * `activities` table. All three panels stay mounted so a running timer, a quick log or a Records
 * edit works whichever sub tab is open.
 */
export const ActivityCard: React.FC = () => {
  const { activeProfile } = useApp();
  const profileId = activeProfile?.id;
  const [tab, setTabState] = useState<ActivityTab>(readSavedTab);
  const [editRequest, setEditRequest] = useState<{ record: ActivityRecord; nonce: number } | null>(null);
  const nonce = useRef(0);
  const [pastRequest, setPastRequest] = useState<Record<ActivityTab, number>>({ sleep: 0, bath: 0, activity: 0 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  const setTab = (next: ActivityTab) => {
    setTabState(next);
    try {
      window.localStorage.setItem(APP_CONFIG.activities.tabStorageKey, next);
    } catch {
      /* storage blocked: the tab is just not remembered */
    }
  };

  // Which sub tabs have a timer running, so a hidden one is not forgotten.
  const [runningTabs, setRunningTabs] = useState<ActivityTab[]>([]);
  useEffect(() => {
    const check = () =>
      setRunningTabs(
        TABS.filter((t) => (t === 'sleep' ? Boolean(readTimer(profileId)) : Boolean(readActivityTimer(profileId, t))))
      );
    check();
    const onStorage = (e: StorageEvent) => {
      if (e.key === APP_CONFIG.sleep.timerStorageKey || e.key === APP_CONFIG.activities.timerStorageKey) check();
    };
    window.addEventListener('storage', onStorage);
    // Timers started on this page do not fire a storage event: check now and then.
    const id = window.setInterval(check, 2000);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.clearInterval(id);
    };
  }, [profileId]);

  useRecordEditIntent('activity', (record) => {
    setTab(activityKindOf(record));
    nonce.current += 1;
    setEditRequest({ record, nonce: nonce.current });
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // Quick log Bath / Activity (+ button): show that sub tab; a running timer opens its Done form.
  const [stopRequest, setStopRequest] = useState<Record<TimedActivityKind, number>>({ bath: 0, activity: 0 });
  useQuickLogIntent(['bath', 'activity'], (kind) => {
    const k = kind as TimedActivityKind;
    setTab(k);
    setStopRequest((p) => ({ ...p, [k]: p[k] + 1 }));
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  const hiddenRunning = runningTabs.filter((t) => t !== tab);

  return (
    <div
      ref={cardRef}
      className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Activity</h3>
        <button
          type="button"
          onClick={() => setPastRequest((p) => ({ ...p, [tab]: p[tab] + 1 }))}
          className={`min-h-9 px-3 rounded-full text-xs font-bold flex items-center gap-1 cursor-pointer ${DATA_KINDS[tab].solid}`}
        >
          <Plus className="w-3.5 h-3.5" />
          {tab === 'sleep' ? 'Log a past sleep' : tab === 'bath' ? 'Log a past bath' : 'Log a past activity'}
        </button>
      </div>
      <KindToggle
        label="Activity sub tabs"
        items={TABS.map((t) => ({ kind: t }))}
        selected={[tab]}
        onToggle={(kind) => setTab(kind as ActivityTab)}
      />
      {hiddenRunning.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {hiddenRunning.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`min-h-8 px-2.5 rounded-full text-[0.6875rem] font-bold cursor-pointer ${DATA_KINDS[t].soft} ${DATA_KINDS[t].text}`}
            >
              {DATA_KINDS[t].label} timer is running. Show it
            </button>
          ))}
        </div>
      )}

      <div hidden={tab !== 'sleep'}>
        <SleepCard embedded onActivate={() => setTab('sleep')} pastRequest={pastRequest.sleep} />
      </div>
      <div hidden={tab !== 'bath'}>
        <TimedActivityPanel kind="bath" editRequest={editRequest} pastRequest={pastRequest.bath} stopRequest={stopRequest.bath} />
      </div>
      <div hidden={tab !== 'activity'}>
        <TimedActivityPanel kind="activity" editRequest={editRequest} pastRequest={pastRequest.activity} stopRequest={stopRequest.activity} />
      </div>
    </div>
  );
};
