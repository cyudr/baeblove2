import React, { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface FoldCardProps {
  title: React.ReactNode;
  /** One short line under the title while the card is folded. */
  summary?: React.ReactNode;
  /** Buttons or figures kept at the right of the header, folded or not. */
  action?: React.ReactNode;
  /** Cards open folded unless this is set. */
  defaultOpen?: boolean;
  /** Opens the card each time this changes to a new non-zero value (for example after adding an entry to it). */
  openSignal?: number;
  /** Card colours; the default is the plain white card. */
  toneClassName?: string;
  titleClassName?: string;
  children: React.ReactNode;
}

const PLAIN_TONE = 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 shadow-xs';

/**
 * A card that opens folded: the header (title, one summary line, chevron) toggles the body.
 * Same header pattern as the Routine Medicine card.
 */
export const FoldCard: React.FC<FoldCardProps> = ({
  title,
  summary,
  action,
  defaultOpen = false,
  openSignal = 0,
  toneClassName = PLAIN_TONE,
  titleClassName = 'text-[0.9375rem] font-bold text-stone-900 dark:text-white',
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  useEffect(() => {
    if (openSignal) setOpen(true);
  }, [openSignal]);
  return (
    <section data-fold-card={open ? 'open' : 'folded'} className={`rounded-3xl border px-4 ${toneClassName}`}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="min-w-0 flex-1 min-h-14 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <h3 className={titleClassName}>{title}</h3>
            {!open && summary && (
              <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">{summary}</span>
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {action && <div className="flex items-center gap-1.5 shrink-0">{action}</div>}
      </div>
      {open && (
        <div id={bodyId} className="pb-4 space-y-2.5">
          {children}
        </div>
      )}
    </section>
  );
};
