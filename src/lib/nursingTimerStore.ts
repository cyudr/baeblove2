import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';
import { sharedSlotChanged } from './sharedState';
import { timerDraftEnded, timerDraftProgress, type DraftEnd, type DraftForm } from './timerDrafts';

/**
 * Nursing live timer state, kept outside React so it survives tab switches, refreshes and a
 * locked phone. Each clock stores the time already counted plus the moment it was last started,
 * so elapsed time comes from the wall clock instead of counting ticks.
 * Stored in `localStorage` under `APP_CONFIG.breastfeeding.timerStorageKey` (this device only).
 */
export interface TimerClock {
  accumMs: number;
  runningSince: number | null;
}

export interface TimerStart {
  date: string;
  time: string;
}

export interface NursingTimerState {
  latchLeft: TimerClock;
  latchRight: TimerClock;
  latchStartedAt: TimerStart | null;
  exprLeft: TimerClock;
  exprRight: TimerClock;
  /** Session length while either pump side runs. */
  exprTotal: TimerClock;
  exprStartedAt: TimerStart | null;
  /** Running power pump (pump/rest steps follow the wall clock from `startedAtMs`). */
  power: PowerPumpRun | null;
  /** True once this pump timer included a power pump, so the saved session is tagged. */
  exprWasPower: boolean;
}

export type PowerStepKind = 'both' | 'left' | 'right' | 'rest';

export interface PowerPumpRun {
  startedAtMs: number;
  /** Minutes per step (may be fractional after "Skip step"). */
  stepsMin: number[];
  /** What happens in each step. Missing (older runs): pump both, rest, pump both, ... */
  kinds?: PowerStepKind[];
  /** Set while the run is paused; the clock stands still at this moment. */
  pausedAtMs?: number | null;
  /** Mode id from APP_CONFIG.breastfeeding.powerPump.modes, or a saved recipe id. */
  modeId?: string;
  /** Mode or recipe name shown while it runs. */
  label?: string;
}

export interface PowerPumpProgress {
  done: boolean;
  paused: boolean;
  stepIndex: number;
  kind: PowerStepKind;
  isPump: boolean;
  /** Next step, or null on the last one. */
  nextKind: PowerStepKind | null;
  nextStepMin: number | null;
  /** 1-based pump round (on a rest: the round that comes next) and number of pump rounds. */
  pumpRound: number;
  pumpRounds: number;
  stepRemainingMs: number;
  totalRemainingMs: number;
  /** Time with at least one side pumping, and per side. */
  pumpedMs: number;
  leftMs: number;
  rightMs: number;
  totalMs: number;
  elapsedMs: number;
}

export const powerStepKinds = (run: PowerPumpRun): PowerStepKind[] =>
  run.stepsMin.map((_, i) => run.kinds?.[i] ?? (i % 2 === 0 ? 'both' : 'rest'));

export function powerPumpProgress(run: PowerPumpRun, nowMs: number = Date.now()): PowerPumpProgress {
  const kinds = powerStepKinds(run);
  const stepsMs = run.stepsMin.map((m) => Math.max(0, m) * 60_000);
  const totalMs = stepsMs.reduce((a, b) => a + b, 0);
  const clockNow = run.pausedAtMs ?? nowMs;
  const elapsedMs = Math.min(totalMs, Math.max(0, clockNow - run.startedAtMs));
  const pumpRounds = kinds.filter((k) => k !== 'rest').length;
  let pumpedMs = 0;
  let leftMs = 0;
  let rightMs = 0;
  let cursor = 0;
  let stepIndex = -1;
  let stepRemainingMs = 0;
  for (let i = 0; i < stepsMs.length; i += 1) {
    const inStep = Math.min(stepsMs[i], Math.max(0, elapsedMs - cursor));
    if (kinds[i] !== 'rest') pumpedMs += inStep;
    if (kinds[i] === 'both' || kinds[i] === 'left') leftMs += inStep;
    if (kinds[i] === 'both' || kinds[i] === 'right') rightMs += inStep;
    if (stepIndex === -1 && elapsedMs < cursor + stepsMs[i]) {
      stepIndex = i;
      stepRemainingMs = cursor + stepsMs[i] - elapsedMs;
    }
    cursor += stepsMs[i];
  }
  const done = stepIndex === -1;
  if (done) stepIndex = Math.max(0, stepsMs.length - 1);
  const kind = kinds[stepIndex] ?? 'both';
  const pumpsThrough = kinds.slice(0, stepIndex + 1).filter((k) => k !== 'rest').length;
  return {
    done,
    paused: !done && run.pausedAtMs != null,
    stepIndex,
    kind,
    isPump: kind !== 'rest',
    nextKind: stepIndex + 1 < kinds.length ? kinds[stepIndex + 1] : null,
    nextStepMin: stepIndex + 1 < kinds.length ? run.stepsMin[stepIndex + 1] : null,
    pumpRound: kind === 'rest' ? pumpsThrough + 1 : Math.max(1, pumpsThrough),
    pumpRounds,
    stepRemainingMs: done ? 0 : stepRemainingMs,
    totalRemainingMs: totalMs - elapsedMs,
    pumpedMs,
    leftMs,
    rightMs,
    totalMs,
    elapsedMs,
  };
}

const idleClock = (): TimerClock => ({ accumMs: 0, runningSince: null });

const emptyState = (): NursingTimerState => ({
  latchLeft: idleClock(),
  latchRight: idleClock(),
  latchStartedAt: null,
  exprLeft: idleClock(),
  exprRight: idleClock(),
  exprTotal: idleClock(),
  exprStartedAt: null,
  power: null,
  exprWasPower: false,
});

const maxRunMs = () => APP_CONFIG.breastfeeding.timerMaxRunMinutes * 60_000;

function readClock(raw: unknown): TimerClock {
  if (!raw || typeof raw !== 'object') return idleClock();
  const c = raw as Partial<TimerClock>;
  const accumMs = Number.isFinite(c.accumMs) ? Math.max(0, Number(c.accumMs)) : 0;
  const runningSince =
    typeof c.runningSince === 'number' && Number.isFinite(c.runningSince) ? c.runningSince : null;
  return { accumMs, runningSince };
}

function readStart(raw: unknown): TimerStart | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<TimerStart>;
  return typeof s.date === 'string' && typeof s.time === 'string' ? { date: s.date, time: s.time } : null;
}

function readPower(raw: unknown): PowerPumpRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<PowerPumpRun>;
  if (typeof p.startedAtMs !== 'number' || !Array.isArray(p.stepsMin)) return null;
  const stepsMin = p.stepsMin.map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  if (stepsMin.length === 0) return null;
  const validKinds: PowerStepKind[] = ['both', 'left', 'right', 'rest'];
  const kinds =
    Array.isArray(p.kinds) && p.kinds.length === stepsMin.length && p.kinds.every((k) => validKinds.includes(k))
      ? p.kinds
      : undefined;
  return {
    startedAtMs: p.startedAtMs,
    stepsMin,
    kinds,
    pausedAtMs: typeof p.pausedAtMs === 'number' ? p.pausedAtMs : null,
    modeId: typeof p.modeId === 'string' ? p.modeId : undefined,
    label: typeof p.label === 'string' ? p.label : undefined,
  };
}

function load(): NursingTimerState {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.breastfeeding.timerStorageKey);
    if (!raw) return emptyState();
    const json = JSON.parse(raw) as Record<string, unknown>;
    return {
      latchLeft: readClock(json.latchLeft),
      latchRight: readClock(json.latchRight),
      latchStartedAt: readStart(json.latchStartedAt),
      exprLeft: readClock(json.exprLeft),
      exprRight: readClock(json.exprRight),
      exprTotal: readClock(json.exprTotal),
      exprStartedAt: readStart(json.exprStartedAt),
      power: readPower(json.power),
      exprWasPower: json.exprWasPower === true,
    };
  } catch {
    return emptyState();
  }
}

let state: NursingTimerState = typeof window === 'undefined' ? emptyState() : load();
const listeners = new Set<() => void>();

function persist() {
  try {
    window.localStorage.setItem(APP_CONFIG.breastfeeding.timerStorageKey, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the timer still works until the page reloads.
  }
}

/**
 * The latch and the pump timers in sharedState.ts: one `active_timers` row each (timer_type
 * 'latch' / 'pump', no profile: they belong to the family), so a change to one on a phone never
 * overwrites the other. Until Dec 2026 both shared one row (timer_type 'nursing'), which is no
 * longer read.
 */
export type NursingTimerForm = 'latch' | 'pump';
export const nursingSlotId = (form: NursingTimerForm) => `nursing:${form}`;

/** Draft record per timer run (timerDrafts.ts): the latch and the pump timers each have their own. */
interface DraftPart {
  form: DraftForm;
  active: (s: NursingTimerState) => boolean;
  part: (s: NursingTimerState) => Record<string, unknown>;
  started: (s: NursingTimerState) => TimerStart | null;
  clocks: (s: NursingTimerState) => TimerClock[];
  countedSec: (s: NursingTimerState) => number;
}

const hasCounted = (clocks: TimerClock[]) => clocks.some((c) => c.accumMs > 0 || c.runningSince !== null);

const DRAFT_PARTS: DraftPart[] = [
  {
    form: 'latch',
    active: (s) => s.latchStartedAt !== null || hasCounted([s.latchLeft, s.latchRight]),
    part: (s) => ({ latchLeft: s.latchLeft, latchRight: s.latchRight, latchStartedAt: s.latchStartedAt }),
    started: (s) => s.latchStartedAt,
    clocks: (s) => [s.latchLeft, s.latchRight],
    countedSec: (s) => clockSec(s.latchLeft) + clockSec(s.latchRight),
  },
  {
    form: 'pump',
    active: (s) => s.exprStartedAt !== null || s.power !== null || hasCounted([s.exprLeft, s.exprRight, s.exprTotal]),
    part: (s) => ({
      exprLeft: s.exprLeft,
      exprRight: s.exprRight,
      exprTotal: s.exprTotal,
      exprStartedAt: s.exprStartedAt,
      power: s.power,
      exprWasPower: s.exprWasPower,
    }),
    started: (s) => s.exprStartedAt,
    clocks: (s) => [s.exprLeft, s.exprRight, s.exprTotal],
    countedSec: (s) =>
      clockSec(s.exprTotal) + (s.power ? Math.floor(powerPumpProgress(s.power).pumpedMs / 1000) : 0),
  },
];

function startMsOf(p: DraftPart, s: NursingTimerState): number {
  const at = p.started(s);
  const parsed = at ? new Date(`${at.date}T${at.time.length === 5 ? `${at.time}:00` : at.time}`).getTime() : NaN;
  if (Number.isFinite(parsed)) return parsed;
  const since = p.clocks(s).map((c) => c.runningSince).filter((v): v is number => v !== null);
  return since.length > 0 ? Math.min(...since) : s.power?.startedAtMs ?? Date.now();
}

function trackDrafts(prev: NursingTimerState, next: NursingTimerState, ends: Partial<Record<DraftForm, DraftEnd>>) {
  DRAFT_PARTS.forEach((p) => {
    const was = p.active(prev);
    if (p.active(next)) {
      if (!was || JSON.stringify(p.part(prev)) !== JSON.stringify(p.part(next))) {
        timerDraftProgress(p.form, null, { startedAtMs: startMsOf(p, next), state: p.part(next), durationSec: p.countedSec(next) });
      }
    } else if (was) {
      timerDraftEnded(p.form, null, ends[p.form] ?? { status: 'discarded' });
    }
  });
}

function commit(next: NursingTimerState, ends: Partial<Record<DraftForm, DraftEnd>> = {}) {
  const prev = state;
  state = next;
  persist();
  listeners.forEach((l) => l());
  DRAFT_PARTS.forEach((p) => {
    if (JSON.stringify(p.part(prev)) !== JSON.stringify(p.part(next))) sharedSlotChanged(nursingSlotId(p.form as NursingTimerForm));
  });
  trackDrafts(prev, next, ends);
}

/** One timer's own fields (latch or pump), or null while that timer is not in use. */
export function getNursingTimerPart(form: NursingTimerForm, s: NursingTimerState = state): Record<string, unknown> | null {
  const p = DRAFT_PARTS.find((x) => x.form === form);
  return p && p.active(s) ? p.part(s) : null;
}

/** Takes over one timer (latch or pump) as another device left it (null: saved or reset there); the other stays as it is. */
export function adoptRemoteNursingPart(form: NursingTimerForm, raw: Record<string, unknown> | null) {
  const p = DRAFT_PARTS.find((x) => x.form === form);
  if (!p) return;
  const idle = p.part(emptyState());
  const merged = { ...state, ...idle, ...(raw ? pick(raw, Object.keys(idle)) : {}) };
  try {
    window.localStorage.setItem(APP_CONFIG.breastfeeding.timerStorageKey, JSON.stringify(merged));
  } catch {
    return;
  }
  state = load();
  listeners.forEach((l) => l());
}

const pick = (raw: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => k in raw).map((k) => [k, raw[k]]));

/** True when no clock has counted anything and nothing runs: there is nothing to share. */
export function isNursingTimerIdle(s: NursingTimerState = state): boolean {
  const clocks = [s.latchLeft, s.latchRight, s.exprLeft, s.exprRight, s.exprTotal];
  return s.power === null && clocks.every((c) => c.accumMs === 0 && c.runningSince === null);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== APP_CONFIG.breastfeeding.timerStorageKey) return;
    state = load();
    listeners.forEach((l) => l());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getNursingTimerState(): NursingTimerState {
  return state;
}

export function useNursingTimerState(): NursingTimerState {
  return useSyncExternalStore(subscribe, getNursingTimerState, getNursingTimerState);
}

/** Milliseconds counted by a clock. A single forgotten run is capped at `timerMaxRunMinutes`. */
export function clockMs(clock: TimerClock, nowMs: number = Date.now()): number {
  if (clock.runningSince === null) return clock.accumMs;
  return clock.accumMs + Math.min(maxRunMs(), Math.max(0, nowMs - clock.runningSince));
}

export function clockSec(clock: TimerClock, nowMs: number = Date.now()): number {
  return Math.floor(clockMs(clock, nowMs) / 1000);
}

export const isClockRunning = (clock: TimerClock) => clock.runningSince !== null;

const start = (clock: TimerClock, now: number): TimerClock =>
  clock.runningSince === null ? { ...clock, runningSince: now } : clock;

const pause = (clock: TimerClock, now: number): TimerClock =>
  clock.runningSince === null ? clock : { accumMs: clockMs(clock, now), runningSince: null };

export function isAnyNursingTimerRunning(s: NursingTimerState = state): boolean {
  return (
    isClockRunning(s.latchLeft) ||
    isClockRunning(s.latchRight) ||
    isClockRunning(s.exprTotal) ||
    s.power !== null
  );
}

/** Latch: one side at a time. Tapping the running side pauses it; tapping the other side switches. */
export function toggleLatchSide(side: 'left' | 'right', startedAt: TimerStart) {
  const now = Date.now();
  const wasRunning = isClockRunning(side === 'left' ? state.latchLeft : state.latchRight);
  let latchLeft = pause(state.latchLeft, now);
  let latchRight = pause(state.latchRight, now);
  if (!wasRunning) {
    if (side === 'left') latchLeft = start(latchLeft, now);
    else latchRight = start(latchRight, now);
  }
  commit({ ...state, latchLeft, latchRight, latchStartedAt: state.latchStartedAt ?? startedAt });
}

export function pauseLatchTimer(): NursingTimerState {
  const now = Date.now();
  commit({ ...state, latchLeft: pause(state.latchLeft, now), latchRight: pause(state.latchRight, now) });
  return state;
}

/** Clears the latch timer. `end` says why: its session was saved, or the timer was reset. */
export function resetLatchTimer(end: DraftEnd = { status: 'discarded' }) {
  commit({ ...state, latchLeft: idleClock(), latchRight: idleClock(), latchStartedAt: null }, { latch: end });
}

/** Pump/hand: Left and Right run independently (double pumping); the total runs while either does. */
export function toggleExprSide(side: 'left' | 'right', startedAt: TimerStart) {
  const now = Date.now();
  let { exprLeft, exprRight } = state;
  if (side === 'left') exprLeft = isClockRunning(exprLeft) ? pause(exprLeft, now) : start(exprLeft, now);
  else exprRight = isClockRunning(exprRight) ? pause(exprRight, now) : start(exprRight, now);
  const anyOn = isClockRunning(exprLeft) || isClockRunning(exprRight);
  const exprTotal = anyOn ? start(state.exprTotal, now) : pause(state.exprTotal, now);
  commit({ ...state, exprLeft, exprRight, exprTotal, exprStartedAt: state.exprStartedAt ?? startedAt });
}

/** Start or pause both pump sides together (double pumping). */
export function setExprBoth(on: boolean, startedAt: TimerStart) {
  const now = Date.now();
  const apply = on ? start : pause;
  commit({
    ...state,
    exprLeft: apply(state.exprLeft, now),
    exprRight: apply(state.exprRight, now),
    exprTotal: apply(state.exprTotal, now),
    exprStartedAt: state.exprStartedAt ?? startedAt,
  });
}

/** Seconds on the pump clocks, including the pumping part of a running power pump. */
export function exprClockSec(s: NursingTimerState, which: 'left' | 'right' | 'total', nowMs: number = Date.now()) {
  const clock = which === 'left' ? s.exprLeft : which === 'right' ? s.exprRight : s.exprTotal;
  const progress = s.power ? powerPumpProgress(s.power, nowMs) : null;
  const powerMs = progress
    ? which === 'left'
      ? progress.leftMs
      : which === 'right'
        ? progress.rightMs
        : progress.pumpedMs
    : 0;
  return Math.floor((clockMs(clock, nowMs) + powerMs) / 1000);
}

/** Power pump: both sides pump and rest by the clock. Normal clocks are paused while it runs. */
export function startPowerPump(
  steps: { stepsMin: number[]; kinds?: PowerStepKind[]; modeId?: string; label?: string },
  startedAt: TimerStart
) {
  const now = Date.now();
  commit({
    ...state,
    exprLeft: pause(state.exprLeft, now),
    exprRight: pause(state.exprRight, now),
    exprTotal: pause(state.exprTotal, now),
    exprStartedAt: state.exprStartedAt ?? startedAt,
    power: { startedAtMs: now, stepsMin: [...steps.stepsMin], kinds: steps.kinds, modeId: steps.modeId, label: steps.label, pausedAtMs: null },
    exprWasPower: true,
  });
}

/** Stop the power pump (early or when finished) and keep the pumped time on the normal clocks. */
export function endPowerPump(): NursingTimerState {
  if (!state.power) return state;
  const progress = powerPumpProgress(state.power, Date.now());
  const add = (c: TimerClock, ms: number): TimerClock => ({ accumMs: c.accumMs + ms, runningSince: null });
  commit({
    ...state,
    exprLeft: add(state.exprLeft, progress.leftMs),
    exprRight: add(state.exprRight, progress.rightMs),
    exprTotal: add(state.exprTotal, progress.pumpedMs),
    power: null,
  });
  return state;
}

/** Pause or resume a running power pump; the steps wait while it is paused. */
export function setPowerPumpPaused(paused: boolean) {
  const run = state.power;
  if (!run) return;
  const now = Date.now();
  if (paused && run.pausedAtMs == null) {
    commit({ ...state, power: { ...run, pausedAtMs: now } });
  } else if (!paused && run.pausedAtMs != null) {
    commit({ ...state, power: { ...run, startedAtMs: run.startedAtMs + (now - run.pausedAtMs), pausedAtMs: null } });
  }
}

/** End the current step now and move to the next one (only the time actually spent is counted). */
export function skipPowerPumpStep() {
  const run = state.power;
  if (!run) return;
  const progress = powerPumpProgress(run, Date.now());
  if (progress.done) return;
  const stepsMin = [...run.stepsMin];
  stepsMin[progress.stepIndex] = Math.max(0, stepsMin[progress.stepIndex] - progress.stepRemainingMs / 60_000);
  commit({ ...state, power: { ...run, stepsMin } });
}

/** Add minutes to the current step. */
export function extendPowerPumpStep(minutes: number) {
  const run = state.power;
  if (!run) return;
  const progress = powerPumpProgress(run, Date.now());
  if (progress.done) return;
  const stepsMin = [...run.stepsMin];
  stepsMin[progress.stepIndex] += minutes;
  commit({ ...state, power: { ...run, stepsMin } });
}

export function pauseExprTimer(): NursingTimerState {
  endPowerPump();
  const now = Date.now();
  commit({
    ...state,
    exprLeft: pause(state.exprLeft, now),
    exprRight: pause(state.exprRight, now),
    exprTotal: pause(state.exprTotal, now),
  });
  return state;
}

/** Clears the pump timer. `end` says why: its session was saved, or the timer was reset. */
export function resetExprTimer(end: DraftEnd = { status: 'discarded' }) {
  commit(
    {
      ...state,
      exprLeft: idleClock(),
      exprRight: idleClock(),
      exprTotal: idleClock(),
      exprStartedAt: null,
      power: null,
      exprWasPower: false,
    },
    { pump: end }
  );
}

/** Is the latch or pump timer in use (running or paused, not yet saved or reset)? */
export function isNursingDraftActive(form: 'latch' | 'pump', s: NursingTimerState = state): boolean {
  return DRAFT_PARTS.find((p) => p.form === form)?.active(s) ?? false;
}

/** Seconds counted so far by the latch or pump timer (power pump included). */
export function nursingDraftSeconds(form: 'latch' | 'pump', s: NursingTimerState = state): number {
  return DRAFT_PARTS.find((p) => p.form === form)?.countedSec(s) ?? 0;
}

/** True while the latch or pump clock is ticking (not paused). */
export function isNursingDraftRunning(form: 'latch' | 'pump', s: NursingTimerState = state): boolean {
  return form === 'latch'
    ? isClockRunning(s.latchLeft) || isClockRunning(s.latchRight)
    : isClockRunning(s.exprTotal) || (s.power !== null && s.power.pausedAtMs == null);
}
