import React from 'react';
import { calculatePercentile, UnitConverter } from '../../../data/growthStandards';
import {
  DAYS_PER_MONTH,
  computeExactAgeFromBirth,
  formatAdaptiveAgeFromDays,
} from '../../../utils/ageCalculator';
import {
  Plus,
  Trash2,
  HeartPulse,
  Baby,
  Pencil,
  ChevronDown,
} from 'lucide-react';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import type {
  BabyMeasurement,
  FetalMeasurement,
} from '../../../types';
import { formatPercentile } from '../../../utils/formatNumber';
import { withDeleteConfirm } from '../../../lib/deleteConfirm';
import {
  type PendingEditAction,
} from './historyShared';

export interface HistoryClinicalTableProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  deleteBabyMeasurement: (id: string) => void;
  deleteFetalMeasurement: (id: string) => void;
  displayedBabyMeasurements: BabyMeasurement[];
  displayedFetalMeasurements: FetalMeasurement[];
  duplicateRowKeys: Set<string>;
  foldedLogLimit: 5;
  isBaby: boolean;
  isClinicalHistoryExpanded: boolean;
  isDuplicateScanOpen: boolean;
  onEditBabyMeasurement: ((measurement: BabyMeasurement) => void) | undefined;
  onEditFetalMeasurement: ((measurement: FetalMeasurement) => void) | undefined;
  onOpenLogModal: () => void;
  setIsClinicalHistoryExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingEditAction: React.Dispatch<React.SetStateAction<PendingEditAction | null>>;
  showDuplicatesOnly: boolean;
  unitSystem: import("../../../types").UnitSystem;
}

/** Clinical measurements table of the Records screen, moved out of HistoryLogsView.tsx with its code unchanged. */
export const HistoryClinicalTable: React.FC<HistoryClinicalTableProps> = ({
  activeProfile,
  deleteBabyMeasurement,
  deleteFetalMeasurement,
  displayedBabyMeasurements,
  displayedFetalMeasurements,
  duplicateRowKeys,
  foldedLogLimit,
  isBaby,
  isClinicalHistoryExpanded,
  isDuplicateScanOpen,
  onEditBabyMeasurement,
  onEditFetalMeasurement,
  onOpenLogModal,
  setIsClinicalHistoryExpanded,
  setPendingEditAction,
  showDuplicatesOnly,
  unitSystem,
}) => {
    if (!activeProfile) {
      return (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center text-xs text-stone-500 dark:text-stone-400">
          Add a child or pregnancy profile to record pediatric checkups or ultrasound scans.
        </div>
      );
    }

    const newestBabyRows = [...displayedBabyMeasurements].reverse();
    const newestFetalRows = [...displayedFetalMeasurements].reverse();
    const clinicalTotal = isBaby ? newestBabyRows.length : newestFetalRows.length;
    const canExpand = clinicalTotal > foldedLogLimit;
    const visibleBabyRows = isClinicalHistoryExpanded
      ? newestBabyRows
      : newestBabyRows.slice(0, foldedLogLimit);
    const visibleFetalRows = isClinicalHistoryExpanded
      ? newestFetalRows
      : newestFetalRows.slice(0, foldedLogLimit);

    return (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isBaby ? (
              <Baby className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
                {isBaby
                  ? `Pediatric Checkups (${newestBabyRows.length})`
                  : `Ultrasound Scans (${newestFetalRows.length})`}
              </h3>
              {canExpand && !isClinicalHistoryExpanded && (
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Showing last {foldedLogLimit} of {clinicalTotal} entries
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenLogModal}
              className="text-xs font-semibold text-stone-700 dark:text-stone-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isBaby ? 'Add Checkup' : 'Add Ultrasound'}</span>
            </button>
            {canExpand && (
              <button
                type="button"
                onClick={() => setIsClinicalHistoryExpanded((prev) => !prev)}
                aria-expanded={isClinicalHistoryExpanded}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                <span>{isClinicalHistoryExpanded ? 'Fold' : 'Expand'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isClinicalHistoryExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>
        </div>

        {isBaby ? (
          newestBabyRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
              {isDuplicateScanOpen && showDuplicatesOnly
                ? 'No duplicate pediatric checkups found.'
                : `No pediatric checkups recorded yet for ${activeProfile.name}.`}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Caregiver</th>
                    <th className="py-3 px-4">Age</th>
                    <th className="py-3 px-4">Weight</th>
                    <th className="py-3 px-4">Weight percentile</th>
                    <th className="py-3 px-4">Length</th>
                    <th className="py-3 px-4">Head Circ.</th>
                    <th className="py-3 px-4">Notes &amp; Observations</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                  {visibleBabyRows.map((m) => {
                    const exactAge = computeExactAgeFromBirth(activeProfile.dateOfEvent, m.date);
                    const exactMonths = exactAge ? exactAge.exactMonths : m.ageInMonths;
                    const exactDays = exactAge
                      ? exactAge.totalDays
                      : m.ageInDays ?? m.ageInMonths * DAYS_PER_MONTH;
                    const ageLabel = formatAdaptiveAgeFromDays(exactDays, {
                      birthDateStr: activeProfile.dateOfEvent,
                      recordDateStr: m.date,
                    });
                    const weightPct = m.weightKg
                      ? calculatePercentile(m.weightKg, exactMonths, 'weight', activeProfile.gender)
                      : null;
                    const deleteKey = `baby-m-${m.id}`;
                    const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);

                    return (
                      <tr
                        key={m.id}
                        className={`transition-colors ${
                          isDup
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                            : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                        }`}
                      >
                        <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                          {m.date}
                          {isDup && (
                            <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                              · Duplicate
                            </span>
                          )}
                          {m.pediatricianVisit && (
                            <span className="block text-[0.625rem] text-emerald-700 dark:text-emerald-400 font-semibold">
                              Well-child check
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">{m.loggedBy || '—'}</td>
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono">{ageLabel}</td>
                        <td className="py-3.5 px-4 font-mono font-bold whitespace-nowrap">
                          {m.weightKg ? UnitConverter.formatWeight(m.weightKg, unitSystem) : '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {weightPct ? (
                            <span className="font-bold text-emerald-800 dark:text-emerald-400 px-2 py-0.5 rounded-full bg-emerald-100/70 dark:bg-emerald-950/70 border border-emerald-200/60 dark:border-emerald-800/60">
                              {formatPercentile(weightPct.percentile)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.lengthCm ? UnitConverter.formatLength(m.lengthCm, unitSystem) : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                          {m.headCircumferenceCm
                            ? UnitConverter.formatLength(m.headCircumferenceCm, unitSystem)
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <RemarkTooltipCell remark={m.notes} label="Notes" />
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {onEditBabyMeasurement && (
                              <button
                                type="button"
                                onClick={() => setPendingEditAction({ kind: 'baby', record: m })}
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                title="Confirm to edit measurement"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                withDeleteConfirm(`pediatric checkup ${m.date}`, () => {
                                  deleteBabyMeasurement(m.id);
                                })
                              }
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete"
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
          )
        ) : newestFetalRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
            {isDuplicateScanOpen && showDuplicatesOnly
              ? 'No duplicate ultrasound scans found.'
              : `No ultrasound scans logged yet for ${activeProfile.name}.`}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-stone-50/80 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem] font-semibold">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Caregiver</th>
                  <th className="py-3 px-4">Gestational Age</th>
                  <th className="py-3 px-4">EFW (Weight)</th>
                  <th className="py-3 px-4">BPD</th>
                  <th className="py-3 px-4">HC</th>
                  <th className="py-3 px-4">AC</th>
                  <th className="py-3 px-4">FL</th>
                  <th className="py-3 px-4">Fundal Ht.</th>
                  <th className="py-3 px-4">Maternal Wt.</th>
                  <th className="py-3 px-4">Clinic / Notes</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {visibleFetalRows.map((m) => {
                  const deleteKey = `fetal-m-${m.id}`;
                  const isDup = isDuplicateScanOpen && duplicateRowKeys.has(deleteKey);
                  return (
                    <tr
                      key={m.id}
                      className={`transition-colors ${
                        isDup
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-950/45'
                          : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                        {m.date}
                        {isDup && (
                          <span className="ml-2 text-[0.625rem] font-bold text-amber-700 dark:text-amber-400">
                            · Duplicate
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">{m.loggedBy || '—'}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold text-amber-900 dark:text-amber-400">
                        {m.gestationalWeeks}w {m.gestationalDays}d
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
                        {m.efwGrams ? UnitConverter.formatFetalWeight(m.efwGrams, unitSystem) : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        {m.bpdMm ? `${m.bpdMm} mm` : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        {m.hcMm ? `${m.hcMm} mm` : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        {m.acMm ? `${m.acMm} mm` : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        {m.flMm ? `${m.flMm} mm` : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        {m.fundalHeightCm ? `${m.fundalHeightCm} cm` : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                        {m.maternalWeightKg
                          ? unitSystem === 'metric'
                            ? `${m.maternalWeightKg} kg`
                            : `${(m.maternalWeightKg * 2.20462).toFixed(1)} lb`
                          : '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <RemarkTooltipCell remark={m.notes || m.scanLocation} label="Clinic / Notes" />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onEditFetalMeasurement && (
                            <button
                              type="button"
                              onClick={() => setPendingEditAction({ kind: 'fetal', record: m })}
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                              title="Confirm to edit ultrasound record"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              withDeleteConfirm(`ultrasound scan ${m.date}`, () => {
                                deleteFetalMeasurement(m.id);
                              })
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete"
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
            onClick={() => setIsClinicalHistoryExpanded((prev) => !prev)}
            className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              {isClinicalHistoryExpanded
                ? `Fold to last ${foldedLogLimit} entries`
                : `Expand all ${clinicalTotal} entries (+${clinicalTotal - foldedLogLimit} more)`}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isClinicalHistoryExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>
    );
};
