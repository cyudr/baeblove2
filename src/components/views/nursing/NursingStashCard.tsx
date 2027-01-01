import { StartAheadHint } from '../../common/TimeHints';
import { isAhead } from '../../../utils/timeChecks';
import React from 'react';
import {
  ArrowRightLeft,
  CheckSquare,
  ChevronDown,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import { ExpiredStashLine } from './ExpiredStashLine';
import { StashPlanner } from './StashPlanner';
import { StashBatchBar } from './StashBatchBar';
import { NURSING_GUIDANCE } from '../../../data/nursingGuidance';
import type {
  MilkContainerType,
  MilkStashItem,
  MilkStashLocation,
} from '../../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';
import { deleteWithUndo } from '../../../lib/undoStore';
import { toLocalYmd } from '../../../utils/nursingInsights';
import { formatClock, formatDateWords } from '../../../utils/formatDate';
import {
  formatStorageLocationLabel,
  formatShortDurationLimit,
  getContainerTypeMeta,
  inferContainerType,
  buildDefaultBatchLabel,
  formatCompactTimestamp,
  type StashFilterMode,
} from './nursingHelpers';

export interface NursingStashCardProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  activeStashEntries: {
        item: MilkStashItem;
        freshness: import("./nursingHelpers").StashFreshnessInfo;
    }[];
  addRoutineRecord: (input: import("../../../types").NewRoutineRecordInput) => Promise<{
        record: import("../../../types").RoutineRecord | null;
        error?: string;
    }>;
  avgDailyEbmMl: number | null;
  canSelectStash: boolean;
  defaultLoggedBy: string;
  deleteMilkStashItem: (id: string) => Promise<{
        error?: string;
    }>;
  editingStashId: string | null;
  editingStashItem: MilkStashItem | null;
  editingStashOriginalLocation: MilkStashLocation | null;
  exitStashSelectMode: () => void;
  filteredStashEntries: {
        item: MilkStashItem;
        freshness: import("./nursingHelpers").StashFreshnessInfo;
    }[];
  foldedLogLimit: 5;
  formLoggedBy: string;
  handleConfirmUseStash: (item: MilkStashItem) => Promise<void>;
  handleDiscardStash: (item: MilkStashItem) => Promise<void>;
  handleMoveStashLocation: (item: MilkStashItem, targetLoc: MilkStashLocation) => Promise<void>;
  handleSaveStashBatch: (e: React.FormEvent) => Promise<void>;
  isPendingDelete: (key: string) => boolean;
  isSavingStash: boolean;
  isStashFormOpen: boolean;
  isStashLabelOverridden: boolean;
  isStashPanelOpen: boolean;
  isStashSelectMode: boolean;
  isStashTableExpanded: boolean;
  milkFreshnessConfig: import("../../../types").MilkFreshnessConfig;
  moveDate: string;
  moveLoggedBy: string;
  moveTime: string;
  movingStashId: string | null;
  nextStashEntry: {
        item: MilkStashItem;
        freshness: import("./nursingHelpers").StashFreshnessInfo;
    } | null;
  openEditStash: (item: MilkStashItem) => void;
  openStashAction: (item: MilkStashItem, action: 'use' | 'move') => void;
  resetStashForm: () => void;
  runWithEditAuth: (action: () => void) => void;
  selectedStashIds: Set<string>;
  selectedStashItems: MilkStashItem[];
  setHiddenStashIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setIsStashFormOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStashLabelOverridden: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStashPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStashSelectMode: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStashTableExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setMoveDate: React.Dispatch<React.SetStateAction<string>>;
  setMoveLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setMoveTime: React.Dispatch<React.SetStateAction<string>>;
  setMovingStashId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedStashIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setStashContainerCount: React.Dispatch<React.SetStateAction<string>>;
  setStashContainerLabel: React.Dispatch<React.SetStateAction<string>>;
  setStashContainerType: React.Dispatch<React.SetStateAction<MilkContainerType>>;
  setStashDate: React.Dispatch<React.SetStateAction<string>>;
  setStashFilter: React.Dispatch<React.SetStateAction<StashFilterMode>>;
  setStashLocation: React.Dispatch<React.SetStateAction<MilkStashLocation>>;
  setStashLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setStashMoveDate: React.Dispatch<React.SetStateAction<string>>;
  setStashMoveTime: React.Dispatch<React.SetStateAction<string>>;
  setStashNotes: React.Dispatch<React.SetStateAction<string>>;
  setStashTime: React.Dispatch<React.SetStateAction<string>>;
  setStashVolumeMl: React.Dispatch<React.SetStateAction<string>>;
  setUseAlsoLogRoutine: React.Dispatch<React.SetStateAction<boolean>>;
  setUseAmountMl: React.Dispatch<React.SetStateAction<string>>;
  setUseDate: React.Dispatch<React.SetStateAction<string>>;
  setUseLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setUseTime: React.Dispatch<React.SetStateAction<string>>;
  setUsingStashId: React.Dispatch<React.SetStateAction<string | null>>;
  stashContainerCount: string;
  stashContainerLabel: string;
  stashContainerType: MilkContainerType;
  stashDate: string;
  stashFilter: StashFilterMode;
  stashFormError: string | null;
  stashLocation: MilkStashLocation;
  stashLoggedBy: string;
  stashMoveDate: string;
  stashMoveTime: string;
  stashNotes: string;
  stashTime: string;
  stashTotals: {
        byLoc: Record<MilkStashLocation, {
            ml: number;
            count: number;
            thawingCount: number;
        }>;
        totalMl: number;
        totalContainers: number;
        useSoonCount: number;
        expiredCount: number;
    };
  stashVolumeMl: string;
  syncAutoBatchLabel: (nextType: MilkContainerType, nextDate: string, nextTime: string, overridden?: boolean) => void;
  toggleStashSelected: (id: string) => void;
  updateMilkStashItem: (id: string, updates: Partial<MilkStashItem>) => Promise<{
        error?: string;
    }>;
  useAlsoLogRoutine: boolean;
  useAmountMl: string;
  useDate: string;
  useLoggedBy: string;
  useTime: string;
  usingStashId: string | null;
  visibleStashRows: {
        item: MilkStashItem;
        freshness: import("./nursingHelpers").StashFreshnessInfo;
    }[];
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingStashCard: React.FC<NursingStashCardProps> = ({
  activeProfile,
  activeStashEntries,
  addRoutineRecord,
  avgDailyEbmMl,
  canSelectStash,
  defaultLoggedBy,
  deleteMilkStashItem,
  editingStashId,
  editingStashItem,
  editingStashOriginalLocation,
  exitStashSelectMode,
  filteredStashEntries,
  foldedLogLimit,
  formLoggedBy,
  handleConfirmUseStash,
  handleDiscardStash,
  handleMoveStashLocation,
  handleSaveStashBatch,
  isPendingDelete,
  isSavingStash,
  isStashFormOpen,
  isStashLabelOverridden,
  isStashPanelOpen,
  isStashSelectMode,
  isStashTableExpanded,
  milkFreshnessConfig,
  moveDate,
  moveLoggedBy,
  moveTime,
  movingStashId,
  nextStashEntry,
  openEditStash,
  openStashAction,
  resetStashForm,
  runWithEditAuth,
  selectedStashIds,
  selectedStashItems,
  setHiddenStashIds,
  setIsStashFormOpen,
  setIsStashLabelOverridden,
  setIsStashPanelOpen,
  setIsStashSelectMode,
  setIsStashTableExpanded,
  setMoveDate,
  setMoveLoggedBy,
  setMoveTime,
  setMovingStashId,
  setSelectedStashIds,
  setStashContainerCount,
  setStashContainerLabel,
  setStashContainerType,
  setStashDate,
  setStashFilter,
  setStashLocation,
  setStashLoggedBy,
  setStashMoveDate,
  setStashMoveTime,
  setStashNotes,
  setStashTime,
  setStashVolumeMl,
  setUseAlsoLogRoutine,
  setUseAmountMl,
  setUseDate,
  setUseLoggedBy,
  setUseTime,
  setUsingStashId,
  stashContainerCount,
  stashContainerLabel,
  stashContainerType,
  stashDate,
  stashFilter,
  stashFormError,
  stashLocation,
  stashLoggedBy,
  stashMoveDate,
  stashMoveTime,
  stashNotes,
  stashTime,
  stashTotals,
  stashVolumeMl,
  syncAutoBatchLabel,
  toggleStashSelected,
  updateMilkStashItem,
  useAlsoLogRoutine,
  useAmountMl,
  useDate,
  useLoggedBy,
  useTime,
  usingStashId,
  visibleStashRows,
}) => {
  return (
    <>
      <div id="nursing-stash" className="scroll-mt-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">Milk stash</h3>
            <span className="text-[0.8125rem] font-bold font-mono tabular-nums text-stone-900 dark:text-white whitespace-nowrap">
              {stashTotals.totalContainers === 0 ? 'Empty' : `${stashTotals.totalMl} mL`}
            </span>
            <span className="flex-1 min-w-0 text-xs text-stone-500 dark:text-stone-400 truncate">
              {stashTotals.totalContainers > 0 &&
                `${stashTotals.totalContainers} ${stashTotals.totalContainers === 1 ? 'batch' : 'batches'}`}
            </span>
            <button
              type="button"
              onClick={() => {
                resetStashForm();
                setIsStashFormOpen(true);
                setIsStashPanelOpen(true);
              }}
              aria-label="Add stash batch"
              title="Add stash batch"
              className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsStashPanelOpen((v) => !v)}
              aria-expanded={isStashPanelOpen}
              className="h-9 px-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 shrink-0 cursor-pointer"
            >
              All
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isStashPanelOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'room', label: 'Room', dot: 'bg-amber-600' },
                { key: 'fridge', label: 'Fridge', dot: 'bg-emerald-600' },
                { key: 'freezer', label: 'Freezer', dot: 'bg-sky-600' },
                { key: 'deep-freezer', label: 'Deep', dot: 'bg-indigo-600' },
              ] as const
            ).map((loc) => {
              const stat = stashTotals.byLoc[loc.key];
              const isSelected = isStashPanelOpen && stashFilter === loc.key;
              return (
                <button
                  key={loc.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setStashFilter(isSelected ? 'available' : loc.key);
                    setIsStashPanelOpen(true);
                  }}
                  title={`${loc.label}: ${stat.count} container${stat.count === 1 ? '' : 's'}${
                    stat.thawingCount > 0 ? `, ${stat.thawingCount} thawed` : ''
                  }`}
                  className={`h-7 px-2.5 rounded-full text-[0.6875rem] flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${loc.dot}`} aria-hidden="true" />
                  {loc.label}
                  <strong className="font-mono tabular-nums">{stat.ml}</strong>
                </button>
              );
            })}
          </div>

          {nextStashEntry ? (
            (() => {
              const { item, freshness } = nextStashEntry;
              const tone =
                freshness.state === 'expired'
                  ? {
                      box: 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60',
                      track: 'bg-rose-200 dark:bg-rose-900/60',
                      bar: 'bg-rose-600',
                      text: 'text-rose-800 dark:text-rose-300',
                    }
                  : freshness.state === 'use-soon'
                    ? {
                        box: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60',
                        track: 'bg-amber-200 dark:bg-amber-900/60',
                        bar: 'bg-amber-600',
                        text: 'text-amber-800 dark:text-amber-300',
                      }
                    : {
                        box: 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60',
                        track: 'bg-emerald-100 dark:bg-emerald-900/60',
                        bar: 'bg-emerald-600',
                        text: 'text-emerald-800 dark:text-emerald-300',
                      };
              const maxH = Math.max(
                0.25,
                milkFreshnessConfig.rules[
                  freshness.isThawed && (item.location === 'fridge' || item.location === 'room')
                    ? item.location === 'fridge'
                      ? 'thawedInFridge'
                      : 'thawedAtRoom'
                    : item.location
                ].maxHours
              );
              const pct = Math.max(0, Math.min(100, Math.round((freshness.remainingMs / 3_600_000 / maxH) * 100)));
              const containerName = getContainerTypeMeta(inferContainerType(item)).code;
              const isFrozen = item.location === 'freezer' || item.location === 'deep-freezer';
              return (
                <div className={`rounded-2xl border px-3 py-2 flex items-center gap-2 ${tone.box}`}>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-xs text-stone-900 dark:text-white truncate">
                      <strong>Use next:</strong> {containerName}{' '}
                      <span className="font-mono">{item.remainingVolumeMl} mL</span> ·{' '}
                      {formatStorageLocationLabel(item.location)}
                    </div>
                    <div className="text-xs text-stone-600 dark:text-stone-300">
                      Oldest milk {formatDateWords(item.expressedDate)} {item.expressedTime.slice(0, 5)}, use by{' '}
                      {formatDateWords(toLocalYmd(new Date(freshness.expiresAtMs)))} {formatClock(new Date(freshness.expiresAtMs))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${tone.track}`}>
                        <div className={`h-full ${tone.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className={`text-[0.6875rem] font-mono font-bold whitespace-nowrap ${tone.text}`}>
                        {freshness.state === 'expired' ? 'Expired' : freshness.detail}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openStashAction(item, 'use')}
                    className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white shrink-0 cursor-pointer"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    onClick={() => openStashAction(item, 'move')}
                    className="h-9 px-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-sky-700 dark:text-sky-400 shrink-0 cursor-pointer"
                  >
                    {isFrozen ? 'Thaw' : 'Move'}
                  </button>
                </div>
              );
            })()
          ) : (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {stashTotals.expiredCount > 0 ? 'No fresh milk in the stash.' : 'No milk in the stash.'} Choose Fridge or Freezer when you log a pump, or tap + to add a batch.
            </p>
          )}

          <ExpiredStashLine
            expired={activeStashEntries.filter(({ freshness }) => freshness.state === 'expired').map(({ item }) => item)}
            updateMilkStashItem={updateMilkStashItem}
            isShown={isStashPanelOpen && stashFilter === 'expired'}
            onShow={(show) => {
              setStashFilter(show ? 'expired' : 'available');
              setIsStashPanelOpen(show);
            }}
          />

          {milkFreshnessConfig.roomIsWarm && stashTotals.byLoc.room.ml > 0 && (
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              {stashTotals.byLoc.room.ml} mL is at room temperature. {NURSING_GUIDANCE.warmRoom.text}
            </p>
          )}

          <StashPlanner
            totalMl={stashTotals.totalMl}
            avgDailyEbmMl={avgDailyEbmMl}
            entries={activeStashEntries.map(({ item, freshness }) => ({
              id: item.id,
              label: `${item.containerLabel || getContainerTypeMeta(inferContainerType(item)).code} · ${formatStorageLocationLabel(item.location)} · ${item.expressedDate.slice(5)}`,
              location: item.location,
              remainingMl: Math.max(0, item.remainingVolumeMl),
              expired: freshness.state === 'expired',
              onThaw: () => openStashAction(item, 'move'),
            }))}
          />
        </div>

        {isStashPanelOpen && (
          <>
        <div className="px-3.5 pb-3.5 space-y-3 border-b border-stone-100 dark:border-stone-800">
          {/* Inline Add / Edit Stash Batch Form */}
          {isStashFormOpen && (
            <form
              onSubmit={handleSaveStashBatch}
              className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-stone-900 dark:text-white">
                  {editingStashId ? 'Edit Stash Batch' : 'Add Breastmilk Stash Batch'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsStashFormOpen(false);
                    resetStashForm();
                  }}
                  aria-label="Close stash form"
                  className="bae-close -my-2 -mr-2 rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <StartAheadHint
                date={stashDate}
                time={stashTime}
                onStart={(d, t) => {
                  setStashDate(d);
                  setStashTime(t);
                syncAutoBatchLabel(stashContainerType, d, t);
                }}
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expressed Date
                  </label>
                  <input
                    type="date"
                    value={stashDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStashDate(next);
                      syncAutoBatchLabel(stashContainerType, next, stashTime);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Expressed Time
                  </label>
                  <input
                    type="time"
                    value={stashTime}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStashTime(next);
                      syncAutoBatchLabel(stashContainerType, stashDate, next);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Container Type
                  </label>
                  <select
                    value={stashContainerType}
                    onChange={(e) => {
                      const next = e.target.value as MilkContainerType;
                      setStashContainerType(next);
                      syncAutoBatchLabel(next, stashDate, stashTime);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  >
                    {APP_CONFIG.breastfeeding.containerTypes.map((ct) => (
                      <option key={ct.value} value={ct.value}>
                        {ct.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                      Batch Label (type_time)
                    </label>
                    {isStashLabelOverridden && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsStashLabelOverridden(false);
                          setStashContainerLabel(
                            buildDefaultBatchLabel(stashContainerType, stashDate, stashTime)
                          );
                        }}
                        className="text-[0.625rem] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={stashContainerLabel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStashContainerLabel(val);
                      setIsStashLabelOverridden(val.trim().length > 0);
                    }}
                    placeholder={buildDefaultBatchLabel(stashContainerType, stashDate, stashTime)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Volume (mL)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="0.1"
                    step="0.1"
                    value={stashVolumeMl}
                    onChange={(e) => setStashVolumeMl(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Containers
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="1"
                    step="1"
                    value={stashContainerCount}
                    onChange={(e) => setStashContainerCount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Location
                  </label>
                  <select
                    value={stashLocation}
                    onChange={(e) => {
                      const nextLoc = e.target.value as MilkStashLocation;
                      setStashLocation(nextLoc);
                      if (
                        editingStashOriginalLocation &&
                        nextLoc !== editingStashOriginalLocation
                      ) {
                        setStashMoveDate(getCurrentDateStr());
                        setStashMoveTime(getCurrentTimeStr());
                      }
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  >
                    {APP_CONFIG.breastfeeding.stashLocations.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Caregiver
                  </label>
                  <input
                    type="text"
                    value={stashLoggedBy}
                    onChange={(e) => setStashLoggedBy(e.target.value)}
                    placeholder={`e.g. ${defaultLoggedBy}`}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                  />
                </div>
              </div>

              {/* Movement Time Record when location changes during Edit */}
              {editingStashId &&
                editingStashOriginalLocation &&
                stashLocation !== editingStashOriginalLocation && (
                  <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[0.6875rem]">
                      <span className="font-bold text-sky-900 dark:text-sky-200">
                        Movement Record: {formatStorageLocationLabel(editingStashOriginalLocation)} →{' '}
                        {formatStorageLocationLabel(stashLocation)}
                      </span>
                      <span className="text-sky-700 dark:text-sky-300">
                        Used in freshness formula calculation
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[0.625rem] font-semibold text-sky-800 dark:text-sky-300 mb-0.5">
                          Moved Date
                        </label>
                        <input
                          type="date"
                          value={stashMoveDate}
                          onChange={(e) => setStashMoveDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-900 border border-sky-200 dark:border-sky-800 text-stone-900 dark:text-white rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.625rem] font-semibold text-sky-800 dark:text-sky-300 mb-0.5">
                          Moved Time
                        </label>
                        <input
                          type="time"
                          value={stashMoveTime}
                          onChange={(e) => setStashMoveTime(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-900 border border-sky-200 dark:border-sky-800 text-stone-900 dark:text-white rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

              {editingStashItem && editingStashOriginalLocation && editingStashOriginalLocation !== stashLocation && (
                <StartAheadHint
                  what="The move"
                  date={stashMoveDate}
                  time={stashMoveTime}
                  onStart={(d, t) => {
                    setStashMoveDate(d);
                    setStashMoveTime(t);
                  }}
                />
              )}

              {/* Existing Movement History preview when editing */}
              {editingStashItem && (editingStashItem.movementHistory?.length ?? 0) > 0 && (
                <div className="px-3 py-2 rounded-xl bg-white dark:bg-stone-900/70 border border-stone-200 dark:border-stone-700 space-y-1">
                  <div className="text-[0.625rem] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                    Recorded Movement History ({editingStashItem.movementHistory?.length})
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.6875rem] font-mono text-stone-600 dark:text-stone-300">
                    {editingStashItem.movementHistory?.map((mv) => (
                      <span key={mv.id}>
                        {formatCompactTimestamp(mv.movedAt)}: {formatStorageLocationLabel(mv.fromLocation)} →{' '}
                        {formatStorageLocationLabel(mv.toLocation)}
                        {mv.loggedBy ? ` (${mv.loggedBy})` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  type="text"
                  value={stashNotes}
                  onChange={(e) => setStashNotes(e.target.value)}
                  placeholder="Optional batch note (e.g. morning pump, hindmilk-rich)"
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                />
                <button
                  type="submit"
                  disabled={isSavingStash}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {isSavingStash ? 'Saving...' : editingStashId ? 'Update Batch' : 'Save Batch'}
                </button>
              </div>
              {stashFormError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{stashFormError}</p>
              )}
            </form>
          )}
        </div>

        {/* Inventory Filter & Expand Bar */}
        <div className="px-5 py-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
          <div role="group" aria-label="Show bags" className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {(
              [
                { value: 'available', label: `Available (${activeStashEntries.length - stashTotals.expiredCount})` },
                {
                  value: 'use-soon',
                  label: `Use soon (${stashTotals.useSoonCount})`,
                },
                { value: 'room', label: 'Room' },
                { value: 'fridge', label: 'Fridge' },
                { value: 'freezer', label: 'Freezer' },
                { value: 'deep-freezer', label: 'Deep' },
                ...(stashTotals.expiredCount > 0 || stashFilter === 'expired'
                  ? [{ value: 'expired', label: `Expired (${stashTotals.expiredCount})` }]
                  : []),
              ] as Array<{ value: StashFilterMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStashFilter(tab.value)}
                aria-pressed={stashFilter === tab.value}
                className={`shrink-0 min-h-10 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  stashFilter === tab.value
                    ? 'bg-stone-800 border-stone-800 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
                    : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="shrink-0 flex items-center gap-2">
          {canSelectStash && !isStashSelectMode && filteredStashEntries.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setUsingStashId(null);
                setMovingStashId(null);
                setSelectedStashIds(new Set());
                setIsStashSelectMode(true);
              }}
              className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-full bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-bold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Select</span>
            </button>
          )}
          {filteredStashEntries.length > foldedLogLimit && (
            <button
              type="button"
              onClick={() => setIsStashTableExpanded((prev) => !prev)}
              aria-expanded={isStashTableExpanded}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700/80 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <span>{isStashTableExpanded ? 'Fold' : 'Expand'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isStashTableExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
          </div>
        </div>

        <StashBatchBar
          active={isStashSelectMode && canSelectStash}
          selected={selectedStashItems}
          selectableCount={filteredStashEntries.length}
          onSelectAll={() => {
            setSelectedStashIds(new Set(filteredStashEntries.map(({ item }) => item.id)));
            setIsStashTableExpanded(true);
          }}
          onClearSelection={() => setSelectedStashIds(new Set())}
          onDone={exitStashSelectMode}
          onHiddenChange={setHiddenStashIds}
          updateMilkStashItem={updateMilkStashItem}
          deleteMilkStashItem={deleteMilkStashItem}
          addRoutineRecord={addRoutineRecord}
          profileId={activeProfile?.id ?? null}
          defaultLoggedBy={formLoggedBy.trim() || defaultLoggedBy}
          todayDate={getCurrentDateStr}
          nowTime={getCurrentTimeStr}
          locationLabel={formatStorageLocationLabel}
        />

        {/* Inventory Table */}
        {filteredStashEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400">
            {stashFilter === 'history'
              ? 'No used or discarded batches yet.'
              : 'No milk in the stash. Pumps saved with a volume appear here, or add milk with the + button above.'}
          </div>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300 text-xs">
                {isStashSelectMode && canSelectStash && (
                  <li className="px-4 py-2 bg-stone-50/80 dark:bg-stone-800/50">
                    <label className="inline-flex items-center gap-2.5 min-h-9 text-xs font-bold text-stone-900 dark:text-white cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label="Select all bags"
                        checked={selectedStashItems.length > 0 && selectedStashItems.length === filteredStashEntries.length}
                        ref={(el) => {
                          if (el)
                            el.indeterminate =
                              selectedStashItems.length > 0 && selectedStashItems.length < filteredStashEntries.length;
                        }}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedStashIds(new Set(filteredStashEntries.map(({ item }) => item.id)));
                            setIsStashTableExpanded(true);
                          } else {
                            setSelectedStashIds(new Set());
                          }
                        }}
                        className="w-5 h-5 rounded border-stone-300 text-emerald-600 cursor-pointer"
                      />
                      <span>All {filteredStashEntries.length} bags in this list</span>
                    </label>
                  </li>
                )}
                {visibleStashRows.filter(({ item }) => !isPendingDelete(`stash:${item.id}`)).map(({ item, freshness }) => {
                  const isActive = item.status === 'available' || item.status === 'thawing';
                  const isUsing = usingStashId === item.id;
                  const isMoving = movingStashId === item.id;
                  const isSelecting = isStashSelectMode && canSelectStash;
                  const isPicked = isSelecting && selectedStashIds.has(item.id);
                  const batchLabel =
                    item.containerLabel ||
                    buildDefaultBatchLabel(inferContainerType(item), item.expressedDate, item.expressedTime);
                  const movedAt = item.lastMovedAt ?? item.movementHistory?.[item.movementHistory.length - 1]?.movedAt;
                  const iconBtn =
                    'w-9 h-9 inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 transition-colors cursor-pointer';

                  return (
                    <React.Fragment key={item.id}>
                      <li
                        onClick={isSelecting ? () => toggleStashSelected(item.id) : undefined}
                        aria-selected={isSelecting ? isPicked : undefined}
                        className={`px-4 py-2.5 flex items-center gap-3 transition-colors ${
                          isPicked
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                            : isUsing || isMoving
                              ? 'bg-stone-50/70 dark:bg-stone-800/40'
                              : ''
                        } ${isSelecting ? 'cursor-pointer' : ''}`}
                      >
                        {/* Left: tick box in select mode, otherwise the bag's actions */}
                        {isSelecting ? (
                          <span className="shrink-0" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${batchLabel}`}
                              checked={isPicked}
                              onChange={() => toggleStashSelected(item.id)}
                              className="w-5 h-5 rounded border-stone-300 text-emerald-600 cursor-pointer"
                            />
                          </span>
                        ) : (
                          <div className="shrink-0 w-[7.5rem] flex flex-col gap-1.5">
                            {isActive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMovingStashId(null);
                                  if (!isUsing) {
                                    setUseDate(getCurrentDateStr());
                                    setUseTime(getCurrentTimeStr());
                                    setUseLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
                                    setUseAmountMl(String(item.remainingVolumeMl));
                                  }
                                  setUsingStashId(isUsing ? null : item.id);
                                }}
                                aria-expanded={isUsing}
                                className={`h-9 w-full text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                                  isUsing
                                    ? 'text-white bg-emerald-600 border-emerald-600'
                                    : 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border-emerald-200 dark:border-emerald-800'
                                }`}
                              >
                                Use
                              </button>
                            )}
                            <div className="flex items-center gap-1.5">
                              {isActive && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUsingStashId(null);
                                    if (!isMoving) {
                                      setMoveDate(getCurrentDateStr());
                                      setMoveTime(getCurrentTimeStr());
                                      setMoveLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
                                    }
                                    setMovingStashId(isMoving ? null : item.id);
                                  }}
                                  aria-expanded={isMoving}
                                  className={`${iconBtn} ${
                                    isMoving
                                      ? 'text-sky-700 dark:text-sky-300 border-sky-400'
                                      : 'text-stone-500 hover:text-stone-900 dark:hover:text-white hover:border-sky-400'
                                  }`}
                                  title="Move or thaw"
                                  aria-label="Move or thaw this bag"
                                >
                                  <ArrowRightLeft className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => runWithEditAuth(() => openEditStash(item))}
                                className={`${iconBtn} text-stone-500 hover:text-stone-900 dark:hover:text-white`}
                                title="Edit bag"
                                aria-label="Edit bag"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (usingStashId === item.id) setUsingStashId(null);
                                  if (movingStashId === item.id) setMovingStashId(null);
                                  deleteWithUndo(`stash:${item.id}`, `${item.remainingVolumeMl} mL bag`, () =>
                                    void deleteMilkStashItem(item.id)
                                  );
                                }}
                                className={`${iconBtn} text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300`}
                                title="Delete bag"
                                aria-label="Delete bag"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Right: what the bag is, laid out like a Records row */}
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span className="flex items-baseline justify-between gap-2 min-w-0">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white truncate">
                              {formatStorageLocationLabel(item.location)}
                              {item.status === 'thawing' ? ' · thawing' : ''}
                            </span>
                            <span className="font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">
                              {item.remainingVolumeMl} mL
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5 text-xs min-w-0">
                            {item.notes && <RemarkTooltipCell remark={item.notes} label="Notes" />}
                            {isActive ? (
                              <span
                                className={`truncate font-semibold ${
                                  freshness.state === 'expired'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : freshness.state === 'use-soon'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                                title={freshness.formulaSummary}
                              >
                                {freshness.label}
                                <span className="font-normal text-stone-500 dark:text-stone-400"> · {freshness.detail}</span>
                              </span>
                            ) : (
                              <span className="truncate font-semibold text-stone-500 dark:text-stone-400">
                                {item.status === 'used' ? 'Used' : 'Discarded'}
                                {item.usedAt ? ` · ${formatCompactTimestamp(item.usedAt)}` : ''}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {[
                              `${formatDateWords(item.expressedDate)}${item.expressedTime ? ` ${item.expressedTime.slice(0, 5)}` : ''}`,
                              item.loggedBy || null,
                              item.remainingVolumeMl !== item.initialVolumeMl ? `${item.initialVolumeMl} mL at first` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                            {batchLabel} · {getContainerTypeMeta(inferContainerType(item)).label} ×{item.containerCount ?? 1}
                            {item.sourceMethod ? ` · ${item.sourceMethod === 'hand' ? 'Hand' : 'Pump'}` : ''}
                            {movedAt
                              ? ` · moved ${formatCompactTimestamp(movedAt)}${
                                  (item.movementHistory?.length ?? 0) > 1 ? ` (${item.movementHistory?.length} times)` : ''
                                }`
                              : ''}
                          </span>
                        </div>
                      </li>

                      {/* Inline Use / Deduct Bar */}
                      {isUsing && !isSelecting && (
                        <li className="bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                  Use:
                                </span>
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number" inputMode="decimal"
                                    min="0.1"
                                    step="0.1"
                                    max={item.remainingVolumeMl}
                                    value={useAmountMl}
                                    onChange={(e) => setUseAmountMl(e.target.value)}
                                    className="w-18 px-2 py-1 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <span className="text-[0.6875rem] text-stone-500">
                                    / {item.remainingVolumeMl} mL
                                  </span>
                                </div>
                                <input
                                  type="date"
                                  aria-label="Use date"
                                  value={useDate}
                                  onChange={(e) => setUseDate(e.target.value)}
                                  className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                />
                                <input
                                  type="time"
                                  aria-label="Use time"
                                  value={useTime}
                                  onChange={(e) => setUseTime(e.target.value)}
                                  className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                />
                                <input
                                  type="text"
                                  aria-label="Caregiver"
                                  value={useLoggedBy}
                                  onChange={(e) => setUseLoggedBy(e.target.value)}
                                  placeholder={defaultLoggedBy}
                                  className="w-22 px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                />
                                <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={useAlsoLogRoutine}
                                    onChange={(e) => setUseAlsoLogRoutine(e.target.checked)}
                                    className="rounded border-stone-300 text-emerald-600"
                                  />
                                  <span>Log EBM to Routine</span>
                                </label>
                              </div>
                              <StartAheadHint
                                date={useDate}
                                time={useTime}
                                onStart={(d, t) => {
                                  setUseDate(d);
                                  setUseTime(t);
                                }}
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleDiscardStash(item)}
                                  disabled={isAhead(useDate, useTime)}
                                  className="disabled:opacity-40 disabled:cursor-not-allowed px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 rounded-lg cursor-pointer"
                                >
                                  Mark Discarded
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setUsingStashId(null)}
                                  className="px-2.5 py-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmUseStash(item)}
                                  disabled={isAhead(useDate, useTime)}
                                  className="disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                                >
                                  Confirm Use
                                </button>
                              </div>
                            </div>
                          </div>
                        </li>
                      )}

                      {/* Inline Move / Thaw Bar with editable Movement Timestamp & Logged By */}
                      {isMoving && !isSelecting && (
                        <li className="bg-sky-50/50 dark:bg-sky-950/20 px-4 py-3">
                          <div>
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                    Movement time:
                                  </span>
                                  <input
                                    type="date"
                                    aria-label="Movement date"
                                    value={moveDate}
                                    onChange={(e) => setMoveDate(e.target.value)}
                                    className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <input
                                    type="time"
                                    aria-label="Movement time"
                                    value={moveTime}
                                    onChange={(e) => setMoveTime(e.target.value)}
                                    className="px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                  />
                                  <label className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
                                    <span>By</span>
                                    <input
                                      type="text"
                                      value={moveLoggedBy}
                                      onChange={(e) => setMoveLoggedBy(e.target.value)}
                                      placeholder={defaultLoggedBy}
                                      className="w-22 px-2 py-1 text-xs font-normal bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white"
                                    />
                                  </label>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setMovingStashId(null)}
                                  className="px-2.5 py-1 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                                >
                                  Close
                                </button>
                              </div>

                              <StartAheadHint
                                date={moveDate}
                                time={moveTime}
                                onStart={(d, t) => {
                                  setMoveDate(d);
                                  setMoveTime(t);
                                }}
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                                  Move batch to:
                                </span>
                                {APP_CONFIG.breastfeeding.stashLocations.map((loc) => {
                                  const isCurrent = item.location === loc.value;
                                  const isFrozen =
                                    item.location === 'freezer' ||
                                    item.location === 'deep-freezer';
                                  const willThawFridge = isFrozen && loc.value === 'fridge';
                                  const willThawRoom = isFrozen && loc.value === 'room';
                                  return (
                                    <button
                                      key={loc.value}
                                      type="button"
                                      disabled={isCurrent || isAhead(moveDate, moveTime)}
                                      onClick={() => void handleMoveStashLocation(item, loc.value)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-sky-400 text-stone-800 dark:text-stone-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      {willThawFridge
                                        ? `Thaw in Fridge (${formatShortDurationLimit(milkFreshnessConfig.rules.thawedInFridge.maxHours)})`
                                        : willThawRoom
                                          ? `Thaw at Room (${formatShortDurationLimit(milkFreshnessConfig.rules.thawedAtRoom.maxHours)})`
                                          : loc.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </li>
                      )}
                    </React.Fragment>
                  );
                })}
          </ul>
        )}

        {filteredStashEntries.length > foldedLogLimit && !isStashTableExpanded && (
          <button
            type="button"
            onClick={() => setIsStashTableExpanded(true)}
            className="w-full py-2.5 px-4 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              Expand all {filteredStashEntries.length} batches (+
              {filteredStashEntries.length - foldedLogLimit} more)
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
          </>
        )}
      </div>
    </>
  );
};
