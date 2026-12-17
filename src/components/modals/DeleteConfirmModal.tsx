import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useDeleteConfirmRequest } from '../../lib/deleteConfirm';

/** The app-wide delete confirmation, styled like EditAuthModal (tick the box, then Delete). */
export const DeleteConfirmModal: React.FC = () => {
  const req = useDeleteConfirmRequest();
  const [isConfirmed, setIsConfirmed] = useState(false);

  useEffect(() => {
    setIsConfirmed(false);
  }, [req]);

  useEffect(() => {
    if (!req) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') req.resolve(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [req]);

  if (!req) return null;

  const cancel = () => req.resolve(false);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isConfirmed) req.resolve(true);
  };

  return (
    <div
      className="fixed inset-0 z-[80] bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bae-delete-confirm-title"
        className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative"
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="bae-delete-confirm-title" className="text-sm font-bold text-stone-900 dark:text-white">
                Confirm Record Deletion
              </h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">{req.label}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancel}
            aria-label="Close"
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
            Check the confirmation box below to delete this record.
            {req.detail ? ` ${req.detail}` : ''}
          </p>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-2xl border transition-colors cursor-pointer select-none ${
              isConfirmed
                ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-stone-900 dark:text-white'
                : 'bg-stone-50 dark:bg-stone-800/70 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-300 dark:hover:border-stone-600'
            }`}
          >
            <input
              type="checkbox"
              checked={isConfirmed}
              autoFocus
              onChange={(e) => setIsConfirmed(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-stone-300 dark:border-stone-600 text-rose-600 focus:ring-rose-500/40 cursor-pointer shrink-0"
            />
            <span className="text-xs font-semibold leading-snug">I confirm I want to delete this record.</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={cancel}
              className="px-3.5 py-2 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isConfirmed}
              className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Confirm &amp; Delete
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
