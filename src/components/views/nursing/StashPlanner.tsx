import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, ChevronDown, Minus, Plus } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { toLocalYmd } from '../../../utils/nursingInsights';
import { sharedSlotChanged } from '../../../lib/sharedState';
import { BOTTLE_PLAN_SLOT_ID } from '../../../hooks/useSharedStateSync';
import type { MilkStashLocation } from '../../../types';
import { roundMl } from '../../../utils/mlAmount';

export interface StashPlannerEntry {
  id: string;
  label: string;
  location: MilkStashLocation;
  remainingMl: number;
  expired: boolean;
  onThaw: () => void;
}

interface BottlePlan {
  count: number;
  ml: number;
  /** Day the ticks were made; they clear on a new day. */
  tickedOn: string;
  ticked: number[];
}

function loadPlan(): BottlePlan {
  const cfg = APP_CONFIG.breastfeeding.bottlePlan;
  const fallback: BottlePlan = { count: cfg.defaultCount, ml: cfg.defaultMl, tickedOn: '', ticked: [] };
  try {
    const raw = window.localStorage.getItem(cfg.storageKey);
    if (!raw) return fallback;
    const json = JSON.parse(raw) as Partial<BottlePlan>;
    const count = Math.min(cfg.maxCount, Math.max(0, Math.round(Number(json.count))));
    const ml = Math.min(cfg.maxMl, Math.max(cfg.stepMl, Math.round(Number(json.ml))));
    if (!Number.isFinite(count) || !Number.isFinite(ml)) return fallback;
    const today = toLocalYmd(new Date());
    const ticked =
      json.tickedOn === today && Array.isArray(json.ticked)
        ? json.ticked.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < count)
        : [];
    return { count, ml, tickedOn: today, ticked };
  } catch {
    return fallback;
  }
}

/**
 * Milk stash planner: days of supply, bottles to prepare for tomorrow, and which frozen
 * batches to move to the fridge tonight (oldest first). Everything is worked out from the
 * logged stash and the baby's logged bottle feeds; nothing shows without that data.
 */
export const StashPlanner: React.FC<{
  entries: StashPlannerEntry[];
  /** Usable (not expired) stash total, mL. */
  totalMl: number;
  /** Average expressed milk the baby drinks per day from Routine, or null when not logged. */
  avgDailyEbmMl: number | null;
}> = ({ entries, totalMl, avgDailyEbmMl }) => {
  const cfg = APP_CONFIG.breastfeeding.bottlePlan;
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [plan, setPlan] = useState<BottlePlan>(loadPlan);

  useEffect(() => {
    // Nothing changed (first render, or a plan just taken over from another device).
    if (JSON.stringify(loadPlan()) === JSON.stringify(plan)) return;
    try {
      window.localStorage.setItem(cfg.storageKey, JSON.stringify(plan));
      sharedSlotChanged(BOTTLE_PLAN_SLOT_ID);
    } catch {
      // Storage blocked: the plan lasts until the page reloads.
    }
  }, [plan, cfg.storageKey]);

  // Another tab or another device (see useSharedStateSync) changed the plan.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === cfg.storageKey) setPlan(loadPlan());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [cfg.storageKey]);

  const fridgeMl = useMemo(
    () => entries.filter((e) => e.location === 'fridge' && !e.expired).reduce((a, e) => roundMl(a + e.remainingMl), 0),
    [entries]
  );
  const frozen = useMemo(
    () => entries.filter((e) => (e.location === 'freezer' || e.location === 'deep-freezer') && !e.expired),
    [entries]
  );

  const planMl = plan.count * plan.ml;
  const needMl = planMl > 0 ? planMl : (avgDailyEbmMl ?? 0);
  const needSource = planMl > 0 ? `${plan.count} × ${plan.ml} mL` : 'the average daily bottle intake';
  const shortfallMl = Math.max(0, needMl - fridgeMl);
  const toThaw = useMemo(() => {
    const picked: StashPlannerEntry[] = [];
    let sum = 0;
    for (const e of frozen) {
      if (sum >= shortfallMl) break;
      picked.push(e);
      sum += e.remainingMl;
    }
    return { picked, sum };
  }, [frozen, shortfallMl]);

  const daysOfSupply = avgDailyEbmMl && avgDailyEbmMl > 0 && totalMl > 0 ? totalMl / avgDailyEbmMl : null;
  const tickedCount = plan.ticked.length;

  if (totalMl <= 0 && plan.count === 0) return null;

  const setCount = (next: number) =>
    setPlan((p) => {
      const count = Math.min(cfg.maxCount, Math.max(0, next));
      return { ...p, count, ticked: p.ticked.filter((i) => i < count) };
    });
  const setMl = (next: number) =>
    setPlan((p) => ({ ...p, ml: Math.min(cfg.maxMl, Math.max(cfg.stepMl, next)) }));
  const toggleTick = (i: number) =>
    setPlan((p) => ({
      ...p,
      tickedOn: toLocalYmd(new Date()),
      ticked: p.ticked.includes(i) ? p.ticked.filter((n) => n !== i) : [...p.ticked, i],
    }));

  const stepButton =
    'w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-stone-700/70 bg-stone-50 dark:bg-stone-800/50">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="w-full min-h-11 px-3 py-2 flex items-center gap-2 text-left cursor-pointer"
      >
        <CalendarCheck className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
        <span className="flex-1 min-w-0 text-xs text-stone-700 dark:text-stone-200">
          {daysOfSupply !== null ? (
            <>
              <strong className="font-mono tabular-nums text-stone-900 dark:text-white">
                About {daysOfSupply >= 10 ? Math.round(daysOfSupply) : daysOfSupply.toFixed(1)} day
                {daysOfSupply >= 0.95 && daysOfSupply < 1.05 ? '' : 's'}
              </strong>{' '}
              of milk
            </>
          ) : (
            <strong className="text-stone-900 dark:text-white">Plan for tomorrow</strong>
          )}
          {plan.count > 0 && (
            <span className="text-stone-500 dark:text-stone-400 tabular-nums">
              {' '}
              · bottles {tickedCount}/{plan.count} ready
            </span>
          )}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-stone-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="px-3 pb-3 space-y-3 border-t border-stone-200 dark:border-stone-700/70 pt-3">
          {daysOfSupply !== null ? (
            <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
              {totalMl} mL in the stash, and the baby drinks about {avgDailyEbmMl} mL of expressed milk a day (last{' '}
              {APP_CONFIG.breastfeeding.insights.intakeLookbackDays} days in Routine).
            </p>
          ) : (
            <p className="text-xs text-stone-600 dark:text-stone-300">
              Log expressed-milk bottle feeds in Routine to see how many days the stash will last.
            </p>
          )}

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              Bottles for tomorrow
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'count', label: 'Bottles', value: plan.count, dec: () => setCount(plan.count - 1), inc: () => setCount(plan.count + 1), min: 0, max: cfg.maxCount, unit: '' },
                  { key: 'ml', label: 'Each (mL)', value: plan.ml, dec: () => setMl(plan.ml - cfg.stepMl), inc: () => setMl(plan.ml + cfg.stepMl), min: cfg.stepMl, max: cfg.maxMl, unit: '' },
                ] as const
              ).map((f) => (
                <div key={f.key}>
                  <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">{f.label}</div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={f.dec} disabled={f.value <= f.min} aria-label={`Fewer: ${f.label}`} className={stepButton}>
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="flex-1 text-center text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
                      {f.value}
                    </span>
                    <button type="button" onClick={f.inc} disabled={f.value >= f.max} aria-label={`More: ${f.label}`} className={stepButton}>
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {plan.count > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Bottles prepared">
                {Array.from({ length: plan.count }, (_, i) => {
                  const done = plan.ticked.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={done}
                      onClick={() => toggleTick(i)}
                      className={`h-9 px-3 rounded-full border text-xs font-bold tabular-nums cursor-pointer ${
                        done
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {done ? '✓ ' : ''}Bottle {i + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {needMl > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                Thaw tonight
              </div>
              {shortfallMl <= 0 ? (
                <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                  Nothing to thaw. Tomorrow needs about {needMl} mL ({needSource}) and the fridge has {fridgeMl} mL.
                </p>
              ) : toThaw.picked.length === 0 ? (
                <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                  Tomorrow needs about {needMl} mL ({needSource}). The fridge has {fridgeMl} mL and there is no frozen
                  milk to thaw, so about {shortfallMl} mL is still to be expressed.
                </p>
              ) : (
                <>
                  <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                    Tomorrow needs about {needMl} mL ({needSource}). The fridge has {fridgeMl} mL. Move these to the
                    fridge tonight, oldest first
                    {toThaw.sum < shortfallMl ? `; about ${shortfallMl - toThaw.sum} mL is still short` : ''}:
                  </p>
                  <ul className="space-y-1.5">
                    {toThaw.picked.map((e) => (
                      <li key={e.id} className="flex items-center gap-2">
                        <span className="flex-1 min-w-0 text-xs text-stone-800 dark:text-stone-100 truncate">
                          {e.label}
                        </span>
                        <span className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white shrink-0">
                          {e.remainingMl} mL
                        </span>
                        <button
                          type="button"
                          onClick={e.onThaw}
                          className="h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-sky-700 dark:text-sky-400 shrink-0 cursor-pointer"
                        >
                          Thaw
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
