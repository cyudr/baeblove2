import React from 'react';
import { calculatePercentile, UnitConverter } from '../../../data/growthStandards';
import {
  DAYS_PER_MONTH,
  computeExactAgeFromBirth,
  formatAdaptiveAgeFromDays,
} from '../../../utils/ageCalculator';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import type { BabyMeasurement, FetalMeasurement } from '../../../types';
import {
  Plus,
  Pencil,
  Trash2,
  ChevronDown,
  Baby,
  HeartPulse,
} from 'lucide-react';
import { formatPercentile } from '../../../utils/formatNumber';
import { withDeleteConfirm } from '../../../lib/deleteConfirm';

export interface GrowthVisitLogsCardProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  deleteBabyMeasurement: (id: string) => void;
  deleteFetalMeasurement: (id: string) => void;
  foldedLogLimit: 5;
  isClinicalLogsExpanded: boolean;
  onEditBabyMeasurement: ((measurement: BabyMeasurement) => void) | undefined;
  onEditFetalMeasurement: ((measurement: FetalMeasurement) => void) | undefined;
  onOpenLogModal: () => void;
  requestEditBabyMeasurement: (m: BabyMeasurement) => void;
  requestEditFetalMeasurement: (m: FetalMeasurement) => void;
  setIsClinicalLogsExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  sortedClinicalBabyMeasurements: BabyMeasurement[];
  sortedClinicalFetalMeasurements: FetalMeasurement[];
  unitSystem: import("../../../types").UnitSystem;
  visibleClinicalBabyMeasurements: BabyMeasurement[];
  visibleClinicalFetalMeasurements: FetalMeasurement[];
}

/** Clinical measurement and visit history tables (pregnancy profiles), moved out of GrowthTabView.tsx with their code unchanged. */
export const GrowthVisitLogsCard: React.FC<GrowthVisitLogsCardProps> = ({
  activeProfile,
  deleteBabyMeasurement,
  deleteFetalMeasurement,
  foldedLogLimit,
  isClinicalLogsExpanded,
  onEditBabyMeasurement,
  onEditFetalMeasurement,
  onOpenLogModal,
  requestEditBabyMeasurement,
  requestEditFetalMeasurement,
  setIsClinicalLogsExpanded,
  sortedClinicalBabyMeasurements,
  sortedClinicalFetalMeasurements,
  unitSystem,
  visibleClinicalBabyMeasurements,
  visibleClinicalFetalMeasurements,
}) => {
  return (
    <>
      {activeProfile && (() => {
        const clinicalTotal =
          activeProfile.type === 'baby'
            ? sortedClinicalBabyMeasurements.length
            : sortedClinicalFetalMeasurements.length;
        const canExpandClinical = clinicalTotal > foldedLogLimit;
        const hiddenClinicalCount = Math.max(0, clinicalTotal - foldedLogLimit);
        return (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
          <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {activeProfile.type === 'baby' ? (
                <Baby className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <HeartPulse className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider break-words">
                  Clinical Measurement Logs &amp; Visit History ({clinicalTotal})
                </h3>
                {canExpandClinical && !isClinicalLogsExpanded && (
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Showing last {foldedLogLimit} of {clinicalTotal} entries
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onOpenLogModal}
                className="text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{activeProfile.type === 'baby' ? 'Add Checkup' : 'Add Ultrasound'}</span>
              </button>
              {canExpandClinical && (
                <button
                  type="button"
                  onClick={() => setIsClinicalLogsExpanded((prev) => !prev)}
                  aria-expanded={isClinicalLogsExpanded}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                >
                  <span>{isClinicalLogsExpanded ? 'Fold' : 'Expand'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isClinicalLogsExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}
            </div>
          </div>

          {activeProfile.type === 'baby' ? (
            sortedClinicalBabyMeasurements.length === 0 ? (
              <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
                No pediatric checkups recorded yet for {activeProfile.name}.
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
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                    {visibleClinicalBabyMeasurements.map((m) => {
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

                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                        >
                          <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                            {m.date}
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
                                  onClick={() => requestEditBabyMeasurement(m)}
                                  className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                  title="Confirm to edit measurement"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  withDeleteConfirm('pediatric checkup', () => {
                                    deleteBabyMeasurement(m.id);
                                  })
                                }
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete pediatric checkup"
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
          ) : sortedClinicalFetalMeasurements.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500 dark:text-stone-400">
              No ultrasound scans logged yet for {activeProfile.name}.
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
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                  {visibleClinicalFetalMeasurements.map((m) => {
                    const deleteKey = `fetal-m-${m.id}`;
                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                          {m.date}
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
                                onClick={() => requestEditFetalMeasurement(m)}
                                className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                title="Confirm to edit ultrasound record"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                withDeleteConfirm('ultrasound scan', () => {
                                  deleteFetalMeasurement(m.id);
                                })
                              }
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete ultrasound scan"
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

          {canExpandClinical && (
            <button
              type="button"
              onClick={() => setIsClinicalLogsExpanded((prev) => !prev)}
              className="w-full px-5 py-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>
                {isClinicalLogsExpanded
                  ? `Fold to last ${foldedLogLimit} entries`
                  : `Expand all ${clinicalTotal} entries (+${hiddenClinicalCount} more)`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isClinicalLogsExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>
        );
      })()}
    </>
  );
};
