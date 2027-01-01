import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { DATA_KINDS } from '../../../lib/dataKinds';
import type { RoutineRecord } from '../../../types';
import { formatMl } from '../../../utils/mlAmount';

/** The feed in Routine that was logged with the nursing session being edited, with a bin to take it out. */
export const LinkedRoutineFeed: React.FC<{ row: RoutineRecord; onRemove: () => Promise<string | null> }> = ({ row, onRemove }) => {
  const [error, setError] = useState<string | null>(null);
  const style = DATA_KINDS.feed;
  const time = (row.time ?? '').slice(0, 5);
  const amount =
    (row.emb_mL ?? 0) > 0
      ? `${formatMl(row.emb_mL ?? 0)} mL`
      : (row.feed_duration_min ?? 0) > 0
        ? `${row.feed_duration_min} min`
        : '';
  return (
    <div className="space-y-1">
      <div className={`flex items-center justify-between gap-2 pl-3 min-h-11 rounded-xl text-xs font-semibold ${style.soft} ${style.text}`}>
        <span className="min-w-0 break-words">{['Also in Rhythms', amount].filter(Boolean).join(' · ')}</span>
        <span className="flex items-center shrink-0">
          <span className="font-mono tabular-nums">{time}</span>
          <button
            type="button"
            onClick={async () => {
              const problem = await onRemove();
              setError(problem ? `Could not remove it from Rhythms: ${problem}` : null);
            }}
            className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            aria-label={`Remove the feed ${time} from Rhythms`}
            title="Remove from Rhythms"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </span>
      </div>
      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
        Changes to the time, {(row.emb_mL ?? 0) > 0 ? 'amount' : 'minutes'} or caregiver here are made in Rhythms too.
      </p>
      {error && (
        <p role="alert" className="text-[0.6875rem] font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
};
