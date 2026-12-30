import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { backdropClose } from '../../utils/backdropClose';

interface EditAuthModalProps {
  isOpen: boolean;
  title?: string;
  description?: string;
  onClose: () => void;
  onAuthenticated: () => void;
}

export const EditAuthModal: React.FC<EditAuthModalProps> = ({
  isOpen,
  title = 'Confirm Record Modification',
  description = 'Check the confirmation box below to unlock editing for this entry.',
  onClose,
  onAuthenticated,
}) => {
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setIsConfirmed(false);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmed) {
      setErrorMsg('Please check the confirmation box to proceed.');
      return;
    }

    setErrorMsg(null);
    setIsConfirmed(false);
    onAuthenticated();
  };

  return (
    <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs" {...backdropClose(onClose)}>
      <div className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative">
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">{title}</h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Quick edit confirmation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">{description}</p>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-2xl border transition-colors cursor-pointer select-none ${
              isConfirmed
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-stone-900 dark:text-white'
                : 'bg-stone-50 dark:bg-stone-800/70 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-300 dark:hover:border-stone-600'
            }`}
          >
            <input
              type="checkbox"
              checked={isConfirmed}
              autoFocus
              onChange={(e) => {
                setIsConfirmed(e.target.checked);
                if (errorMsg) setErrorMsg(null);
              }}
              className="mt-0.5 w-4 h-4 rounded border-stone-300 dark:border-stone-600 text-emerald-600 focus:ring-emerald-500/40 cursor-pointer shrink-0"
            />
            <span className="text-xs font-semibold leading-snug">
              I confirm I want to modify or unlock editing for this record.
            </span>
          </label>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isConfirmed}
              className="px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Confirm &amp; Unlock
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
