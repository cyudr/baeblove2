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
  /** True until the owner runs the SQL that creates the table. */
  isMissing: boolean;
  add: (input: Partial<T>) => Promise<{ record: T | null; error?: string }>;
  edit: (id: number, updates: Partial<T>) => Promise<{ record: T | null; error?: string }>;
  remove: (id: number) => Promise<{ error?: string }>;
}

/** Loads one of the newer care tables, keeps it live with Realtime, and scopes it to the profile. */
export function useCareTable<T extends CareTableRowBase>(
  api: CareTableApi<T>,
  activeProfile: ChildProfile | undefined
): CareTableState<T> {
  const [records, setRecords] = useState<T[]>([]);
  const [isMissing, setIsMissing] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = () =>
      void api.fetchAll().then(({ rows, missing }) => {
        if (!mounted) return;
        setIsMissing(missing);
        if (rows !== null) setRecords(rows);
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
  }, [api]);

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

  return { records, activeRecords, isMissing, add, edit, remove };
}
