import React from 'react';
import { UnitConverter } from '../../../data/growthStandards';
import {
  HeartPulse,
  ArrowRight,
  ChevronDown,
} from 'lucide-react';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import type {
  FetalMeasurement,
} from '../../../types';

export interface HistoryAttachedFetalTableProps {
  attachedFetalScans: FetalMeasurement[];
  foldedLogLimit: 5;
  isAttachedFetalExpanded: boolean;
  setIsAttachedFetalExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHistoryModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  unitSystem: import("../../../types").UnitSystem;
}

/** Attached pregnancy scans table of the Records screen, moved out of HistoryLogsView.tsx with its code unchanged. */
export const HistoryAttachedFetalTable: React.FC<HistoryAttachedFetalTableProps> = ({
  attachedFetalScans,
  foldedLogLimit,
  isAttachedFetalExpanded,
  setIsAttachedFetalExpanded,
  setIsHistoryModalOpen,
  unitSystem,
}) => {
    const newestAttached = [...attachedFetalScans].reverse();
    const canExpand = newestAttached.length > foldedLogLimit;
    const visibleAttached = isAttachedFetalExpanded
      ? newestAttached
      : newestAttached.slice(0, foldedLogLimit);
    return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Attached Ultrasound Scans ({newestAttached.length})
            </h3>
            {canExpand && !isAttachedFetalExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {newestAttached.length} entries
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsHistoryModalOpen(true)}
            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Review Full Prenatal Journey</span>
            <ArrowRight className="w-3 h-3" />
          </button>
          {canExpand && (
            <button
              type="button"
              onClick={() => setIsAttachedFetalExpanded((prev) => !prev)}
              aria-expanded={isAttachedFetalExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isAttachedFetalExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isAttachedFetalExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
      </div>
      {newestAttached.length === 0 ? (
        <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          No attached ultrasound scans found for this baby profile.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-amber-50/60 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 text-stone-600 dark:text-stone-300 text-[0.6875rem] font-semibold">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Gestational Age</th>
                <th className="py-3 px-4">EFW</th>
                <th className="py-3 px-4">BPD</th>
                <th className="py-3 px-4">HC</th>
                <th className="py-3 px-4">AC</th>
                <th className="py-3 px-4">FL</th>
                <th className="py-3 px-4">Fundal Ht.</th>
                <th className="py-3 px-4">Clinic / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300 font-mono">
              {visibleAttached.map((m) => (
                <tr key={m.id} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors">
                  <td className="py-3.5 px-4 font-sans font-bold text-stone-900 dark:text-white whitespace-nowrap">
                    {m.date}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap font-bold text-amber-900 dark:text-amber-400">
                    {m.gestationalWeeks}w {m.gestationalDays}d
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
                    {m.efwGrams ? UnitConverter.formatFetalWeight(m.efwGrams, unitSystem) : '—'}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.bpdMm ? `${m.bpdMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.hcMm ? `${m.hcMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.acMm ? `${m.acMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">{m.flMm ? `${m.flMm} mm` : '—'}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    {m.fundalHeightCm ? `${m.fundalHeightCm} cm` : '—'}
                  </td>
                  <td className="py-3.5 px-4 font-sans whitespace-nowrap">
                    <RemarkTooltipCell remark={m.notes || m.scanLocation} label="Clinic / Notes" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canExpand && (
        <button
          type="button"
          onClick={() => setIsAttachedFetalExpanded((prev) => !prev)}
          className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>
            {isAttachedFetalExpanded
              ? `Fold to last ${foldedLogLimit} entries`
              : `Expand all ${newestAttached.length} entries (+${newestAttached.length - foldedLogLimit} more)`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isAttachedFetalExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
    );
};
