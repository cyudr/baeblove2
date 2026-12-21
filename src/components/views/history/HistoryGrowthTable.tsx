import React from 'react';
import { UnitConverter } from '../../../data/growthStandards';
import {
  classifyTemperature,
  getGrowthRecordDate,
} from '../../../utils/careInterpreter';
import {
  formatAgeFromBirthDate,
} from '../../../utils/ageCalculator';
import {
  Plus,
  Trash2,
  Pencil,
  Scale,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import { type MassImportTable } from '../../modals/MassImportModal';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import type {
  GrowthRecord,
} from '../../../types';
import { withDeleteConfirm } from '../../../lib/deleteConfirm';
import {
  type PendingEditAction,
  formatDateTime,
  tempBadgeClasses,
} from './historyShared';

export interface HistoryGrowthTableProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  displayedGrowth: GrowthRecord[];
  duplicateRowKeys: Set<string>;
  foldedLogLimit: 5;
  isBaby: boolean;
  isDuplicateScanOpen: boolean;
  isGrowthHistoryExpanded: boolean;
  onNavigateTab: ((tab: string) => void) | undefined;
  removeGrowthRecord: (id: number) => Promise<{
        error?: string;
    }>;
  setIsGrowthHistoryExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setMassImportTable: React.Dispatch<React.SetStateAction<MassImportTable | null>>;
  setPendingEditAction: React.Dispatch<React.SetStateAction<PendingEditAction | null>>;
  showDuplicatesOnly: boolean;
  unitSystem: import("../../../types").UnitSystem;
}

/** Growth table of the Records screen, moved out of HistoryLogsView.tsx with its code unchanged. */
export const HistoryGrowthTable: React.FC<HistoryGrowthTableProps> = ({
  activeProfile,
  displayedGrowth,
  duplicateRowKeys,
  foldedLogLimit,
  isBaby,
  isDuplicateScanOpen,
  isGrowthHistoryExpanded,
  onNavigateTab,
  removeGrowthRecord,
  setIsGrowthHistoryExpanded,
  setMassImportTable,
  setPendingEditAction,
  showDuplicatesOnly,
  unitSystem,
}) => {
    const canExpand = displayedGrowth.length > foldedLogLimit;
    const visibleRows = isGrowthHistoryExpanded
      ? displayedGrowth
      : displayedGrowth.slice(0, foldedLogLimit);
    return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <div>
            <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
              Growth Data History ({displayedGrowth.length})
            </h3>
            {canExpand && !isGrowthHistoryExpanded && (
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Showing last {foldedLogLimit} of {displayedGrowth.length} entries
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMassImportTable('growth')}
            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Mass Import</span>
          </button>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('charts')}
              className="text-xs font-semibold text-stone-600 dark:text-stone-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Growth</span>
            </button>
          )}
          {canExpand && (
            <button
              type="button"
              onClick={() => setIsGrowthHistoryExpanded((prev) => !prev)}
              aria-expanded={isGrowthHistoryExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isGrowthHistoryExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isGrowthHistoryExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
      </div>

      {displayedGrowth.length === 0 ? (
        <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          {isDuplicateScanOpen && showDuplicatesOnly
            ? 'No duplicate daily growth entries found.'
            : 'No daily growth entries found in Supabase yet. Log weight, length, or temperature in the Growth tab.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                <th className="py-3 px-4">Date &amp; Time</th>
                {isBaby && <th className="py-3 px-4">Age</th>}
                <th className="py-3 px-4">Caregiver</th>
                <th className="py-3 px-4">Daily Weight</th>
                <th className="py-3 px-4">Daily Length</th>
                <th className="py-3 px-4">Temperature</th>
                <th className="py-3 px-4">Remark</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
              {visibleRows.map((row) => {
                const tempInfo =
                  row.temperature !== null ? classifyTemperature(row.temperature) : null;
                const deleteKey = `growth-${row.id}`;
                const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);
                const recordDateStr = getGrowthRecordDate(row);
                const autoAgeLabel =
                  isBaby && activeProfile
                    ? formatAgeFromBirthDate(activeProfile.dateOfEvent, recordDateStr)
                    : null;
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
                      <div>
                        <span>{recordDateStr}</span>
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
                      </div>
                      <div className="text-[0.625rem] font-normal text-stone-500 dark:text-stone-400">
                        {formatDateTime(row.created_at)}
                      </div>
                    </td>
                    {isBaby && (
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-[0.6875rem] font-semibold text-emerald-800 dark:text-emerald-300">
                        {autoAgeLabel ?? '—'}
                      </td>
                    )}
                    <td className="py-3 px-4 whitespace-nowrap">{row.name || '—'}</td>
                    <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                      {row.daily_weight !== null
                        ? UnitConverter.formatWeight(row.daily_weight, unitSystem)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {row.daily_length !== null
                        ? UnitConverter.formatLength(row.daily_length, unitSystem)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.temperature !== null && tempInfo ? (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border font-mono font-bold text-[0.6875rem] ${tempBadgeClasses(
                            tempInfo.severity
                          )}`}
                        >
                          <span>{row.temperature.toFixed(1)}°C</span>
                          <span className="font-sans font-semibold text-[0.625rem]">
                            {tempInfo.label}
                          </span>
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
                          onClick={() => setPendingEditAction({ kind: 'growth', record: row })}
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Confirm to edit growth entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            withDeleteConfirm('growth entry', () => {
                              void removeGrowthRecord(row.id);
                            })
                          }
                          className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title="Delete growth entry"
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
          onClick={() => setIsGrowthHistoryExpanded((prev) => !prev)}
          className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>
            {isGrowthHistoryExpanded
              ? `Fold to last ${foldedLogLimit} entries`
              : `Expand all ${displayedGrowth.length} entries (+${displayedGrowth.length - foldedLogLimit} more)`}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              isGrowthHistoryExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}
    </div>
    );
};
