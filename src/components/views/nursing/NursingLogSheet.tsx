import { StartAheadHint } from '../../common/TimeHints';
import React from 'react';
import {
  ChevronDown,
  ListPlus,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { KindToggle } from '../../common/KindToggle';
import type {
  BreastComfortLevel,
  BreastSide,
  BreastfeedingSessionType,
  ExpressionMethod,
  MilkStashItem,
  MilkStorageLocation,
  RoutineRecord,
} from '../../../types';
import { LinkedRoutineFeed } from './LinkedRoutineFeed';
import { WeighLatch } from './WeighLatch';
import { formatDateWords } from '../../../utils/formatDate';
import { TimeShortcuts } from '../../common/TimeShortcuts';
import {
  formatStorageLocationLabel,
} from './nursingHelpers';

export interface NursingLogSheetProps {
  availableLoggers: string[];
  closeLogSheet: () => void;
  /** The feed in Routine that belongs to the session being edited. */
  editingRoutineRow: RoutineRecord | null;
  editingSessionId: string | null;
  formAddToStash: boolean;
  formAlsoLogRoutine: boolean;
  formComfort: BreastComfortLevel;
  formDate: string;
  formDurationMin: string;
  formError: string | null;
  formLeftDurMin: string;
  formLeftVolMl: string;
  formLoggedBy: string;
  formMethod: ExpressionMethod;
  formNewBottle: boolean;
  setFormNewBottle: React.Dispatch<React.SetStateAction<boolean>>;
  /** The fridge bottle new milk can join. */
  openBottle: MilkStashItem | null;
  /** Opens the list for several past pumps instead. */
  openSeveral: () => void;
  formNotes: string;
  formNotice: string | null;
  formRightDurMin: string;
  formRightVolMl: string;
  formSide: BreastSide;
  formStorage: MilkStorageLocation;
  formTime: string;
  formVolumeMl: string;
  handleLeftDurChange: (val: string) => void;
  handleLeftVolChange: (val: string) => void;
  handleRightDurChange: (val: string) => void;
  handleRightVolChange: (val: string) => void;
  handleSaveSessionForm: (e: React.FormEvent) => Promise<void>;
  isLogFormExpanded: boolean;
  isSavingForm: boolean;
  removeLinkedFeed: () => Promise<string | null>;
  resetNursingAutoFold: () => void;
  /** False while the Routine rows of an old session's day are still loading. */
  routineLoaded: boolean;
  sessionType: BreastfeedingSessionType;
  setFormAddToStash: React.Dispatch<React.SetStateAction<boolean>>;
  setFormAlsoLogRoutine: React.Dispatch<React.SetStateAction<boolean>>;
  setFormComfort: React.Dispatch<React.SetStateAction<BreastComfortLevel>>;
  setFormDate: React.Dispatch<React.SetStateAction<string>>;
  setFormDurationMin: React.Dispatch<React.SetStateAction<string>>;
  setFormLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setFormMethod: React.Dispatch<React.SetStateAction<ExpressionMethod>>;
  setFormNotes: React.Dispatch<React.SetStateAction<string>>;
  setFormSide: React.Dispatch<React.SetStateAction<BreastSide>>;
  setFormStorage: React.Dispatch<React.SetStateAction<MilkStorageLocation>>;
  setFormTime: React.Dispatch<React.SetStateAction<string>>;
  setFormVolumeMl: React.Dispatch<React.SetStateAction<string>>;
  setIsSheetMoreOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSessionType: React.Dispatch<React.SetStateAction<BreastfeedingSessionType>>;
  sheetTitle: string;
  showSheetMore: boolean;
  stepNumeric: (value: string, delta: number) => string;
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingLogSheet: React.FC<NursingLogSheetProps> = ({
  availableLoggers,
  closeLogSheet,
  editingRoutineRow,
  editingSessionId,
  formAddToStash,
  formAlsoLogRoutine,
  formComfort,
  formDate,
  formDurationMin,
  formError,
  formLeftDurMin,
  formLeftVolMl,
  formLoggedBy,
  formMethod,
  formNewBottle,
  setFormNewBottle,
  openBottle,
  openSeveral,
  formNotes,
  formNotice,
  formRightDurMin,
  formRightVolMl,
  formSide,
  formStorage,
  formTime,
  formVolumeMl,
  handleLeftDurChange,
  handleLeftVolChange,
  handleRightDurChange,
  handleRightVolChange,
  handleSaveSessionForm,
  isLogFormExpanded,
  isSavingForm,
  removeLinkedFeed,
  resetNursingAutoFold,
  routineLoaded,
  sessionType,
  setFormAddToStash,
  setFormAlsoLogRoutine,
  setFormComfort,
  setFormDate,
  setFormDurationMin,
  setFormLoggedBy,
  setFormMethod,
  setFormNotes,
  setFormSide,
  setFormStorage,
  setFormTime,
  setFormVolumeMl,
  setIsSheetMoreOpen,
  setSessionType,
  sheetTitle,
  showSheetMore,
  stepNumeric,
}) => {
  return (
    <>
      {isLogFormExpanded && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={closeLogSheet}
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitle}
        >
          <form
            onSubmit={handleSaveSessionForm}
            onClick={(e) => e.stopPropagation()}
            onInput={resetNursingAutoFold}
            onFocusCapture={resetNursingAutoFold}
            onPointerDownCapture={resetNursingAutoFold}
            className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">{sheetTitle}</h3>
              <button
                type="button"
                onClick={closeLogSheet}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingSessionId && (
              <KindToggle
                label="What to log"
                dense
                items={[{ kind: 'pump', label: 'Pump' }, { kind: 'latch' }]}
                selected={[sessionType === 'latch' ? 'latch' : 'pump']}
                onToggle={(kind) => setSessionType(kind === 'latch' ? 'latch' : 'expression')}
              />
            )}

            {!editingSessionId && sessionType === 'expression' && (
              <button
                type="button"
                onClick={openSeveral}
                className="min-h-9 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 cursor-pointer"
              >
                <ListPlus className="w-4 h-4" /> Add several past pumps at once
              </button>
            )}

            {formNotice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200">
                {formNotice}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Date
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Time
                <input
                  type="time"
                  value={formTime}
                  onChange={(e) => setFormTime(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
            </div>
            <TimeShortcuts
              onPick={(d, t) => {
                setFormDate(d);
                setFormTime(t);
              }}
            />
            <StartAheadHint
              date={formDate}
              time={formTime}
              onStart={(d, t) => {
                setFormDate(d);
                setFormTime(t);
              }}
            />

            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Caregiver</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {availableLoggers.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFormLoggedBy(formLoggedBy === n ? '' : n)}
                    aria-pressed={formLoggedBy === n}
                    className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                      formLoggedBy === n
                        ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="text"
                  value={availableLoggers.includes(formLoggedBy) ? '' : formLoggedBy}
                  onChange={(e) => setFormLoggedBy(e.target.value)}
                  placeholder="Other…"
                  aria-label="Caregiver name"
                  className="flex-1 min-w-[6.25rem] px-3 h-9 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-full focus:outline-hidden focus:border-emerald-500"
                />
              </div>
            </div>

            {sessionType === 'expression' && (
              <div className="flex gap-1 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800" role="group" aria-label="Pump method">
                {APP_CONFIG.breastfeeding.expressionMethods.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={formMethod === m.value}
                    onClick={() => setFormMethod(m.value)}
                    className={`h-9 flex-1 px-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      formMethod === m.value
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                    }`}
                  >
                    {m.value === 'pump' ? 'Pump' : 'Hand'}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {(sessionType === 'expression'
                ? ([
                    { key: 'L', label: 'Left', value: formLeftVolMl, set: handleLeftVolChange, unit: 'mL', step: APP_CONFIG.breastfeeding.quickStepMl },
                    { key: 'R', label: 'Right', value: formRightVolMl, set: handleRightVolChange, unit: 'mL', step: APP_CONFIG.breastfeeding.quickStepMl },
                  ] as const)
                : ([
                    { key: 'L', label: 'Left', value: formLeftDurMin, set: handleLeftDurChange, unit: 'min', step: APP_CONFIG.breastfeeding.quickStepMin },
                    { key: 'R', label: 'Right', value: formRightDurMin, set: handleRightDurChange, unit: 'min', step: APP_CONFIG.breastfeeding.quickStepMin },
                  ] as const)
              ).map((f) => (
                <div key={f.key} className="min-w-0">
                  <div
                    className={`text-[0.6875rem] font-bold mb-1 ${
                      sessionType === 'expression' ? 'text-emerald-700 dark:text-emerald-400' : 'text-violet-700 dark:text-violet-400'
                    }`}
                  >
                    {f.label} ({f.unit})
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => f.set(stepNumeric(f.value, -f.step))}
                      aria-label={`Less ${f.label}`}
                      className="w-10 h-11 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode={f.unit === 'mL' ? 'decimal' : 'numeric'}
                      min="0"
                      step={f.unit === 'mL' ? '0.1' : '1'}
                      value={f.value}
                      onChange={(e) => f.set(e.target.value)}
                      placeholder="0"
                      aria-label={`${f.label} ${f.unit}`}
                      className="flex-1 min-w-0 w-full h-11 px-1 text-center text-lg font-bold font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => f.set(stepNumeric(f.value, f.step))}
                      aria-label={`More ${f.label}`}
                      className="w-10 h-11 shrink-0 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {sessionType === 'expression' && (
                <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                  Total (mL)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    inputMode="decimal"
                    value={formVolumeMl}
                    onChange={(e) => setFormVolumeMl(e.target.value)}
                    placeholder="0"
                    className="mt-1 w-full min-w-0 px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </label>
              )}
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                {sessionType === 'expression' ? 'Duration (min)' : 'Total (min)'}
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={formDurationMin}
                  onChange={(e) => setFormDurationMin(e.target.value)}
                  placeholder="0"
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              {sessionType === 'latch' && (
                <div className="min-w-0">
                  <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">Side</div>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {APP_CONFIG.breastfeeding.breastSides.map((sd) => (
                      <button
                        key={sd.value}
                        type="button"
                        aria-pressed={formSide === sd.value}
                        onClick={() => setFormSide(sd.value)}
                        className={`h-11 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          formSide === sd.value
                            ? 'bg-violet-700 text-white border-violet-700'
                            : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {sd.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {sessionType === 'expression' && (
              <div>
                <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Where did it go?
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Milk destination">
                  {APP_CONFIG.breastfeeding.storageLocations.map((loc) => (
                    <button
                      key={loc.value}
                      type="button"
                      aria-pressed={formStorage === loc.value}
                      onClick={() => {
                        setFormStorage(loc.value);
                        setFormAddToStash(loc.value !== 'fed-fresh');
                      }}
                      className={`h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                        formStorage === loc.value
                          ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {loc.value === 'fed-fresh' ? 'Fed now' : loc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {sessionType === 'latch' && (
              <WeighLatch
                key={editingSessionId ?? 'new'}
                notes={formNotes}
                onNotes={setFormNotes}
                editing={Boolean(editingSessionId)}
                onEstimate={() => setFormAlsoLogRoutine(true)}
                inRoutine={Boolean(editingRoutineRow) || formAlsoLogRoutine}
              />
            )}

            <div className="space-y-1.5 empty:hidden">
              {!editingSessionId && sessionType === 'expression' && formStorage !== 'fed-fresh' && (
                <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formAddToStash}
                    onChange={(e) => setFormAddToStash(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Add to milk stash ({formatStorageLocationLabel(formStorage)})</span>
                </label>
              )}
              {!editingSessionId && sessionType === 'expression' && formStorage === 'fridge' && formAddToStash && openBottle && (
                <div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which bottle">
                    {[
                      { own: false, label: `Add to the fridge bottle (${openBottle.remainingVolumeMl} mL)` },
                      { own: true, label: 'New bottle' },
                    ].map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        aria-pressed={formNewBottle === o.own}
                        onClick={() => setFormNewBottle(o.own)}
                        className={`min-h-9 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                          formNewBottle === o.own
                            ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                            : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {!formNewBottle && (
                    <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
                      Cool fresh milk first. The bottle keeps the date of its oldest milk, {formatDateWords(openBottle.expressedDate)}{' '}
                      {openBottle.expressedTime.slice(0, 5)}.
                    </p>
                  )}
                </div>
              )}
              {editingRoutineRow ? (
                <LinkedRoutineFeed row={editingRoutineRow} onRemove={removeLinkedFeed} />
              ) : (
                (sessionType === 'latch' || formStorage === 'fed-fresh') &&
                (editingSessionId && !routineLoaded ? (
                  <p className="text-xs text-stone-500 dark:text-stone-400">Looking for its feed in Routine…</p>
                ) : (
                  <label className="min-h-11 flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formAlsoLogRoutine}
                      onChange={(e) => setFormAlsoLogRoutine(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>{sessionType === 'latch' ? 'Also log in Routine' : 'Also log fresh EBM bottle in Routine'}</span>
                  </label>
                ))
              )}
            </div>

            {!showSheetMore && (
              <button
                type="button"
                onClick={() => setIsSheetMoreOpen(true)}
                aria-expanded={false}
                className="w-full min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span>More: comfort and remark</span>
                <ChevronDown className="w-4 h-4" />
              </button>
            )}

            {showSheetMore && (
            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Comfort</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Breast comfort">
                {APP_CONFIG.breastfeeding.comfortLevels.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={formComfort === c.value}
                    onClick={() => setFormComfort(c.value)}
                    className={`h-8 px-3 rounded-full border text-xs font-bold transition-colors cursor-pointer ${
                      formComfort === c.value
                        ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            )}

            {showSheetMore && (
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
              Remark
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Optional (e.g. let-down timing, flange size, sleepy latch)"
                className="mt-1 w-full px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
              />
            </label>
            )}

            {/* Save stays in reach at the bottom of the sheet while the form scrolls */}
            <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-white dark:bg-stone-900 border-t border-stone-100 dark:border-stone-800 space-y-2">
              {formError && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>}
              <button
                type="submit"
                disabled={isSavingForm}
                className="w-full h-[3.25rem] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSavingForm ? 'Saving…' : editingSessionId ? 'Update' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
