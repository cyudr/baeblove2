import { useEffect, useMemo, useState } from 'react';
import { APP_CONFIG } from '../appConfig';
import { readActivityTimer, TIMED_ACTIVITY_KINDS } from '../lib/activityTimerStore';
import type { CareTableRowBase } from '../lib/extraCareTables';
import { readTimer } from '../lib/sleepTimerStore';
import type { CareTableState } from './useCareTable';

/** Ids of the saved records whose timers run again (timerResume.ts), as "1,2". */
function resumedIds(table: 'sleep' | 'activities', profileId: string | undefined): string {
  const timers = table === 'sleep' ? [readTimer(profileId)] : TIMED_ACTIVITY_KINDS.map((k) => readActivityTimer(profileId, k));
  return timers.flatMap((t) => (t?.resumeOf !== undefined ? [t.resumeOf] : [])).join();
}

/**
 * A sleep or activity whose timer was resumed is the running one, not a finished one: it is left out
 * of the lists, totals and charts until its timer is finished or cancelled, or its time would count twice.
 */
export function useWithoutResumed<T extends CareTableRowBase>(
  table: 'sleep' | 'activities',
  state: CareTableState<T>,
  profileId: string | undefined
): CareTableState<T> {
  const [ids, setIds] = useState(() => resumedIds(table, profileId));
  useEffect(() => {
    const key = table === 'sleep' ? APP_CONFIG.sleep.timerStorageKey : APP_CONFIG.activities.timerStorageKey;
    const look = () => setIds(resumedIds(table, profileId));
    look();
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) look();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [table, profileId]);
  const { records, activeRecords } = state;
  const lists = useMemo(() => {
    if (!ids) return { records, activeRecords, resumed: [] as T[] };
    const held = new Set(ids.split(',').map(Number));
    return {
      records: records.filter((r) => !held.has(r.id)),
      activeRecords: activeRecords.filter((r) => !held.has(r.id)),
      resumed: records.filter((r) => held.has(r.id)),
    };
  }, [ids, records, activeRecords]);
  return { ...state, ...lists };
}
