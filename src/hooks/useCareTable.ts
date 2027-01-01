import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChildProfile } from '../types';
import type { CareTableRowBase, makeCareTable } from '../lib/extraCareTables';
import { getProfileNumericId } from '../lib/entriesStorage';
import { doesRecordMatchProfile } from '../utils/careInterpreter';
import { OFFLINE_SYNCED_EVENT } from '../lib/offlineQueue';

type CareTableApi<T extends CareTableRowBase> = ReturnType<typeof makeCareTable<T>>;

export interface CareTableState<T extends CareTableRowBase> {
  /** Every row in the table (all profiles). */
  records: T[];
  /** Rows of the active profile, newest first. */
  activeRecords: T[];
  /** Records whose timer runs again, left out of the two lists above (useResumedRecord.ts). */
  resumed: T[];
  /** True until the owner runs the SQL that creates the table. */
  isMissing: boolean;
  /**
   * Which request finished last: 'all', a first day (YYYY-MM-DD), or undefined before the
   * first load. Tables that always load whole report 'all'.
   */
  loadedFrom: string | undefined;
  /** The request that failed last (a new object each time), so the caller can stop waiting for it. */
  failedFrom: { from: string } | undefined;
  add: (input: Partial<T>) => Promise<{ record: T | null; error?: string }>;
  edit: (id: number, updates: Partial<T>) => Promise<{ record: T | null; error?: string }>;
  remove: (id: number) => Promise<{ error?: string }>;
}

const NONE: never[] = [];

/** Loads one of the newer care tables, keeps it live with Realtime, and scopes it to the profile. */
export function useCareTable<T extends CareTableRowBase>(
  api: CareTableApi<T>,
  activeProfile: ChildProfile | undefined,
  /** First day to load for busy tables (src/lib/historyWindow.ts); null or omitted = everything. */
  sinceYmd: string | null = null
): CareTableState<T> {
  const [records, setRecords] = useState<T[]>([]);
  const [isMissing, setIsMissing] = useState(false);
  const [loadedFrom, setLoadedFrom] = useState<string | undefined>(undefined);
  const [failedFrom, setFailedFrom] = useState<{ from: string } | undefined>(undefined);
  const since = api.spec.windowed ? sinceYmd : null;

  useEffect(() => {
    let mounted = true;
    const load = () =>
      void api.fetchAll(since).then(({ rows, missing }) => {
        if (!mounted) return;
        setIsMissing(missing);
        if (rows !== null) {
          setRecords(rows);
          setLoadedFrom(since ?? 'all');
        } else {
          setFailedFrom({ from: since ?? 'all' });
        }
      });
    load();
    // Logs made offline were just sent: reload so temporary rows become the saved ones.
    window.addEventListener(OFFLINE_SYNCED_EVENT, load);
    const unsubscribe = api.subscribe({
      onUpsert: (row) =>
        setRecords((prev) => api.sortRows([row, ...prev.filter((r) => r.id !== row.id)])),
      onDelete: (id) => setRecords((prev) => prev.filter((r) => r.id !== id)),
    });
    return () => {
      mounted = false;
      window.removeEventListener(OFFLINE_SYNCED_EVENT, load);
      unsubscribe();
    };
  }, [api, since]);

  const activeRecords = useMemo(
    () => (activeProfile ? records.filter((r) => doesRecordMatchProfile(r, activeProfile)) : records),
    [records, activeProfile]
  );

  const add = useCallback(
    async (input: Partial<T>) => {
      const withProfile = {
        ...input,
        profile_id:
          input.profile_id !== undefined
            ? input.profile_id
            : activeProfile
              ? String(getProfileNumericId(activeProfile.id) ?? '')
              : null,
      } as Partial<T>;
      const res = await api.insert(withProfile);
      if (res.record) {
        const row = res.record;
        setIsMissing(false);
        setRecords((prev) => api.sortRows([row, ...prev.filter((r) => r.id !== row.id)]));
      }
      return res;
    },
    [api, activeProfile]
  );

  const edit = useCallback(
    async (id: number, updates: Partial<T>) => {
      const res = await api.update(id, updates);
      if (res.record) {
        const row = res.record;
        setRecords((prev) => api.sortRows(prev.map((r) => (r.id === id ? row : r))));
      }
      return res;
    },
    [api]
  );

  const remove = useCallback(
    async (id: number) => {
      setRecords((prev) => prev.filter((r) => r.id !== id));
      return api.remove(id);
    },
    [api]
  );

  return { records, activeRecords, resumed: NONE, isMissing, loadedFrom, failedFrom, add, edit, remove };
}
