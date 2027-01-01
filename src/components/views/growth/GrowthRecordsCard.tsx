import { RecentlyDeleted } from '../../common/RecentlyDeleted';
import React from 'react';
import { CaregiverFilter } from '../../common/CaregiverFilter';
import { UnitConverter } from '../../../data/growthStandards';
import {
  classifyTemperature,
  getAgeDaysOnDate,
  getGrowthRecordDate,
} from '../../../utils/careInterpreter';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import type { BabyMeasurement, GrowthRecord, ImmunisationRecord } from '../../../types';
import { KindToggle } from '../../common/KindToggle';
import { formatDayLabel } from '../../../utils/dayLabel';
import { DayFoldHeading, TodayShowAllButton, UnfoldAllButton, countDays } from '../../common/RecordDayFold';
import { diaperLine, useLinkedDiapers } from '../../common/LinkedDiaperFields';
import { linkedKey } from '../../../lib/diaperLinks';
import { useIsPendingDelete } from '../../../lib/undoStore';
import { useHistoryNeed } from '../../../hooks/useHistoryNeed';
import {
  Droplets,
  Pencil,
  Trash2,
  ChevronDown,
} from 'lucide-react';
import { withDeleteConfirm } from '../../../lib/deleteConfirm';
import {
  HISTORY_TOGGLE,
  type HistoryKind,
  type HistoryRow,
  KindTile,
  tempBadgeClasses,
} from './growthTabShared';

/** What the Growth tab lists, for its Recently deleted section. */
const DELETED_SOURCES = ['growth', 'immunisations', 'notes:question', 'entries:baby_measurement', 'entries:fetal_measurement'];

export interface GrowthRecordsCardProps {
  activeBabyMeasurements: BabyMeasurement[];
  activeProfile: import("../../../types").ChildProfile | undefined;
  availableLoggers: string[];
  deleteBabyMeasurement: (id: string) => void;
  filteredGrowth: GrowthRecord[];
  historyDayFolds: import("../../common/RecordDayFold").DayFolds;
  historyDayGroups: {
        date: string;
        ageLabel: string | null;
        rows: HistoryRow[];
    }[];
  historyFilter: HistoryKind[];
  historyImmunisations: ImmunisationRecord[];
  historyRows: HistoryRow[];
  immunisations: import("../../../hooks/useCareTable").CareTableState<ImmunisationRecord>;
  isBaby: boolean;
  isHistoryExpanded: boolean;
  loggerFilter: string[];
  onEditBabyMeasurement: ((measurement: BabyMeasurement) => void) | undefined;
  recordDayLimit: 7;
  removeGrowthRecord: (id: number) => Promise<{
        error?: string;
    }>;
  requestEditBabyMeasurement: (m: BabyMeasurement) => void;
  requestEditCareRecord: (target: {
        kind: 'immunisation';
        record: ImmunisationRecord;
    }) => void;
  requestEditGrowth: (row: GrowthRecord) => void;
  setHistoryFilter: React.Dispatch<React.SetStateAction<HistoryKind[]>>;
  setIsHistoryExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setLoggerFilter: React.Dispatch<React.SetStateAction<string[]>>;
  unitSystem: import("../../../types").UnitSystem;
}

/** Records list of the Growth screen (measures, visits, vaccines), moved out of GrowthTabView.tsx with its code unchanged. */
export const GrowthRecordsCard: React.FC<GrowthRecordsCardProps> = ({
  activeBabyMeasurements,
  activeProfile,
  availableLoggers,
  deleteBabyMeasurement,
  filteredGrowth,
  historyDayFolds,
  historyDayGroups,
  historyFilter,
  historyImmunisations,
  historyRows,
  immunisations,
  isBaby,
  isHistoryExpanded,
  loggerFilter,
  onEditBabyMeasurement,
  recordDayLimit,
  removeGrowthRecord,
  requestEditBabyMeasurement,
  requestEditCareRecord,
  requestEditGrowth,
  setHistoryFilter,
  setIsHistoryExpanded,
  setLoggerFilter,
  unitSystem,
}) => {
  // Diapers logged with a measure are shown under it. Older days need their older diaper rows.
  const linkedDiapers = useLinkedDiapers();
  const isPendingDelete = useIsPendingDelete();
  const openDates = historyDayGroups.map((g) => g.date).filter((d) => historyDayFolds.isOpen(d));
  useHistoryNeed(isBaby && openDates.length > 0 ? openDates[openDates.length - 1] : null);

  return (
    <>
      {isBaby && activeProfile && (() => {
        const counts: Record<HistoryKind, number> = {
          daily: filteredGrowth.length,
          visits: activeBabyMeasurements.length,
          immunisation: historyImmunisations.length,
        };
        const total = historyRows.length;
        const totalDays = countDays(historyRows, (r) => r.sortKey.slice(0, 10));
        const canExpand = totalDays > recordDayLimit;
        // Several kinds can be picked; kept in the toggle's order. Empty shows all.
        const pickFilter = (next: HistoryKind[]) => {
          setHistoryFilter(HISTORY_TOGGLE.map((t) => t.id).filter((id) => next.includes(id)));
          setIsHistoryExpanded(false);
        };
        return (
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-4 pt-4 pb-3 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
                <div className="flex items-center gap-1.5">
                  {total > 0 && <UnfoldAllButton folds={historyDayFolds} />}
                  {availableLoggers.length > 1 && (
                    <CaregiverFilter loggers={availableLoggers} value={loggerFilter} onChange={setLoggerFilter} label="Filter records by caregiver" />
                  )}
                </div>
              </div>
              <KindToggle
                label="Show records of"
                className="flex-wrap"
                items={HISTORY_TOGGLE.map((t) => ({ kind: t.kind, label: t.label, count: counts[t.id] }))}
                selected={HISTORY_TOGGLE.filter((t) => historyFilter.includes(t.id)).map((t) => t.kind)}
                onToggle={(kind) => {
                  const id = HISTORY_TOGGLE.find((t) => t.kind === kind)!.id;
                  pickFilter(historyFilter.includes(id) ? historyFilter.filter((f) => f !== id) : [...historyFilter, id]);
                }}
                all={{
                  selected: historyFilter.length === 0,
                  onSelect: () => pickFilter([]),
                  count: counts.daily + counts.visits + counts.immunisation,
                }}
              />
            </div>

            {total === 0 ? (
              <div className="px-6 pb-8 pt-4 text-center text-xs text-stone-500 dark:text-stone-400">
                {historyFilter.length > 1
                  ? 'Nothing of these kinds logged yet.'
                  : historyFilter[0] === 'visits'
                  ? `No pediatrician visits logged yet for ${activeProfile.name}.`
                  : historyFilter[0] === 'daily'
                    ? 'No measures logged yet. Tap Measure to add one.'
                    : historyFilter[0] === 'immunisation'
                      ? 'No vaccines recorded as given yet. Tap Vaccine to add one.'
                      : 'Nothing logged yet. Tap Measure, Vaccine or Visit to add an entry.'}
              </div>
            ) : (
              <div className="border-t border-stone-100 dark:border-stone-800">
                {historyDayGroups.map((g) => (
                  <section key={g.date} aria-label={formatDayLabel(g.date)}>
                    <DayFoldHeading
                      label={formatDayLabel(g.date)}
                      ageLabel={g.ageLabel}
                      count={g.rows.length}
                      open={historyDayFolds.isOpen(g.date)}
                      onToggle={() => historyDayFolds.toggle(g.date)}
                    />
                    {historyDayFolds.isOpen(g.date) && (
                    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {g.rows.slice(0, historyDayFolds.rowLimit(g.date)).map((item) => {
                  if (item.kind === 'daily') {
                    const row = item.row;
                    const recordDateStr = getGrowthRecordDate(row);
                    const diapers = (linkedDiapers.byRecord.get(linkedKey({ table: 'growth', id: row.id })) ?? []).filter(
                      (d) => !isPendingDelete(`routine-records:r${d.id}`)
                    );
                    const tempInfo =
                      row.temperature !== null
                        ? classifyTemperature(row.temperature, getAgeDaysOnDate(recordDateStr, activeProfile.dateOfEvent))
                        : null;
                    return (
                      <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                        <KindTile kind="growth" />
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white">Measure</span>
                            {row.time && (
                              <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{row.time.slice(0, 5)}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                            <span className="truncate">{row.name || 'Daily log'}</span>
                            {row.remark && <RemarkTooltipCell remark={row.remark} />}
                          </div>
                          {diapers.map((d) => (
                            <span
                              key={d.id}
                              className="self-start max-w-full inline-flex items-center gap-1.5 mt-0.5 py-1 px-2 rounded-lg bg-sky-50 dark:bg-sky-950/30 text-[0.6875rem] font-semibold text-sky-800 dark:text-sky-200"
                            >
                              <Droplets className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="break-words">{diaperLine(d)}</span>
                              {d.time && (
                                <span className="font-mono font-normal whitespace-nowrap text-sky-700/80 dark:text-sky-300/80">
                                  at {d.time.slice(0, 5)}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">
                            {row.daily_weight !== null ? UnitConverter.formatWeight(row.daily_weight, unitSystem) : '—'}
                          </span>
                          <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">
                            {row.daily_length !== null ? UnitConverter.formatLength(row.daily_length, unitSystem) : ''}
                          </span>
                          {row.temperature !== null && tempInfo && (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-full border font-mono font-bold text-[0.625rem] ${tempBadgeClasses(tempInfo.severity)}`}
                              title={tempInfo.label}
                            >
                              {row.temperature.toFixed(1)}°C
                            </span>
                          )}
                        </div>
                        <div className="flex items-center shrink-0 -mr-1.5">
                          <button
                            type="button"
                            onClick={() => requestEditGrowth(row)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit growth entry"
                            aria-label={`Edit growth entry ${recordDateStr}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              withDeleteConfirm(`growth entry ${recordDateStr}`, () => {
                                void removeGrowthRecord(row.id);
                              })
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete growth entry"
                            aria-label={`Delete growth entry ${recordDateStr}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  }

                  if (item.kind === 'immunisation') {
                    const vaccine = item.record;
                    const date = vaccine.given_date ?? '';
                    const time = '';
                    const title = `${vaccine.vaccine ?? 'Vaccine'}${vaccine.dose_label ? ` · ${vaccine.dose_label}` : ''}`;
                    const detail = [vaccine.place, vaccine.batch ? `Batch ${vaccine.batch}` : null, vaccine.name]
                      .filter(Boolean)
                      .join(' · ');
                    const what = 'vaccine';
                    return (
                      <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                        <KindTile kind={item.kind} />
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-x-1.5">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white break-words">{title}</span>
                            {time && <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{time}</span>}
                          </div>
                          {(detail || item.record.remark) && (
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                              <span className="min-w-0 break-words">{detail}</span>
                              {item.record.remark && <RemarkTooltipCell remark={item.record.remark} />}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">Given</span>
                        </div>
                        <div className="flex items-center shrink-0 -mr-1.5">
                          <button
                            type="button"
                            onClick={() => requestEditCareRecord({ kind: 'immunisation', record: vaccine })}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title={`Edit ${what}`}
                            aria-label={`Edit ${what} ${title} ${formatDayLabel(date)}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              withDeleteConfirm(`${what} ${title}`, () => {
                                void immunisations.remove(vaccine.id);
                              })
                            }
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title={`Delete ${what}`}
                            aria-label={`Delete ${what} ${title} ${formatDayLabel(date)}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  }

                  const m = item.m;
                  const extras = [
                    m.lengthCm ? UnitConverter.formatLength(m.lengthCm, unitSystem) : null,
                    m.headCircumferenceCm ? `HC ${UnitConverter.formatLength(m.headCircumferenceCm, unitSystem)}` : null,
                  ].filter(Boolean);
                  return (
                    <li key={item.key} className="px-4 py-3 flex items-start gap-3">
                      <KindTile kind="visit" />
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white">{m.pediatricianVisit ? 'Visit' : 'Checkup'}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                          <span className="truncate">{m.loggedBy || ''}</span>
                          {m.notes && <RemarkTooltipCell remark={m.notes} label="Notes" />}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0 text-right">
                        <span className="font-mono text-sm font-bold text-stone-900 dark:text-white">
                          {m.weightKg ? UnitConverter.formatWeight(m.weightKg, unitSystem) : '—'}
                        </span>
                        {extras.length > 0 && (
                          <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{extras.join(' · ')}</span>
                        )}
                      </div>
                      <div className="flex items-center shrink-0 -mr-1.5">
                        {onEditBabyMeasurement && (
                          <button
                            type="button"
                            onClick={() => requestEditBabyMeasurement(m)}
                            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit pediatric checkup"
                            aria-label={`Edit pediatric checkup ${m.date}`}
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
                          title="Delete pediatric checkup"
                          aria-label={`Delete pediatric checkup ${m.date}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}

                    </ul>
                    )}
                    {historyDayFolds.isOpen(g.date) && <TodayShowAllButton folds={historyDayFolds} date={g.date} count={g.rows.length} />}
                  </section>
                ))}
              </div>
            )}

            {canExpand && (
              <button
                type="button"
                onClick={() => setIsHistoryExpanded((prev) => !prev)}
                aria-expanded={isHistoryExpanded}
                className="w-full px-5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isHistoryExpanded ? `Show latest ${recordDayLimit} days` : `Show all ${totalDays} days`}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isHistoryExpanded ? 'rotate-180' : ''}`} />
              </button>
            )}
            <RecentlyDeleted sources={DELETED_SOURCES} />
          </div>
        );
      })()}
    </>
  );
};
