import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { preferenceChanged } from '../../../lib/syncedPreferences';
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
import { ACTIVITY_LOG_KINDS, type ActivityLogKind, type PastLogCarry, type PastLogRequest } from './ActivityLogToggle';
import { UnfinishedDrafts, useUnfinishedDrafts } from './UnfinishedDrafts';
import { useDraftFinishRequest, type TimerDraft } from '../../../lib/timerDrafts';

type ActivityTab = ActivityLogKind;
const TABS = ACTIVITY_LOG_KINDS;

function readSavedTab(): ActivityTab {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.activities.tabStorageKey);
    return TABS.includes(raw as ActivityTab) ? (raw as ActivityTab) : 'sleep';
  } catch {
    return 'sleep';
  }
}

/**
 * Routine Activity card (Dec 2026): Sleep, Bath, Activity and Fussy sub tabs. Sleep is the sleep timer and
 * log as before (`sleep` table); the others have the same timer and log, saved to the
 * `activities` table. All panels stay mounted so a running timer, a quick log or a Records
 * edit works whichever sub tab is open.
 *
 * The card opens folded, like the Medicine card. Folded, the header says which timers are running
 * and a chip per running timer opens the card on that sub tab, so a running timer is never hidden.
 * The panels stay mounted while folded; a Records edit or quick log unfolds the card.
 */
export const ActivityCard: React.FC = () => {
  const { activeProfile } = useApp();
  const profileId = activeProfile?.id;
  const [tab, setTabState] = useState<ActivityTab>(readSavedTab);
  const [editRequest, setEditRequest] = useState<{ record: ActivityRecord; nonce: number } | null>(null);
  const nonce = useRef(0);
  const [pastRequest, setPastRequest] = useState<PastLogRequest | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  /** Folded by default; the header shows a short summary until it is expanded. */
  const [expanded, setExpanded] = useState(false);

  const scrollToCard = () =>
    window.requestAnimationFrame(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));

  /** Unfold on a sub tab (running timer chip, Records edit, quick log). */
  const openOn = (next: ActivityTab) => {
    setTab(next);
    setExpanded(true);
  };

  /** Open the past log form of a kind. Its panel must be showing, so the card moves to that sub tab. */
  const openPast = (kind: ActivityLogKind, carry?: PastLogCarry) => {
    openOn(kind);
    nonce.current += 1;
    setPastRequest({ kind, nonce: nonce.current, carry });
  };
  const pastFor = (kind: ActivityLogKind) => (pastRequest?.kind === kind ? pastRequest : null);

  const setTab = (next: ActivityTab) => {
    setTabState(next);
    try {
      window.localStorage.setItem(APP_CONFIG.activities.tabStorageKey, next);
      preferenceChanged('activity_tab');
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
    openOn(activityKindOf(record));
    nonce.current += 1;
    setEditRequest({ record, nonce: nonce.current });
    scrollToCard();
  });

  // Quick log Bath / Activity (+ button): show that sub tab; a running timer opens its Done form. Fussy starts at once.
  const [stopRequest, setStopRequest] = useState<Record<TimedActivityKind, number>>({ bath: 0, activity: 0, fussy: 0 });
  useQuickLogIntent(['bath', 'activity', 'fussy'], (kind) => {
    const k = kind as TimedActivityKind;
    openOn(k);
    setStopRequest((p) => ({ ...p, [k]: p[k] + 1 }));
    scrollToCard();
  });

  // Unfinished logs (timer drafts): shown folded or open, so they are not forgotten.
  const unfinished = useUnfinishedDrafts(profileId);
  const [draftRequest, setDraftRequest] = useState<{ draft: TimerDraft; nonce: number } | null>(null);
  const finishDraft = (draft: TimerDraft) => {
    openOn(draft.form as ActivityTab);
    nonce.current += 1;
    setDraftRequest({ draft, nonce: nonce.current });
    scrollToCard();
  };
  // Records card "Finish" on an unfinished sleep, bath or activity.
  useDraftFinishRequest((draft) => {
    if (draft.form === 'sleep' || draft.form === 'bath' || draft.form === 'activity' || draft.form === 'fussy') finishDraft(draft);
  });

  // Folded: every running timer gets a chip. Open: only timers on another sub tab.
  const hiddenRunning = expanded ? runningTabs.filter((t) => t !== tab) : runningTabs;
  const foldedSummary =
    runningTabs.length === 0
      ? 'No timer running'
      : `${runningTabs.map((t, i) => (i === 0 ? DATA_KINDS[t].label : DATA_KINDS[t].label.toLowerCase())).join(' and ')} ${
          runningTabs.length === 1 ? 'timer' : 'timers'
        } running`;

  return (
    <div
      ref={cardRef}
      className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="routine-activity-body"
          className="min-w-0 min-h-10 flex items-center gap-1.5 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Activity</h3>
            {!expanded && (
              <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">{foldedSummary}</span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          type="button"
          onClick={() => openPast(tab)}
          className={`min-h-9 px-3 rounded-full text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 ${DATA_KINDS[tab].solid}`}
        >
          <Plus className="w-3.5 h-3.5" />
          {/* One label for the whole card (owner, Dec 20 2026); its form
              starts on the open sub tab and can switch between them. */}
          Log an activity
        </button>
      </div>
      <div hidden={!expanded}>
        <KindToggle
          label="Activity sub tabs"
          dense
          items={TABS.map((t) => ({ kind: t }))}
          selected={[tab]}
          onToggle={(kind) => setTab(kind as ActivityTab)}
        />
      </div>
      {hiddenRunning.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {hiddenRunning.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => openOn(t)}
              className={`min-h-8 px-2.5 rounded-full text-[0.6875rem] font-bold cursor-pointer ${DATA_KINDS[t].soft} ${DATA_KINDS[t].text}`}
            >
              {DATA_KINDS[t].label} timer is running. Show it
            </button>
          ))}
        </div>
      )}

      <UnfinishedDrafts profileId={activeProfile?.id} drafts={unfinished} onFinish={finishDraft} />

      <div id="routine-activity-body" hidden={!expanded} className="space-y-3">
        <div hidden={tab !== 'sleep'}>
          <SleepCard
            embedded
            onActivate={() => {
              openOn('sleep');
              scrollToCard();
            }}
            pastRequest={pastFor('sleep')}
            onSwitchKind={openPast}
            draftRequest={draftRequest?.draft.form === 'sleep' ? draftRequest : null}
          />
        </div>
        <div hidden={tab !== 'bath'}>
          <TimedActivityPanel kind="bath" editRequest={editRequest} pastRequest={pastFor('bath')} onSwitchKind={openPast} stopRequest={stopRequest.bath} draftRequest={draftRequest} />
        </div>
        <div hidden={tab !== 'activity'}>
          <TimedActivityPanel kind="activity" editRequest={editRequest} pastRequest={pastFor('activity')} onSwitchKind={openPast} stopRequest={stopRequest.activity} draftRequest={draftRequest} />
        </div>
        <div hidden={tab !== 'fussy'}>
          <TimedActivityPanel kind="fussy" editRequest={editRequest} pastRequest={pastFor('fussy')} onSwitchKind={openPast} stopRequest={stopRequest.fussy} draftRequest={draftRequest} />
        </div>
      </div>
    </div>
  );
};
