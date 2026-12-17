import React, { useMemo, useState } from 'react';
import { AlarmClock, ChevronDown, FastForward, Pause, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import {
  extendPowerPumpStep,
  powerStepKinds,
  setPowerPumpPaused,
  skipPowerPumpStep,
  type PowerPumpProgress,
  type PowerPumpRun,
  type PowerStepKind,
} from '../../../lib/nursingTimerStore';
import { powerCourseStatus, toLocalYmd } from '../../../utils/nursingInsights';
import type { BreastfeedingScheduleSettings, BreastfeedingSession, PowerPumpRecipe } from '../../../types';
import { formatDateWords } from '../../../utils/formatDate';

const cfg = APP_CONFIG.breastfeeding.powerPump;

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const mmss = `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

const kindLabel = (k: PowerStepKind) =>
  k === 'rest' ? 'Rest' : k === 'left' ? 'Pump left' : k === 'right' ? 'Pump right' : 'Pump';

const formatMin = (m: number) => (Number.isInteger(m) ? String(m) : m.toFixed(1));

export interface PowerPumpPlan {
  modeId: string;
  label: string;
  stepsMin: number[];
  kinds: PowerStepKind[];
}

const STEP_KINDS: PowerStepKind[] = ['both', 'left', 'right', 'rest'];
const alternateKinds = (n: number): PowerStepKind[] =>
  Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 'both' : 'rest'));

function cleanRecipe(raw: unknown): PowerPumpRecipe | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PowerPumpRecipe>;
  if (typeof r.id !== 'string' || !Array.isArray(r.stepsMin)) return null;
  const stepsMin = r.stepsMin
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, cfg.maxSteps);
  if (stepsMin.length === 0) return null;
  const kinds =
    Array.isArray(r.kinds) && r.kinds.length >= stepsMin.length && r.kinds.every((k) => STEP_KINDS.includes(k))
      ? (r.kinds.slice(0, stepsMin.length) as PowerStepKind[])
      : alternateKinds(stepsMin.length);
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : cfg.legacyRecipeName;
  return { id: r.id, name, stepsMin, kinds };
}

/**
 * The owner's saved recipes. Before any recipe is saved, the older single Custom mode
 * (`powerPumpStepsMin`) shows as the first recipe, so its minutes are not lost.
 */
export function getPowerPumpRecipes(schedule: BreastfeedingScheduleSettings): PowerPumpRecipe[] {
  if (Array.isArray(schedule.powerPumpRecipes)) {
    return schedule.powerPumpRecipes
      .map(cleanRecipe)
      .filter((r): r is PowerPumpRecipe => r !== null)
      .slice(0, cfg.maxRecipes);
  }
  const legacy = schedule.powerPumpStepsMin;
  if (Array.isArray(legacy) && legacy.length > 0) {
    const r = cleanRecipe({ id: 'custom1', name: cfg.legacyRecipeName, stepsMin: legacy });
    return r ? [r] : [];
  }
  return [];
}

/** Steps for a built-in mode id or a saved recipe id; anything unknown falls back to the default mode. */
export function resolvePowerPumpPlan(schedule: BreastfeedingScheduleSettings, modeId?: string): PowerPumpPlan {
  const id = modeId ?? schedule.powerPumpModeId ?? cfg.defaultModeId;
  const recipes = getPowerPumpRecipes(schedule);
  const recipe = id === 'custom' ? recipes[0] : recipes.find((r) => r.id === id);
  if (recipe) {
    return { modeId: recipe.id, label: recipe.name, stepsMin: [...recipe.stepsMin], kinds: [...recipe.kinds] };
  }
  const mode = cfg.modes.find((m) => m.id === id) ?? cfg.modes.find((m) => m.id === cfg.defaultModeId) ?? cfg.modes[0];
  return { modeId: mode.id, label: mode.label, stepsMin: mode.steps.map((s) => s[1]), kinds: mode.steps.map((s) => s[0]) };
}

const describeSteps = (stepsMin: number[], kinds: PowerStepKind[]) =>
  stepsMin
    .map((m, i) => `${kinds[i] === 'rest' ? 'rest' : kindLabel(kinds[i]).replace('Pump', 'pump')} ${formatMin(m)}`)
    .join(', ')
    .replace(/^./, (c) => c.toUpperCase());

const StepBar: React.FC<{ stepsMin: number[]; kinds: PowerStepKind[]; currentIndex?: number }> = ({
  stepsMin,
  kinds,
  currentIndex,
}) => (
  <div className="flex gap-1" aria-hidden="true">
    {stepsMin.map((min, i) => {
      const upcoming = currentIndex !== undefined && i > currentIndex;
      const now = currentIndex === i;
      const color =
        kinds[i] === 'rest' ? 'bg-sky-500' : kinds[i] === 'right' ? 'bg-teal-600' : 'bg-emerald-600';
      return (
        <div
          key={i}
          style={{ flexGrow: Math.max(0.5, min) }}
          className={`h-1.5 rounded-full basis-0 ${upcoming ? 'bg-stone-300 dark:bg-stone-700' : color} ${now ? 'animate-pulse' : ''}`}
        />
      );
    })}
  </div>
);

/** Guided power pump while it runs: step, countdown, what comes next, pause / skip / +1 min / stop. */
export const PowerPumpRunBanner: React.FC<{
  run: PowerPumpRun;
  progress: PowerPumpProgress;
  onStop: () => void;
}> = ({ run, progress, onStop }) => {
  const kinds = powerStepKinds(run);
  const restsBefore = kinds.slice(0, progress.stepIndex).filter((k) => k === 'rest').length;
  const tip = !progress.isPump ? cfg.restTips[restsBefore % cfg.restTips.length] : null;
  const action =
    'h-10 px-3 rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 text-xs font-bold text-stone-800 dark:text-stone-100 flex items-center justify-center gap-1.5 cursor-pointer';
  return (
    <div
      className={`rounded-2xl border px-3 py-3 space-y-2.5 ${
        progress.isPump
          ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40'
          : 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40'
      }`}
      role="status"
    >
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
            Power pump{run.label ? ` · ${run.label}` : ''}{progress.paused ? ' · paused' : ''}
          </div>
          <div className="text-base font-bold text-stone-900 dark:text-white">
            {progress.isPump
              ? `${kindLabel(progress.kind)} ${progress.pumpRound} of ${progress.pumpRounds}`
              : 'Rest'}
          </div>
        </div>
        <div className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white leading-none">
          {clock(progress.stepRemainingMs)}
        </div>
      </div>
      <StepBar stepsMin={run.stepsMin} kinds={kinds} currentIndex={progress.stepIndex} />
      <div className="text-xs text-stone-700 dark:text-stone-200 tabular-nums">
        {progress.nextKind
          ? `Next: ${kindLabel(progress.nextKind).toLowerCase()} ${formatMin(progress.nextStepMin ?? 0)} min`
          : 'Last step'}{' '}
        · {clock(progress.totalRemainingMs)} to the end
      </div>
      {tip && <p className="text-xs font-semibold text-sky-900 dark:text-sky-200">{tip}</p>}
      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" onClick={() => setPowerPumpPaused(!progress.paused)} className={action}>
          {progress.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          {progress.paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" onClick={skipPowerPumpStep} className={action} aria-label="Skip to the next step">
          <FastForward className="w-3.5 h-3.5" />
          Skip
        </button>
        <button
          type="button"
          onClick={() => extendPowerPumpStep(cfg.extendStepMin)}
          className={action}
          aria-label={`Add ${cfg.extendStepMin} minute to this step`}
        >
          +{cfg.extendStepMin} min
        </button>
        <button type="button" onClick={onStop} className={action}>
          Stop
        </button>
      </div>
    </div>
  );
};

/** One line under the pump timer while a power pump course is on. */
export const PowerPumpCourseLine: React.FC<{
  schedule: BreastfeedingScheduleSettings;
  sessions: BreastfeedingSession[];
}> = ({ schedule, sessions }) => {
  const course = schedule.powerPumpCourse;
  const status = useMemo(() => (course ? powerCourseStatus(course, sessions) : null), [course, sessions]);
  if (!course || !status || status.finished) return null;
  return (
    <p className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">
      Power pump course: day <strong className="text-stone-900 dark:text-white">{status.dayNumber}</strong> of{' '}
      {status.days} · {status.doneDays} done ·{' '}
      {status.doneToday ? (
        <span className="font-semibold text-emerald-700 dark:text-emerald-400">done today</span>
      ) : (
        <span className="font-semibold text-amber-700 dark:text-amber-400">not yet today</span>
      )}
    </p>
  );
};

/** Sheet shown before a power pump starts: pick a built-in mode or saved recipe, edit recipes, chime, and an optional multi-day course. */
export const PowerPumpSetupSheet: React.FC<{
  schedule: BreastfeedingScheduleSettings;
  sessions: BreastfeedingSession[];
  onUpdateSchedule: (updates: Partial<BreastfeedingScheduleSettings>) => void;
  onStart: (plan: PowerPumpPlan) => void;
  onSetReminder: (timeHHMM: string) => void;
  onClose: () => void;
}> = ({ schedule, sessions, onUpdateSchedule, onStart, onSetReminder, onClose }) => {
  const [modeId, setModeId] = useState<string>(() => resolvePowerPumpPlan(schedule).modeId);
  const plan = resolvePowerPumpPlan(schedule, modeId);
  const course = schedule.powerPumpCourse ?? null;
  const courseStatus = course ? powerCourseStatus(course, sessions) : null;
  const courseActive = course !== null && courseStatus !== null && !courseStatus.finished;
  const [courseDays, setCourseDays] = useState<number>(course?.days ?? cfg.course.defaultDays);
  const [isCourseOpen, setIsCourseOpen] = useState<boolean>(false);
  const [reminderTime, setReminderTime] = useState<string>(course?.reminderTime ?? cfg.course.defaultReminderTime);

  const recipes = getPowerPumpRecipes(schedule);
  const selectedRecipe = recipes.find((r) => r.id === plan.modeId) ?? null;
  const selectedMode = cfg.modes.find((m) => m.id === plan.modeId) ?? null;
  const freeRecipeId = Array.from({ length: cfg.maxRecipes }, (_, i) => `custom${i + 1}`).find(
    (id) => !recipes.some((r) => r.id === id)
  );
  // Recipe being edited: an existing one, or a new one (id not yet in `recipes`).
  const [draft, setDraft] = useState<PowerPumpRecipe | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const openEditor = (recipe: PowerPumpRecipe | null) => {
    setDraftError(null);
    setConfirmDelete(false);
    if (recipe) {
      setDraft({ ...recipe, stepsMin: [...recipe.stepsMin], kinds: [...recipe.kinds] });
    } else if (freeRecipeId) {
      const base = resolvePowerPumpPlan(schedule, modeId);
      setDraft({
        id: freeRecipeId,
        name: `Recipe ${freeRecipeId.replace('custom', '')}`,
        stepsMin: [...base.stepsMin],
        kinds: [...base.kinds],
      });
    }
  };

  const saveDraft = () => {
    if (!draft) return;
    const name = draft.name.trim().slice(0, cfg.maxRecipeNameLength);
    if (!name) return setDraftError('Give the recipe a name.');
    if (draft.stepsMin.some((m) => !Number.isFinite(m) || m <= 0 || m > cfg.maxStepMin)) {
      return setDraftError(`Each step needs 1 to ${cfg.maxStepMin} minutes.`);
    }
    if (!draft.kinds.some((k) => k !== 'rest')) return setDraftError('Add at least one pump step.');
    const saved: PowerPumpRecipe = { ...draft, name };
    const exists = recipes.some((r) => r.id === saved.id);
    const next = exists ? recipes.map((r) => (r.id === saved.id ? saved : r)) : [...recipes, saved];
    onUpdateSchedule({ powerPumpRecipes: next.slice(0, cfg.maxRecipes), powerPumpModeId: saved.id });
    setModeId(saved.id);
    setDraft(null);
  };

  const deleteDraft = () => {
    if (!draft) return;
    if (!confirmDelete) return setConfirmDelete(true);
    const next = recipes.filter((r) => r.id !== draft.id);
    onUpdateSchedule({ powerPumpRecipes: next, powerPumpModeId: cfg.defaultModeId });
    setModeId(cfg.defaultModeId);
    setDraft(null);
  };

  const updateStep = (i: number, patch: { min?: number; kind?: PowerStepKind }) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            stepsMin: d.stepsMin.map((m, j) => (j === i && patch.min !== undefined ? patch.min : m)),
            kinds: d.kinds.map((k, j) => (j === i && patch.kind ? patch.kind : k)),
          }
        : d
    );

  const inputBase =
    'h-11 px-3 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500';
  const smallButton =
    'h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 flex items-center justify-center gap-1.5 cursor-pointer';
  const fieldLabel = 'text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300';

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Power pump"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-stone-900 dark:text-white">Power pump</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="block">
          <span className={fieldLabel}>Recipe</span>
          <select
            value={plan.modeId}
            disabled={draft !== null}
            onChange={(e) => {
              if (e.target.value === '__new') return openEditor(null);
              setModeId(e.target.value);
            }}
            className={`mt-1 w-full ${inputBase} font-semibold disabled:opacity-60`}
          >
            <optgroup label="Built in (always kept)">
              {cfg.modes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · {m.steps.reduce((t, st) => t + st[1], 0)} min
                </option>
              ))}
            </optgroup>
            <optgroup label={`My recipes (${recipes.length} of ${cfg.maxRecipes})`}>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.stepsMin.reduce((t, m) => t + m, 0)} min
                </option>
              ))}
              {freeRecipeId && <option value="__new">New recipe…</option>}
            </optgroup>
          </select>
        </label>

        {draft === null ? (
          <div className="rounded-2xl border border-stone-200 dark:border-stone-700 px-3 py-2.5 space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold text-stone-900 dark:text-white">
                {plan.label}
                {selectedMode && (
                  <span className="ml-2 align-middle px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-[0.6875rem] font-bold text-stone-600 dark:text-stone-300">
                    Built in
                  </span>
                )}
              </span>
              <span className="text-xs font-bold font-mono tabular-nums text-stone-700 dark:text-stone-200">
                {plan.stepsMin.reduce((t, m) => t + m, 0)} min
              </span>
            </div>
            <StepBar stepsMin={plan.stepsMin} kinds={plan.kinds} />
            <div className="text-xs text-stone-600 dark:text-stone-300">
              {selectedMode ? selectedMode.hint : describeSteps(plan.stepsMin, plan.kinds)}
            </div>
            {selectedMode && (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Built-in recipes cannot be changed or deleted, so they are always there to fall back on. Save a copy
                to make your own version.
              </p>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {selectedRecipe && (
                <button type="button" onClick={() => openEditor(selectedRecipe)} className={smallButton}>
                  <Pencil className="w-3.5 h-3.5" />
                  Edit recipe
                </button>
              )}
              {freeRecipeId && (
                <button type="button" onClick={() => openEditor(null)} className={smallButton}>
                  <Plus className="w-3.5 h-3.5" />
                  {selectedMode ? 'Save a copy as my recipe' : 'New recipe'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-emerald-600 px-3 py-3 space-y-2.5">
            <label className="block">
              <span className={fieldLabel}>Recipe name</span>
              <input
                type="text"
                value={draft.name}
                maxLength={cfg.maxRecipeNameLength}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className={`mt-1 w-full ${inputBase}`}
              />
            </label>
            <StepBar stepsMin={draft.stepsMin.map((m) => (Number.isFinite(m) ? m : 0))} kinds={draft.kinds} />
            <div className="space-y-1.5">
              <span className={fieldLabel}>Steps</span>
              {draft.stepsMin.map((min, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <span className="w-5 text-xs font-mono text-stone-500 dark:text-stone-400 tabular-nums">{i + 1}</span>
                  <select
                    value={draft.kinds[i]}
                    onChange={(e) => updateStep(i, { kind: e.target.value as PowerStepKind })}
                    aria-label={`Step ${i + 1}`}
                    className={`flex-1 min-w-0 ${inputBase}`}
                  >
                    {STEP_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k === 'both' ? 'Pump both' : kindLabel(k)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={cfg.maxStepMin}
                    value={Number.isFinite(min) ? min : ''}
                    onChange={(e) => updateStep(i, { min: parseFloat(e.target.value) })}
                    aria-label={`Minutes for step ${i + 1}`}
                    className={`w-16 font-mono ${inputBase}`}
                  />
                  <span className="text-xs text-stone-600 dark:text-stone-300">min</span>
                  <button
                    type="button"
                    disabled={draft.stepsMin.length <= 1}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        stepsMin: draft.stepsMin.filter((_, j) => j !== i),
                        kinds: draft.kinds.filter((_, j) => j !== i),
                      })
                    }
                    aria-label={`Remove step ${i + 1}`}
                    className="w-10 h-10 rounded-xl text-stone-500 dark:text-stone-400 flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {draft.stepsMin.length < cfg.maxSteps && (
                <button
                  type="button"
                  onClick={() => {
                    const lastKind = draft.kinds[draft.kinds.length - 1];
                    setDraft({
                      ...draft,
                      stepsMin: [...draft.stepsMin, 10],
                      kinds: [...draft.kinds, lastKind === 'rest' ? 'both' : 'rest'],
                    });
                  }}
                  className={smallButton}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add step
                </button>
              )}
            </div>
            {draftError && <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">{draftError}</p>}
            {confirmDelete && (
              <p className="text-xs text-stone-600 dark:text-stone-300">
                This deletes {draft.name.trim() || 'this recipe'} on every device. The built-in recipes stay.
              </p>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={saveDraft}
                className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                Save recipe
              </button>
              <button type="button" onClick={() => setDraft(null)} className={smallButton}>
                Cancel
              </button>
              {recipes.some((r) => r.id === draft.id) && (
                <button
                  type="button"
                  onClick={deleteDraft}
                  className={`${smallButton} ml-auto ${confirmDelete ? 'border-rose-400 text-rose-700 dark:text-rose-400' : ''}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmDelete ? 'Tap again to delete' : 'Delete'}
                </button>
              )}
            </div>
          </div>
        )}

        <label className="flex items-center gap-2.5 min-h-11 text-sm text-stone-800 dark:text-stone-100 cursor-pointer">
          <input
            type="checkbox"
            checked={schedule.powerPumpSoftChime === true}
            onChange={(e) => onUpdateSchedule({ powerPumpSoftChime: e.target.checked })}
            className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
          />
          Softer chime, no vibration (night)
        </label>

        <div className="rounded-2xl border border-stone-200 dark:border-stone-700">
          <button
            type="button"
            onClick={() => setIsCourseOpen((v) => !v)}
            aria-expanded={isCourseOpen}
            className="w-full min-h-11 px-3 flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className={fieldLabel}>
              {courseActive && courseStatus
                ? `Course: day ${courseStatus.dayNumber} of ${courseStatus.days}`
                : 'Course over several days (optional)'}
            </span>
            <ChevronDown className={`w-4 h-4 text-stone-500 transition-transform ${isCourseOpen ? 'rotate-180' : ''}`} />
          </button>
          {isCourseOpen && (
          <div className="px-3 pb-3 space-y-2.5">
          {courseActive && courseStatus ? (
            <>
              <p className="text-xs text-stone-700 dark:text-stone-200 tabular-nums">
                Day {courseStatus.dayNumber} of {courseStatus.days}, {courseStatus.doneDays} done. One power pump a
                day until {formatDateWords(courseStatus.endDate)}.
              </p>
              <button
                type="button"
                onClick={() => onUpdateSchedule({ powerPumpCourse: null })}
                className="h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
              >
                End course
              </button>
            </>
          ) : (
            <>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Power pumping is usually done once a day for several days. A course counts the days and compares
                your daily output before and after.
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                  Days
                  <input
                    type="number" inputMode="decimal"
                    min={cfg.course.minDays}
                    max={cfg.course.maxDays}
                    value={courseDays}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10);
                      if (Number.isFinite(n)) setCourseDays(Math.min(cfg.course.maxDays, Math.max(1, n)));
                    }}
                    className="mt-1 block w-20 px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </label>
                <label className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                  Daily reminder
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value || cfg.course.defaultReminderTime)}
                    className="mt-1 block px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const days = Math.min(cfg.course.maxDays, Math.max(cfg.course.minDays, courseDays));
                    onUpdateSchedule({
                      powerPumpCourse: { startDate: toLocalYmd(new Date()), days, reminderTime },
                    });
                    onSetReminder(reminderTime);
                  }}
                  className="h-11 px-3 rounded-xl border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <AlarmClock className="w-4 h-4" />
                  Start course today
                </button>
              </div>
            </>
          )}
          </div>
          )}
        </div>

        <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-white dark:bg-stone-900 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            disabled={draft !== null}
            onClick={() => {
              onUpdateSchedule({ powerPumpModeId: plan.modeId });
              onStart(plan);
            }}
            className="w-full disabled:opacity-50 h-[3.25rem] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold shadow-xs transition-colors cursor-pointer"
          >
            {draft !== null ? 'Save or cancel the recipe first' : `Start ${plan.stepsMin.reduce((a, b) => a + b, 0)} min power pump`}
          </button>
        </div>
      </div>
    </div>
  );
};
