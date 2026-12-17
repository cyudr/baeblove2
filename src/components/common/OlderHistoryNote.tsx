import React from 'react';
import { useApp } from '../../context/AppContext';
import { formatDateWords } from '../../utils/formatDate';

/**
 * Goes under a list of records. While only recent history is loaded it says from which
 * day the list starts and offers the older records; once everything is loaded it shows nothing.
 */
export const OlderHistoryNote: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { historyLoadedFrom, isOlderHistoryLoading, loadOlderHistory } = useApp();
  if (historyLoadedFrom === null) return null;
  return (
    <div
      data-older-history
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/60 px-3 py-2 ${className}`}
    >
      <span className="text-xs text-stone-600 dark:text-stone-300">
        Showing records since {formatDateWords(historyLoadedFrom)}.
      </span>
      <button
        type="button"
        disabled={isOlderHistoryLoading}
        onClick={() => loadOlderHistory('all')}
        className="min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer disabled:opacity-60"
      >
        {isOlderHistoryLoading ? 'Loading older records...' : 'Load older records'}
      </button>
    </div>
  );
};
