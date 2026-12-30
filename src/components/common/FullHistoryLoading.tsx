import React from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { backdropClose } from '../../utils/backdropClose';

/**
 * Shown in place of a pop-up that works on the whole history (import, backup, clean-up)
 * while the older records are still being fetched. Use with `useHistoryNeed('all')`.
 */
export const FullHistoryLoading: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { isOlderHistoryLoading, loadOlderHistory } = useApp();
  return (
    <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75" {...backdropClose(onClose)}>
      <div
        role="dialog"
        aria-label="Loading older records"
        className="bae-panel relative bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-700"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-base font-bold text-stone-900 dark:text-white pr-8">
          {isOlderHistoryLoading ? 'Loading older records...' : 'Older records did not load'}
        </h3>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
          {isOlderHistoryLoading
            ? 'This needs the full history, not only the recent months. One moment.'
            : 'Check the connection and try again.'}
        </p>
        {!isOlderHistoryLoading && (
          <button
            type="button"
            onClick={() => loadOlderHistory('all')}
            className="mt-4 h-11 px-4 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-sm font-bold cursor-pointer"
          >
            Try again
          </button>
        )}
      </div>
    </div>
  );
};
