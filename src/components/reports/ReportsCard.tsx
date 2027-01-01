import React, { Suspense, useState } from 'react';
import { CalendarDays, CalendarRange, ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { lazyView } from '../../utils/lazyView';
import type { ReportKind } from './CareReportModal';

// Fetched when first opened (and preloaded while idle), not with the first screen.
const CareReportModal = lazyView(() => import('./CareReportModal').then((m) => m.CareReportModal));

/** Opens the daily and the weekly report. On the Overview and in Settings, Reports & backup. */
export const ReportsCard: React.FC<{
  className?: string;
  /** Small drawings above the words (Overview). */
  pictures?: Partial<Record<ReportKind, React.ReactNode>>;
}> = ({ className = '', pictures }) => {
  const { activeProfile } = useApp();
  const [open, setOpen] = useState<ReportKind | null>(null);
  if (!activeProfile || activeProfile.type === 'fetal') return null;
  const button = (kind: ReportKind, Icon: typeof CalendarDays, label: string, sub: string) => (
    <button
      type="button"
      onClick={() => setOpen(kind)}
      className="min-w-0 min-h-14 rounded-2xl border border-stone-200 dark:border-stone-800 px-3 py-2 flex flex-col justify-center gap-2 text-left cursor-pointer hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
    >
      {pictures?.[kind]}
      <span className="w-full flex items-center gap-2.5">
        <Icon className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-stone-900 dark:text-white">{label}</span>
          <span className="block text-xs text-stone-500 dark:text-stone-400">{sub}</span>
      </span>
      <ChevronRight className="w-3.5 h-3.5 shrink-0 text-stone-400" aria-hidden="true" />
      </span>
    </button>
  );
  return (
    <section className={`bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 space-y-2.5 transition-colors ${className}`}>
      <h2 className="text-sm font-bold text-stone-900 dark:text-white">Reports</h2>
      <div className="grid grid-cols-2 gap-2">
        {button('daily', CalendarDays, 'Daily', 'One day, start to end')}
        {button('weekly', CalendarRange, 'Weekly', 'Averages and changes')}
      </div>
      {open && (
        <Suspense fallback={null}>
          <CareReportModal initialKind={open} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </section>
  );
};
