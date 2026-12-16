import React, { useMemo, useRef, useState } from 'react';
import { Utensils, Plus, Lock, X, Trash2, Sparkles, AlertTriangle, ChevronDown, ExternalLink } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import { EditAuthModal } from '../../modals/EditAuthModal';
import type { MealRecord } from '../../../types';
import { useQuickLogIntent } from '../../../lib/quickLogIntent';
import { getProfileAgeDays } from '../../../utils/stageTimeline';
import { foodKey, hasReaction, summariseMeals } from '../../../utils/mealSummary';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const shortDate = (date: string | null) =>
  date ? new Date(`${date}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';

interface MealForm {
  editingId: number | null;
  food: string;
  amount: string;
  /** null = follow the automatic rule (first time when the food was never logged). */
  firstTime: boolean | null;
  allergen: string;
  reaction: string;
  date: string;
  time: string;
  caregiver: string;
  remark: string;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

function chipClass(active: boolean, tone: 'emerald' | 'rose' = 'emerald') {
  const on = tone === 'rose' ? 'bg-rose-700 border-rose-700 text-white' : 'bg-emerald-700 border-emerald-700 text-white';
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active ? on : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}

const SourceLink: React.FC = () => (
  <a
    href={APP_CONFIG.meals.allergySourceUrl}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1 underline underline-offset-2"
  >
    {APP_CONFIG.meals.allergySourceLabel}
    <ExternalLink className="w-3 h-3" aria-hidden="true" />
  </a>
);

/**
 * Routine meals card: log solid food, see today's meals, every food tried so far (with the
 * date it was first tried) and any reaction. Saved to the `meals` table.
 */
export const MealsCard: React.FC = () => {
  const { activeProfile, meals } = useApp();
  const profileId = activeProfile?.id ?? '';
  const ageDays = getProfileAgeDays(activeProfile);

  const [form, setForm] = useState<MealForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<MealRecord | null>(null);
  const [showTried, setShowTried] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const todayStr = toDateStr(new Date());
  const summary = useMemo(() => summariseMeals(meals.activeRecords, todayStr), [meals.activeRecords, todayStr]);
  const recent = summary.sorted.slice(0, APP_CONFIG.meals.recentCount);

  const openForm = (next: MealForm) => {
    setError(null);
    setConfirmDelete(false);
    setForm(next);
  };

  const openNew = () => {
    const at = new Date();
    openForm({
      editingId: null,
      food: '',
      amount: '',
      firstTime: null,
      allergen: '',
      reaction: '',
      date: toDateStr(at),
      time: toTimeStr(at),
      caregiver: summary.sorted[0]?.name ?? '',
      remark: '',
    });
  };

  const openEdit = (r: MealRecord) => {
    openForm({
      editingId: r.id,
      food: r.food ?? '',
      amount: r.amount ?? '',
      firstTime: Boolean(r.first_time),
      allergen: r.allergen ?? '',
      reaction: r.reaction ?? '',
      date: r.date ?? '',
      time: (r.time ?? '').slice(0, 5),
      caregiver: r.name ?? '',
      remark: r.remark ?? '',
    });
  };

  /** A food is new when no other saved meal has it. */
  const isNewFood = (food: string, editingId: number | null) => {
    const key = foodKey(food);
    if (!key) return false;
    return !meals.activeRecords.some((r) => r.id !== editingId && foodKey(r.food) === key);
  };
  const formFirstTime = form ? form.firstTime ?? isNewFood(form.food, form.editingId) : false;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const food = form.food.trim();
    if (!food) {
      setError('Enter what was eaten.');
      return;
    }
    if (!form.date || !form.time) {
      setError('Enter the date and time of the meal.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const payload: Partial<MealRecord> = {
      date: form.date,
      time: form.time,
      food,
      amount: form.amount || null,
      first_time: formFirstTime,
      allergen: form.allergen || null,
      reaction: form.reaction || null,
      name: form.caregiver || null,
      remark: form.remark.trim() || null,
    };
    const res = form.editingId !== null ? await meals.edit(form.editingId, payload) : await meals.add(payload);
    setIsSaving(false);
    if (!res.record) {
      setError(res.error ?? 'Could not save this meal.');
      return;
    }
    setForm(null);
  };

  const handleDelete = async () => {
    if (!form || form.editingId === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const res = await meals.remove(form.editingId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setForm(null);
  };

  useQuickLogIntent(['meal'], () => {
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    openNew();
  });

  // Pregnancy profiles have no meals card.
  if (activeProfile?.type === 'fetal') return null;

  const beforeStart =
    ageDays !== null && ageDays < APP_CONFIG.meals.startAgeDays && meals.activeRecords.length === 0;

  return (
    <div
      ref={cardRef}
      className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
          <Utensils className="w-3.5 h-3.5" />
          Meals
        </div>
        <button
          type="button"
          onClick={openNew}
          disabled={!profileId}
          className="min-h-9 px-3 rounded-full text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          Log a meal
        </button>
      </div>

      {meals.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          Meals can't be saved yet: the meals table is not in Supabase. Run the setup SQL once in the
          Supabase SQL Editor.
        </div>
      )}

      {beforeStart ? (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Solid foods usually start at about 6 months, with milk still the main food. When you start, log each
          meal here to keep a list of foods tried.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <div>
            <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Today</div>
            <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
              {summary.todayCount}
            </div>
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              {summary.todayCount === 1 ? 'meal' : 'meals'}
            </div>
          </div>
          <div>
            <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Foods tried</div>
            <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
              {summary.tried.length}
            </div>
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              {summary.newThisWeek > 0 ? `${summary.newThisWeek} new in 7 days` : 'none new in 7 days'}
            </div>
          </div>
          <div>
            <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Allergens tried</div>
            <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
              {summary.allergensTried.length}
              <span className="text-xs font-bold text-stone-500 dark:text-stone-400">
                {' '}
                of {APP_CONFIG.meals.allergens.length}
              </span>
            </div>
          </div>
        </div>
      )}

      {summary.reactions.length > 0 && (
        <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-900 dark:text-rose-100 space-y-1">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Reactions noted
          </div>
          <ul className="space-y-0.5">
            {summary.reactions.map((r) => (
              <li key={r.id}>
                {r.food}: {r.reaction} on <span className="font-mono tabular-nums">{shortDate(r.date)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary.tried.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowTried((v) => !v)}
            aria-expanded={showTried}
            className="w-full min-h-10 flex items-center justify-between gap-2 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer"
          >
            <span>Foods tried, with the first date</span>
            <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${showTried ? 'rotate-180' : ''}`} />
          </button>
          {showTried && (
            <ul className="flex flex-wrap gap-1.5 pt-1">
              {summary.tried.map((t) => (
                <li
                  key={t.key}
                  className={`px-2.5 py-1 rounded-full text-[0.6875rem] font-semibold border ${
                    t.reaction
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-100'
                      : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                  }`}
                >
                  {t.food} · <span className="font-mono tabular-nums">{shortDate(t.firstDate)}</span>
                  {t.allergen ? ` · ${t.allergen}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {recent.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
          {recent.map((record) => (
            <li key={record.id}>
              <button
                type="button"
                onClick={() => setPendingEdit(record)}
                className="w-full min-h-11 py-2 flex items-center gap-2 text-left cursor-pointer"
                title="Edit this meal"
              >
                {record.first_time ? (
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                ) : (
                  <Utensils className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                )}
                <span className="min-w-0 flex-1 text-xs text-stone-700 dark:text-stone-200">
                  <span className="font-mono tabular-nums">
                    {shortDate(record.date)} {(record.time ?? '').slice(0, 5)}
                  </span>
                  {` · ${record.food ?? ''}`}
                  {record.first_time ? ' · first time' : ''}
                  {hasReaction(record) ? ` · ${record.reaction}` : ''}
                </span>
                <span className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 shrink-0">
                  {record.amount ?? ''}
                </span>
                <Lock className="w-3 h-3 text-stone-400 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setForm(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Meal"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {form.editingId !== null ? 'Edit meal' : 'Log a meal'}
              </h3>
              <button
                type="button"
                onClick={() => setForm(null)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className={`${labelClass} block`}>
                Food
                <input
                  type="text"
                  value={form.food}
                  onChange={(e) => setForm({ ...form, food: e.target.value })}
                  placeholder="What was eaten"
                  className={inputClass}
                />
              </label>
              {summary.tried.length > 0 && (
                <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {summary.tried.slice(0, 8).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setForm({ ...form, food: t.food, allergen: t.allergen ?? form.allergen })}
                      className={`shrink-0 ${chipClass(foodKey(form.food) === t.key)}`}
                    >
                      {t.food}
                    </button>
                  ))}
                </div>
              )}
              <label className="mt-2 min-h-10 flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formFirstTime}
                  onChange={(e) => setForm({ ...form, firstTime: e.target.checked })}
                  className="w-5 h-5 accent-emerald-700"
                />
                First time trying this food
              </label>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Amount</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.meals.amounts.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setForm({ ...form, amount: form.amount === a ? '' : a })}
                    className={chipClass(form.amount === a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Date
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Contains a common allergen (optional)</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.meals.allergens.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setForm({ ...form, allergen: form.allergen === a ? '' : a })}
                    className={chipClass(form.allergen === a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
              {form.allergen && (
                <p className="mt-1.5 text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Introduce these foods one at a time, so a reaction is easy to spot. A reaction usually starts
                  within minutes, but can take up to 2 hours. <SourceLink />
                </p>
              )}
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Reaction</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.meals.reactions.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setForm({ ...form, reaction: form.reaction === r ? '' : r })}
                    className={chipClass(form.reaction === r, r === APP_CONFIG.meals.noReaction ? 'emerald' : 'rose')}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {form.reaction && form.reaction !== APP_CONFIG.meals.noReaction && (
                <p className="mt-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-900 dark:text-rose-100">
                  Breathing problems or a swollen throat or tongue are a medical emergency: call 995 now. For
                  any other reaction, stop the food and talk to your doctor. <SourceLink />
                </p>
              )}
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Caregiver</div>
              <CaregiverChips value={form.caregiver} onChange={(v) => setForm({ ...form, caregiver: v })} />
            </div>

            <label className={`${labelClass} block`}>
              Remark
              <input
                type="text"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                placeholder="Optional, for example liked it or spat it out"
                className={inputClass}
              />
            </label>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              {form.editingId !== null && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className={`min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                    confirmDelete
                      ? 'bg-rose-600 text-white'
                      : 'bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  {confirmDelete ? 'Tap again to delete' : 'Delete'}
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Saving…' : 'Save meal'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EditAuthModal
        isOpen={Boolean(pendingEdit)}
        title="Confirm Edit Meal"
        description={
          pendingEdit
            ? `Check the box below to edit the meal from ${pendingEdit.date ?? ''} ${(pendingEdit.time ?? '').slice(0, 5)}.`
            : undefined
        }
        onClose={() => setPendingEdit(null)}
        onAuthenticated={() => {
          if (pendingEdit) {
            const target = pendingEdit;
            setPendingEdit(null);
            openEdit(target);
          }
        }}
      />
    </div>
  );
};
