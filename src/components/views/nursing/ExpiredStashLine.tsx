import React, { useState } from 'react';
import type { MilkStashItem } from '../../../types';
import { roundMl } from '../../../utils/mlAmount';
import { deleteWithUndo, useIsPendingDelete } from '../../../lib/undoStore';
import {
  getLocalNowTimeStr as getCurrentTimeStr,
  getLocalTodayDateStr as getCurrentDateStr,
} from '../../../utils/ageCalculator';

const CLEAR_KEY = 'stash-expired';

/**
 * Milk past its storage limit, with one button that marks all of it as discarded (owner, Dec 27 2026).
 * The records stay in the stash history, and Undo works for a few seconds.
 */
export const ExpiredStashLine: React.FC<{
  expired: MilkStashItem[];
  updateMilkStashItem: (id: string, updates: Partial<MilkStashItem>) => Promise<{ error?: string }>;
}> = ({ expired, updateMilkStashItem }) => {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isPending = useIsPendingDelete();
  if (expired.length === 0 || isPending(CLEAR_KEY)) return null;

  const word = expired.length === 1 ? '1 expired batch' : `${expired.length} expired batches`;
  const ml = roundMl(expired.reduce((sum, item) => sum + Math.max(0, item.remainingVolumeMl), 0));
  const clear = () => {
    setError(null);
    const usedAt = `${getCurrentDateStr()}T${getCurrentTimeStr()}`;
    const ids = expired.map((item) => item.id);
    deleteWithUndo(
      CLEAR_KEY,
      word,
      () => {
        setSaving(true);
        void (async () => {
          for (const id of ids) {
            const res = await updateMilkStashItem(id, { status: 'discarded', usedAt });
            if (res.error) {
              setError(`Could not clear all of them: ${res.error}`);
              break;
            }
          }
          setSaving(false);
        })();
      },
      'Discarded'
    );
  };

  return (
    <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 flex items-center gap-2">
      <div className="flex-1 min-w-0 text-xs text-rose-800 dark:text-rose-300">
        <strong>{word}</strong>, {ml} mL, not counted
        {error && <div className="font-semibold">{error}</div>}
      </div>
      <button
        type="button"
        onClick={clear}
        disabled={saving}
        className="min-h-11 px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-stone-900 text-xs font-bold text-rose-800 dark:text-rose-300 shrink-0 cursor-pointer disabled:opacity-60"
      >
        {saving ? 'Clearing' : 'Discard all'}
      </button>
    </div>
  );
};
