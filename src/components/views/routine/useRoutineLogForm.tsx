import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { LogSheetMode } from '../RoutineView';
import { APP_CONFIG } from '../../../appConfig';
import {
  DEFAULT_DIAPER_LOAD,
  detectDefaultFeedingMethod,
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  getRoutineRecordDate,
  normalizeDiaperLoad,
  normalizeFeedingMethod,
  normalizeRoutineTimeHHMM,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../../utils/careInterpreter';
import { readTimer } from '../../../lib/sleepTimerStore';
import { noteBabyUp, type UpEventKind } from '../../../lib/wakePrompt';
import { readFeedTimer } from '../../../lib/feedTimerStore';
import { ROUTINE_LOG_OPENS } from './RoutineLogToggle';
import { requestQuickLog, takeRepeatRequest, takeTimerRequest, useQuickLogIntent } from '../../../lib/quickLogIntent';
import { type DataKind } from '../../../lib/dataKinds';
import { confirmDelete } from '../../../lib/deleteConfirm';
import { scrollAppToTop } from '../../../utils/appScroll';
import { emptyMealDraft, mealDraftToPayload, type MealDraft } from './MealFields';
import { type FeedPart } from '../../../lib/feedingStage';
import { useFeedCourseDoses, useFeedDoseLinks } from './FeedCourseDoses';
import type { RoutineRecord } from '../../../types';
import {
  getLocalTodayDateStr as getCurrentDateStr,
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';
import { formatDayLabel } from '../../../utils/dayLabel';
import { DIAPER_AHEAD_ERROR, START_AHEAD_ERROR, isAhead } from '../../../utils/timeChecks';
import { parseMl, roundMl } from '../../../utils/mlAmount';
import { splitTextureRemark, stoolTextureOf, stoolWords } from '../../../utils/stoolTexture';
import { takeFromStash, wasPumpedFresh, type StashTake } from '../../../utils/stashTake';
import { holdsStool } from '../../common/StoolTextureChips';
import { splitFeedDiaper } from '../../../lib/diaperLinks';
import { milkPartFor, type MilkPart } from '../../../utils/milkPart';
import { isStashUsableAt, parseLocalDateTimeMs } from '../../../utils/stashFreshness';

export interface UseRoutineLogFormInput {
  activeBreastfeedingSessions: import("../../../types").BreastfeedingSession[];
  activeMilkStashItems: import("../../../types").MilkStashItem[];
  activeProfile: import("../../../types").ChildProfile | undefined;
  addRoutineRecord: (input: import("../../../types").NewRoutineRecordInput) => Promise<{
        record: RoutineRecord | null;
        error?: string;
    }>;
  diaper: string;
  diaperLoad: string;
  diaperTime: string;
  ebmMl: string;
  editRoutineRecord: (id: number, updates: import("../../../types").NewRoutineRecordInput) => Promise<{
        record: RoutineRecord | null;
        error?: string;
    }>;
  editingRoutineId: number | null;
  feedDurationMin: string;
  feedTimer: import("./FeedTimer").FeedTimer;
  feeding: import("../../../lib/feedingStage").FeedingStageState;
  feedingMethod: string;
  formulaMl: string;
  hiddenMilkRef: React.RefObject<{
        ebm: string;
        formula: string;
    }>;
  isEditUnlocked: boolean;
  latestRoutineRecord: RoutineRecord;
  logSheetMode: LogSheetMode | null;
  loggedBy: string;
  mealDraft: MealDraft;
  mealOn: boolean;
  meals: import("../../../hooks/useCareTable").CareTableState<import("../../../types").MealRecord>;
  mealsOffered: boolean;
  methodTouched: boolean;
  milkFreshnessConfig: import("../../../types").MilkFreshnessConfig;
  profileRoutineRecords: RoutineRecord[];
  routineDate: string;
  routineRemark: string;
  routineTime: string;
  setDiaper: React.Dispatch<React.SetStateAction<string>>;
  setDiaperLoad: React.Dispatch<React.SetStateAction<string>>;
  setDiaperTime: React.Dispatch<React.SetStateAction<string>>;
  setEbmMl: React.Dispatch<React.SetStateAction<string>>;
  setEditingRoutineId: React.Dispatch<React.SetStateAction<number | null>>;
  setFeedDurationMin: React.Dispatch<React.SetStateAction<string>>;
  setFeedingMethod: React.Dispatch<React.SetStateAction<string>>;
  setFormulaMl: React.Dispatch<React.SetStateAction<string>>;
  setIsSavingRoutine: React.Dispatch<React.SetStateAction<boolean>>;
  setLogSheetMode: React.Dispatch<React.SetStateAction<LogSheetMode | null>>;
  setLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setMealDraft: React.Dispatch<React.SetStateAction<MealDraft>>;
  setMealOn: React.Dispatch<React.SetStateAction<boolean>>;
  setMethodTouched: React.Dispatch<React.SetStateAction<boolean>>;
  lastFeedMl: { ebm: number | null; formula: number | null };
  setMilkPartChoice: React.Dispatch<React.SetStateAction<MilkPart | null>>;
  setPendingAuthRecord: React.Dispatch<React.SetStateAction<RoutineRecord | null>>;
  setRetrieveNotice: React.Dispatch<React.SetStateAction<string | null>>;
  setRoutineDate: React.Dispatch<React.SetStateAction<string>>;
  setRoutineError: React.Dispatch<React.SetStateAction<string | null>>;
  setRoutineRemark: React.Dispatch<React.SetStateAction<string>>;
  setRoutineTime: React.Dispatch<React.SetStateAction<string>>;
  setStashItemId: React.Dispatch<React.SetStateAction<string>>;
  setStool: React.Dispatch<React.SetStateAction<string>>;
  setStoolTexture: React.Dispatch<React.SetStateAction<string>>;
  stashItemId: string;
  stool: string;
  stoolTexture: string;
  updateMilkStashItem: (id: string, updates: Partial<import("../../../types").MilkStashItem>) => Promise<{
        error?: string;
    }>;
}

/** `stashItemId` when the person said the milk is not from the stash ('' = the oldest bottles, by themselves). */
export const NOT_FROM_STASH = 'none';

/** Routine log form: clash check, reset, repeat last, edit, milk stash lines, saving, and which kinds the log sheet shows. Moved unchanged from RoutineView. */
export function useRoutineLogForm({
  activeBreastfeedingSessions,
  activeMilkStashItems,
  activeProfile,
  addRoutineRecord,
  diaper,
  diaperLoad,
  diaperTime,
  ebmMl,
  editRoutineRecord,
  editingRoutineId,
  feedDurationMin,
  feedTimer,
  feeding,
  feedingMethod,
  formulaMl,
  hiddenMilkRef,
  isEditUnlocked,
  latestRoutineRecord,
  logSheetMode,
  loggedBy,
  mealDraft,
  mealOn,
  meals,
  mealsOffered,
  methodTouched,
  milkFreshnessConfig,
  profileRoutineRecords,
  routineDate,
  routineRemark,
  routineTime,
  setDiaper,
  setDiaperLoad,
  setDiaperTime,
  setEbmMl,
  setEditingRoutineId,
  setFeedDurationMin,
  setFeedingMethod,
  setFormulaMl,
  setIsSavingRoutine,
  setLogSheetMode,
  setLoggedBy,
  setMealDraft,
  setMealOn,
  setMethodTouched,
  lastFeedMl,
  setMilkPartChoice,
  setPendingAuthRecord,
  setRetrieveNotice,
  setRoutineDate,
  setRoutineError,
  setRoutineRemark,
  setRoutineTime,
  setStashItemId,
  setStool,
  setStoolTexture,
  stashItemId,
  stool,
  stoolTexture,
  updateMilkStashItem,
}: UseRoutineLogFormInput) {
  // Detect potentially duplicated or conflicting routine entry strictly by Date & Time
  const dateTimeCollision = useMemo<{
    level: 'duplicate' | 'conflict';
    existing: RoutineRecord;
    summary: string;
  } | null>(() => {
    const cleanDate = routineDate.trim().slice(0, 10);
    if (!cleanDate) return null;
    const cleanTime = normalizeRoutineTimeHHMM(routineTime);

    const parsedEbm = parseMl(ebmMl);
    const parsedFormula = parseMl(formulaMl);
    const parsedDuration = feedDurationMin.trim() !== '' ? parseInt(feedDurationMin, 10) : null;
    const cleanMethod = normalizeFeedingMethod(feedingMethod);
    const cleanDiaper = diaper.trim().toLowerCase();
    const cleanStool = normalizeStoolValue(stool).toLowerCase();
    const loadCount = parseDiaperLoadCount(diaperLoad, 1);
    const loadChanged = loadCount !== 1;
    const effectiveLoad = cleanDiaper || cleanStool || loadChanged ? loadCount : null;
    const cleanRemark = routineRemark.trim().toLowerCase();

    const hasEnteredData =
      parsedEbm !== null ||
      parsedFormula !== null ||
      parsedDuration !== null ||
      cleanMethod !== '' ||
      cleanDiaper !== '' ||
      cleanStool !== '' ||
      loadChanged ||
      cleanRemark !== '';

    for (const rec of profileRoutineRecords) {
      if (editingRoutineId !== null && rec.id === editingRoutineId) continue;
      const recDate = getRoutineRecordDate(rec);
      if (recDate !== cleanDate) continue;

      const recTime = normalizeRoutineTimeHHMM(rec.time);
      if (cleanTime !== recTime) continue;

      const recMethod = normalizeFeedingMethod(rec.feeding_method);
      const recDiaper = (rec.diaper || '').trim().toLowerCase();
      const recStool = normalizeStoolValue(rec.stool).toLowerCase();
      const recRemark = splitTextureRemark(rec.remark).rest.trim().toLowerCase();

      const summaryParts: string[] = [recDate];
      if (recTime) summaryParts.push(recTime);
      if (rec.emb_mL !== null) summaryParts.push(`EBM ${rec.emb_mL} mL`);
      if (rec.formula_mL !== null) summaryParts.push(`Formula ${rec.formula_mL} mL`);
      if (rec.feed_duration_min !== null) summaryParts.push(`${rec.feed_duration_min} min`);
      if (rec.feeding_method) summaryParts.push(formatFeedingMethodLabel(rec.feeding_method));
      if (rec.diaper) summaryParts.push(rec.diaper);
      if (rec['diaper load'] !== null) summaryParts.push(formatDiaperLoadText(rec['diaper load']));
      if (stoolWords(rec)) summaryParts.push(`Stool ${stoolWords(rec)}`);

      const allMatch =
        hasEnteredData &&
        parsedEbm === rec.emb_mL &&
        parsedFormula === rec.formula_mL &&
        parsedDuration === rec.feed_duration_min &&
        cleanMethod === recMethod &&
        cleanDiaper === recDiaper &&
        effectiveLoad === rec['diaper load'] &&
        cleanStool === recStool &&
        stoolTexture === stoolTextureOf(rec) &&
        cleanRemark === recRemark;

      return {
        level: allMatch ? 'duplicate' : 'conflict',
        existing: rec,
        summary: summaryParts.join(' · '),
      };
    }

    return null;
  }, [
    routineDate,
    routineTime,
    ebmMl,
    formulaMl,
    feedDurationMin,
    feedingMethod,
    diaper,
    diaperLoad,
    stool,
    stoolTexture,
    routineRemark,
    profileRoutineRecords,
    editingRoutineId,
  ]);

  /** The saved feed the timer carries on with (Resume), while it is still there. */
  const resumedRow = feedTimer.resumeOf !== undefined ? profileRoutineRecords.find((r) => r.id === feedTimer.resumeOf) ?? null : null;
  /** The form shows the feed being timed: a new one, or the resumed one. */
  const timerOnForm = editingRoutineId === (resumedRow?.id ?? null);

  /** `keepFeedTimer`: a feed being timed carries on (its minutes stay for the feed form). */
  const resetRoutineForm = (preserveLogger = false, keepFeedTimer = false) => {
    setEditingRoutineId(null);
    setStashItemId('');
    setStashOpen(false);
    if (!preserveLogger) setLoggedBy('');
    setRoutineDate(getCurrentDateStr());
    setRoutineTime(getCurrentTimeStr());
    setEbmMl('');
    setFormulaMl('');
    setMilkPartChoice(null);
    hiddenMilkRef.current = { ebm: '', formula: '' };
    setFeedDurationMin('');
    if (!(keepFeedTimer && feedTimer.active)) feedTimer.reset();
    setFeedingMethod('');
    setMethodTouched(false);
    setDiaper('');
    setDiaperLoad(DEFAULT_DIAPER_LOAD);
    setStool('');
    setStoolTexture('');
    setDiaperTime('');
    setRoutineRemark('');
    setRoutineError(null);
    setRetrieveNotice(null);
    setMealOn(false);
    setMealDraft(emptyMealDraft());
    feedCourses.reset();
  };

  const handleRetrieveLastRoutine = (source: RoutineRecord | null = latestRoutineRecord) => {
    const latestRoutineRecord = source;
    if (!latestRoutineRecord) return;
    setMealOn(false);
    setEditingRoutineId(null);
    setRoutineDate(getCurrentDateStr());
    setRoutineTime(getCurrentTimeStr());
    setLoggedBy(latestRoutineRecord.name ?? '');
    setEbmMl(
      latestRoutineRecord.emb_mL !== null ? String(latestRoutineRecord.emb_mL) : ''
    );
    setFormulaMl(
      latestRoutineRecord.formula_mL !== null
        ? String(latestRoutineRecord.formula_mL)
        : ''
    );
    setMilkPartChoice(milkPartFor(latestRoutineRecord.emb_mL, latestRoutineRecord.formula_mL));
    hiddenMilkRef.current = { ebm: '', formula: '' };
    // A feed being timed keeps its own minutes; otherwise take the last feed's.
    if (!feedTimer.active) {
      feedTimer.takeOver();
      setFeedDurationMin(
        latestRoutineRecord.feed_duration_min !== null
          ? String(latestRoutineRecord.feed_duration_min)
          : ''
      );
    }
    const lastMethod = normalizeFeedingMethod(latestRoutineRecord.feeding_method);
    setFeedingMethod(
      lastMethod ||
        detectDefaultFeedingMethod({
          ebmMl: latestRoutineRecord.emb_mL,
          formulaMl: latestRoutineRecord.formula_mL,
          feedDurationMin: latestRoutineRecord.feed_duration_min,
        })
    );
    setMethodTouched(Boolean(lastMethod));
    setDiaper(latestRoutineRecord.diaper ?? '');
    setDiaperLoad(normalizeDiaperLoad(latestRoutineRecord['diaper load'], DEFAULT_DIAPER_LOAD));
    setStool(normalizeStoolValue(latestRoutineRecord.stool));
    setStoolTexture('');
    setDiaperTime('');
    setRoutineRemark(splitTextureRemark(latestRoutineRecord.remark).rest);
    setRoutineError(null);
    const lastDate = getRoutineRecordDate(latestRoutineRecord);
    const whenLabel = [
      lastDate ? formatDayLabel(lastDate) : '',
      latestRoutineRecord.time ? latestRoutineRecord.time.slice(0, 5) : '',
    ]
      .filter(Boolean)
      .join(' ');
    setRetrieveNotice(`Filled in from the last entry (${whenLabel}). Check the time, then save.`);
  };

  const applyEditRoutine = (row: RoutineRecord) => {
    setEditingRoutineId(row.id);
    setLoggedBy(row.name ?? '');
    setRoutineDate(row.date ? row.date.slice(0, 10) : getCurrentDateStr());
    setRoutineTime(row.time ? row.time.slice(0, 5) : getCurrentTimeStr());
    setEbmMl(row.emb_mL !== null ? String(row.emb_mL) : '');
    setFormulaMl(row.formula_mL !== null ? String(row.formula_mL) : '');
    setMilkPartChoice(milkPartFor(row.emb_mL, row.formula_mL));
    hiddenMilkRef.current = { ebm: '', formula: '' };
    // Editing another record: a feed being timed carries on in the background.
    if (!feedTimer.active) feedTimer.takeOver();
    setFeedDurationMin(
      row.feed_duration_min !== null ? String(row.feed_duration_min) : ''
    );
    const existingMethod = normalizeFeedingMethod(row.feeding_method);
    setFeedingMethod(
      existingMethod ||
        detectDefaultFeedingMethod({
          ebmMl: row.emb_mL,
          formulaMl: row.formula_mL,
          feedDurationMin: row.feed_duration_min,
        })
    );
    setMethodTouched(Boolean(existingMethod));
    setDiaper(row.diaper ?? '');
    setDiaperLoad(normalizeDiaperLoad(row['diaper load'], DEFAULT_DIAPER_LOAD));
    setStool(normalizeStoolValue(row.stool));
    setStoolTexture(stoolTextureOf(row));
    setDiaperTime('');
    setRoutineRemark(splitTextureRemark(row.remark).rest);
    setRoutineError(null);
    setRetrieveNotice(null);
    setLogSheetMode('both');
  };

  const requestEditRoutine = (row: RoutineRecord) => {
    if (isEditUnlocked) {
      applyEditRoutine(row);
      return;
    }
    setPendingAuthRecord(row);
  };

  // Milk past its storage limit is never offered. A feed logged afterwards is checked at its own time.
  const stashCheckMs = Math.min(parseLocalDateTimeMs(routineDate, routineTime) ?? Date.now(), Date.now());
  const stashCheckMinute = Math.floor(stashCheckMs / 60_000);
  const usableStash = useMemo(
    () => activeMilkStashItems.filter((it) => isStashUsableAt(it, stashCheckMinute * 60_000, milkFreshnessConfig)),
    [activeMilkStashItems, stashCheckMinute, milkFreshnessConfig]
  );
  // Bags ready to feed: thawing first, then fridge and room, oldest first. Frozen bags are left out.
  const readyStash = useMemo(
    () =>
      usableStash
        .filter((it) => it.status === 'thawing' || it.location === 'fridge' || it.location === 'room')
        .sort((a, b) => {
          if ((a.status === 'thawing') !== (b.status === 'thawing')) return a.status === 'thawing' ? -1 : 1;
          return `${a.expressedDate}T${a.expressedTime}`.localeCompare(`${b.expressedDate}T${b.expressedTime}`);
        }),
    [usableStash]
  );
  const feedableStash = useMemo(() => readyStash.slice(0, APP_CONFIG.feeding.stashChoicesInFeedForm), [readyStash]);
  // No bottle picked: the milk is taken from the oldest ones, unless it was just pumped and fed fresh.
  const oldestFirst = useMemo<StashTake[] | null>(() => {
    if (editingRoutineId !== null) return null;
    if (wasPumpedFresh(activeBreastfeedingSessions, stashCheckMinute * 60_000)) return null;
    return takeFromStash(parseMl(ebmMl) ?? 0, readyStash);
  }, [editingRoutineId, activeBreastfeedingSessions, stashCheckMinute, ebmMl, readyStash]);
  const stashTake = stashItemId ? null : oldestFirst;
  // A picked bag that is no longer offered (its time ran out, or the feed time changed) is let go.
  useEffect(() => {
    if (stashItemId && stashItemId !== NOT_FROM_STASH && !feedableStash.some((it) => it.id === stashItemId)) setStashItemId('');
  }, [stashItemId, feedableStash, setStashItemId]);
  const stashPlaceLabel = (it: (typeof activeMilkStashItems)[number]) =>
    it.status === 'thawing' ? 'Thawed' : it.location === 'room' ? 'Room' : 'Fridge';
  // Folded stash line in the feed form: bags on hand per place, frozen ones included.
  const [stashOpen, setStashOpen] = useState(false);
  const stashCountsLine = useMemo(() => {
    const order = ['Thawed', 'Fridge', 'Room', 'Freezer', 'Deep freezer'] as const;
    const counts = new Map<string, number>();
    for (const it of usableStash) {
      const place =
        it.status === 'thawing'
          ? 'Thawed'
          : it.location === 'room'
            ? 'Room'
            : it.location === 'fridge'
              ? 'Fridge'
              : it.location === 'deep-freezer'
                ? 'Deep freezer'
                : 'Freezer';
      counts.set(place, (counts.get(place) ?? 0) + 1);
    }
    const onHand = activeMilkStashItems.filter(
      (it) => (it.status === 'available' || it.status === 'thawing') && it.remainingVolumeMl > 0
    ).length;
    const expired = onHand - usableStash.length;
    return [
      ...order
        .filter((p) => counts.has(p))
        .map((p) => `${p} ${counts.get(p)} ${counts.get(p) === 1 ? 'bag' : 'bags'}`),
      ...(expired > 0 ? [`${expired} expired, not offered`] : []),
    ].join(' · ');
  }, [activeMilkStashItems, usableStash]);

  const handleSaveRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoutineError(null);

    const parsedEbm = parseMl(ebmMl);
    const parsedFormula = parseMl(formulaMl);
    // Milk part on the timed feed (a new one, or the one resumed): only then does its duration belong to this save.
    const savedMilk = timerOnForm && sheetMilkOn;
    const parsedDuration =
      (sheetMilkOn || editingRoutineId !== null) && feedDurationMin.trim() !== '' ? parseInt(feedDurationMin, 10) : null;
    const cleanMethod = methodTouched
      ? normalizeFeedingMethod(feedingMethod) || null
      : detectDefaultFeedingMethod({
          ebmMl: parsedEbm,
          formulaMl: parsedFormula,
          feedDurationMin: parsedDuration,
        }) || null;
    const cleanStool = normalizeStoolValue(stool) || null;
    const cleanTexture = (holdsStool(diaper, stool) && stoolTexture) || null;
    const loadCount = parseDiaperLoadCount(diaperLoad, 1);
    const loadChanged = loadCount !== 1;
    const hasDiaperContext = Boolean(diaper.trim() || cleanStool || loadChanged);

    if (isAhead(routineDate, routineTime)) {
      setRoutineError(START_AHEAD_ERROR);
      return;
    }
    if (feedCourses.hasUnnamedExtra) {
      setRoutineError('Enter the name of the medicine given with this feed, or remove it.');
      return;
    }
    const savingMeal = mealOn && editingRoutineId === null;
    const mealOnly = savingMeal && logSheetMode === 'meal';
    if (savingMeal && !mealDraft.food.trim()) {
      setRoutineError('Enter what was eaten, or switch Meal off.');
      return;
    }
    if (savingMeal && (!routineDate || !routineTime)) {
      setRoutineError('Enter the date and time of the meal.');
      return;
    }
    const saveMeal = async (): Promise<{ error: string | null; id: number | null }> => {
      const res = await meals.add({
        date: routineDate,
        time: routineTime,
        ...mealDraftToPayload(mealDraft, meals.activeRecords, null),
        name: loggedBy.trim() || null,
        remark: routineRemark.trim() || null,
      });
      return res.record
        ? { error: null, id: res.record.id > 0 ? res.record.id : null }
        : { error: res.error ?? 'Could not save this meal.', id: null };
    };
    if (mealOnly) {
      setIsSavingRoutine(true);
      try {
        const saved = await saveMeal();
        if (saved.error) setRoutineError(saved.error);
        else {
          const medProblem = await feedCourses.saveChecked({
            caregiver: loggedBy,
            durationMin: null,
            feed: saved.id !== null ? { table: 'meals', id: saved.id } : null,
          });
          if (medProblem) {
            setRoutineError(`The meal was saved. ${medProblem}`);
            return;
          }
          resetRoutineForm(true, true);
          setLogSheetMode(null);
        }
      } finally {
        setIsSavingRoutine(false);
      }
      return;
    }

    if (
      parsedEbm === null &&
      parsedFormula === null &&
      parsedDuration === null &&
      !cleanMethod &&
      !diaper.trim() &&
      !cleanStool &&
      !loadChanged &&
      !routineRemark.trim()
    ) {
      setRoutineError(
        'Enter at least one routine value (EBM, Formula, duration, method, diaper, stool, or remark).'
      );
      return;
    }

    setIsSavingRoutine(true);
    try {
      const payload = {
        profile_id: activeProfile?.id ?? null,
        date: routineDate || null,
        time: routineTime || null,
        emb_mL: parsedEbm,
        formula_mL: parsedFormula,
        diaper: diaper.trim() || null,
        'diaper load': hasDiaperContext ? loadCount : null,
        stool: cleanStool,
        ...(cleanTexture || editingRoutineId !== null ? { stool_texture: cleanTexture } : {}),
        name: loggedBy.trim() || null,
        remark:
          routineRemark.trim() ||
          (editingRoutineId === null && stashItemId && (parsedEbm ?? 0) > 0
            ? (() => {
                const bag = activeMilkStashItems.find((it) => it.id === stashItemId);
                return bag ? `From ${stashPlaceLabel(bag).toLowerCase()} stash (${bag.containerLabel || bag.expressedDate})` : null;
              })()
            : null),
        feed_duration_min: parsedDuration,
        feeding_method: cleanMethod,
      };

      // A diaper with its own time is saved as its own row, linked to the feed.
      const split = splitFeedDiaper(payload, showDiaperTime ? diaperTime : '');
      if (split.diaper && isAhead(split.diaper.date ?? '', split.diaper.time ?? '')) {
        setRoutineError(DIAPER_AHEAD_ERROR);
        return;
      }
      const saveSplitDiaper = async (feedRowId: number | null): Promise<string | null> => {
        if (!split.diaper) return null;
        const saved = await addRoutineRecord({
          ...split.diaper,
          ...(feedRowId !== null ? { linked_table: 'routine', linked_id: feedRowId } : {}),
        });
        return saved.record ? null : saved.error ?? 'Could not save the diaper.';
      };
      if (editingRoutineId !== null && split.diaper) {
        // The new diaper row first, so the diaper is never lost if one of the two saves fails.
        const problem = await saveSplitDiaper(editingRoutineId);
        if (problem) {
          setRoutineError(problem);
          return;
        }
        // Saved on its own now: a retry of the feed must not add it again.
        clearDiaperFields();
      }

      const res =
        editingRoutineId !== null
          ? await editRoutineRecord(editingRoutineId, split.main)
          : await addRoutineRecord(split.main);

      if (res.error) {
        setRoutineError(res.error);
      } else {
        const diaperProblem =
          editingRoutineId === null
            ? await saveSplitDiaper(res.record && res.record.id > 0 ? res.record.id : null)
            : null;
        // Logged while a sleep timer runs: ask whether baby woke then (WakePrompt).
        const askIfAwake = (kind: UpEventKind, date: string | null, time: string | null) => {
          const at = parseLocalDateTimeMs(date ?? '', time ?? '');
          if (!activeProfile || !time || at === null) return;
          noteBabyUp(
            { profileId: activeProfile.id, kind, atMs: at, caregiver: loggedBy.trim() },
            readTimer(activeProfile.id)
          );
        };
        if (editingRoutineId === null) {
          const { main } = split;
          const isFeed = (parsedEbm ?? 0) > 0 || (parsedFormula ?? 0) > 0 || (parsedDuration ?? 0) > 0;
          if (isFeed || main.diaper || main.stool) askIfAwake(isFeed ? 'feed' : 'diaper', main.date ?? null, main.time ?? null);
          if (split.diaper && !diaperProblem) askIfAwake('diaper', split.diaper.date ?? null, split.diaper.time ?? null);
        }
        // A feed timed with the stopwatch: its draft record is complete now.
        if (savedMilk) {
          feedTimer.reset({
            status: 'completed',
            recordTable: 'routine',
            recordId: editingRoutineId ?? (res.record && res.record.id > 0 ? res.record.id : null),
          });
        }
        // Take the bottle out of the chosen stash bag (new feeds only).
        const bag =
          editingRoutineId === null && stashItemId && (parsedEbm ?? 0) > 0
            ? activeMilkStashItems.find((it) => it.id === stashItemId)
            : undefined;
        const usedAt = `${routineDate || getCurrentDateStr()}T${routineTime || getCurrentTimeStr()}`;
        let stashProblem: string | null = null;
        for (const { item, ml } of bag ? [] : stashTake ?? []) {
          const left = Math.max(0, roundMl(item.remainingVolumeMl - ml));
          const taken = await updateMilkStashItem(item.id, {
            remainingVolumeMl: left,
            status: left <= 0 ? 'used' : item.status,
            usedAt: left <= 0 ? usedAt : item.usedAt,
          });
          stashProblem = stashProblem ?? taken.error ?? null;
        }
        if (stashProblem) console.error('The feed was saved, but the stash was not updated:', stashProblem);
        if (bag) {
          const left = Math.max(0, roundMl(bag.remainingVolumeMl - (parsedEbm ?? 0)));
          await updateMilkStashItem(bag.id, {
            remainingVolumeMl: left,
            status: left <= 0 ? 'used' : bag.status,
            usedAt: left <= 0 ? `${routineDate || getCurrentDateStr()}T${routineTime || getCurrentTimeStr()}` : bag.usedAt,
          });
        }
        if (savingMeal) {
          const problem = (await saveMeal()).error;
          if (problem) {
            // The milk or diaper part is saved: keep only the meal open so a retry cannot double it.
            // A feed still being timed (this save had no milk) carries on.
            clearMilkFields(!savedMilk);
            if (diaperProblem) setLogSheetMode('diaper');
            else {
              clearDiaperFields();
              setLogSheetMode('meal');
            }
            setRoutineError(`Saved, except the meal${diaperProblem ? ' and the diaper' : ''}. ${problem}`);
            return;
          }
        }
        // Medicine with the feed, linked to the saved feed row (new feeds and edited ones).
        const feedId = editingRoutineId ?? (res.record && res.record.id > 0 ? res.record.id : null);
        const medProblem = await feedCourses.saveChecked({
          caregiver: loggedBy,
          durationMin: parsedDuration,
          feed: feedId !== null ? { table: 'routine', id: feedId } : null,
        });
        if (medProblem) {
          if (editingRoutineId === null) {
            // The feed is saved: clear it so a retry cannot double it, and keep the message open.
            // A feed still being timed (this save had no milk) carries on.
            clearMilkFields(!savedMilk);
            if (!diaperProblem) clearDiaperFields();
            setMealOn(false);
          }
          setRoutineError(`The feed was saved. ${diaperProblem ? `The diaper was not: ${diaperProblem} ` : ''}${medProblem}`);
          return;
        }
        if (diaperProblem && split.diaper) {
          // Everything else is saved: keep only the diaper open, at its own time, for a retry.
          clearMilkFields(!savedMilk);
          setMealOn(false);
          setMealDraft(emptyMealDraft());
          feedCourses.reset();
          setStashItemId('');
          setRoutineRemark('');
          setRoutineDate(split.diaper.date ?? routineDate);
          setRoutineTime(split.diaper.time ?? routineTime);
          setDiaperTime('');
          setLogSheetMode('diaper');
          setRoutineError(`Saved, except the diaper. ${diaperProblem}`);
          return;
        }
        resetRoutineForm(editingRoutineId === null, !savedMilk);
        setLogSheetMode(null);
      }
    } finally {
      setIsSavingRoutine(false);
    }
  };

  /** `keepFeedTimer`: a feed being timed carries on (only a saved feed or Reset ends it). */
  const clearMilkFields = (keepFeedTimer = false) => {
    setEbmMl('');
    setFormulaMl('');
    setMilkPartChoice(null);
    hiddenMilkRef.current = { ebm: '', formula: '' };
    if (!(keepFeedTimer && feedTimer.active)) {
      setFeedDurationMin('');
      feedTimer.reset();
    }
    setFeedingMethod('');
    setMethodTouched(false);
    setStashItemId('');
  };
  const clearDiaperFields = () => {
    setDiaper('');
    setDiaperLoad(DEFAULT_DIAPER_LOAD);
    setStool('');
    setStoolTexture('');
    setDiaperTime('');
  };

  const openLogSheet = (mode: LogSheetMode, withMeal = mode === 'meal') => {
    if (editingRoutineId !== null) resetRoutineForm(true, true);
    else {
      setRoutineDate(getCurrentDateStr());
      setRoutineTime(getCurrentTimeStr());
    }
    // A feed being timed started when its timer did: the form shows that time.
    const timedFeed = !resumedRow && (mode === 'feed' || mode === 'both') ? readFeedTimer(activeProfile?.id) : null;
    if (timedFeed) {
      const at = new Date(timedFeed.firstStartMs);
      const p2 = (n: number) => String(n).padStart(2, '0');
      setRoutineDate(`${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`);
      setRoutineTime(`${p2(at.getHours())}:${p2(at.getMinutes())}`);
    }
    if (mode === 'feed' || mode === 'meal') clearDiaperFields();
    setDiaperTime('');
    if (mode === 'diaper' || mode === 'meal') clearMilkFields(true);
    setMealOn(withMeal);
    setMealDraft(emptyMealDraft());
    feedCourses.reset();
    setRetrieveNotice(null);
    setRoutineError(null);
    // Start with the caregiver of the last entry (round 3 review, P2).
    if (!loggedBy.trim() && latestRoutineRecord?.name) setLoggedBy(latestRoutineRecord.name);
    setLogSheetMode(mode);
  };

  // The kind toggle at the top of the form: Feed (milk, meal or both) and Diaper combine;
  // sleep and medicine have their own forms.
  const sheetMilkOn = logSheetMode === 'feed' || logSheetMode === 'both';
  const sheetDiaperOn = logSheetMode === 'diaper' || logSheetMode === 'both';
  const sheetFeedOn = sheetMilkOn || mealOn;
  // A diaper logged with a feed can have its own time. A saved entry without a feed has one time only.
  const showDiaperTime =
    sheetDiaperOn &&
    (editingRoutineId === null
      ? sheetFeedOn
      : (parseMl(ebmMl) ?? 0) > 0 || (parseMl(formulaMl) ?? 0) > 0 || (parseInt(feedDurationMin, 10) || 0) > 0);
  // Medicine with the feed: course doses due with it (never pre-ticked) and any added medicine.
  // When editing a feed, the doses already saved with it can be changed or deleted, and their courses are left out.
  const feedDoseLinks = useFeedDoseLinks();
  const editingFeedDoses = useMemo(
    () => (editingRoutineId !== null ? feedDoseLinks.byFeed.get(`routine:${editingRoutineId}`) ?? [] : []),
    [editingRoutineId, feedDoseLinks]
  );
  const feedCourses = useFeedCourseDoses(routineDate, routineTime, logSheetMode !== null && sheetFeedOn, {
    alreadyLinked: editingFeedDoses,
  });
  const sheetKinds: DataKind[] = [
    ...(sheetMilkOn ? (['milk'] as DataKind[]) : []),
    ...(mealOn ? (['meal'] as DataKind[]) : []),
    ...(sheetDiaperOn ? (['diaper'] as DataKind[]) : []),
  ];
  const sheetFeedPart: FeedPart = sheetMilkOn && mealOn ? 'both' : mealOn ? 'meal' : 'milk';
  const applySheetParts = (milk: boolean, meal: boolean, diaper: boolean) => {
    if (!milk && !diaper && !meal) return; // one kind always stays on
    if (!milk && sheetMilkOn) clearMilkFields(true);
    if (!diaper && sheetDiaperOn) clearDiaperFields();
    setMealOn(meal);
    setRoutineError(null);
    setLogSheetMode(milk && diaper ? 'both' : milk ? 'feed' : diaper ? 'diaper' : 'meal');
  };
  const toggleSheetKind = (kind: DataKind) => {
    // Sleep and medicine have their own forms: hand over to them.
    if (kind === 'sleep' || kind === 'medicine') {
      setLogSheetMode(null);
      requestQuickLog(ROUTINE_LOG_OPENS[kind]);
      return;
    }
    if (kind === 'feed') {
      if (sheetFeedOn) applySheetParts(false, false, sheetDiaperOn);
      else applySheetParts(feeding.defaultPart === 'milk', feeding.defaultPart === 'meal', sheetDiaperOn);
      return;
    }
    applySheetParts(sheetMilkOn, mealOn, !sheetDiaperOn);
  };
  const chooseFeedPart = (part: FeedPart) =>
    applySheetParts(part !== 'meal', part !== 'milk', sheetDiaperOn);
  /**
   * Feed opens with the stage's part: milk, or meal once the baby has meals only. `startTimer`: a Feed
   * button was pressed, so a milk feed is only timed from that moment; its form opens with Finish
   * (owner, Dec 31 2026).
   */
  const openFeedSheet = (part: Exclude<FeedPart, 'both'> = feeding.defaultPart, startTimer = false) => {
    if (startTimer && part !== 'meal' && activeProfile?.type !== 'fetal') {
      startFeedTimer();
      return;
    }
    // A feed timer is running or paused: Feed reopens that feed's form instead of a blank one.
    if (part !== 'meal' && feedTimer.active && editingRoutineId === null) openRunningFeedSheet();
    else openLogSheet(part === 'meal' ? 'meal' : 'feed');
  };
  /** Times a new feed (or keeps the one being timed) and shows the Feed in progress card, with no form. */
  const startFeedTimer = () => {
    if (!feedTimer.active) {
      resetRoutineForm(true);
      timedSheetModeRef.current = 'feed';
      feedTimer.startNew();
    }
    scrollAppToTop();
  };

  /**
   * Log a feed that was given, from the Milk intake card (owner, Jan 1 2027): the form opens at
   * `atMs` (never ahead of now) or on `date`, with `ml` filled in. A feed being timed opens as it is.
   */
  const logGivenFeed = (given: { atMs?: number | null; date?: string; ml?: number | null } = {}) => {
    if (feedTimer.active) {
      openFeedSheet('milk');
      return;
    }
    resetRoutineForm(true);
    openLogSheet('feed');
    if (given.atMs && given.atMs < Date.now()) {
      const at = new Date(given.atMs);
      const p2 = (n: number) => String(n).padStart(2, '0');
      setRoutineDate(`${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`);
      setRoutineTime(`${p2(at.getHours())}:${p2(at.getMinutes())}`);
    } else if (given.date) setRoutineDate(given.date);
    if (given.ml && given.ml > 0) {
      // The milk of the last feed (the tab the form opens on), EBM when it had both.
      const formulaOnly = milkPartFor(lastFeedMl.ebm, lastFeedMl.formula) === 'formula';
      (formulaOnly ? setFormulaMl : setEbmMl)(String(given.ml));
    }
  };

  // The last kind of feed form the running feed timer was in (Milk, or Milk + Diaper).
  const timedSheetModeRef = useRef<'feed' | 'both'>('feed');
  useEffect(() => {
    if (editingRoutineId === null && (logSheetMode === 'feed' || logSheetMode === 'both')) {
      timedSheetModeRef.current = logSheetMode;
    }
  }, [logSheetMode, editingRoutineId]);
  /** A feed is being timed: reopen its form as it was left (fields kept), at the time the timer started. */
  const openRunningFeedSheet = () => {
    if (resumedRow) {
      // The timer carries on with a saved feed: its own form opens, unless it is open already.
      if (editingRoutineId !== resumedRow.id) applyEditRoutine(resumedRow);
      else setLogSheetMode('both');
      return;
    }
    if (editingRoutineId !== null) {
      openLogSheet('feed');
      return;
    }
    const timedFeed = readFeedTimer(activeProfile?.id);
    if (timedFeed) {
      const at = new Date(timedFeed.firstStartMs);
      const p2 = (n: number) => String(n).padStart(2, '0');
      setRoutineDate(`${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}`);
      setRoutineTime(`${p2(at.getHours())}:${p2(at.getMinutes())}`);
    }
    // A diaper form closed without saving meanwhile must not be saved with a feed that does not show it.
    if (timedSheetModeRef.current === 'feed') clearDiaperFields();
    // Start with the caregiver of the last entry, like every new log.
    if (!loggedBy.trim() && latestRoutineRecord?.name) setLoggedBy(latestRoutineRecord.name);
    setRoutineError(null);
    setLogSheetMode(timedSheetModeRef.current);
  };
  /** Finish on the header card: the clock stops and the feed's form opens to check the amount and save. */
  const finishRunningFeed = () => {
    feedTimer.pause();
    openRunningFeedSheet();
  };
  /**
   * Cancel a feed being timed (owner, Dec 31 2026): the timer and what was entered go, nothing is saved.
   * At once after a mistaken press; a feed timed for a minute or more, or with something entered, asks first.
   */
  const cancelRunningFeed = async () => {
    const entered =
      (parseMl(ebmMl) ?? 0) > 0 ||
      (parseMl(formulaMl) ?? 0) > 0 ||
      Boolean(diaper.trim() || stool || routineRemark.trim()) ||
      (mealOn && Boolean(mealDraft.food.trim())) ||
      feedCourses.pendingCount > 0;
    if (entered || feedTimer.elapsedMs >= 60_000) {
      const minutes = Math.floor(feedTimer.elapsedMs / 60_000);
      const ok = await confirmDelete(
        `feed in progress${minutes > 0 ? `, ${minutes} min` : ''}`,
        resumedRow ? 'The timer stops. The saved feed stays as it was.' : 'The feed timer stops and nothing from this form is saved.'
      );
      if (!ok) return;
    }
    resetRoutineForm(true);
    setLogSheetMode(null);
  };

  // Quick log from any tab: Feed, Diaper or Meal opens this tab's log sheet.
  useQuickLogIntent(['feed', 'diaper', 'meal'], (kind) => {
    // Long press on a Feed or Diaper tile: the form opens filled in from the last entry (P3).
    const startTimer = takeTimerRequest();
    if (takeRepeatRequest() && (kind === 'feed' || kind === 'diaper')) {
      // Records may still be loading when the tab opens: fill in once they arrive.
      setRepeatKind(kind);
      return;
    }
    if (kind === 'diaper') openLogSheet('diaper');
    else openFeedSheet(kind === 'meal' && mealsOffered ? 'meal' : undefined, kind === 'feed' && startTimer);
  });

  const [repeatKind, setRepeatKind] = useState<'feed' | 'diaper' | null>(null);
  useEffect(() => {
    if (!repeatKind) return;
    const last =
      repeatKind === 'feed'
        ? profileRoutineRecords.find(
            (r) => r.emb_mL !== null || r.formula_mL !== null || r.feed_duration_min !== null
          )
        : profileRoutineRecords.find((r) => Boolean(r.diaper));
    if (!last) {
      if (profileRoutineRecords.length === 0) return; // wait for records to load
      setRepeatKind(null);
      openLogSheet(repeatKind);
      return;
    }
    setRepeatKind(null);
    openLogSheet(repeatKind);
    handleRetrieveLastRoutine(last);
    if (repeatKind === 'feed') clearDiaperFields();
    else clearMilkFields(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeatKind, profileRoutineRecords]);

  return {
    applyEditRoutine,
    timerOnForm,
    chooseFeedPart,
    dateTimeCollision,
    editingFeedDoses,
    feedCourses,
    feedableStash,
    cancelRunningFeed,
    finishRunningFeed,
    handleRetrieveLastRoutine,
    handleSaveRoutine,
    logGivenFeed,
    openFeedSheet,
    openLogSheet,
    oldestFirst,
    openRunningFeedSheet,
    requestEditRoutine,
    resetRoutineForm,
    setStashOpen,
    sheetDiaperOn,
    sheetFeedOn,
    sheetFeedPart,
    sheetKinds,
    showDiaperTime,
    stashCountsLine,
    stashOpen,
    stashPlaceLabel,
    toggleSheetKind,
  };
}
