import { START_AHEAD_ERROR, isAhead } from '../../../utils/timeChecks';
import React, { useMemo, useState } from 'react';
import type {
  ExpressionMethod,
  MilkContainerType,
  MilkStashItem,
  MilkStashLocation,
  MilkStashMovement,
} from '../../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';
import { parseMl, roundMl } from '../../../utils/mlAmount';
import {
  formatStorageLocationLabel,
  inferContainerType,
  buildDefaultBatchLabel,
  computeStashFreshness,
  type StashFilterMode,
} from './nursingHelpers';

export interface UseNursingStashInput {
  activeMilkStashItems: MilkStashItem[];
  activeProfile: import("../../../types").ChildProfile | undefined;
  addMilkStashItem: (item: Omit<MilkStashItem, 'id' | 'profileId'>) => Promise<{
        item?: MilkStashItem;
        error?: string;
    }>;
  addRoutineRecord: (input: import("../../../types").NewRoutineRecordInput) => Promise<{
        record: import("../../../types").RoutineRecord | null;
        error?: string;
    }>;
  defaultLoggedBy: string;
  formLoggedBy: string;
  milkFreshnessConfig: import("../../../types").MilkFreshnessConfig;
  nowMs: number;
  updateMilkStashItem: (id: string, updates: Partial<MilkStashItem>) => Promise<{
        error?: string;
    }>;
}

/** Milk stash of the Nursing screen: filter, totals and bag actions. Moved unchanged from BreastfeedingView. */
export function useNursingStash({
  activeMilkStashItems,
  activeProfile,
  addMilkStashItem,
  addRoutineRecord,
  defaultLoggedBy,
  formLoggedBy,
  milkFreshnessConfig,
  nowMs,
  updateMilkStashItem,
}: UseNursingStashInput) {
  // =========================================================================
  // Breastmilk Storage & Inventory State & Derived Analytics
  // =========================================================================
  const [stashFilter, setStashFilter] = useState<StashFilterMode>('available');
  const [isStashTableExpanded, setIsStashTableExpanded] = useState<boolean>(false);
  const [isStashFormOpen, setIsStashFormOpen] = useState<boolean>(false);
  const [editingStashId, setEditingStashId] = useState<string | null>(null);
  const [editingStashOriginalLocation, setEditingStashOriginalLocation] =
    useState<MilkStashLocation | null>(null);
  const [stashDate, setStashDate] = useState<string>(getCurrentDateStr);
  const [stashTime, setStashTime] = useState<string>(getCurrentTimeStr);
  const [stashVolumeMl, setStashVolumeMl] = useState<string>('120');
  const [stashContainerCount, setStashContainerCount] = useState<string>('1');
  const [stashContainerType, setStashContainerType] = useState<MilkContainerType>('bottle');
  const [stashContainerLabel, setStashContainerLabel] = useState<string>(() =>
    buildDefaultBatchLabel('bottle', getCurrentDateStr(), getCurrentTimeStr())
  );
  const [isStashLabelOverridden, setIsStashLabelOverridden] = useState<boolean>(false);
  const [stashLocation, setStashLocation] = useState<MilkStashLocation>('fridge');
  const [stashMoveDate, setStashMoveDate] = useState<string>(getCurrentDateStr);
  const [stashMoveTime, setStashMoveTime] = useState<string>(getCurrentTimeStr);
  const [stashMethod, setStashMethod] = useState<ExpressionMethod>('pump');
  const [stashLoggedBy, setStashLoggedBy] = useState<string>(defaultLoggedBy);
  const [stashNotes, setStashNotes] = useState<string>('');
  const [stashFormError, setStashFormError] = useState<string | null>(null);
  const [isSavingStash, setIsSavingStash] = useState<boolean>(false);

  // Inline Use / Deduct & Move controls per stash row
  const [usingStashId, setUsingStashId] = useState<string | null>(null);
  const [useAmountMl, setUseAmountMl] = useState<string>('');
  const [useDate, setUseDate] = useState<string>(getCurrentDateStr);
  const [useTime, setUseTime] = useState<string>(getCurrentTimeStr);
  const [useLoggedBy, setUseLoggedBy] = useState<string>(defaultLoggedBy);
  const [useAlsoLogRoutine, setUseAlsoLogRoutine] = useState<boolean>(true);
  const [movingStashId, setMovingStashId] = useState<string | null>(null);
  const [moveDate, setMoveDate] = useState<string>(getCurrentDateStr);
  const [moveTime, setMoveTime] = useState<string>(getCurrentTimeStr);
  const [moveLoggedBy, setMoveLoggedBy] = useState<string>(defaultLoggedBy);
  // Select mode: tick several bags and apply one action to all (StashBatchBar).
  const [isStashSelectMode, setIsStashSelectMode] = useState<boolean>(false);
  const [selectedStashIds, setSelectedStashIds] = useState<Set<string>>(() => new Set());
  const [hiddenStashIds, setHiddenStashIds] = useState<Set<string>>(() => new Set());

  const editingStashItem = useMemo(
    () => (editingStashId ? activeMilkStashItems.find((i) => i.id === editingStashId) ?? null : null),
    [editingStashId, activeMilkStashItems]
  );

  // Keep batch label auto-synced to type_time unless manually overridden
  const syncAutoBatchLabel = (
    nextType: MilkContainerType,
    nextDate: string,
    nextTime: string,
    overridden = isStashLabelOverridden
  ) => {
    if (!overridden) {
      setStashContainerLabel(buildDefaultBatchLabel(nextType, nextDate, nextTime));
    }
  };

  const enrichedStash = useMemo(() => {
    return activeMilkStashItems.map((item) => ({
      item,
      freshness: computeStashFreshness(item, nowMs, milkFreshnessConfig),
    }));
  }, [activeMilkStashItems, nowMs, milkFreshnessConfig]);

  const activeStashEntries = useMemo(
    () =>
      enrichedStash
        .filter(({ item }) => item.status === 'available' || item.status === 'thawing')
        .sort((a, b) => a.freshness.expiresAtMs - b.freshness.expiresAtMs), // FIFO by earliest expiry!
    [enrichedStash]
  );

  const historyStashEntries = useMemo(
    () =>
      enrichedStash
        .filter(({ item }) => item.status === 'used' || item.status === 'discarded')
        .sort((a, b) =>
          (b.item.usedAt ?? `${b.item.expressedDate}T${b.item.expressedTime}`).localeCompare(
            a.item.usedAt ?? `${a.item.expressedDate}T${a.item.expressedTime}`
          )
        ),
    [enrichedStash]
  );

  const stashTotals = useMemo(() => {
    const byLoc: Record<MilkStashLocation, { ml: number; count: number; thawingCount: number }> = {
      room: { ml: 0, count: 0, thawingCount: 0 },
      fridge: { ml: 0, count: 0, thawingCount: 0 },
      freezer: { ml: 0, count: 0, thawingCount: 0 },
      'deep-freezer': { ml: 0, count: 0, thawingCount: 0 },
    };
    let totalMl = 0;
    let totalContainers = 0;
    let useSoonCount = 0;
    let expiredCount = 0;

    for (const { item, freshness } of activeStashEntries) {
      const vol = Math.max(0, item.remainingVolumeMl);
      const cnt = Math.max(1, item.containerCount ?? 1);
      // Expired milk is counted on its own, so the places always add up to the total.
      if (freshness.state === 'expired') {
        expiredCount += 1;
        continue;
      }
      byLoc[item.location].ml = roundMl(byLoc[item.location].ml + vol);
      byLoc[item.location].count += cnt;
      if (item.status === 'thawing' || freshness.isThawed) {
        byLoc[item.location].thawingCount += 1;
      }
      totalMl = roundMl(totalMl + vol);
      totalContainers += cnt;
      if (freshness.state === 'use-soon') useSoonCount += 1;
    }

    return { byLoc, totalMl, totalContainers, useSoonCount, expiredCount };
  }, [activeStashEntries]);

  const filteredStashEntries = useMemo(() => {
    if (stashFilter === 'history') return historyStashEntries;
    // Bags waiting in a batch action's undo window are hidden.
    const activeShown =
      hiddenStashIds.size > 0
        ? activeStashEntries.filter(({ item }) => !hiddenStashIds.has(item.id))
        : activeStashEntries;
    // Milk past its storage time has a list of its own, so it is never offered among the rest.
    if (stashFilter === 'expired') return activeShown.filter(({ freshness }) => freshness.state === 'expired');
    const usable = activeShown.filter(({ freshness }) => freshness.state !== 'expired');
    if (stashFilter === 'available') return usable;
    if (stashFilter === 'use-soon') return usable.filter(({ freshness }) => freshness.state === 'use-soon');
    return usable.filter(({ item }) => item.location === stashFilter);
  }, [stashFilter, activeStashEntries, historyStashEntries, hiddenStashIds]);

  const canSelectStash = stashFilter !== 'history';
  const selectedStashItems = useMemo(
    () =>
      canSelectStash
        ? filteredStashEntries.filter(({ item }) => selectedStashIds.has(item.id)).map(({ item }) => item)
        : [],
    [canSelectStash, filteredStashEntries, selectedStashIds]
  );
  const toggleStashSelected = (id: string) =>
    setSelectedStashIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const exitStashSelectMode = () => {
    setIsStashSelectMode(false);
    setSelectedStashIds(new Set());
  };

  const resetStashForm = () => {
    const today = getCurrentDateStr();
    const nowT = getCurrentTimeStr();
    const defaultType: MilkContainerType = 'bottle';
    setEditingStashId(null);
    setEditingStashOriginalLocation(null);
    setStashDate(today);
    setStashTime(nowT);
    setStashVolumeMl('120');
    setStashContainerCount('1');
    setStashContainerType(defaultType);
    setStashContainerLabel(buildDefaultBatchLabel(defaultType, today, nowT));
    setIsStashLabelOverridden(false);
    setStashLocation('fridge');
    setStashMoveDate(today);
    setStashMoveTime(nowT);
    setStashMethod('pump');
    setStashLoggedBy(formLoggedBy.trim() || defaultLoggedBy);
    setStashNotes('');
    setStashFormError(null);
  };

  const openEditStash = (item: MilkStashItem) => {
    const inferredType = inferContainerType(item);
    const autoLabel = buildDefaultBatchLabel(inferredType, item.expressedDate, item.expressedTime);
    const existingLabel = item.containerLabel?.trim() || autoLabel;
    setEditingStashId(item.id);
    setEditingStashOriginalLocation(item.location);
    setStashDate(item.expressedDate);
    setStashTime(item.expressedTime);
    setStashVolumeMl(String(item.remainingVolumeMl));
    setStashContainerCount(String(item.containerCount ?? 1));
    setStashContainerType(inferredType);
    setStashContainerLabel(existingLabel);
    setIsStashLabelOverridden(existingLabel !== autoLabel);
    setStashLocation(item.location);
    setStashMoveDate(getCurrentDateStr());
    setStashMoveTime(getCurrentTimeStr());
    setStashMethod(item.sourceMethod || 'pump');
    setStashLoggedBy(item.loggedBy || defaultLoggedBy);
    setStashNotes(item.notes || '');
    setStashFormError(null);
    setIsStashFormOpen(true);
  };

  const handleSaveStashBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setStashFormError(null);
    const vol = parseMl(stashVolumeMl) ?? 0;
    const cnt = Math.max(1, Math.round(parseFloat(stashContainerCount) || 1));
    if (vol <= 0) {
      setStashFormError('Enter a volume greater than 0 mL.');
      return;
    }

    const moved = Boolean(editingStashId && editingStashOriginalLocation && editingStashOriginalLocation !== stashLocation);
    if (isAhead(stashDate, stashTime) || (moved && isAhead(stashMoveDate, stashMoveTime))) {
      setStashFormError(START_AHEAD_ERROR);
      return;
    }

    const safeDate = stashDate || getCurrentDateStr();
    const safeTime = stashTime || getCurrentTimeStr();
    const resolvedLabel =
      stashContainerLabel.trim() || buildDefaultBatchLabel(stashContainerType, safeDate, safeTime);
    const resolvedLogger = stashLoggedBy.trim() || defaultLoggedBy;

    setIsSavingStash(true);
    try {
      if (editingStashId) {
        const updates: Partial<Omit<MilkStashItem, 'id' | 'profileId'>> = {
          expressedDate: safeDate,
          expressedTime: safeTime,
          remainingVolumeMl: vol,
          containerCount: cnt,
          containerType: stashContainerType,
          containerLabel: resolvedLabel,
          location: stashLocation,
          sourceMethod: stashMethod,
          loggedBy: resolvedLogger,
          notes: stashNotes.trim() || undefined,
        };

        // If location changed during edit, append a movement record with user-editable timestamp
        if (editingStashOriginalLocation && editingStashOriginalLocation !== stashLocation) {
          const movedAt = `${stashMoveDate || getCurrentDateStr()}T${stashMoveTime || getCurrentTimeStr()}`;
          const movingFromFrozenToNonFrozen =
            (editingStashOriginalLocation === 'freezer' ||
              editingStashOriginalLocation === 'deep-freezer') &&
            (stashLocation === 'fridge' || stashLocation === 'room');
          const newMovement: MilkStashMovement = {
            id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            fromLocation: editingStashOriginalLocation,
            toLocation: stashLocation,
            movedAt,
            loggedBy: resolvedLogger,
          };
          updates.movementHistory = [...(editingStashItem?.movementHistory ?? []), newMovement];
          updates.lastMovedAt = movedAt;
          if (movingFromFrozenToNonFrozen) {
            updates.status = 'thawing';
            updates.thawedAt = movedAt;
          } else if (editingStashItem?.status === 'thawing') {
            updates.status = 'available';
          }
        }

        const res = await updateMilkStashItem(editingStashId, updates);
        if (res.error) {
          setStashFormError(res.error);
          return;
        }
      } else {
        const res = await addMilkStashItem({
          expressedDate: safeDate,
          expressedTime: safeTime,
          initialVolumeMl: vol,
          remainingVolumeMl: vol,
          containerCount: cnt,
          containerType: stashContainerType,
          containerLabel: resolvedLabel,
          location: stashLocation,
          status: 'available',
          sourceMethod: stashMethod,
          loggedBy: resolvedLogger,
          notes: stashNotes.trim() || undefined,
        });
        if (res.error) {
          setStashFormError(res.error);
          return;
        }
      }
      resetStashForm();
      setIsStashFormOpen(false);
    } finally {
      setIsSavingStash(false);
    }
  };

  const handleConfirmUseStash = async (item: MilkStashItem) => {
    if (isAhead(useDate, useTime)) return;
    const deductMl = Math.min(
      item.remainingVolumeMl,
      Math.max(0.1, parseMl(useAmountMl) ?? item.remainingVolumeMl)
    );
    const nextRemaining = Math.max(0, roundMl(item.remainingVolumeMl - deductMl));
    const isFullyUsed = nextRemaining <= 0;
    const safeUseDate = useDate || getCurrentDateStr();
    const safeUseTime = useTime || getCurrentTimeStr();
    const usedTimestamp = `${safeUseDate}T${safeUseTime}`;
    const resolvedLogger = useLoggedBy.trim() || defaultLoggedBy;

    await updateMilkStashItem(item.id, {
      remainingVolumeMl: nextRemaining,
      status: isFullyUsed ? 'used' : item.status,
      usedAt: isFullyUsed ? usedTimestamp : item.usedAt,
    });

    if (useAlsoLogRoutine) {
      await addRoutineRecord({
        profile_id: activeProfile?.id ?? null,
        date: safeUseDate,
        time: safeUseTime,
        emb_mL: deductMl,
        feeding_method: 'bottle',
        name: resolvedLogger,
        remark: `From ${formatStorageLocationLabel(item.location)} stash (${item.containerLabel || item.expressedDate})`,
      });
    }

    setUsingStashId(null);
    setUseAmountMl('');
  };

  const handleMoveStashLocation = async (item: MilkStashItem, targetLoc: MilkStashLocation) => {
    if (item.location === targetLoc || isAhead(moveDate, moveTime)) return;
    const movingFromFrozenToNonFrozen =
      (item.location === 'freezer' || item.location === 'deep-freezer') &&
      (targetLoc === 'fridge' || targetLoc === 'room');
    const movedAt = `${moveDate || getCurrentDateStr()}T${moveTime || getCurrentTimeStr()}`;
    const resolvedLogger = moveLoggedBy.trim() || defaultLoggedBy;
    const newMovement: MilkStashMovement = {
      id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fromLocation: item.location,
      toLocation: targetLoc,
      movedAt,
      loggedBy: resolvedLogger,
    };

    await updateMilkStashItem(item.id, {
      location: targetLoc,
      status: movingFromFrozenToNonFrozen ? 'thawing' : 'available',
      thawedAt: movingFromFrozenToNonFrozen ? movedAt : item.thawedAt,
      lastMovedAt: movedAt,
      movementHistory: [...(item.movementHistory ?? []), newMovement],
    });
    setMovingStashId(null);
  };

  const handleDiscardStash = async (item: MilkStashItem) => {
    if (isAhead(useDate, useTime)) return;
    const safeUseDate = useDate || getCurrentDateStr();
    const safeUseTime = useTime || getCurrentTimeStr();
    await updateMilkStashItem(item.id, {
      status: 'discarded',
      usedAt: `${safeUseDate}T${safeUseTime}`,
    });
    setUsingStashId(null);
  };

  return {
    activeStashEntries,
    canSelectStash,
    editingStashId,
    editingStashItem,
    editingStashOriginalLocation,
    exitStashSelectMode,
    filteredStashEntries,
    handleConfirmUseStash,
    handleDiscardStash,
    handleMoveStashLocation,
    handleSaveStashBatch,
    isSavingStash,
    isStashFormOpen,
    isStashLabelOverridden,
    isStashSelectMode,
    isStashTableExpanded,
    moveDate,
    moveLoggedBy,
    moveTime,
    movingStashId,
    openEditStash,
    resetStashForm,
    selectedStashIds,
    selectedStashItems,
    setHiddenStashIds,
    setIsStashFormOpen,
    setIsStashLabelOverridden,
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
    useAlsoLogRoutine,
    useAmountMl,
    useDate,
    useLoggedBy,
    useTime,
    usingStashId,
  };
}
