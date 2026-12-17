import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { isHistoryCovered } from '../lib/historyWindow';

/**
 * Tells the app this screen shows records from `target` onward ('all' = everything, null =
 * nothing special). Older rows are fetched when they are not loaded yet.
 * Returns `ready` (the rows are there) and `loading`.
 */
export function useHistoryNeed(target: string | 'all' | null | undefined): { ready: boolean; loading: boolean } {
  const { historyLoadedFrom, isOlderHistoryLoading, loadOlderHistory } = useApp();
  const ready = isHistoryCovered(historyLoadedFrom, target);
  useEffect(() => {
    if (target && !ready) loadOlderHistory(target);
  }, [target, ready, loadOlderHistory]);
  return { ready, loading: !ready && isOlderHistoryLoading };
}
