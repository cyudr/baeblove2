import React from 'react';
import { Pencil } from 'lucide-react';
import { ChartTipBody } from '../../../charts/ChartTip';
import { isEditableTarget, useRhythmEdit } from '../../../charts/RhythmEdit';
import type { DayItem } from './dayRhythmData';

/**
 * Tip of a mark on the Rhythms Day and Align charts. A mark that stands for several feeds lists
 * each of them with its own edit pencil (owner, Dec 26 2026).
 */
export const DayItemTip: React.FC<{
  item: DayItem;
  /** Lines above the item's own, such as the date. */
  before?: DayItem['rows'];
  /** Closes the tip once a feed is opened for editing. */
  onClose: () => void;
}> = ({ item, before = [], onClose }) => {
  const rhythmEdit = useRhythmEdit();
  return (
    <>
      <ChartTipBody title={item.title} rows={[...before, ...item.rows]} />
      {item.parts && (
        <ul className="mt-1.5 divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
          {item.parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2 py-1">
              <span className="font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-100">{p.time}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-stone-800 dark:text-stone-100">{p.what}</span>
                {p.detail && <span className="line-clamp-2 break-words">{p.detail}</span>}
              </span>
              {rhythmEdit && isEditableTarget(p.target) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    rhythmEdit.edit([p.target]);
                    onClose();
                  }}
                  aria-label={`Edit the ${p.time} feed`}
                  title="Edit"
                  className="pointer-events-auto shrink-0 -mr-1.5 w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer touch-manipulation"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
};
