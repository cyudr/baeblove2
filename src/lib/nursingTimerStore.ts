import { useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';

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

export interface PowerPumpRun {
  startedAtMs: number;
  /** Minutes per step, alternating pump, rest, pump, ... */
  stepsMin: number[];
}

export interface PowerPumpProgress {
  done: boolean;
  stepIndex: number;
  isPump: boolean;
  /** 1-based pump round and number of pump rounds. */
  pumpRound: number;
  pumpRounds: number;
  stepRemainingMs: number;
  totalRemainingMs: number;
  pumpedMs: number;
  totalMs: number;
  elapsedMs: number;
}

export function powerPumpProgress(run: PowerPumpRun, nowMs: number = Date.now()): PowerPumpProgress {
  const stepsMs = run.stepsMin.map((m) => Math.max(0, m) * 60_000);
  const totalMs = stepsMs.reduce((a, b) => a + b, 0);
  const elapsedMs = Math.min(totalMs, Math.max(0, nowMs - run.startedAtMs));
  const pumpRounds = Math.ceil(stepsMs.length / 2);
  let pumpedMs = 0;
  let cursor = 0;
  let stepIndex = stepsMs.length - 1;
  let stepRemainingMs = 0;
  for (let i = 0; i < stepsMs.length; i += 1) {
    const inStep = Math.min(stepsMs[i], Math.max(0, elapsedMs - cursor));
    if (i % 2 === 0) pumpedMs += inStep;
    if (elapsedMs < cursor + stepsMs[i] && stepIndex === stepsMs.length - 1 && stepRemainingMs === 0) {
      stepIndex = i;
      stepRemainingMs = cursor + stepsMs[i] - elapsedMs;
    }
    cursor += stepsMs[i];
  }
  const done = elapsedMs >= totalMs;
  return {
    done,
    stepIndex,
    isPump: stepIndex % 2 === 0,
    pumpRound: Math.floor(stepIndex / 2) + 1,
    pumpRounds,
    stepRemainingMs: done ? 0 : stepRemainingMs,
    totalRemainingMs: totalMs - elapsedMs,
    pumpedMs,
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
  const stepsMin = p.stepsMin.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return stepsMin.length > 0 ? { startedAtMs: p.startedAtMs, stepsMin } : null;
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

function commit(next: NursingTimerState) {
  state = next;
  persist();
  listeners.forEach((l) => l());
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

export function resetLatchTimer() {
  commit({ ...state, latchLeft: idleClock(), latchRight: idleClock(), latchStartedAt: null });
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
  const powerMs = s.power ? powerPumpProgress(s.power, nowMs).pumpedMs : 0;
  return Math.floor((clockMs(clock, nowMs) + powerMs) / 1000);
}

/** Power pump: both sides pump and rest by the clock. Normal clocks are paused while it runs. */
export function startPowerPump(stepsMin: number[], startedAt: TimerStart) {
  const now = Date.now();
  commit({
    ...state,
    exprLeft: pause(state.exprLeft, now),
    exprRight: pause(state.exprRight, now),
    exprTotal: pause(state.exprTotal, now),
    exprStartedAt: state.exprStartedAt ?? startedAt,
    power: { startedAtMs: now, stepsMin },
    exprWasPower: true,
  });
}

/** Stop the power pump (early or when finished) and keep the pumped time on the normal clocks. */
export function endPowerPump(): NursingTimerState {
  if (!state.power) return state;
  const pumpedMs = powerPumpProgress(state.power, Date.now()).pumpedMs;
  const add = (c: TimerClock): TimerClock => ({ accumMs: c.accumMs + pumpedMs, runningSince: null });
  commit({
    ...state,
    exprLeft: add(state.exprLeft),
    exprRight: add(state.exprRight),
    exprTotal: add(state.exprTotal),
    power: null,
  });
  return state;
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

export function resetExprTimer() {
  commit({
    ...state,
    exprLeft: idleClock(),
    exprRight: idleClock(),
    exprTotal: idleClock(),
    exprStartedAt: null,
    power: null,
    exprWasPower: false,
  });
}
