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
 * Milk past its storage limit leaves the list by itself and waits under Show (owner, Dec 30 2026). There,
 * one button marks all of it as discarded (owner, Dec 27 2026).
 * The records stay in the stash history, and Undo works for a few seconds.
 */
export const ExpiredStashLine: React.FC<{
  expired: MilkStashItem[];
  updateMilkStashItem: (id: string, updates: Partial<MilkStashItem>) => Promise<{ error?: string }>;
  /** The list below shows the expired milk now. */
  isShown: boolean;
  onShow: (show: boolean) => void;
}> = ({ expired, updateMilkStashItem, isShown, onShow }) => {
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
    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center gap-2">
      <div className="flex-1 min-w-0 text-xs text-stone-600 dark:text-stone-300">
        <strong className="text-stone-900 dark:text-white">{word}</strong>, {ml} mL
        <div>Past the storage time, so not counted.</div>
        {error && <div className="font-semibold text-rose-700 dark:text-rose-400">{error}</div>}
      </div>
      <button
        type="button"
        onClick={() => onShow(!isShown)}
        aria-pressed={isShown}
        className="min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0 cursor-pointer"
      >
        {isShown ? 'Hide' : 'Show'}
      </button>
      {isShown && (
      <button
        type="button"
        onClick={clear}
        disabled={saving}
        className="min-h-11 px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-stone-900 text-xs font-bold text-rose-800 dark:text-rose-300 shrink-0 cursor-pointer disabled:opacity-60"
      >
        {saving ? 'Clearing' : 'Discard all'}
      </button>
      )}
    </div>
  );
};
