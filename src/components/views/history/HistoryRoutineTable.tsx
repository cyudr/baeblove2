import { stoolWords } from '../../../utils/stoolTexture';
import React from 'react';
import {
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  getDiaperBadgeClass,
  getDiaperLoadBadgeClass,
  getFeedingMethodBadgeClass,
  getRoutineRecordDate,
  getStoolBadgeClass,
} from '../../../utils/careInterpreter';
import {
  Plus,
  Trash2,
  Pencil,
  Droplets,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import { type MassImportTable } from '../../modals/MassImportModal';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import type {
  RoutineRecord,
} from '../../../types';
import { withDeleteConfirm } from '../../../lib/deleteConfirm';
import { roundMl } from '../../../utils/mlAmount';
import {
  type PendingEditAction,
} from './historyShared';

export interface HistoryRoutineTableProps {
  displayedRoutine: RoutineRecord[];
  duplicateRowKeys: Set<string>;
  foldedLogLimit: 5;
  isDuplicateScanOpen: boolean;
  isRoutineHistoryExpanded: boolean;
  onNavigateTab: ((tab: string) => void) | undefined;
  removeRoutineRecord: (id: number) => Promise<{
        error?: string;
    }>;
  setIsRoutineHistoryExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setMassImportTable: React.Dispatch<React.SetStateAction<MassImportTable | null>>;
  setPendingEditAction: React.Dispatch<React.SetStateAction<PendingEditAction | null>>;
  showDuplicatesOnly: boolean;
}

/** Routine table of the Records screen, moved out of HistoryLogsView.tsx with its code unchanged. */
export const HistoryRoutineTable: React.FC<HistoryRoutineTableProps> = ({
  displayedRoutine,
  duplicateRowKeys,
  foldedLogLimit,
  isDuplicateScanOpen,
  isRoutineHistoryExpanded,
  onNavigateTab,
  removeRoutineRecord,
  setIsRoutineHistoryExpanded,
  setMassImportTable,
  setPendingEditAction,
  showDuplicatesOnly,
}) => {
    const canExpand = displayedRoutine.length > foldedLogLimit;
    const visibleRows = isRoutineHistoryExpanded
      ? displayedRoutine
      : displayedRoutine.slice(0, foldedLogLimit);
    return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Droplets className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Routine Data History ({displayedRoutine.length})
            </h3>
            {canExpand && !isRoutineHistoryExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {displayedRoutine.length} entries
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMassImportTable('routine')}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mass Import</span>
          </button>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('routine')}
              className="text-xs font-semibold text-stone-600 dark:text-stone-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Routine</span>
            </button>
          )}
          {canExpand && (
            <button
              type="button"
              onClick={() => setIsRoutineHistoryExpanded((prev) => !prev)}
              aria-expanded={isRoutineHistoryExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isRoutineHistoryExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isRoutineHistoryExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
      </div>

      {displayedRoutine.length === 0 ? (
        <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          {isDuplicateScanOpen && showDuplicatesOnly
            ? 'No duplicate routine entries found.'
            : 'No routine entries found in Supabase yet. Log feeds or diapers in the Rhythms tab.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Caregiver</th>
                <th className="py-3 px-4">EBM (mL)</th>
                <th className="py-3 px-4">Formula (mL)</th>
                <th className="py-3 px-4">Total (mL)</th>
                <th className="py-3 px-4">Duration</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Diaper</th>
                <th className="py-3 px-4">Diaper Load</th>
                <th className="py-3 px-4">Stool</th>
                <th className="py-3 px-4">Remark</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
              {visibleRows.map((row) => {
                const totalVol = roundMl((row.emb_mL ?? 0) + (row.formula_mL ?? 0));
                const methodLabel = formatFeedingMethodLabel(row.feeding_method);
                const deleteKey = `routine-${row.id}`;
                const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      isDup
                        ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                        : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap font-bold text-stone-900 dark:text-white">
                      <span>{getRoutineRecordDate(row)}</span>
                      {row.time && (
                        <span className="ml-1.5 font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400 font-normal">
                          {row.time.slice(0, 5)}
                        </span>
                      )}
                      {isDup && (
                        <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                          · Duplicate
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">{row.name || '—'}</td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap text-emerald-700 dark:text-emerald-400 font-semibold">
                      {row.emb_mL !== null ? `${row.emb_mL} mL` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap text-amber-700 dark:text-amber-400 font-semibold">
                      {row.formula_mL !== null ? `${row.formula_mL} mL` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                      {totalVol > 0 ? `${totalVol} mL` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {row.feed_duration_min !== null
                        ? `${row.feed_duration_min} min`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {methodLabel ? (
                        <span
                          className={`inline-block font-semibold ${getFeedingMethodBadgeClass(row.feeding_method)}`}
                        >
                          {methodLabel}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.diaper ? (
                        <span
                          className={`inline-block font-semibold ${getDiaperBadgeClass(row.diaper)}`}
                        >
                          {row.diaper}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row['diaper load'] !== null ? (
                        <span
                          className={`inline-block font-mono font-bold ${getDiaperLoadBadgeClass(row['diaper load'])}`}
                        >
                          {formatDiaperLoadText(row['diaper load'])}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {stoolWords(row) ? (
                        <span
                          className={`inline-block font-bold ${getStoolBadgeClass(row.stool)}`}
                        >
                          {stoolWords(row)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <RemarkTooltipCell remark={row.remark} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPendingEditAction({ kind: 'routine', record: row })}
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Confirm to edit routine entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            withDeleteConfirm('routine entry', () => {
                              void removeRoutineRecord(row.id);
                            })
                          }
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title="Delete routine entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canExpand && (
        <button
          type="button"
          onClick={() => setIsRoutineHistoryExpanded((prev) => !prev)}
          className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>
            {isRoutineHistoryExpanded
              ? `Fold to last ${foldedLogLimit} entries`
              : `Expand all ${displayedRoutine.length} entries (+${displayedRoutine.length - foldedLogLimit} more)`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isRoutineHistoryExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
    );
};
