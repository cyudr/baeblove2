import React from 'react';
import { RotateCcw } from 'lucide-react';
import { undo, usePendingDeletes } from '../../lib/undoStore';

/** "Deleted … Undo" bar above the tab bar while a delete waits (round 3 review, P1). */
export const UndoToast: React.FC = () => {
  const list = usePendingDeletes();
  const last = list[list.length - 1];
  if (!last) return null;
  return (
    <div
      role="status"
      className="fixed z-50 left-1/2 -translate-x-1/2 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] md:bottom-24 w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xl pl-4 pr-1.5 py-1.5 flex items-center gap-2"
    >
      <span className="flex-1 min-w-0 text-sm truncate">
        {last.verb ?? 'Deleted'} {last.label}
        {list.length > 1 ? ` (+${list.length - 1} more)` : ''}
      </span>
      <button
        type="button"
        onClick={() => undo(last.key)}
        className="min-h-11 px-3 rounded-xl text-sm font-bold text-emerald-300 dark:text-emerald-700 hover:bg-white/10 dark:hover:bg-stone-900/10 flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" />
        Undo
      </button>
    </div>
  );
};
