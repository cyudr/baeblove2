import { StartAheadHint } from '../../common/TimeHints';
import React from 'react';
import {
  classifyTemperature,
  detectDefaultFeedingMethod,
} from '../../../utils/careInterpreter';
import { StoolSelect } from '../../common/StoolSelect';
import { DiaperLoadControl } from '../../common/DiaperLoadControl';
import { FeedingMethodSelect } from '../../common/FeedingMethodSelect';
import {
  Droplets,
  Scale,
  Trash2,
  Plus,
  AlertTriangle,
} from 'lucide-react';
import {
  DIAPER_PRESETS,
  type DuplicateMatch,
  type GrowthDraftRow,
  type RoutineDraftRow,
  createEmptyGrowthRow,
  createEmptyRoutineRow,
  tempBadgeClasses,
} from './massImportHelpers';
import type { ImportSourceMode, MassImportTable } from '../MassImportModal';

export interface MassImportTableEntryProps {
  activeFlaggedCount: number;
  activeFlaggedSelectedCount: number;
  activeValidSelectedCount: number;
  addBlankRows: (count?: number, which?: 'routine' | 'growth') => void;
  aiSummary: string | null;
  clearTabularRows: () => void;
  defaultDate: string;
  defaultLogger: string;
  entryMode: ImportSourceMode;
  growthDrafts: GrowthDraftRow[];
  growthDupMap: Map<string, DuplicateMatch>;
  growthValidSelectedCount: number;
  routineDrafts: RoutineDraftRow[];
  routineDupMap: Map<string, DuplicateMatch>;
  routineValidSelectedCount: number;
  setGrowthDrafts: React.Dispatch<React.SetStateAction<GrowthDraftRow[]>>;
  setRoutineDrafts: React.Dispatch<React.SetStateAction<RoutineDraftRow[]>>;
  targetTable: MassImportTable;
  toggleAllSelected: (checked: boolean, scope?: 'routine' | 'growth' | 'all') => void;
  uncheckAllFlagged: () => void;
}

/** Table entry mode of the import pop-up (the rows that are reviewed and saved), moved out of MassImportModal.tsx with its code unchanged. */
export const MassImportTableEntry: React.FC<MassImportTableEntryProps> = ({
  activeFlaggedCount,
  activeFlaggedSelectedCount,
  activeValidSelectedCount,
  addBlankRows,
  aiSummary,
  clearTabularRows,
  defaultDate,
  defaultLogger,
  entryMode,
  growthDrafts,
  growthDupMap,
  growthValidSelectedCount,
  routineDrafts,
  routineDupMap,
  routineValidSelectedCount,
  setGrowthDrafts,
  setRoutineDrafts,
  targetTable,
  toggleAllSelected,
  uncheckAllFlagged,
}) => {
  return (
    <>
          {entryMode === 'tabular' && (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden bg-stone-50/50 dark:bg-stone-950/30">
              <div className="px-4 py-3 bg-stone-50 dark:bg-stone-800/70 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-stone-900 dark:text-white">
                    Direct Tabular Data Entry —{' '}
                    <span className="font-mono">
                      {targetTable === 'auto' ? 'routine + growth' : targetTable}
                    </span>{' '}
                    ({activeValidSelectedCount} ready to save)
                  </div>
                  {aiSummary ? (
                    <div className="text-[0.6875rem] text-emerald-700 dark:text-emerald-400 font-medium">
                      Gemini: {aiSummary}
                    </div>
                  ) : (
                    <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Only rows here are written to the database. Layout matches the{' '}
                      {targetTable === 'auto'
                        ? 'Routine & Growth'
                        : targetTable === 'routine'
                          ? 'Routine'
                          : 'Growth'}{' '}
                      logging grid.
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Select all rows"
                      checked={
                        targetTable === 'auto'
                          ? routineDrafts.every((r) => r.selected) &&
                            growthDrafts.every((r) => r.selected)
                          : targetTable === 'routine'
                            ? routineDrafts.length > 0 && routineDrafts.every((r) => r.selected)
                            : growthDrafts.length > 0 && growthDrafts.every((r) => r.selected)
                      }
                      onChange={(e) => toggleAllSelected(e.target.checked, 'all')}
                      className={
                        targetTable === 'growth'
                          ? 'accent-amber-600 cursor-pointer'
                          : 'accent-emerald-600 cursor-pointer'
                      }
                    />
                    <span>All</span>
                  </label>
                  {targetTable === 'auto' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => addBlankRows(1, 'routine')}
                        className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Routine</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => addBlankRows(1, 'growth')}
                        className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300 bg-white dark:bg-stone-900 hover:bg-amber-50 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Growth</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => addBlankRows(1)}
                        className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Row</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => addBlankRows(5)}
                        className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg cursor-pointer"
                      >
                        +5 Rows
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={clearTabularRows}
                    className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-500 hover:text-rose-600 dark:text-stone-400 dark:hover:text-rose-400 rounded-lg cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {activeFlaggedCount > 0 && (
                <div className="px-4 py-2.5 bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      <strong>
                        {activeFlaggedCount} {activeFlaggedCount === 1 ? 'entry' : 'entries'}
                      </strong>{' '}
                      flagged with matching date &amp; time (duplicate or conflicting data). Duplicates are unchecked by default — review before saving.
                    </span>
                  </div>
                  {activeFlaggedSelectedCount > 0 && (
                    <button
                      type="button"
                      onClick={uncheckAllFlagged}
                      className="px-2.5 py-1 text-[0.6875rem] font-bold text-amber-900 dark:text-amber-200 bg-white dark:bg-stone-900 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-800 rounded-lg cursor-pointer"
                    >
                      Uncheck All Flagged ({activeFlaggedSelectedCount})
                    </button>
                  )}
                </div>
              )}

              <div className="p-3 sm:p-4 space-y-4 max-h-[50vh] overflow-y-auto">
                {(targetTable === 'routine' || targetTable === 'auto') && (
                  <div className="space-y-3">
                    {targetTable === 'auto' && (
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          <Droplets className="w-3.5 h-3.5" />
                          <span>Routine Entries ({routineValidSelectedCount} ready)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => addBlankRows(1, 'routine')}
                          className="text-[0.6875rem] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          + Add Routine Row
                        </button>
                      </div>
                    )}
                    {/* Exact RoutineView logging grid: grid-cols-2 lg:grid-cols-4 (Logged By, Date, Time, Feed Duration, EBM, Formula, Diaper col-span-2) + Remark */}
                    {routineDrafts.map((row, idx) => {
                      const dupMatch = routineDupMap.get(row._key);
                      return (
                    <div
                      key={row._key}
                      className={`rounded-2xl border p-3 sm:p-4 space-y-3 transition-opacity ${
                        dupMatch
                          ? row.selected
                            ? 'bg-amber-50/35 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800 shadow-2xs'
                            : 'bg-amber-50/20 dark:bg-amber-950/15 border-amber-200/80 dark:border-amber-900/60 opacity-75'
                          : row.selected
                            ? 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 shadow-2xs'
                            : 'bg-stone-100/70 dark:bg-stone-900/40 border-stone-200/70 dark:border-stone-800/60 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-800 dark:text-stone-200 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, selected: e.target.checked }
                                      : item
                                  )
                                )
                              }
                              className="accent-emerald-600 cursor-pointer"
                            />
                            <span>Routine Row #{idx + 1}</span>
                          </label>
                          {dupMatch && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[0.625rem] font-bold rounded-md border ${
                                dupMatch.level === 'duplicate'
                                  ? 'bg-rose-100/90 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                  : 'bg-amber-100/90 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>
                                {dupMatch.level === 'duplicate' ? 'Duplicate' : 'Conflicting Data'}
                              </span>
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setRoutineDrafts((prev) =>
                              prev.length > 1
                                ? prev.filter((item) => item._key !== row._key)
                                : [createEmptyRoutineRow(defaultDate, defaultLogger.trim(), 0)]
                            )
                          }
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title="Remove row"
                          aria-label={`Remove routine row ${idx + 1}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {dupMatch && (
                        <div className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-[0.6875rem] text-amber-900 dark:text-amber-200">
                          {dupMatch.reason}
                        </div>
                      )}

                      <div className="space-y-3">
                        {row.selected && (
                          <StartAheadHint
                            date={row.date}
                            time={row.time}
                            onStart={(date, time) =>
                              setRoutineDrafts((prev) => prev.map((item) => (item._key === row._key ? { ...item, date, time } : item)))
                            }
                          />
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                          <div className="min-w-0 col-span-2 sm:col-span-1">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Caregiver
                            </label>
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, name: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="e.g. Mom, Dad, Caregiver"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              value={row.date}
                              onChange={(e) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, date: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Time
                            </label>
                            <input
                              type="time"
                              value={row.time}
                              onChange={(e) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, time: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Feed Duration (min)
                            </label>
                            <input
                              type="number" inputMode="decimal"
                              min="0"
                              step="1"
                              value={row.feedDurationMin}
                              onChange={(e) => {
                                const nextDuration = e.target.value;
                                setRoutineDrafts((prev) =>
                                  prev.map((item) => {
                                    if (item._key !== row._key) return item;
                                    return {
                                      ...item,
                                      feedDurationMin: nextDuration,
                                      feedingMethod: item.methodTouched
                                        ? item.feedingMethod
                                        : detectDefaultFeedingMethod({
                                            ebmMl: item.ebmMl,
                                            formulaMl: item.formulaMl,
                                            feedDurationMin: nextDuration,
                                          }),
                                    };
                                  })
                                );
                              }}
                              placeholder="e.g. 20"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              EBM (mL)
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              value={row.ebmMl}
                              onChange={(e) => {
                                const nextEbm = e.target.value;
                                setRoutineDrafts((prev) =>
                                  prev.map((item) => {
                                    if (item._key !== row._key) return item;
                                    return {
                                      ...item,
                                      ebmMl: nextEbm,
                                      feedingMethod: item.methodTouched
                                        ? item.feedingMethod
                                        : detectDefaultFeedingMethod({
                                            ebmMl: nextEbm,
                                            formulaMl: item.formulaMl,
                                            feedDurationMin: item.feedDurationMin,
                                          }),
                                    };
                                  })
                                );
                              }}
                              placeholder="e.g. 90"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Formula (mL)
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              value={row.formulaMl}
                              onChange={(e) => {
                                const nextFormula = e.target.value;
                                setRoutineDrafts((prev) =>
                                  prev.map((item) => {
                                    if (item._key !== row._key) return item;
                                    return {
                                      ...item,
                                      formulaMl: nextFormula,
                                      feedingMethod: item.methodTouched
                                        ? item.feedingMethod
                                        : detectDefaultFeedingMethod({
                                            ebmMl: item.ebmMl,
                                            formulaMl: nextFormula,
                                            feedDurationMin: item.feedDurationMin,
                                          }),
                                    };
                                  })
                                );
                              }}
                              placeholder="e.g. 60"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Method
                            </label>
                            <FeedingMethodSelect
                              value={row.feedingMethod}
                              onChange={(val) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, feedingMethod: val, methodTouched: true }
                                      : item
                                  )
                                )
                              }
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Stool
                            </label>
                            <StoolSelect
                              value={row.stool}
                              onChange={(val) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key ? { ...item, stool: val } : item
                                  )
                                )
                              }
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Diaper Load
                            </label>
                            <DiaperLoadControl
                              value={row.diaperLoad}
                              onChange={(val) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key ? { ...item, diaperLoad: val } : item
                                  )
                                )
                              }
                            />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                            Diaper
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {DIAPER_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  setRoutineDrafts((prev) =>
                                    prev.map((item) =>
                                      item._key === row._key
                                        ? {
                                            ...item,
                                            diaper: item.diaper === preset ? '' : preset,
                                          }
                                        : item
                                    )
                                  )
                                }
                                className={`px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                                  row.diaper === preset
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                            <input
                              type="text"
                              value={row.diaper}
                              onChange={(e) =>
                                setRoutineDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, diaper: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="Or custom..."
                              className="flex-1 min-w-[6.875rem] px-2.5 sm:px-3 py-1.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                          Remark
                        </label>
                        <input
                          type="text"
                          value={row.remark}
                          onChange={(e) =>
                            setRoutineDrafts((prev) =>
                              prev.map((item) =>
                                item._key === row._key
                                  ? { ...item, remark: e.target.value }
                                  : item
                              )
                            )
                          }
                          placeholder="Optional observation (e.g. burped well, sleepy after feed)"
                          className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                        />
                      </div>
                      </div>
                      );
                    })}
                  </div>
                )}

                {(targetTable === 'growth' || targetTable === 'auto') && (
                  <div className="space-y-3">
                    {targetTable === 'auto' && (
                      <div className="flex items-center justify-between gap-2 px-1 pt-2 border-t border-stone-200/80 dark:border-stone-800">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
                          <Scale className="w-3.5 h-3.5" />
                          <span>Growth Entries ({growthValidSelectedCount} ready)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => addBlankRows(1, 'growth')}
                          className="text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                        >
                          + Add Growth Row
                        </button>
                      </div>
                    )}
                    {/* Exact GrowthTabView logging grid: grid-cols-2 lg:grid-cols-5 (Logged By, Date, Daily Weight, Daily Length, Temperature col-span-2 lg:col-span-1) + Remark */}
                    {growthDrafts.map((row, idx) => {
                    const parsedTemp = parseFloat(row.temperature);
                    const liveTempPreview =
                      row.temperature.trim() !== '' && Number.isFinite(parsedTemp)
                        ? classifyTemperature(parsedTemp)
                        : null;
                    const dupMatch = growthDupMap.get(row._key);

                    return (
                      <div
                        key={row._key}
                        className={`rounded-2xl border p-3 sm:p-4 space-y-3 transition-opacity ${
                          dupMatch
                            ? row.selected
                              ? 'bg-amber-50/35 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800 shadow-2xs'
                              : 'bg-amber-50/20 dark:bg-amber-950/15 border-amber-200/80 dark:border-amber-900/60 opacity-75'
                            : row.selected
                              ? 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 shadow-2xs'
                              : 'bg-stone-100/70 dark:bg-stone-900/40 border-stone-200/70 dark:border-stone-800/60 opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-800 dark:text-stone-200 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={row.selected}
                                onChange={(e) =>
                                  setGrowthDrafts((prev) =>
                                    prev.map((item) =>
                                      item._key === row._key
                                        ? { ...item, selected: e.target.checked }
                                        : item
                                    )
                                  )
                                }
                                className="accent-amber-600 cursor-pointer"
                              />
                              <span>Growth Row #{idx + 1}</span>
                            </label>
                            {dupMatch && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[0.625rem] font-bold rounded-md border ${
                                  dupMatch.level === 'duplicate'
                                    ? 'bg-rose-100/90 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                    : 'bg-amber-100/90 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                }`}
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  {dupMatch.level === 'duplicate' ? 'Duplicate' : 'Conflicting Data'}
                                </span>
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setGrowthDrafts((prev) =>
                                prev.length > 1
                                  ? prev.filter((item) => item._key !== row._key)
                                  : [createEmptyGrowthRow(defaultDate, defaultLogger.trim(), 0)]
                              )
                            }
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Remove row"
                            aria-label={`Remove growth row ${idx + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {dupMatch && (
                          <div className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-[0.6875rem] text-amber-900 dark:text-amber-200">
                            {dupMatch.reason}
                          </div>
                        )}

                        {row.selected && (
                          <StartAheadHint
                            date={row.date}
                            time={row.time}
                            onStart={(date, time) =>
                              setGrowthDrafts((prev) => prev.map((item) => (item._key === row._key ? { ...item, date, time } : item)))
                            }
                          />
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Caregiver
                            </label>
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) =>
                                setGrowthDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, name: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="e.g. Mom, Dad, Caregiver"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              value={row.date}
                              onChange={(e) =>
                                setGrowthDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, date: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Time
                            </label>
                            <input
                              type="time"
                              value={row.time}
                              onChange={(e) =>
                                setGrowthDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, time: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Weight (kg)
                            </label>
                            <input
                              type="number" inputMode="decimal"
                              step="0.001"
                              min="0"
                              value={row.dailyWeight}
                              onChange={(e) =>
                                setGrowthDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, dailyWeight: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="e.g. 6.455"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                              Daily Length (cm)
                            </label>
                            <input
                              type="number" inputMode="decimal"
                              step="0.1"
                              min="0"
                              value={row.dailyLength}
                              onChange={(e) =>
                                setGrowthDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, dailyLength: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="e.g. 62.5"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                            />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                                Temperature (°C)
                              </label>
                              {liveTempPreview && (
                                <span
                                  className={`text-[0.625rem] font-bold px-1.5 py-0.2 rounded-full border ${tempBadgeClasses(
                                    liveTempPreview.severity
                                  )}`}
                                >
                                  {liveTempPreview.label}
                                </span>
                              )}
                            </div>
                            <input
                              type="number" inputMode="decimal"
                              step="0.1"
                              min="30"
                              max="45"
                              value={row.temperature}
                              onChange={(e) =>
                                setGrowthDrafts((prev) =>
                                  prev.map((item) =>
                                    item._key === row._key
                                      ? { ...item, temperature: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder="e.g. 36.8"
                              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                            />
                          </div>
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                            Remark
                          </label>
                          <input
                            type="text"
                            value={row.remark}
                            onChange={(e) =>
                              setGrowthDrafts((prev) =>
                                prev.map((item) =>
                                  item._key === row._key
                                    ? { ...item, remark: e.target.value }
                                    : item
                                )
                              )
                            }
                            placeholder="Optional notes (e.g. morning weigh-in before feed, post-vaccine check)"
                            className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                          />
                        </div>
                      </div>
                    );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
    </>
  );
};
