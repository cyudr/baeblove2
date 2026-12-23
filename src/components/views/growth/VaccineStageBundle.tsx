import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Group } from '../../../lib/immunisationSchedule';

interface VaccineStageBundleProps {
  /** 'past' or 'later'. */
  kind: string;
  title: string;
  groups: Group[];
  status: string;
  statusClassName?: string;
  renderStage: (group: Group) => React.ReactNode;
}

/** Several stages of the Vaccines card folded together in one row ("Past vaccines", "Later vaccines"). */
export const VaccineStageBundle: React.FC<VaccineStageBundleProps> = ({
  kind,
  title,
  groups,
  status,
  statusClassName = 'text-stone-500 dark:text-stone-400',
  renderStage,
}) => {
  const [open, setOpen] = useState(false);
  if (groups.length === 0) return null;
  return (
    <section data-vaccine-bundle={kind} className="rounded-2xl border border-stone-200 dark:border-stone-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-12 px-3 py-1.5 flex items-center gap-2 text-left cursor-pointer"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-stone-900 dark:text-white">{title}</span>
          <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
            {groups.map((g) => g.slot.label).join(', ')}
          </span>
        </span>
        <span className={`text-right text-[0.6875rem] font-semibold ${statusClassName}`}>{status}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && <div className="px-2 pb-2 space-y-2">{groups.map(renderStage)}</div>}
    </section>
  );
};
