import React, { useEffect, useMemo, useState } from 'react';
import { Beaker, Scale, X } from 'lucide-react';

interface ScoopPrepRow {
  waterMl: number;
  scoops: number;
  powderG: number;
  resultantMl: number;
  note?: string;
  caloriesKcal: number;
}

const STANDARD_SCOOP_ROWS: ScoopPrepRow[] = [
  { waterMl: 30, scoops: 1, powderG: 4.4, resultantMl: 33.3, caloriesKcal: 22.0 },
  { waterMl: 60, scoops: 2, powderG: 8.8, resultantMl: 66.7, caloriesKcal: 44.0 },
  {
    waterMl: 90,
    scoops: 3,
    powderG: 13.2,
    resultantMl: 100.0,
    note: 'exact on label',
    caloriesKcal: 66.0,
  },
  { waterMl: 120, scoops: 4, powderG: 17.6, resultantMl: 133.3, caloriesKcal: 88.0 },
  { waterMl: 150, scoops: 5, powderG: 22.0, resultantMl: 166.7, caloriesKcal: 110.0 },
  {
    waterMl: 180,
    scoops: 6,
    powderG: 26.4,
    resultantMl: 200.0,
    note: 'exact',
    caloriesKcal: 132.0,
  },
  { waterMl: 210, scoops: 7, powderG: 30.8, resultantMl: 233.3, caloriesKcal: 154.0 },
];

// Tin ratio: 90 ml water + 13.2 g powder = 100 ml prepared (66.0 kcal)
const WATER_ML_PER_ML = 0.9;
const POWDER_G_PER_ML = 0.132;
const KCAL_PER_ML = 0.66;
const GRAMS_PER_SCOOP = 4.4;

const PRESET_TARGET_VOLUMES = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220];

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
  const defaultTarget =
    recommendedFeedMl !== null && Number.isFinite(recommendedFeedMl) && recommendedFeedMl > 0
      ? Math.round(recommendedFeedMl)
      : 100;

  const [customTargetInput, setCustomTargetInput] = useState<string>(String(defaultTarget));

  useEffect(() => {
    if (isOpen) {
      setCustomTargetInput(String(defaultTarget));
    }
  }, [isOpen, defaultTarget]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const nearestScoopCount = useMemo(() => {
    if (recommendedFeedMl === null || !Number.isFinite(recommendedFeedMl) || recommendedFeedMl <= 0) {
      return null;
    }
    let bestScoops = STANDARD_SCOOP_ROWS[0].scoops;
    let bestDiff = Infinity;
    for (const row of STANDARD_SCOOP_ROWS) {
      const diff = Math.abs(row.resultantMl - recommendedFeedMl);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestScoops = row.scoops;
      }
    }
    return bestScoops;
  }, [recommendedFeedMl]);

  const parsedCustomTarget = useMemo(() => {
    const n = parseFloat(customTargetInput);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.min(500, n);
  }, [customTargetInput]);

  const weighedRows = useMemo(() => {
    const set = new Set<number>(PRESET_TARGET_VOLUMES);
    if (
      recommendedFeedMl !== null &&
      Number.isFinite(recommendedFeedMl) &&
      recommendedFeedMl >= 20 &&
      recommendedFeedMl <= 350
    ) {
      set.add(Math.round(recommendedFeedMl));
    }
    return Array.from(set)
      .sort((a, b) => a - b)
      .map((targetMl) => ({
        targetMl,
        waterMl: targetMl * WATER_ML_PER_ML,
        powderG: targetMl * POWDER_G_PER_ML,
        caloriesKcal: targetMl * KCAL_PER_ML,
        isSuggested:
          recommendedFeedMl !== null && Math.round(recommendedFeedMl) === targetMl,
      }));
  }, [recommendedFeedMl]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="milk-prep-modal-title"
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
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
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Verified tin scoop &amp; weighed exact-volume preparation guide
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            aria-label="Close milk preparation reference window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Section 1: Standard Scoop-Based Preparation */}
          <section className="space-y-2.5">
            <div>
              <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                Standard Scoop-Based Preparation (Verified Against Your Tin)
              </h4>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                Based on{' '}
                <strong className="text-stone-800 dark:text-stone-200 font-semibold">
                  1 level scoop (4.4 g) + 30 ml water = 33.3 ml prepared
                </strong>{' '}
                (22.0 kcal):
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Cooled Boiled Water</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Level Scoops (4.4 g)</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Powder Weight</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Resultant Volume</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Exact Calories</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 font-mono tabular-nums text-stone-700 dark:text-stone-300">
                    {STANDARD_SCOOP_ROWS.map((row) => {
                      const isNearest = nearestScoopCount === row.scoops;
                      return (
                        <tr
                          key={row.scoops}
                          className={
                            isNearest
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                              : 'hover:bg-stone-50/70 dark:hover:bg-stone-800/40'
                          }
                        >
                          <td className="py-2.5 px-3.5 font-bold text-stone-900 dark:text-white whitespace-nowrap">
                            {row.waterMl} ml
                          </td>
                          <td className="py-2.5 px-3.5 font-sans whitespace-nowrap">
                            {row.scoops} {row.scoops === 1 ? 'scoop' : 'scoops'}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            {row.powderG.toFixed(1)} g
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <span className="font-bold text-stone-900 dark:text-white">
                              {row.resultantMl.toFixed(1)} ml
                            </span>
                            {row.note && (
                              <span className="ml-1.5 font-sans italic text-[11px] text-stone-500 dark:text-stone-400">
                                ({row.note})
                              </span>
                            )}
                            {isNearest && recommendedFeedMl !== null && (
                              <span className="ml-2 font-sans font-semibold text-[10px] text-emerald-700 dark:text-emerald-400">
                                · nearest to {recommendedFeedMl} ml
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-stone-900 dark:text-white whitespace-nowrap">
                            {row.caloriesKcal.toFixed(1)} kcal
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Section 2: Exact Target Volume Table (Weighed Preparation) */}
          <section className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Exact Target Volume Table (Weighed Preparation)</span>
              </h4>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                Based directly on your tin&apos;s{' '}
                <strong className="text-stone-800 dark:text-stone-200 font-semibold">
                  90 ml water + 13.2 g powder = 100 ml
                </strong>{' '}
                ratio (
                <strong className="font-mono text-stone-800 dark:text-stone-200">
                  0.90 ml water
                </strong>{' '}
                and{' '}
                <strong className="font-mono text-stone-800 dark:text-stone-200">
                  0.132 g powder
                </strong>{' '}
                per 1 ml final volume):
              </p>
            </div>

            {/* Interactive Exact Weighed Calculator */}
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="custom-milk-target-ml"
                  className="text-[11px] font-bold text-emerald-950 dark:text-emerald-200"
                >
                  Quick Weighed Target Calculator
                </label>
                <div className="flex items-center gap-2">
                  {recommendedFeedMl !== null &&
                    Math.round(recommendedFeedMl) !== parsedCustomTarget && (
                      <button
                        type="button"
                        onClick={() => setCustomTargetInput(String(Math.round(recommendedFeedMl)))}
                        className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Use suggested ({Math.round(recommendedFeedMl)} ml)
                      </button>
                    )}
                  <div className="flex items-center gap-1.5">
                    <input
                      id="custom-milk-target-ml"
                      type="number"
                      min="10"
                      max="500"
                      step="5"
                      value={customTargetInput}
                      onChange={(e) => setCustomTargetInput(e.target.value)}
                      className="w-20 px-2.5 py-1 text-xs font-mono font-bold text-right bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg focus:outline-hidden focus:border-emerald-500"
                    />
                    <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                      ml
                    </span>
                  </div>
                </div>
              </div>

              {parsedCustomTarget !== null && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Boiled Water
                    </div>
                    <div className="text-sm font-bold text-stone-900 dark:text-white mt-0.5">
                      {(parsedCustomTarget * WATER_ML_PER_ML).toFixed(1)} ml
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Powder Weight
                    </div>
                    <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {(parsedCustomTarget * POWDER_G_PER_ML).toFixed(1)} g
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Approx. Scoops
                    </div>
                    <div className="text-sm font-bold text-stone-800 dark:text-stone-200 mt-0.5">
                      {((parsedCustomTarget * POWDER_G_PER_ML) / GRAMS_PER_SCOOP).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Exact Calories
                    </div>
                    <div className="text-sm font-bold text-stone-900 dark:text-white mt-0.5">
                      {(parsedCustomTarget * KCAL_PER_ML).toFixed(1)} kcal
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
                    <tr className="bg-stone-50 dark:bg-stone-800/80 border-b border-stone-200 dark:border-stone-800 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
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
                            <span className="ml-2 font-sans font-semibold text-[10px] text-emerald-700 dark:text-emerald-400">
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
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 bg-stone-50/70 dark:bg-stone-900/80">
          <span className="text-[10px] text-stone-500 dark:text-stone-400">
            Always verify scoop weight &amp; water ratio against your formula tin label.
          </span>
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
  );
};
