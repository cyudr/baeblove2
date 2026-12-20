import React, { useEffect, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { formatOverviewCaption, normaliseOverviewCaption, overviewCaptionTemplate } from '../../lib/overviewCaption';

const cfg = APP_CONFIG.ui.overviewCaption;

interface Props {
  isOpen: boolean;
  /** The child's saved words (unset = default). */
  saved: string | undefined;
  ageLabel: string;
  onClose: () => void;
  /** undefined = go back to the default words. */
  onSave: (value: string | undefined) => void;
}

/** Edit the words under the Day number on the Overview header card. */
export const OverviewCaptionModal: React.FC<Props> = ({ isOpen, saved, ageLabel, onClose, onSave }) => {
  const [draft, setDraft] = useState(() => overviewCaptionTemplate(saved));

  useEffect(() => {
    if (isOpen) setDraft(overviewCaptionTemplate(saved));
  }, [isOpen, saved]);

  if (!isOpen) return null;

  const save = () => {
    onSave(normaliseOverviewCaption(draft));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="overview-caption-title"
        className="bae-panel bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative space-y-4"
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Pencil className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 id="overview-caption-title" className="text-base font-bold">
              Words under the day number
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">Your words</span>
            <input
              type="text"
              value={draft}
              maxLength={cfg.maxLength}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
              className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <span className="block text-xs text-stone-500 dark:text-stone-400">
              Write {cfg.ageToken} where the age should go. Leave it empty to use the default words.
            </span>
          </label>

          <div className="rounded-2xl bg-emerald-900 dark:bg-emerald-950 text-emerald-50 px-4 py-3">
            <div className="text-xs text-emerald-300">Preview</div>
            <div className="text-sm text-emerald-100 break-words">{formatOverviewCaption(draft, ageLabel) || '\u00a0'}</div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDraft(cfg.defaultTemplate)}
              className="text-xs font-semibold text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-100 cursor-pointer"
            >
              Use default words
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
