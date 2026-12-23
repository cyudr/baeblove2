import React from 'react';
import { Plus } from 'lucide-react';

/** Adds a planned feed: sits at the right end of the row under a day's bar (owner, Dec 23 2026). */
export const PlanFeedButton: React.FC<{ onClick: () => void; dayWord: string }> = ({ onClick, dayWord }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`Add a planned feed for ${dayWord}`}
    title="Add a planned feed"
    className="shrink-0 inline-flex items-center justify-center gap-1 h-7 min-w-7 sm:px-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-[0.6875rem] font-sans font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950/70 transition-colors cursor-pointer touch-manipulation"
  >
    <Plus className="w-3.5 h-3.5" />
    {/* Phones: the plus alone, so the EBM / Formula / Gap text keeps its room on the one line. */}
    <span className="hidden sm:inline">Plan feed</span>
  </button>
);

/** Click handler for a day's piece of the strip: runs only for taps outside its feeds and buttons. */
export function onEmptySpace(run: (() => void) | undefined): React.MouseEventHandler<HTMLElement> | undefined {
  if (!run) return undefined;
  return (e) => {
    if ((e.target as Element).closest('button')) return;
    run();
  };
}
