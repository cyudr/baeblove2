import React, { useEffect, useMemo, useState } from 'react';
import { Beaker, Check, Pencil, Plus, RotateCcw, Scale, Trash2, X } from 'lucide-react';
import { APP_CONFIG, type ScoopPrepRow } from '../../appConfig';
import { useApp } from '../../context/AppContext';

const MILK_PREP = APP_CONFIG.feeding.milkPrep;
const DEFAULT_SCOOP_ROWS = MILK_PREP.standardScoopRows;
const PRESET_TARGET_VOLUMES = MILK_PREP.presetTargetVolumesMl;

interface DraftScoopRow {
  key: string;
  waterMl: string;
  scoops: string;
  powderG: string;
  resultantMl: string;
  note: string;
  caloriesKcal: string;
}

function toDraftRows(rows: readonly ScoopPrepRow[]): DraftScoopRow[] {
  return rows.map((row, idx) => ({
    key: `row-${idx}-${row.scoops}-${row.waterMl}`,
    waterMl: String(row.waterMl),
    scoops: String(row.scoops),
    powderG: String(row.powderG),
    resultantMl: String(row.resultantMl),
    note: row.note ?? '',
    caloriesKcal: String(row.caloriesKcal),
  }));
}

function parseDraftRows(drafts: DraftScoopRow[]): ScoopPrepRow[] {
  const parsed: ScoopPrepRow[] = [];
  for (const d of drafts) {
    const waterMl = parseFloat(d.waterMl);
    const scoops = parseFloat(d.scoops);
    const powderG = parseFloat(d.powderG);
    const resultantMl = parseFloat(d.resultantMl);
    const caloriesKcal = parseFloat(d.caloriesKcal);
    if (!Number.isFinite(waterMl) || waterMl <= 0) continue;
    if (!Number.isFinite(scoops) || scoops <= 0) continue;
    if (!Number.isFinite(resultantMl) || resultantMl <= 0) continue;
    const cleanNote = d.note.trim();
    parsed.push({
      waterMl,
      scoops,
      powderG: Number.isFinite(powderG) && powderG >= 0 ? powderG : 0,
      resultantMl,
      ...(cleanNote ? { note: cleanNote } : {}),
      caloriesKcal: Number.isFinite(caloriesKcal) && caloriesKcal >= 0 ? caloriesKcal : 0,
    });
  }
  return parsed.sort((a, b) => a.scoops - b.scoops || a.waterMl - b.waterMl);
}

function areScoopRowsEqual(a: readonly ScoopPrepRow[], b: readonly ScoopPrepRow[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].waterMl !== b[i].waterMl ||
      a[i].scoops !== b[i].scoops ||
      a[i].powderG !== b[i].powderG ||
      a[i].resultantMl !== b[i].resultantMl ||
      (a[i].note ?? '') !== (b[i].note ?? '') ||
      a[i].caloriesKcal !== b[i].caloriesKcal
    ) {
      return false;
    }
  }
  return true;
}

interface MilkPrepReferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  recommendedFeedMl?: number | null;
}

export const MilkPrepReferenceModal: React.FC<MilkPrepReferenceModalProps> = ({
  isOpen,
  onClose,
  recommendedFeedMl = null,
}) => {
  const {
    activeScoopPrepRows,
    hasCustomScoopPrepRows,
    saveScoopPrepRows,
    resetScoopPrepRowsToDefaults,
  } = useApp();

  const defaultTarget =
    recommendedFeedMl !== null && Number.isFinite(recommendedFeedMl) && recommendedFeedMl > 0
      ? Math.round(recommendedFeedMl)
      : MILK_PREP.defaultTargetVolumeMl;

  const [customTargetInput, setCustomTargetInput] = useState<string>(String(defaultTarget));
  const [isEditingRows, setIsEditingRows] = useState<boolean>(false);
  const [draftRows, setDraftRows] = useState<DraftScoopRow[]>(() =>
    toDraftRows(activeScoopPrepRows)
  );
  const [isSavingRows, setIsSavingRows] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCustomTargetInput(String(defaultTarget));
      setIsEditingRows(false);
      setDraftRows(toDraftRows(activeScoopPrepRows));
      setFeedback(null);
    }
  }, [isOpen, defaultTarget, activeScoopPrepRows]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const effectiveScoopRows = useMemo<ScoopPrepRow[]>(() => {
    if (isEditingRows) {
      const parsed = parseDraftRows(draftRows);
      if (parsed.length > 0) return parsed;
    }
    return activeScoopPrepRows.length > 0 ? activeScoopPrepRows : [...DEFAULT_SCOOP_ROWS];
  }, [isEditingRows, draftRows, activeScoopPrepRows]);

  // Dynamically derive tin ratios from the active scoop rows (falling back to APP_CONFIG defaults)
  const tinRatios = useMemo(() => {
    const valid = effectiveScoopRows.filter(
      (r) => r.waterMl > 0 && r.scoops > 0 && r.resultantMl > 0
    );
    const referenceRow =
      valid.find((r) => (r.note ?? '').toLowerCase().includes('exact')) ??
      valid[Math.floor(valid.length / 2)] ??
      valid[0] ??
      null;

    if (!referenceRow) {
      return {
        waterMlPerMl: MILK_PREP.waterMlPerMl,
        powderGPerMl: MILK_PREP.powderGPerMl,
        kcalPerMl: MILK_PREP.kcalPerMl,
        gramsPerScoop: MILK_PREP.gramsPerScoop,
        waterPerScoop: 30,
        resultantPerScoop: 33.3,
        kcalPerScoop: 22.0,
        refWaterMl: 90,
        refPowderG: 13.2,
        refResultantMl: 100,
      };
    }

    const waterMlPerMl = referenceRow.waterMl / referenceRow.resultantMl;
    const powderGPerMl =
      referenceRow.powderG > 0
        ? referenceRow.powderG / referenceRow.resultantMl
        : MILK_PREP.powderGPerMl;
    const kcalPerMl =
      referenceRow.caloriesKcal > 0
        ? referenceRow.caloriesKcal / referenceRow.resultantMl
        : MILK_PREP.kcalPerMl;
    const gramsPerScoop =
      referenceRow.powderG > 0 ? referenceRow.powderG / referenceRow.scoops : MILK_PREP.gramsPerScoop;
    const waterPerScoop = referenceRow.waterMl / referenceRow.scoops;
    const resultantPerScoop = referenceRow.resultantMl / referenceRow.scoops;
    const kcalPerScoop = referenceRow.caloriesKcal / referenceRow.scoops;

    return {
      waterMlPerMl,
      powderGPerMl,
      kcalPerMl,
      gramsPerScoop,
      waterPerScoop,
      resultantPerScoop,
      kcalPerScoop,
      refWaterMl: referenceRow.waterMl,
      refPowderG: referenceRow.powderG,
      refResultantMl: referenceRow.resultantMl,
    };
  }, [effectiveScoopRows]);

  const nearestScoopCount = useMemo(() => {
    if (
      recommendedFeedMl === null ||
      !Number.isFinite(recommendedFeedMl) ||
      recommendedFeedMl <= 0 ||
      effectiveScoopRows.length === 0
    ) {
      return null;
    }
    let bestScoops = effectiveScoopRows[0].scoops;
    let bestDiff = Infinity;
    for (const row of effectiveScoopRows) {
      const diff = Math.abs(row.resultantMl - recommendedFeedMl);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestScoops = row.scoops;
      }
    }
    return bestScoops;
  }, [recommendedFeedMl, effectiveScoopRows]);

  const parsedCustomTarget = useMemo(() => {
    const n = parseFloat(customTargetInput);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.min(MILK_PREP.maxCustomVolumeMl, n);
  }, [customTargetInput]);

  const weighedRows = useMemo(() => {
    const set = new Set<number>(PRESET_TARGET_VOLUMES);
    if (
      recommendedFeedMl !== null &&
      Number.isFinite(recommendedFeedMl) &&
      recommendedFeedMl >= MILK_PREP.suggestedHighlightMinMl &&
      recommendedFeedMl <= MILK_PREP.suggestedHighlightMaxMl
    ) {
      set.add(Math.round(recommendedFeedMl));
    }
    return Array.from(set)
      .sort((a, b) => a - b)
      .map((targetMl) => ({
        targetMl,
        waterMl: targetMl * tinRatios.waterMlPerMl,
        powderG: targetMl * tinRatios.powderGPerMl,
        caloriesKcal: targetMl * tinRatios.kcalPerMl,
        isSuggested:
          recommendedFeedMl !== null && Math.round(recommendedFeedMl) === targetMl,
      }));
  }, [recommendedFeedMl, tinRatios]);

  const isScoopTableCustomized =
    hasCustomScoopPrepRows || !areScoopRowsEqual(effectiveScoopRows, DEFAULT_SCOOP_ROWS);

  const handleDraftFieldChange = (
    rowKey: string,
    field: keyof Omit<DraftScoopRow, 'key'>,
    value: string
  ) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.key === rowKey ? { ...row, [field]: value } : row))
    );
  };

  const handleAddDraftRow = () => {
    const parsed = parseDraftRows(draftRows);
    const last = parsed[parsed.length - 1];
    const nextScoops = last ? last.scoops + 1 : 1;
    const nextWater = Math.round(nextScoops * tinRatios.waterPerScoop * 10) / 10;
    const nextPowder = Math.round(nextScoops * tinRatios.gramsPerScoop * 10) / 10;
    const nextResultant = Math.round(nextScoops * tinRatios.resultantPerScoop * 10) / 10;
    const nextKcal = Math.round(nextScoops * tinRatios.kcalPerScoop * 10) / 10;

    setDraftRows((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        waterMl: String(nextWater),
        scoops: String(nextScoops),
        powderG: String(nextPowder),
        resultantMl: String(nextResultant),
        note: '',
        caloriesKcal: String(nextKcal),
      },
    ]);
  };

  const handleRemoveDraftRow = (rowKey: string) => {
    setDraftRows((prev) => prev.filter((r) => r.key !== rowKey));
  };

  const handleSaveScoopRows = async () => {
    const parsed = parseDraftRows(draftRows);
    if (parsed.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Enter at least one valid row with water, scoops, and resultant volume > 0.',
      });
      return;
    }
    setIsSavingRows(true);
    setFeedback(null);
    try {
      const res = await saveScoopPrepRows(parsed);
      if (res.error) {
        setFeedback({ type: 'error', message: res.error });
      } else {
        setIsEditingRows(false);
        if (res.roundedForInt2) {
          setFeedback({
            type: 'warning',
            message:
              'Saved to database (decimals were rounded because powderG/resultantMl/caloriesKcal are int2 — change them to float4 in Supabase to preserve decimals).',
          });
        } else {
          setFeedback({
            type: 'success',
            message: `Saved ${parsed.length} scoop preparation ${parsed.length === 1 ? 'row' : 'rows'} to database.`,
          });
        }
      }
    } finally {
      setIsSavingRows(false);
    }
  };

  const handleResetDefaults = async () => {
    setIsSavingRows(true);
    setFeedback(null);
    try {
      const res = await resetScoopPrepRowsToDefaults();
      setDraftRows(toDraftRows(DEFAULT_SCOOP_ROWS));
      setIsEditingRows(false);
      if (res.error) {
        setFeedback({ type: 'error', message: res.error });
      } else {
        setFeedback({
          type: 'success',
          message: 'Restored default tin scoop preparation table.',
        });
      }
    } finally {
      setIsSavingRows(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="milk-prep-modal-title"
    >
      <div
        className="bae-panel w-full max-w-3xl bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Beaker className="w-4 h-4" />
            </div>
            <div>
              <h3
                id="milk-prep-modal-title"
                className="text-sm font-bold text-stone-900 dark:text-white"
              >
                Milk Preparation Reference
              </h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Verified tin scoop &amp; weighed exact-volume preparation guide
                {hasCustomScoopPrepRows ? ' · Custom DB table' : ' · Default tin'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="bae-close p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            aria-label="Close milk preparation reference window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Section 1: Standard Scoop-Based Preparation */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                  Standard Scoop-Based Preparation (Verified Against Your Tin)
                </h4>
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">
                  Based on{' '}
                  <strong className="text-stone-800 dark:text-stone-200 font-semibold">
                    1 level scoop ({tinRatios.gramsPerScoop.toFixed(1)} g) +{' '}
                    {Number(tinRatios.waterPerScoop.toFixed(1))} ml water ={' '}
                    {tinRatios.resultantPerScoop.toFixed(1)} ml prepared
                  </strong>{' '}
                  ({tinRatios.kcalPerScoop.toFixed(1)} kcal):
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!isEditingRows ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftRows(toDraftRows(activeScoopPrepRows));
                      setFeedback(null);
                      setIsEditingRows(true);
                    }}
                    className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit Table</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftRows(toDraftRows(activeScoopPrepRows));
                        setIsEditingRows(false);
                        setFeedback(null);
                      }}
                      disabled={isSavingRows}
                      className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveScoopRows()}
                      disabled={isSavingRows}
                      className="px-2.5 py-1.5 text-[0.6875rem] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      <span>{isSavingRows ? 'Saving...' : 'Save to DB'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                      <th className="py-2.5 px-3 whitespace-nowrap">Cooled Boiled Water</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">
                        Level Scoops ({tinRatios.gramsPerScoop.toFixed(1)} g)
                      </th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Powder Weight</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Resultant Volume</th>
                      {isEditingRows && (
                        <th className="py-2.5 px-3 whitespace-nowrap">Prep Note</th>
                      )}
                      <th className="py-2.5 px-3 whitespace-nowrap text-right">Exact Calories</th>
                      {isEditingRows && <th className="py-2.5 px-2 w-8" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 font-mono tabular-nums text-stone-700 dark:text-stone-300">
                    {!isEditingRows
                      ? effectiveScoopRows.map((row, idx) => {
                          const isNearest = nearestScoopCount === row.scoops;
                          return (
                            <tr
                              key={`${row.scoops}-${row.waterMl}-${idx}`}
                              className={
                                isNearest
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                                  : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                              }
                            >
                              <td className="py-2.5 px-3 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                                {row.waterMl} ml
                              </td>
                              <td className="py-2.5 px-3 font-sans whitespace-nowrap">
                                {row.scoops} {row.scoops === 1 ? 'scoop' : 'scoops'}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {row.powderG.toFixed(1)} g
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className="font-bold text-stone-900 dark:text-white">
                                  {row.resultantMl.toFixed(1)} ml
                                </span>
                                {row.note && (
                                  <span className="ml-1.5 font-sans italic text-[0.6875rem] text-stone-500 dark:text-stone-400">
                                    ({row.note})
                                  </span>
                                )}
                                {isNearest && recommendedFeedMl !== null && (
                                  <span className="ml-2 font-sans font-semibold text-[0.625rem] text-emerald-700 dark:text-emerald-400">
                                    · nearest to {recommendedFeedMl} ml
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-stone-900 dark:text-white whitespace-nowrap">
                                {row.caloriesKcal.toFixed(1)} kcal
                              </td>
                            </tr>
                          );
                        })
                      : draftRows.map((row) => (
                          <tr key={row.key} className="bg-white dark:bg-stone-900">
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={row.waterMl}
                                onChange={(e) =>
                                  handleDraftFieldChange(row.key, 'waterMl', e.target.value)
                                }
                                aria-label="Water volume in ml"
                                className="w-20 px-2 py-1 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0.5"
                                step="0.5"
                                value={row.scoops}
                                onChange={(e) =>
                                  handleDraftFieldChange(row.key, 'scoops', e.target.value)
                                }
                                aria-label="Scoops count"
                                className="w-16 px-2 py-1 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                value={row.powderG}
                                onChange={(e) =>
                                  handleDraftFieldChange(row.key, 'powderG', e.target.value)
                                }
                                aria-label="Powder weight in grams"
                                className="w-20 px-2 py-1 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="1"
                                step="0.1"
                                value={row.resultantMl}
                                onChange={(e) =>
                                  handleDraftFieldChange(row.key, 'resultantMl', e.target.value)
                                }
                                aria-label="Resultant volume in ml"
                                className="w-20 px-2 py-1 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.note}
                                placeholder="e.g. exact"
                                onChange={(e) =>
                                  handleDraftFieldChange(row.key, 'note', e.target.value)
                                }
                                aria-label="Prep note"
                                className="w-28 px-2 py-1 text-xs font-sans bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                min="0"
                                step="0.1"
                                value={row.caloriesKcal}
                                onChange={(e) =>
                                  handleDraftFieldChange(row.key, 'caloriesKcal', e.target.value)
                                }
                                aria-label="Calories in kcal"
                                className="w-20 px-2 py-1 text-xs font-mono text-right bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftRow(row.key)}
                                disabled={draftRows.length <= 1}
                                className="p-1 rounded-lg text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                                aria-label="Remove row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
              {isEditingRows && (
                <div className="px-3 py-2 border-t border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleAddDraftRow}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Scoop Row</span>
                  </button>
                  <span className="text-[0.625rem] text-stone-500 dark:text-stone-400">
                    Units: Water (ml), Powder (g), Resultant (ml), Calories (kcal)
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Exact Target Volume Table (Weighed Preparation) */}
          <section className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Exact Target Volume Table (Weighed Preparation)</span>
              </h4>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">
                Based directly on your tin&apos;s{' '}
                <strong className="text-stone-800 dark:text-stone-200 font-semibold">
                  {tinRatios.refWaterMl} ml water + {tinRatios.refPowderG.toFixed(1)} g powder ={' '}
                  {Number(tinRatios.refResultantMl.toFixed(1))} ml
                </strong>{' '}
                ratio (
                <strong className="font-mono text-stone-800 dark:text-stone-200">
                  {tinRatios.waterMlPerMl.toFixed(2)} ml water
                </strong>{' '}
                and{' '}
                <strong className="font-mono text-stone-800 dark:text-stone-200">
                  {tinRatios.powderGPerMl.toFixed(3)} g powder
                </strong>{' '}
                per 1 ml final volume):
              </p>
            </div>

            {/* Interactive Exact Weighed Calculator */}
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="custom-milk-target-ml"
                  className="text-[0.6875rem] font-bold text-emerald-950 dark:text-emerald-200"
                >
                  Quick Weighed Target Calculator
                </label>
                <div className="flex items-center gap-2">
                  {recommendedFeedMl !== null &&
                    Math.round(recommendedFeedMl) !== parsedCustomTarget && (
                      <button
                        type="button"
                        onClick={() => setCustomTargetInput(String(Math.round(recommendedFeedMl)))}
                        className="text-[0.625rem] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Use suggested ({Math.round(recommendedFeedMl)} ml)
                      </button>
                    )}
                  <div className="flex items-center gap-1.5">
                    <input
                      id="custom-milk-target-ml"
                      type="number"
                      min={MILK_PREP.minCustomVolumeMl}
                      max={MILK_PREP.maxCustomVolumeMl}
                      step="5"
                      value={customTargetInput}
                      onChange={(e) => setCustomTargetInput(e.target.value)}
                      className="w-20 px-2.5 py-1 text-xs font-mono font-bold text-right bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                    />
                    <span className="text-[0.6875rem] font-mono text-stone-500 dark:text-stone-400">
                      ml
                    </span>
                  </div>
                </div>
              </div>

              {parsedCustomTarget !== null && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40 font-mono tabular-nums">
                  <div>
                    <div className="text-[0.625rem] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Boiled Water
                    </div>
                    <div className="text-sm font-bold text-stone-900 dark:text-white mt-0.5">
                      {(parsedCustomTarget * tinRatios.waterMlPerMl).toFixed(1)} ml
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.625rem] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Powder Weight
                    </div>
                    <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {(parsedCustomTarget * tinRatios.powderGPerMl).toFixed(1)} g
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.625rem] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Approx. Scoops
                    </div>
                    <div className="text-sm font-bold text-stone-800 dark:text-stone-200 mt-0.5">
                      {(
                        (parsedCustomTarget * tinRatios.powderGPerMl) /
                        tinRatios.gramsPerScoop
                      ).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[0.625rem] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Exact Calories
                    </div>
                    <div className="text-sm font-bold text-stone-900 dark:text-white mt-0.5">
                      {(parsedCustomTarget * tinRatios.kcalPerMl).toFixed(1)} kcal
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Exact Target Volume Table */}
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Target Final Volume</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Cooled Boiled Water</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Powder Weight</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Exact Calories</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 font-mono tabular-nums text-stone-700 dark:text-stone-300">
                    {weighedRows.map((row) => (
                      <tr
                        key={row.targetMl}
                        className={
                          row.isSuggested
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                            : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                        }
                      >
                        <td className="py-2 px-3.5 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                          {row.targetMl} ml
                          {row.isSuggested && (
                            <span className="ml-2 font-sans font-semibold text-[0.625rem] text-emerald-700 dark:text-emerald-400">
                              · suggested feed
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3.5 whitespace-nowrap">
                          {row.waterMl.toFixed(1)} ml
                        </td>
                        <td className="py-2 px-3.5 font-semibold text-stone-900 dark:text-white whitespace-nowrap">
                          {row.powderG.toFixed(1)} g
                        </td>
                        <td className="py-2 px-3.5 text-right whitespace-nowrap">
                          {row.caloriesKcal.toFixed(1)} kcal
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                feedback.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  : feedback.type === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {feedback.message}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-stone-50/70 dark:bg-stone-900/80">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleResetDefaults()}
              disabled={!isScoopTableCustomized || isSavingRows}
              className="px-3 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
            <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 hidden sm:inline">
              Always verify scoop weight &amp; water ratio against your formula tin label.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isEditingRows && (
              <button
                type="button"
                onClick={() => void handleSaveScoopRows()}
                disabled={isSavingRows}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isSavingRows ? 'Saving...' : 'Save to DB'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
