import React, { useMemo, useState } from 'react';
import { AlarmClock, ChevronDown, FastForward, Pause, Play, X } from 'lucide-react';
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
import type { BreastfeedingScheduleSettings, BreastfeedingSession } from '../../../types';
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
  stepsMin: number[];
  kinds: PowerStepKind[];
}

/** Steps for a mode id; "custom" uses the owner's own pump/rest minutes. */
export function resolvePowerPumpPlan(schedule: BreastfeedingScheduleSettings, modeId?: string): PowerPumpPlan {
  const id = modeId ?? schedule.powerPumpModeId ?? cfg.defaultModeId;
  const mode = cfg.modes.find((m) => m.id === id);
  if (mode) {
    return { modeId: mode.id, stepsMin: mode.steps.map((s) => s[1]), kinds: mode.steps.map((s) => s[0]) };
  }
  const custom =
    schedule.powerPumpStepsMin && schedule.powerPumpStepsMin.length > 0
      ? schedule.powerPumpStepsMin
      : cfg.defaultStepsMin;
  return { modeId: 'custom', stepsMin: [...custom], kinds: custom.map((_, i) => (i % 2 === 0 ? 'both' : 'rest')) };
}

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
            Power pump{progress.paused ? ' · paused' : ''}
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

/** Sheet shown before a power pump starts: pick a mode, chime, and an optional multi-day course. */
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

  const options = [
    ...cfg.modes.map((m) => ({
      id: m.id,
      label: m.label,
      hint: m.hint,
      stepsMin: m.steps.map((s) => s[1]),
      kinds: m.steps.map((s) => s[0]),
    })),
    (() => {
      const c = resolvePowerPumpPlan(schedule, 'custom');
      return { id: 'custom', label: 'Custom', hint: 'Your own minutes: pump, rest, pump, rest…', stepsMin: c.stepsMin, kinds: c.kinds };
    })(),
  ];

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

        <div className="space-y-2" role="radiogroup" aria-label="Power pump mode">
          {options.map((o) => {
            const selected = modeId === o.id;
            const total = o.stepsMin.reduce((a, b) => a + b, 0);
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setModeId(o.id)}
                className={`w-full text-left rounded-2xl border-2 px-3 py-2.5 space-y-1.5 cursor-pointer transition-colors ${
                  selected
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-stone-900 dark:text-white">{o.label}</span>
                  <span className="text-xs font-bold font-mono tabular-nums text-stone-700 dark:text-stone-200">
                    {total} min
                  </span>
                </div>
                <StepBar stepsMin={o.stepsMin} kinds={o.kinds} />
                <div className="text-xs text-stone-600 dark:text-stone-300">{o.hint}</div>
              </button>
            );
          })}
        </div>

        {modeId === 'custom' && (
          <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300">
            Custom steps in minutes (pump, rest, pump, rest…)
            <input
              type="text"
              inputMode="numeric"
              defaultValue={plan.stepsMin.join(', ')}
              onBlur={(e) => {
                const steps = e.target.value
                  .split(/[^0-9.]+/)
                  .map((n) => Math.round(parseFloat(n)))
                  .filter((n) => Number.isFinite(n) && n > 0 && n <= cfg.maxStepMin)
                  .slice(0, cfg.maxSteps);
                const next = steps.length > 0 ? steps : [...cfg.defaultStepsMin];
                e.target.value = next.join(', ');
                onUpdateSchedule({ powerPumpStepsMin: next });
              }}
              className="mt-1 w-full px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
            />
          </label>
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
                    type="number"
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
            onClick={() => {
              onUpdateSchedule({ powerPumpModeId: plan.modeId });
              onStart(plan);
            }}
            className="w-full h-[3.25rem] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold shadow-xs transition-colors cursor-pointer"
          >
            Start {plan.stepsMin.reduce((a, b) => a + b, 0)} min power pump
          </button>
        </div>
      </div>
    </div>
  );
};
