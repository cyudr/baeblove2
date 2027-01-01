import React from 'react';
import { DuringSleepHint, FeedEndHint, StartAheadHint } from '../../common/TimeHints';
import { holdsStool, StoolTextureChips } from '../../common/StoolTextureChips';
import { stashTakeText, type StashTake } from '../../../utils/stashTake';
import { parseLocalDateTimeMs } from '../../../utils/stashFreshness';
import { NOT_FROM_STASH } from './useRoutineLogForm';
import { APP_CONFIG } from '../../../appConfig';
import {
  DEFAULT_DIAPER_LOAD,
  isStoolWarning,
} from '../../../utils/careInterpreter';
import { StoolSelect } from '../../common/StoolSelect';
import { DiaperLoadControl } from '../../common/DiaperLoadControl';
import { DiaperTimeField, SavedDiapers } from '../../common/LinkedDiaperFields';
import { diaperDateNearFeed } from '../../../lib/diaperLinks';
import { FeedingMethodChips } from '../../common/FeedingMethodSelect';
import { TimeShortcuts } from '../../common/TimeShortcuts';
import { CaregiverChips } from '../../common/CaregiverChips';
import { SliderNumberField, feedAmountRange, feedDurationRange } from '../../common/SliderNumberField';
import { FeedTimerControls } from './FeedTimer';
import { SUB_TAB_TRACK, subTabButton } from '../../common/subTabStyles';
import { RoutineLogToggle, type RoutineLogKind } from './RoutineLogToggle';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import { MealFields, type MealDraft } from './MealFields';
import { type FeedPart } from '../../../lib/feedingStage';
import { FeedCourseDoses } from './FeedCourseDoses';
import { FeedPartSwitch } from '../../common/FeedPartSwitch';
import type { RoutineRecord } from '../../../types';
import {
  Plus,
  Check,
  ChevronDown,
  X,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { formatDateWords } from '../../../utils/formatDate';
import { formatMl, parseMl } from '../../../utils/mlAmount';
import { MILK_PARTS, showsMilk, type MilkPart } from '../../../utils/milkPart';
import type { LogSheetMode } from '../RoutineView';

export interface RoutineLogSheetProps {
  DIAPER_PRESETS: readonly ["Wet", "Dirty", "Mixed"];
  chooseFeedPart: (part: FeedPart) => void;
  chooseMilkPart: (part: MilkPart) => void;
  dateTimeCollision: {
        level: 'duplicate' | 'conflict';
        existing: RoutineRecord;
        summary: string;
    } | null;
  diaper: string;
  diaperLoad: string;
  diaperTime: string;
  ebmMl: string;
  editingFeedDoses: import("../../../types").HealthRecord[];
  editingRoutineId: number | null;
  feedCourses: {
        items: import("./FeedCourseDoses").FeedCourseItem[];
        toggle: (id: string) => void;
        reset: () => void;
        saveChecked: (opts2: {
            caregiver: string;
            durationMin: number | null;
            feed: import("../../../lib/feedDoseLinks").FeedRef | null;
        }) => Promise<string | null>;
        extras: import("./FeedCourseDoses").FeedExtraDose[];
        addExtra: () => void;
        updateExtra: (key: string, patch: Partial<import("./FeedCourseDoses").FeedExtraDose>) => void;
        removeExtra: (key: string) => void;
        knownMedicines: import("../../../types").HealthRecord[];
        linkedDraft: (d: import("../../../types").HealthRecord) => import("./FeedCourseDoses").LinkedDoseDraft;
        updateLinked: (d: import("../../../types").HealthRecord, patch: Partial<import("./FeedCourseDoses").LinkedDoseDraft>) => void;
        removeLinked: (d: import("../../../types").HealthRecord) => Promise<string | null>;
        hasUnnamedExtra: boolean;
        pendingCount: number;
    };
  cancelRunningFeed: () => Promise<void>;
  feedDurationMin: string;
  feedTimer: import("./FeedTimer").FeedTimer;
  /** The form shows the feed being timed: a new one, or the saved feed its timer was resumed for. */
  timerOnForm: boolean;
  feedableStash: import("../../../types").MilkStashItem[];
  feeding: import("../../../lib/feedingStage").FeedingStageState;
  feedingMethod: string;
  formulaMl: string;
  handleSaveRoutine: (e: React.FormEvent) => Promise<void>;
  isSavingRoutine: boolean;
  lastFeedMl: {
        ebm: number | null;
        formula: number | null;
    };
  logSheetMode: LogSheetMode | null;
  loggedBy: string;
  mealDraft: MealDraft;
  mealOn: boolean;
  mealSummary: import("../../../utils/mealSummary").MealSummary;
  meals: import("../../../hooks/useCareTable").CareTableState<import("../../../types").MealRecord>;
  milkPart: MilkPart;
  quickFeedMl: {
        ebm: number[];
        formula: number[];
    };
  requestEditRoutine: (row: RoutineRecord) => void;
  resetRoutineAutoFold: () => void;
  resetRoutineForm: (preserveLogger?: boolean, keepFeedTimer?: boolean) => void;
  retrieveNotice: string | null;
  routineDate: string;
  routineError: string | null;
  routineInsights: import("../../../utils/careInterpreter").RoutineInterpretation;
  routineRemark: string;
  routineTime: string;
  setDiaper: React.Dispatch<React.SetStateAction<string>>;
  setDiaperLoad: React.Dispatch<React.SetStateAction<string>>;
  setDiaperTime: React.Dispatch<React.SetStateAction<string>>;
  setEbmMl: React.Dispatch<React.SetStateAction<string>>;
  setFeedDurationMin: React.Dispatch<React.SetStateAction<string>>;
  setFeedingMethod: React.Dispatch<React.SetStateAction<string>>;
  setFormulaMl: React.Dispatch<React.SetStateAction<string>>;
  setLogSheetMode: React.Dispatch<React.SetStateAction<LogSheetMode | null>>;
  setLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setMealDraft: React.Dispatch<React.SetStateAction<MealDraft>>;
  setMethodTouched: React.Dispatch<React.SetStateAction<boolean>>;
  setRoutineDate: React.Dispatch<React.SetStateAction<string>>;
  setRoutineRemark: React.Dispatch<React.SetStateAction<string>>;
  setRoutineTime: React.Dispatch<React.SetStateAction<string>>;
  setStashItemId: React.Dispatch<React.SetStateAction<string>>;
  setStashOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setStool: React.Dispatch<React.SetStateAction<string>>;
  setStoolTexture: React.Dispatch<React.SetStateAction<string>>;
  sheetFeedOn: boolean;
  sheetFeedPart: FeedPart;
  sheetTitle: string;
  sheetToggleKinds: RoutineLogKind[];
  /** The form holds a feed and a diaper: the diaper can have its own time. */
  showDiaperTime: boolean;
  /** The oldest usable bottles this feed's EBM would come from, when no bottle is picked. */
  oldestFirst: StashTake[] | null;
  stashCountsLine: string;
  stashItemId: string;
  stashOpen: boolean;
  stashPlaceLabel: (it: (import("../../../types").MilkStashItem[])[number]) => "Fridge" | "Room" | "Thawed";
  stool: string;
  stoolTexture: string;
  suggestedChipMl: number | null;
  /** The suggested amount is the rest of a feed begun with a small bottle. */
  suggestedChipIsRest: boolean;
  toggleSheetKind: (kind: DataKind) => void;
}

/** Part of the Routine screen, moved out of RoutineView.tsx with its code unchanged. */
export const RoutineLogSheet: React.FC<RoutineLogSheetProps> = ({
  DIAPER_PRESETS,
  chooseFeedPart,
  chooseMilkPart,
  dateTimeCollision,
  diaper,
  diaperLoad,
  diaperTime,
  ebmMl,
  editingFeedDoses,
  editingRoutineId,
  feedCourses,
  feedDurationMin,
  feedTimer,
  timerOnForm,
  feedableStash,
  feeding,
  feedingMethod,
  formulaMl,
  handleSaveRoutine,
  isSavingRoutine,
  lastFeedMl,
  logSheetMode,
  loggedBy,
  mealDraft,
  mealOn,
  mealSummary,
  meals,
  milkPart,
  quickFeedMl,
  requestEditRoutine,
  resetRoutineAutoFold,
  resetRoutineForm,
  retrieveNotice,
  routineDate,
  routineError,
  routineInsights,
  routineRemark,
  routineTime,
  setDiaper,
  setDiaperLoad,
  setDiaperTime,
  setEbmMl,
  setFeedDurationMin,
  setFeedingMethod,
  setFormulaMl,
  setLogSheetMode,
  setLoggedBy,
  setMealDraft,
  setMethodTouched,
  setRoutineDate,
  setRoutineRemark,
  setRoutineTime,
  setStashItemId,
  setStashOpen,
  setStool,
  setStoolTexture,
  sheetFeedOn,
  sheetFeedPart,
  sheetTitle,
  sheetToggleKinds,
  showDiaperTime,
  oldestFirst,
  stashCountsLine,
  stashItemId,
  stashOpen,
  stashPlaceLabel,
  stool,
  stoolTexture,
  suggestedChipMl,
  suggestedChipIsRest,
  toggleSheetKind,
  cancelRunningFeed,
}) => {
  const diaperDate =
    diaperTime && routineTime && routineDate ? diaperDateNearFeed(diaperTime, routineDate, routineTime) : routineDate;
  const feedMinutes = parseInt(feedDurationMin, 10) || 0;
  const feedStartMs = parseLocalDateTimeMs(routineDate, routineTime);
  return (
    <>
      {logSheetMode !== null && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setLogSheetMode(null)}
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitle}
          // The page never auto-refreshes while this form is open (it would lose what was entered).
          data-bae-open-form=""
        >
          <form
            onSubmit={handleSaveRoutine}
            onClick={(e) => e.stopPropagation()}
            onInput={resetRoutineAutoFold}
            onFocusCapture={resetRoutineAutoFold}
            onPointerDownCapture={resetRoutineAutoFold}
            className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">{sheetTitle}</h3>
              <button
                type="button"
                onClick={() => {
                  setLogSheetMode(null);
                  if (editingRoutineId !== null) resetRoutineForm(true, true);
                }}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editingRoutineId === null && (
              <RoutineLogToggle selected={sheetToggleKinds} onToggle={toggleSheetKind} />
            )}
            {editingRoutineId === null && sheetFeedOn && feeding.milk && feeding.meal && (
              <FeedPartSwitch label="Feed type" value={sheetFeedPart} onChange={chooseFeedPart} />
            )}
            {/* The feeding stage is set in Settings, Profile (round 3 review, U21). */}

            {retrieveNotice && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200">
                {retrieveNotice}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Date
                <input
                  type="date"
                  value={routineDate}
                  onChange={(e) => setRoutineDate(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
              <label className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                Time
                <input
                  type="time"
                  value={routineTime}
                  onChange={(e) => setRoutineTime(e.target.value)}
                  className="mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                />
              </label>
            </div>
            <TimeShortcuts
              onPick={(d, t) => {
                setRoutineDate(d);
                setRoutineTime(t);
              }}
            />

            <StartAheadHint
              date={routineDate}
              time={routineTime}
              onStart={(d, t) => {
                setRoutineDate(d);
                setRoutineTime(t);
              }}
            />
            {sheetFeedOn && editingRoutineId === null && (
              <FeedEndHint
                date={routineDate}
                time={routineTime}
                durationMin={feedDurationMin}
                onStart={(d, t) => {
                  setRoutineDate(d);
                  setRoutineTime(t);
                }}
              />
            )}
            {sheetFeedOn && (parseMl(ebmMl) || parseMl(formulaMl) || feedMinutes > 0) ? (
              <DuringSleepHint startMs={feedStartMs} endMs={feedStartMs === null ? null : feedStartMs + feedMinutes * 60_000} />
            ) : null}

            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Caregiver</div>
              <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
            </div>

            {(logSheetMode === 'feed' || logSheetMode === 'both') && (
              <div className="space-y-2.5">
                <div role="radiogroup" aria-label="Milk" className={SUB_TAB_TRACK}>
                  {MILK_PARTS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      role="radio"
                      aria-checked={milkPart === p.value}
                      onClick={() => chooseMilkPart(p.value)}
                      className={subTabButton(milkPart === p.value)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {(
                  [
                    { key: 'ebm', label: 'EBM', value: ebmMl, set: setEbmMl, text: 'text-emerald-700 dark:text-emerald-400', accent: 'accent-emerald-600' },
                    { key: 'formula', label: 'Formula', value: formulaMl, set: setFormulaMl, text: 'text-amber-700 dark:text-amber-400', accent: 'accent-amber-600' },
                  ] as const
                ).filter((f) => showsMilk(milkPart, f.key)).map((f) => (
                  <SliderNumberField
                    key={f.key}
                    label={f.label}
                    unit="mL"
                    value={f.value}
                    onChange={f.set}
                    range={{ ...feedAmountRange(routineInsights.recommendedFeedMl), centre: lastFeedMl[f.key] }}
                    labelClassName={f.text}
                    accentClassName={f.accent}
                    emptyIsZero
                    suggestions={
                      suggestedChipMl !== null && !quickFeedMl[f.key].includes(suggestedChipMl)
                        ? [suggestedChipMl, ...quickFeedMl[f.key]]
                        : quickFeedMl[f.key]
                    }
                    highlight={suggestedChipMl}
                    highlightLabel={suggestedChipIsRest ? 'rest of this feed' : undefined}
                  />
                ))}
                {editingRoutineId === null && stashCountsLine !== '' && showsMilk(milkPart, 'ebm') && (
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-700 px-3">
                    <button
                      type="button"
                      onClick={() => setStashOpen((v) => !v)}
                      aria-expanded={stashOpen}
                      className="w-full min-h-11 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                          EBM from the stash
                        </span>
                        {!stashOpen && (
                          <span className="block text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                            {(() => {
                              if (stashItemId === NOT_FROM_STASH) return 'Not from the stash · ';
                              if (!stashItemId && oldestFirst) return `${stashTakeText(oldestFirst)} · `;
                              const bag = feedableStash.find((it) => it.id === stashItemId);
                              return bag ? `Using ${stashPlaceLabel(bag).toLowerCase()} ${bag.remainingVolumeMl} mL · ` : '';
                            })()}
                            {stashCountsLine}
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${stashOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {stashOpen && (
                      <div className="pb-3">
                        <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mb-1.5">{stashCountsLine}</div>
                        {feedableStash.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                        {oldestFirst && (
                          <button
                            type="button"
                            onClick={() => setStashItemId('')}
                            aria-pressed={stashItemId === ''}
                            className={`min-h-[2.25rem] px-3 rounded-full border text-xs font-semibold cursor-pointer tabular-nums ${
                              stashItemId === ''
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            {stashTakeText(oldestFirst)}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setStashItemId(NOT_FROM_STASH)}
                          aria-pressed={stashItemId === NOT_FROM_STASH || (stashItemId === '' && !oldestFirst)}
                          className={`min-h-[2.25rem] px-3 rounded-full border text-xs font-semibold cursor-pointer ${
                            stashItemId === NOT_FROM_STASH || (stashItemId === '' && !oldestFirst)
                              ? 'bg-stone-900 text-white border-stone-900 dark:bg-white dark:text-stone-900 dark:border-white'
                              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          Not from stash
                        </button>
                        {feedableStash.map((it) => {
                          const on = stashItemId === it.id;
                          return (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => {
                                setStashItemId(it.id);
                                if (!ebmMl.trim() || ebmMl.trim() === '0') setEbmMl(String(it.remainingVolumeMl));
                              }}
                              aria-pressed={on}
                              className={`min-h-[2.25rem] px-3 rounded-full border text-xs font-semibold cursor-pointer tabular-nums ${
                                on
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {stashPlaceLabel(it)} {it.remainingVolumeMl} mL ·{' '}
                              <span className="font-mono">{formatDateWords(it.expressedDate)} {it.expressedTime}</span>
                            </button>
                          );
                        })}
                          </div>
                        ) : (
                          <div className="text-xs text-stone-500 dark:text-stone-400">
                            No thawed, fridge or room bags ready to feed.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  Total{' '}
                  <strong className="font-mono text-stone-900 dark:text-white">
                    {formatMl((parseMl(ebmMl) ?? 0) + (parseMl(formulaMl) ?? 0))} mL
                  </strong>
                  {routineInsights.recommendedFeedMl !== null && (
                    <span>
                      {' '}
                      · {suggestedChipIsRest ? 'rest of this feed' : 'recommended'}{' '}
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {suggestedChipIsRest ? suggestedChipMl : routineInsights.recommendedFeedMl} mL
                      </span>
                    </span>
                  )}
                </div>
                <SliderNumberField
                  label="Duration"
                  unit="min"
                  value={feedDurationMin}
                  onChange={(v) => {
                    setFeedDurationMin(v);
                    // Minutes set by hand on the timed feed: the timer moves there and the feed stays
                    // in progress (it used to end the timer, and the page could then auto-refresh and
                    // lose the amounts). Editing another record never touches the timer.
                    if (timerOnForm && !feedTimer.pastFeed) feedTimer.setMinutes(v);
                  }}
                  range={feedDurationRange()}
                  emptyIsZero
                >
                  <FeedTimerControls timer={feedTimer} onReset={() => setFeedDurationMin('')} />
                </SliderNumberField>
                <div>
                  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Method
                    <div className="mt-1">
                      <FeedingMethodChips
                        value={feedingMethod}
                        onChange={(val) => {
                          setFeedingMethod(val);
                          setMethodTouched(true);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mealOn && editingRoutineId === null && (
              <div className="pt-1 space-y-2">
                {logSheetMode !== 'meal' && (
                  <div className={`text-xs font-bold uppercase tracking-wider ${DATA_KINDS.meal.text}`}>Meal</div>
                )}
                <MealFields
                  draft={mealDraft}
                  onChange={setMealDraft}
                  records={meals.activeRecords}
                  tried={mealSummary.tried}
                />
              </div>
            )}

            {(logSheetMode === 'diaper' || logSheetMode === 'both') && (
              <div className="space-y-2.5">
                <SavedDiapers of={editingRoutineId !== null ? { table: 'routine', id: editingRoutineId } : null} noun="feed" />
                <div className="grid grid-cols-3 gap-1.5">
                  {DIAPER_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDiaper(diaper === preset ? '' : preset)}
                      aria-pressed={diaper === preset}
                      className={`h-11 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                        diaper === preset
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Load
                    <div className="mt-1">
                      <DiaperLoadControl value={diaperLoad} onChange={setDiaperLoad} />
                    </div>
                  </div>
                  <div className="min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                    Stool
                    <div className="mt-1">
                      <StoolSelect value={stool} onChange={setStool} />
                      {isStoolWarning(stool) && (
                        <p role="note" className="mt-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                          {APP_CONFIG.diaper.stoolWarningText}
                        </p>
                      )}
                    </div>
                  </div>
                  {showDiaperTime && (
                    <DiaperTimeField
                      value={diaperTime}
                      defaultTime={routineTime}
                      onChange={setDiaperTime}
                      hint={diaperDate !== routineDate ? `On ${formatDateWords(diaperDate)}` : undefined}
                    />
                  )}
                </div>
                {holdsStool(diaper, stool) && <StoolTextureChips value={stoolTexture} onChange={setStoolTexture} />}
                {diaper && !DIAPER_PRESETS.includes(diaper as (typeof DIAPER_PRESETS)[number]) && (
                  <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">Diaper: {diaper}</div>
                )}
                {/* A feed saved with a diaper is one record: this takes the diaper off and keeps the feed. */}
                {editingRoutineId !== null && (diaper || stool) && (ebmMl || formulaMl || feedDurationMin) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDiaper('');
                      setDiaperLoad(DEFAULT_DIAPER_LOAD);
                      setStool('');
                      setStoolTexture('');
                      setDiaperTime('');
                    }}
                    className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Remove diaper, keep the feed
                  </button>
                )}
              </div>
            )}

            {sheetFeedOn && <FeedCourseDoses state={feedCourses} alreadyLinked={editingFeedDoses} />}

            <input
              type="text"
              value={routineRemark}
              onChange={(e) => setRoutineRemark(e.target.value)}
              placeholder="Remark (optional)"
              aria-label="Remark"
              className="w-full min-w-0 px-3 h-10 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
            />

            {dateTimeCollision && (
              <div
                className={`px-3 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  dateTimeCollision.level === 'duplicate'
                    ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200'
                    : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-bold">
                      {dateTimeCollision.level === 'duplicate'
                        ? 'Duplicate entry detected (same date & time): '
                        : 'Conflicting entry at same date & time: '}
                    </span>
                    <span className="break-words">{dateTimeCollision.summary}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => requestEditRoutine(dateTimeCollision.existing)}
                  className="px-2.5 py-1 text-[0.6875rem] font-bold bg-white dark:bg-stone-900 border border-current/25 rounded-lg hover:opacity-85 transition-opacity cursor-pointer shrink-0"
                >
                  Edit Existing
                </button>
              </div>
            )}

            {routineError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{routineError}</p>
            )}

            <button
              type="submit"
              disabled={isSavingRoutine}
              className="w-full h-12 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {editingRoutineId !== null ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {isSavingRoutine ? 'Saving…' : editingRoutineId !== null ? 'Update entry' : 'Save'}
            </button>
            {timerOnForm && (logSheetMode === 'feed' || logSheetMode === 'both') && feedTimer.active && (
              <button
                type="button"
                onClick={() => void cancelRunningFeed()}
                disabled={isSavingRoutine}
                className="w-full h-11 rounded-2xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <X className="w-4 h-4" />
                {editingRoutineId !== null ? 'Cancel the timer' : 'Cancel feed'}
              </button>
            )}
          </form>
        </div>
      )}
    </>
  );
};
