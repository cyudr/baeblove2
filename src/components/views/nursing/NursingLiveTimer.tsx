import React from 'react';
import {
  Check,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Timer,
  X,
} from 'lucide-react';
import {
  openAlarmPrompt,
} from '../../../utils/alarmTrigger';
import { NursingTimerStart } from './NursingTimerStart';
import { LeftoverTimers } from './LeftoverTimers';
import { PowerPumpCourseLine, PowerPumpRunBanner, PowerPumpSetupSheet } from './PowerPump';
import {
  setExprBoth,
  startPowerPump,
  endPowerPump,
  isNursingDraftActive,
  isNursingDraftRunning,
  pauseNursingTimer,
  resumeNursingTimer,
  useNursingTimerState,
} from '../../../lib/nursingTimerStore';
import type {
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
} from '../../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';
import type { DraftEnd } from '../../../lib/timerDrafts';
import {
  formatTimerClock,
} from './nursingHelpers';

export interface NursingLiveTimerProps {
  activeBreastfeedingSessions: BreastfeedingSession[];
  activeProfile: import("../../../types").ChildProfile | undefined;
  breastfeedingSchedule: import("../../../types").BreastfeedingScheduleSettings;
  exprLeftOn: boolean;
  exprLeftSec: number;
  exprRightOn: boolean;
  exprRightSec: number;
  exprRunning: boolean;
  exprSec: number;
  isAnyTimerRunning: boolean;
  isPowerSheetOpen: boolean;
  lastLatchInfo: {
        timeLabel: string;
        durationLabel: string;
        sideLabel: string;
        nextSide: string;
        elapsedLabel: string | null;
    } | null;
  latchActiveSide: "left" | "right" | null;
  latchLeftSec: number;
  latchRightSec: number;
  liveTimerRef: React.RefObject<HTMLDivElement | null>;
  powerProgress: import("../../../lib/nursingTimerStore").PowerPumpProgress | null;
  powerRun: import("../../../lib/nursingTimerStore").PowerPumpRun | null;
  resetExprTimer: (end?: DraftEnd) => void;
  resetLatchTimer: (end?: DraftEnd) => void;
  saveExprTimerSession: (copyToFormOnly?: boolean) => Promise<void>;
  saveLatchTimerSession: (copyToFormOnly?: boolean) => Promise<void>;
  setExprMethod: React.Dispatch<React.SetStateAction<ExpressionMethod>>;
  setIsDimMode: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPowerSheetOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setTimerMode: React.Dispatch<React.SetStateAction<BreastfeedingSessionType>>;
  setTimerNotice: React.Dispatch<React.SetStateAction<string | null>>;
  timerMode: BreastfeedingSessionType;
  timerNotice: string | null;
  toggleExprSide: (side: 'left' | 'right') => void;
  toggleLatchSide: (side: 'left' | 'right') => void;
  updateBreastfeedingSchedule: (updates: Partial<import("../../../types").BreastfeedingScheduleSettings>) => void;
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingLiveTimer: React.FC<NursingLiveTimerProps> = ({
  activeBreastfeedingSessions,
  activeProfile,
  breastfeedingSchedule,
  exprLeftOn,
  exprLeftSec,
  exprRightOn,
  exprRightSec,
  exprRunning,
  exprSec,
  isAnyTimerRunning,
  isPowerSheetOpen,
  lastLatchInfo,
  latchActiveSide,
  latchLeftSec,
  latchRightSec,
  liveTimerRef,
  powerProgress,
  powerRun,
  resetExprTimer,
  resetLatchTimer,
  saveExprTimerSession,
  saveLatchTimerSession,
  setExprMethod,
  setIsDimMode,
  setIsPowerSheetOpen,
  setTimerMode,
  setTimerNotice,
  timerMode,
  timerNotice,
  toggleExprSide,
  toggleLatchSide,
  updateBreastfeedingSchedule,
}) => {
  const timer = useNursingTimerState();
  const form = timerMode === 'latch' ? 'latch' : 'pump';
  const startedAt = form === 'latch' ? timer.latchStartedAt : timer.exprStartedAt;
  const totalSec = form === 'latch' ? latchLeftSec + latchRightSec : exprSec;
  /** Running, or paused and not saved yet. */
  const inUse = isNursingDraftActive(form, timer);
  const running = isNursingDraftRunning(form, timer);
  const bothOn = exprLeftOn && exprRightOn;
  return (
    <>
      <div ref={liveTimerRef} className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 space-y-3 transition-colors">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
            <Timer className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            Live timer
          </h3>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800 w-40" role="group" aria-label="Timer mode">
            {(
              [
                { key: 'latch', label: 'Latch' },
                { key: 'expression', label: breastfeedingSchedule.preferredMethod === 'hand' ? 'Hand' : 'Pump' },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={timerMode === m.key}
                onClick={() => setTimerMode(m.key)}
                className={`h-8 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  timerMode === m.key
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <LeftoverTimers
          sessions={activeBreastfeedingSessions}
          onFinish={(form) => {
            setTimerMode(form === 'latch' ? 'latch' : 'expression');
            void (form === 'latch' ? saveLatchTimerSession(true) : saveExprTimerSession(true));
          }}
          onClear={(form) => (form === 'latch' ? resetLatchTimer() : resetExprTimer())}
        />

        {timerMode === 'latch' ? (
          <div className="grid grid-cols-2 gap-2">
            {(['left', 'right'] as const).map((side) => {
              const isOn = latchActiveSide === side;
              const sec = side === 'left' ? latchLeftSec : latchRightSec;
              const label = side === 'left' ? 'Left' : 'Right';
              const suggested =
                lastLatchInfo?.nextSide === label && latchLeftSec === 0 && latchRightSec === 0;
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={isOn}
                  onClick={() => toggleLatchSide(side)}
                  className={`h-[5.25rem] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    isOn
                      ? 'bg-violet-700 border-violet-700 text-white'
                      : suggested
                        ? 'bg-violet-50 dark:bg-violet-950/40 border-violet-400 dark:border-violet-600 text-violet-900 dark:text-violet-200'
                        : 'bg-stone-50 dark:bg-stone-800/50 border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-200'
                  }`}
                >
                  <span className="text-xs font-bold flex items-center gap-1">
                    {isOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {label}
                  </span>
                  <span className="text-2xl font-black font-mono tabular-nums">{formatTimerClock(sec)}</span>
                  <span className="text-[0.6875rem] font-semibold opacity-90">
                    {isOn
                      ? 'Tap to pause'
                      : suggested
                        ? 'Start here (suggested)'
                        : latchActiveSide !== null
                          ? 'Tap to switch'
                          : sec > 0
                            ? 'Tap to resume'
                            : 'Tap to start'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(['left', 'right'] as const).map((side) => {
              const isOn = side === 'left' ? exprLeftOn : exprRightOn;
              const sec = side === 'left' ? exprLeftSec : exprRightSec;
              const label = side === 'left' ? 'Left' : 'Right';
              return (
                <button
                  key={side}
                  type="button"
                  aria-pressed={isOn}
                  disabled={powerRun !== null}
                  onClick={() => {
                    if (!exprRunning && exprSec === 0) setExprMethod(breastfeedingSchedule.preferredMethod);
                    toggleExprSide(side);
                  }}
                  className={`h-[5.25rem] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:cursor-default ${
                    isOn
                      ? 'bg-emerald-700 border-emerald-700 text-white'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <span className="text-xs font-bold flex items-center gap-1">
                    {isOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {label}
                  </span>
                  <span className="text-2xl font-black font-mono tabular-nums">{formatTimerClock(sec)}</span>
                  <span className="text-[0.6875rem] font-semibold opacity-90">
                    {powerRun !== null
                      ? isOn
                        ? 'Pumping'
                        : powerProgress?.paused
                          ? 'Paused'
                          : 'Resting'
                      : isOn
                        ? 'Tap to pause'
                        : sec > 0
                          ? 'Tap to resume'
                          : 'Tap to start'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {timerMode === 'expression' &&
          (powerRun !== null && powerProgress ? (
            <PowerPumpRunBanner
              run={powerRun}
              progress={powerProgress}
              onStop={() => {
                endPowerPump();
                setTimerNotice('Power pump stopped. The pumped time is kept.');
              }}
            />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {!bothOn && (
                <button
                  type="button"
                  onClick={() => {
                    if (!exprRunning && exprSec === 0) setExprMethod(breastfeedingSchedule.preferredMethod);
                    setTimerNotice(null);
                    setExprBoth(true, { date: getCurrentDateStr(), time: getCurrentTimeStr() });
                  }}
                  className="h-10 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-stone-900 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start both
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsPowerSheetOpen(true)}
                title="Guided power pump: choose a mode"
                className={`h-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-800 dark:text-stone-100 flex items-center justify-center gap-1.5 cursor-pointer min-w-0 ${
                  bothOn ? 'col-span-2' : ''
                }`}
              >
                <Timer className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Power pump
                </span>
              </button>
            </div>
          ))}

        {timerMode === 'expression' && (
          <PowerPumpCourseLine schedule={breastfeedingSchedule} sessions={activeBreastfeedingSessions} />
        )}

        {isPowerSheetOpen && (
          <PowerPumpSetupSheet
            schedule={breastfeedingSchedule}
            sessions={activeBreastfeedingSessions}
            onUpdateSchedule={updateBreastfeedingSchedule}
            onClose={() => setIsPowerSheetOpen(false)}
            onSetReminder={(timeHHMM) => {
              const [hh = 20, mm = 0] = timeHHMM.split(':').map((n) => parseInt(n, 10));
              const target = new Date();
              target.setHours(hh, mm, 0, 0);
              if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
              setIsPowerSheetOpen(false);
              openAlarmPrompt({
                category: 'custom',
                title: `Power pump${activeProfile?.name ? ` — ${activeProfile.name}` : ''}`,
                targetDate: target,
                repeatRule: 'daily',
                notes: 'Power pump course',
              });
            }}
            onStart={(plan) => {
              if (exprSec === 0) setExprMethod(breastfeedingSchedule.preferredMethod);
              setTimerNotice(null);
              setIsPowerSheetOpen(false);
              startPowerPump(plan, { date: getCurrentDateStr(), time: getCurrentTimeStr() });
            }}
          />
        )}

        {/* Same controls as the Routine feed timer: start time, Pause / Resume, Finish */}
        {inUse && (
          <>
            <div className="flex items-center gap-2">
              <span className="flex-1 min-w-0 text-xs text-stone-600 dark:text-stone-300">
                Total{' '}
                <strong className="font-mono tabular-nums text-stone-900 dark:text-white">{formatTimerClock(totalSec)}</strong>
                {!running && <span className="ml-1.5 font-bold text-amber-700 dark:text-amber-300">Paused</span>}
              </span>
              {isAnyTimerRunning && (
                <button
                  type="button"
                  onClick={() => setIsDimMode(true)}
                  aria-label="Dim the screen for night feeds"
                  title="Dim the screen for night feeds"
                  className="h-11 w-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Moon className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => (form === 'latch' ? resetLatchTimer() : resetExprTimer())}
                aria-label={`Reset the ${form} timer`}
                title="Reset the timer"
                className="w-11 h-11 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
            {startedAt && <NursingTimerStart key={form} form={form} startedAt={startedAt} powerPump={form === 'pump' && powerRun !== null} />}
            <div className="grid grid-cols-2 gap-2">
              {/* A power pump has Pause in its own banner */}
              {!(form === 'pump' && powerRun !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    setTimerNotice(null);
                    if (running) pauseNursingTimer(form);
                    else resumeNursingTimer(form);
                  }}
                  aria-label={`${running ? 'Pause' : 'Resume'} the ${form} timer`}
                  className={`h-11 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer ${
                    running ? 'bg-amber-700' : 'bg-emerald-700'
                  }`}
                >
                  {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {running ? 'Pause' : 'Resume'}
                </button>
              )}
              <button
                type="button"
                disabled={totalSec === 0}
                onClick={() => void (form === 'latch' ? saveLatchTimerSession(true) : saveExprTimerSession(true))}
                className={`h-11 rounded-xl bg-stone-900 dark:bg-white text-sm font-bold text-white dark:text-stone-900 flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed ${
                  form === 'pump' && powerRun !== null ? 'col-span-2' : ''
                }`}
              >
                <Check className="w-4 h-4" />
                Finish
              </button>
            </div>
          </>
        )}

        {timerNotice && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{timerNotice}</span>
            <button
              type="button"
              onClick={() => setTimerNotice(null)}
              aria-label="Dismiss"
              className="bae-close -my-3 -mr-3 text-emerald-700 dark:text-emerald-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </>
  );
};
