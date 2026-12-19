import React from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Title row of a Records card. The card opens folded like FoldCard: the title, one summary
 * line and a chevron toggle the list; the caregiver filter (children) shows while it is open.
 */
export const RecordsFoldHeader: React.FC<{
  open: boolean;
  onToggle: () => void;
  /** One short line under the title while the card is folded. */
  summary?: React.ReactNode;
  /** Id of the element the header shows and hides. */
  controls?: string;
  children?: React.ReactNode;
}> = ({ open, onToggle, summary, controls, children }) => (
  <div className="px-4 flex items-center justify-between gap-2">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      className="min-w-0 flex-1 min-h-14 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
    >
      <span className="min-w-0">
        <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
        {!open && summary && (
          <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">{summary}</span>
        )}
      </span>
      <ChevronDown
        className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
      />
    </button>
    {open && children && <div className="flex items-center gap-1.5 shrink-0">{children}</div>}
  </div>
);
