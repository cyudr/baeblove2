import { stoolWords } from '../../../utils/stoolTexture';
import { OlderHistoryNote } from '../../common/OlderHistoryNote';
import { careDayOfDateTime, careToday } from '../../../lib/dayTimes';
import { deleteWithUndo, useIsPendingDelete } from '../../../lib/undoStore';
import React, { useMemo, useState } from 'react';
import { DraftRecords, ROUTINE_DRAFT_FORMS } from './DraftRecords';
import { RecentlyDeleted } from '../../common/RecentlyDeleted';
import { ResumeButton, useResumeNotice } from '../../common/ResumeRecord';
import { canResumeFrom, recordStartMs, resumeActivity, resumeFeed, resumeSleep } from '../../../lib/timerResume';
import { DayFoldHeading, TodayShowAllButton, UnfoldAllButton, useDayFolds } from '../../common/RecordDayFold';
import { ChevronDown, Droplets, Pencil, Pill, Sparkles, Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import type { ActivityRecord, HealthRecord, MealRecord, RoutineRecord, SleepRecord } from '../../../types';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import { formatDoseUnit } from '../../../lib/doseUnits';
import { KindToggle } from '../../common/KindToggle';
import { FeedPartSwitch } from '../../common/FeedPartSwitch';
import type { FeedPart } from '../../../lib/feedingStage';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import { EditAuthModal } from '../../modals/EditAuthModal';
import { requestRecordEdit, type RecordEditTarget } from '../../../lib/recordEditIntent';
import { matchesCaregiverFilter } from '../../../utils/caregiver';
import { CaregiverFilter } from '../../common/CaregiverFilter';
import {
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  getDiaperBadgeClass,
  getDiaperLoadBadgeClass,
  getRoutineRecordDate,
  getStoolBadgeClass,
  normalizeRoutineTimeHHMM,
} from '../../../utils/careInterpreter';
import { formatAgeFromBirthDate } from '../../../utils/ageCalculator';
import { formatSleepMinutes, sleepSpan } from '../../../utils/sleepSummary';
import { hasReaction } from '../../../utils/mealSummary';
import { activityKindOf, activityMinutes, activitySpan, activityTitle } from '../../../utils/activitySummary';
import { formatDayLabel } from '../../../utils/dayLabel';
import { doseLine, useFeedDoseLinks } from './FeedCourseDoses';
import { readFeedTimer } from '../../../lib/feedTimerStore';
import { feedKey } from '../../../lib/feedDoseLinks';
import { isDiaperOnly, linkedKey } from '../../../lib/diaperLinks';
import { diaperLine, useLinkedDiapers } from '../../common/LinkedDiaperFields';
import { roundMl } from '../../../utils/mlAmount';

/** Kinds counted in the Records card. Milk and meals are shown together under Feed. */
type RecordKind = 'milk' | 'meal' | 'diaper' | 'sleep' | 'bath' | 'activity' | 'fussy' | 'medicine';
/** The Records toggle, in the same order as the log form. */
type ToggleKind = 'feed' | 'diaper' | 'sleep' | 'bath' | 'activity' | 'fussy' | 'medicine';
/** The kinds picked in the Records toggle (several allowed); empty shows all. */
type RecordFilter = ToggleKind[];
/** What this card lists, for its Recently deleted section. */
const DELETED_SOURCES = ['routine', 'sleep', 'activities', 'meals', 'health', 'entries:medicine_course'];
type RoutineEditTarget = Extract<RecordEditTarget, { kind: 'sleep' | 'activity' | 'meal' | 'medicine' }>;

type RecordItem =
  | { key: string; date: string; sortKey: string; kind: 'routine'; row: RoutineRecord }
  | { key: string; date: string; sortKey: string; kind: 'sleep'; row: SleepRecord; minutes: number | null; end: string | null }
  | { key: string; date: string; sortKey: string; kind: 'bath'; row: ActivityRecord; minutes: number | null; end: string | null }
  | { key: string; date: string; sortKey: string; kind: 'activity'; row: ActivityRecord; minutes: number | null; end: string | null }
  | { key: string; date: string; sortKey: string; kind: 'fussy'; row: ActivityRecord; minutes: number | null; end: string | null }
  | { key: string; date: string; sortKey: string; kind: 'meal'; row: MealRecord }
  | { key: string; date: string; sortKey: string; kind: 'medicine'; row: HealthRecord };

const isFeedRow = (r: RoutineRecord) =>
  (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
const isDiaperRow = (r: RoutineRecord) => Boolean(r.diaper || r.stool);
const isMedicineDose = (r: HealthRecord) => (r.kind ?? 'medicine') === 'medicine' && Boolean((r.medicine ?? '').trim());
const formatDose = (r: HealthRecord) =>
  r.dose === null || r.dose === undefined ? '' : `${r.dose} ${formatDoseUnit(r.dose, r.dose_unit)}`.trim();
const hhmm = (t: string | null) => (t ?? '').slice(0, 5);
const pad = (n: number) => String(n).padStart(2, '0');

function matchesKind(item: RecordItem, kind: ToggleKind, feedPart: FeedPart): boolean {
  if (item.kind === 'routine') {
    if (kind === 'feed') return feedPart !== 'meal' && isFeedRow(item.row);
    if (kind === 'diaper') return isDiaperRow(item.row);
    return false;
  }
  if (item.kind === 'meal') return kind === 'feed' && feedPart !== 'milk';
  return item.kind === kind;
}

function matches(item: RecordItem, filter: RecordFilter, feedPart: FeedPart): boolean {
  return filter.length === 0 || filter.some((kind) => matchesKind(item, kind, feedPart));
}

interface DayTotals {
  milkMl: number;
  feeds: number;
  diapers: number;
  sleepMin: number;
  baths: number;
  activityMin: number;
  fussyMin: number;
  meals: number;
  doses: number;
}

function dayTotalsText(t: DayTotals, filter: RecordFilter, feedPart: FeedPart): string {
  const parts: string[] = [];
  const show = (k: RecordKind) =>
    filter.length === 0 ||
    filter.some(
      (f) => f === k || (f === 'feed' && ((k === 'milk' && feedPart !== 'meal') || (k === 'meal' && feedPart !== 'milk')))
    );
  if (show('milk') && t.feeds > 0) {
    parts.push(t.milkMl > 0 ? `${t.milkMl} mL` : `${t.feeds} ${t.feeds === 1 ? 'feed' : 'feeds'}`);
  }
  if (show('diaper') && t.diapers > 0) parts.push(`${t.diapers} ${t.diapers === 1 ? 'diaper' : 'diapers'}`);
  if (show('sleep') && t.sleepMin > 0) parts.push(`${formatSleepMinutes(t.sleepMin)} sleep`);
  if (show('bath') && t.baths > 0) parts.push(`${t.baths} ${t.baths === 1 ? 'bath' : 'baths'}`);
  if (show('activity') && t.activityMin > 0) parts.push(`${formatSleepMinutes(t.activityMin)} activity`);
  if (show('fussy') && t.fussyMin > 0) parts.push(`${formatSleepMinutes(t.fussyMin)} fussy`);
  if (show('meal') && t.meals > 0) parts.push(`${t.meals} ${t.meals === 1 ? 'meal' : 'meals'}`);
  if (show('medicine') && t.doses > 0) parts.push(`${t.doses} ${t.doses === 1 ? 'dose' : 'doses'}`);
  return parts.join(' · ');
}

interface RoutineRecordsCardProps {
  /** Routine rows of the active profile, already filtered by caregiver. */
  routineRows: RoutineRecord[];
  loggerFilter: string[];
  onLoggerFilterChange: (value: string[]) => void;
  /** Caregiver names from routine rows; sleep and meal names are added here. */
  routineLoggers: string[];
  /** Feeding stage parts (src/lib/feedingStage.ts): which parts the Feed filter offers. */
  feedParts: { milk: boolean; meal: boolean };
  onEditRoutine: (row: RoutineRecord) => void;
  onDeleteRoutine: (id: number) => void;
}

/**
 * Routine Records (data organisation plan step 4): one list for milk feeds, meals, diapers,
 * sleep and medicine doses, grouped by day, with the same kind toggle as the log form. Tapping edit opens the form
 * that logged the record, behind the usual edit lock.
 */
export const RoutineRecordsCard: React.FC<RoutineRecordsCardProps> = ({
  routineRows,
  loggerFilter,
  onLoggerFilterChange,
  routineLoggers,
  feedParts,
  onEditRoutine,
  onDeleteRoutine,
}) => {
  const { activeProfile, sleep, activities, meals, health, isEditUnlocked } = useApp();
  const [filter, setFilter] = useState<RecordFilter>([]);
  const mealsOffered = feedParts.meal;
  // Milk / Meals / Both inside Feed, offered while the baby has both; otherwise Feed is the one part.
  const [chosenFeedPart, setFeedPart] = useState<FeedPart>('both');
  const feedPart: FeedPart = feedParts.milk && feedParts.meal ? chosenFeedPart : feedParts.meal ? 'meal' : 'milk';
  const [expanded, setExpanded] = useState(false);
  const [, setPendingDelete] = useState<string | null>(null);
  const [pendingEdit, setPendingEdit] = useState<RoutineEditTarget | null>(null);
  const dayLimit = APP_CONFIG.ui.foldedRecordDaysCount;
  const dayFolds = useDayFolds(careToday());
  const today = careToday();

  const loggers = useMemo(() => {
    const set = new Set(routineLoggers);
    for (const r of sleep.activeRecords) if (r.name?.trim()) set.add(r.name.trim());
    for (const r of activities.activeRecords) if (r.name?.trim()) set.add(r.name.trim());
    for (const r of meals.activeRecords) if (r.name?.trim()) set.add(r.name.trim());
    for (const r of health.activeRecords) if (isMedicineDose(r) && r.name?.trim()) set.add(r.name.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [routineLoggers, sleep.activeRecords, activities.activeRecords, meals.activeRecords, health.activeRecords]);

  /** The Medicine filter appears once a dose has been logged, like the Rhythms lane. */
  const medicineOffered = useMemo(() => health.activeRecords.some(isMedicineDose), [health.activeRecords]);

  const items = useMemo<RecordItem[]>(() => {
    const byCaregiver = (name: string | null) => loggerFilter.length === 0 || matchesCaregiverFilter(name, loggerFilter);
    const list: RecordItem[] = [];
    for (const row of routineRows) {
      const date = getRoutineRecordDate(row);
      if (!date) continue;
      list.push({
        key: `r${row.id}`,
        kind: 'routine',
        row,
        date,
        sortKey: `${date}T${normalizeRoutineTimeHHMM(row.time) || '00:00'}#${String(row.id).padStart(10, '0')}`,
      });
    }
    for (const row of sleep.activeRecords) {
      if (!row.date || !byCaregiver(row.name)) continue;
      const span = sleepSpan(row);
      list.push({
        key: `s${row.id}`,
        kind: 'sleep',
        row,
        date: row.date,
        sortKey: `${row.date}T${hhmm(row.time) || '00:00'}#${String(row.id).padStart(10, '0')}`,
        minutes: span ? (span.end - span.start) / 60_000 : row.duration_min,
        end: span ? `${pad(new Date(span.end).getHours())}:${pad(new Date(span.end).getMinutes())}` : hhmm(row.end_time) || null,
      });
    }
    for (const row of activities.activeRecords) {
      if (!row.date || !byCaregiver(row.name)) continue;
      const span = activitySpan(row);
      const base = {
        key: `a${row.id}`,
        row,
        date: row.date,
        sortKey: `${row.date}T${hhmm(row.time) || '00:00'}#${String(row.id).padStart(10, '0')}`,
        minutes: activityMinutes(row),
        end: span ? `${pad(new Date(span.end).getHours())}:${pad(new Date(span.end).getMinutes())}` : hhmm(row.end_time) || null,
      };
      list.push({ ...base, kind: activityKindOf(row) });
    }
    if (mealsOffered) {
      for (const row of meals.activeRecords) {
        if (!row.date || !byCaregiver(row.name)) continue;
        list.push({
          key: `m${row.id}`,
          kind: 'meal',
          row,
          date: row.date,
          sortKey: `${row.date}T${hhmm(row.time) || '00:00'}#${String(row.id).padStart(10, '0')}`,
        });
      }
    }
    for (const row of health.activeRecords) {
      if (!row.date || !isMedicineDose(row) || !byCaregiver(row.name)) continue;
      list.push({
        key: `h${row.id}`,
        kind: 'medicine',
        row,
        date: row.date,
        sortKey: `${row.date}T${hhmm(row.time) || '00:00'}#${String(row.id).padStart(10, '0')}`,
      });
    }
    // Listed under the day they count on, like every daily total (newest first by real date and time).
    return list
      .map((it) => ({ ...it, date: careDayOfDateTime(it.date, it.row.time) }))
      .sort((a, b) => b.date.localeCompare(a.date) || b.sortKey.localeCompare(a.sortKey));
  }, [routineRows, sleep.activeRecords, activities.activeRecords, meals.activeRecords, health.activeRecords, mealsOffered, loggerFilter]);

  const counts = useMemo(() => {
    const c = { milk: 0, meal: 0, diaper: 0, sleep: 0, bath: 0, activity: 0, fussy: 0, medicine: 0 } as Record<RecordKind, number>;
    for (const it of items) {
      if (it.kind === 'routine') {
        if (isFeedRow(it.row)) c.milk += 1;
        if (isDiaperRow(it.row)) c.diaper += 1;
      } else c[it.kind] += 1;
    }
    return c;
  }, [items]);

  const totalsByDay = useMemo(() => {
    const map = new Map<string, DayTotals>();
    for (const it of items) {
      const t = map.get(it.date) ?? { milkMl: 0, feeds: 0, diapers: 0, sleepMin: 0, baths: 0, activityMin: 0, fussyMin: 0, meals: 0, doses: 0 };
      if (it.kind === 'routine') {
        if (isFeedRow(it.row)) {
          t.feeds += 1;
          t.milkMl = roundMl(t.milkMl + (it.row.emb_mL ?? 0) + (it.row.formula_mL ?? 0));
        }
        if (isDiaperRow(it.row)) t.diapers += 1;
      } else if (it.kind === 'sleep') t.sleepMin += it.minutes ?? 0;
      else if (it.kind === 'bath') t.baths += 1;
      else if (it.kind === 'activity') t.activityMin += it.minutes ?? 0;
      else if (it.kind === 'fussy') t.fussyMin += it.minutes ?? 0;
      else if (it.kind === 'medicine') t.doses += 1;
      else t.meals += 1;
      map.set(it.date, t);
    }
    return map;
  }, [items]);

  // Medicine given with a feed is shown under that feed, while the feed is in the list.
  const feedDoseLinks = useFeedDoseLinks();
  const recordKeyOfFeed = (table: string, id: number) => `${table === 'meals' ? 'm' : 'r'}${id}`;
  const isPendingDelete = useIsPendingDelete();
  const listed = items.filter((it) => matches(it, filter, feedPart) && !isPendingDelete(`routine-records:${it.key}`));
  const listedKeys = new Set(listed.map((it) => it.key));
  const feedOfDose = (it: RecordItem) => {
    if (it.kind !== 'medicine') return null;
    const ref = feedDoseLinks.links.get(it.row.id);
    return ref ? { ref, key: recordKeyOfFeed(ref.table, ref.id) } : null;
  };
  // A diaper changed with a sleep, bath, activity or feed is shown under that record, while it is in the list.
  const linkedDiapers = useLinkedDiapers();
  const parentOfDiaper = (it: RecordItem) => {
    if (it.kind !== 'routine' || !isDiaperOnly(it.row)) return null;
    const ref = linkedDiapers.links.get(it.row.id);
    // A measure is listed in Growth, so its diaper keeps its own row here.
    if (ref?.table === 'growth') return null;
    return ref ? { ref, key: `${ref.table === 'sleep' ? 's' : ref.table === 'routine' ? 'r' : 'a'}${ref.id}` } : null;
  };
  const shown = listed.filter((it) => {
    const f = feedOfDose(it);
    if (f && listedKeys.has(f.key)) return false;
    const p = parentOfDiaper(it);
    return !p || !listedKeys.has(p.key);
  });
  /** Diapers to show under a sleep, bath, activity or feed row (whatever the kind filter). */
  const diapersUnder = (it: RecordItem): RoutineRecord[] => {
    if (it.kind === 'medicine' || it.kind === 'meal') return [];
    const table = it.kind === 'sleep' ? 'sleep' : it.kind === 'routine' ? 'routine' : 'activities';
    const list = linkedDiapers.byRecord.get(linkedKey({ table, id: it.row.id })) ?? [];
    return list.filter((d) => isDiaperOnly(d) && !isPendingDelete(`routine-records:r${d.id}`));
  };
  /** "During the 13:00 nap" for a diaper listed on its own (its record is filtered out). */
  const parentTimeOfDiaper = (it: RecordItem): string | null => {
    if (it.kind === 'routine' && linkedDiapers.links.get(it.row.id)?.table === 'growth') return 'With a measure';
    const p = parentOfDiaper(it);
    if (!p) return null;
    const parent = items.find((x) => x.key === p.key);
    if (parent?.kind === 'routine') return `With the ${normalizeRoutineTimeHHMM(parent.row.time)} feed`;
    if (!parent || (parent.kind !== 'sleep' && parent.kind !== 'bath' && parent.kind !== 'activity' && parent.kind !== 'fussy')) return null;
    const t = hhmm(parent.row.time);
    const what =
      parent.kind === 'sleep'
        ? parent.row.sleep_type === 'night'
          ? 'night sleep'
          : 'nap'
        : activityTitle(parent.row).toLowerCase();
    return t ? `With the ${t} ${what}` : `With a ${what}`;
  };
  /** Doses to show under a feed row (all doses linked to it, whatever the kind filter). */
  const dosesUnder = (it: RecordItem): HealthRecord[] => {
    if (it.kind !== 'routine' && it.kind !== 'meal') return [];
    const list = feedDoseLinks.byFeed.get(feedKey({ table: it.kind === 'meal' ? 'meals' : 'routine', id: it.row.id })) ?? [];
    return list.filter((d) => !isPendingDelete(`routine-records:h${d.id}`) && isMedicineDose(d));
  };
  /** "With the 08:30 feed" for a dose listed on its own (its feed is filtered out). */
  const feedTimeOfDose = (it: RecordItem): string | null => {
    const f = feedOfDose(it);
    if (!f) return null;
    const feed = items.find((x) => x.key === f.key);
    if (!feed || (feed.kind !== 'routine' && feed.kind !== 'meal')) return 'With a feed';
    const t = feed.kind === 'routine' ? normalizeRoutineTimeHHMM(feed.row.time) : hhmm(feed.row.time);
    return t ? `With the ${t} ${feed.kind === 'meal' ? 'meal' : 'feed'}` : 'With a feed';
  };
  // Group the rows by day, newest day first; the latest days are listed, each folded until tapped.
  const allGroups: Array<{ date: string; rows: RecordItem[] }> = [];
  for (const it of shown) {
    const last = allGroups[allGroups.length - 1];
    if (last && last.date === it.date) last.rows.push(it);
    else allGroups.push({ date: it.date, rows: [it] });
  }
  const groups = expanded ? allGroups : allGroups.slice(0, dayLimit);
  const canExpand = allGroups.length > dayLimit;

  const toggleKinds: ToggleKind[] = ['feed', 'diaper', 'sleep', 'bath', 'activity', 'fussy', 'medicine'];
  const toggleLabels: Record<ToggleKind, string> = {
    feed: 'Feeds',
    diaper: 'Diapers',
    sleep: 'Sleep',
    bath: 'Baths',
    activity: 'Activities',
    fussy: 'Fussy',
    medicine: 'Medicine',
  };
  const feedCount = (feedPart !== 'meal' ? counts.milk : 0) + (feedPart !== 'milk' ? counts.meal : 0);
  const toggleItems = toggleKinds
    // Medicine, Baths, Activities and Fussy appear once one has been logged.
    .filter((k) => (k === 'medicine' ? medicineOffered : k === 'bath' || k === 'activity' || k === 'fussy' ? counts[k] > 0 : true))
    .map((kind) => ({ kind: kind as DataKind, label: toggleLabels[kind], count: kind === 'feed' ? feedCount : counts[kind] }));

  const pick = (next: RecordFilter) => {
    // Kept in the toggle's order, so the empty-list words and totals read the same whichever was tapped first.
    setFilter(toggleKinds.filter((k) => next.includes(k)));
    setExpanded(false);
    setPendingDelete(null);
  };

  const askEdit = (target: RoutineEditTarget) => {
    if (isEditUnlocked) requestRecordEdit(target);
    else setPendingEdit(target);
  };

  // Confirm first (shared pop-up), then hide the row with an Undo bar (round 3 review, P1).
  const remove = (it: RecordItem, label: string) => {
    setPendingDelete(null);
    deleteWithUndo(`routine-records:${it.key}`, label, () => {
      if (it.kind === 'routine') onDeleteRoutine(it.row.id);
      else if (it.kind === 'sleep') void sleep.remove(it.row.id);
      else if (it.kind === 'bath' || it.kind === 'activity' || it.kind === 'fussy') void activities.remove(it.row.id);
      else if (it.kind === 'medicine') void health.remove(it.row.id);
      else void meals.remove(it.row.id);
    });
  };

  // Resume: the timer of a record from the last day runs again (timerResume.ts).
  const { notice, tell } = useResumeNotice();
  const resumeOf = (it: RecordItem): (() => void) | null => {
    const profileId = activeProfile?.id;
    if (!profileId || it.row.id < 0 || !canResumeFrom(recordStartMs(it.row))) return null;
    if (it.kind === 'sleep') return () => tell(resumeSleep(profileId, it.row));
    if (it.kind === 'bath' || it.kind === 'activity' || it.kind === 'fussy') return () => tell(resumeActivity(profileId, it.row));
    if (it.kind === 'routine' && (it.row.feed_duration_min ?? 0) > 0) {
      return readFeedTimer(profileId)?.resumeOf === it.row.id ? null : () => tell(resumeFeed(profileId, it.row));
    }
    return null;
  };

  const only = filter.length === 1 ? filter[0] : null;
  const emptyText =
    filter.length > 1
      ? 'Nothing of these kinds logged yet.'
      : only === 'feed'
      ? `No ${feedPart === 'meal' ? 'meals' : feedPart === 'milk' ? 'milk feeds' : 'feeds'} logged yet. Tap Feed to add one.`
      : only === 'diaper'
        ? 'No diaper changes logged yet. Tap Diaper to add one.'
        : only === 'sleep'
          ? 'No sleeps logged yet. Tap Sleep to start the timer or log a past sleep.'
          : only === 'bath'
            ? 'No baths logged yet. Use the Bath tab on the Activity card.'
          : only === 'activity'
            ? 'No activities logged yet. Use the Activity tab on the Activity card.'
            : only === 'fussy'
              ? 'No fussy spells logged yet. Use the Fussy tab on the Activity card.'
            : only === 'medicine'
              ? 'No medicine doses logged yet. Tap Log a dose on the Medicine card.'
            : 'Nothing logged yet. Tap Feed, Diaper or Sleep to add an entry.';

  /** The main amount, shown on the title line (round 3 review, U15). */
  const renderAmount = (it: RecordItem) => {
    const cls = 'font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap';
    if (it.kind === 'sleep' || it.kind === 'bath' || it.kind === 'activity' || it.kind === 'fussy') {
      return <span className={cls}>{it.minutes !== null && it.minutes > 0 ? formatSleepMinutes(it.minutes) : '–'}</span>;
    }
    if (it.kind === 'medicine') {
      const dose = formatDose(it.row);
      return dose ? <span className={cls}>{dose}</span> : null;
    }
    if (it.kind === 'meal') {
      return it.row.amount ? (
        <span className="text-xs font-semibold text-stone-700 dark:text-stone-200 whitespace-nowrap">{it.row.amount}</span>
      ) : null;
    }
    const totalMl = roundMl((it.row.emb_mL ?? 0) + (it.row.formula_mL ?? 0));
    return totalMl > 0 ? <span className={cls}>{totalMl} mL</span> : null;
  };

  /** Milk split and diaper tags, on a full-width line under the detail. */
  const renderExtras = (it: RecordItem) => {
    if (it.kind !== 'routine') return null;
    const row = it.row;
    const ebm = row.emb_mL ?? 0;
    const formula = row.formula_mL ?? 0;
    const milk = ebm > 0 && formula > 0 ? `EBM ${ebm} + formula ${formula}` : ebm > 0 ? 'EBM' : formula > 0 ? 'Formula' : '';
    if (!milk && !row.diaper && !row.stool) return null;
    return (
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.6875rem]">
        {milk && <span className="font-mono text-stone-500 dark:text-stone-400">{milk}</span>}
        {row.diaper && <span className={`font-semibold ${getDiaperBadgeClass(row.diaper)}`}>{row.diaper}</span>}
        {row['diaper load'] !== null && row['diaper load'] > 1 && (
          <span className={`font-mono font-bold ${getDiaperLoadBadgeClass(row['diaper load'])}`}>
            {formatDiaperLoadText(row['diaper load'])}
          </span>
        )}
        {stoolWords(row) && <span className={`font-bold ${getStoolBadgeClass(row.stool)}`}>{stoolWords(row)}</span>}
      </span>
    );
  };

  /** Diapers changed with this sleep, bath, activity or feed; tapping one edits it. */
  const renderDiapers = (it: RecordItem) => {
    const list = diapersUnder(it);
    if (list.length === 0) return null;
    return (
      <span className="flex flex-col items-start gap-0.5 mt-0.5" aria-label="Diaper changes with this record">
        {list.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onEditRoutine(d)}
            className="max-w-full inline-flex items-center gap-1.5 min-h-8 -my-0.5 px-2 rounded-lg bg-sky-50 dark:bg-sky-950/30 text-[0.6875rem] font-semibold text-sky-800 dark:text-sky-200 text-left hover:bg-sky-100 dark:hover:bg-sky-900/40 cursor-pointer"
            title="Edit this diaper"
          >
            <Droplets className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="break-words">{diaperLine(d)}</span>
            <span className="font-mono font-normal whitespace-nowrap text-sky-700/80 dark:text-sky-300/80">at {normalizeRoutineTimeHHMM(d.time)}</span>
          </button>
        ))}
      </span>
    );
  };

  /** Medicine given with this feed, one line each; tapping a line edits that dose. */
  const renderDoses = (it: RecordItem) => {
    const doses = dosesUnder(it);
    if (doses.length === 0) return null;
    const feedTime = it.kind === 'routine' ? normalizeRoutineTimeHHMM(it.row.time) : hhmm(it.row.time);
    return (
      <span className="flex flex-col items-start gap-0.5 mt-0.5" aria-label="Medicine with this feed">
        {doses.map((d) => {
          const t = hhmm(d.time);
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => askEdit({ kind: 'medicine', record: d })}
              className="max-w-full inline-flex items-center gap-1.5 min-h-8 -my-0.5 px-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-[0.6875rem] font-semibold text-rose-800 dark:text-rose-200 text-left hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
              title="Edit this dose"
            >
              <Pill className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="break-words">{doseLine(d)}</span>
              {t && t !== feedTime && <span className="font-mono font-normal whitespace-nowrap text-rose-700/80 dark:text-rose-300/80">at {t}</span>}
            </button>
          );
        })}
      </span>
    );
  };

  const describe = (it: RecordItem): { kind: DataKind; title: string; detail: string; firstTime?: boolean } => {
    if (it.kind === 'sleep') {
      return {
        kind: 'sleep',
        title: it.row.sleep_type === 'night' ? 'Night sleep' : 'Nap',
        detail: [it.end ? `Until ${it.end}` : null, it.row.place, it.row.name].filter(Boolean).join(' · '),
      };
    }
    if (it.kind === 'bath' || it.kind === 'activity' || it.kind === 'fussy') {
      return {
        kind: it.kind,
        title: activityTitle(it.row),
        detail: [it.end ? `Until ${it.end}` : null, it.row.name].filter(Boolean).join(' · '),
      };
    }
    if (it.kind === 'medicine') {
      const hours = Number(it.row.interval_hours);
      return {
        kind: 'medicine',
        title: it.row.medicine || 'Medicine',
        detail: [feedTimeOfDose(it), Number.isFinite(hours) && hours > 0 ? `Every ${hours} h` : null, it.row.name]
          .filter(Boolean)
          .join(' · '),
      };
    }
    if (it.kind === 'meal') {
      return {
        kind: 'meal',
        title: it.row.food || 'Meal',
        detail: [it.row.first_time ? 'First time' : null, hasReaction(it.row) ? `Reaction: ${it.row.reaction}` : null, it.row.name]
          .filter(Boolean)
          .join(' · '),
        firstTime: Boolean(it.row.first_time),
      };
    }
    const row = it.row;
    const feed = isFeedRow(row);
    const method = formatFeedingMethodLabel(row.feeding_method);
    return {
      kind: feed ? 'milk' : 'diaper',
      title: feed ? method || 'Feed' : 'Diaper',
      detail: [
        row.feed_duration_min !== null && row.feed_duration_min > 0 ? `${row.feed_duration_min} min` : null,
        parentTimeOfDiaper(it),
        row.name,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  };

  return (
    <div id="routine-records" className="scroll-mt-3 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
      <div className="px-4 pt-4 pb-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
          <div className="flex items-center gap-1.5">
            {shown.length > 0 && <UnfoldAllButton folds={dayFolds} />}
            {loggers.length > 1 && (
              <CaregiverFilter loggers={loggers} value={loggerFilter} onChange={onLoggerFilterChange} label="Filter records by caregiver" />
            )}
          </div>
        </div>
        <KindToggle
          label="Show records of"
          className="flex-wrap"
          items={toggleItems}
          selected={filter}
          onToggle={(kind) => {
            const k = kind as ToggleKind;
            pick(filter.includes(k) ? filter.filter((f) => f !== k) : [...filter, k]);
          }}
          all={{ selected: filter.length === 0, onSelect: () => pick([]), count: items.length }}
        />
        {filter.includes('feed') && feedParts.milk && feedParts.meal && (
          <FeedPartSwitch
            label="Feed records"
            plural
            value={chosenFeedPart}
            onChange={(part) => {
              setFeedPart(part);
              setExpanded(false);
            }}
          />
        )}
      </div>

      <DraftRecords profileId={activeProfile?.id} />
      {notice}

      {shown.length === 0 ? (
        <div className="px-6 pb-8 pt-4 text-center text-xs text-stone-500 dark:text-stone-400">{emptyText}</div>
      ) : (
        <div className="border-t border-stone-100 dark:border-stone-800">
          {groups.map((g) => {
            const totals = totalsByDay.get(g.date);
            const totalsText = totals ? dayTotalsText(totals, filter, feedPart) : '';
            const ageLabel =
              activeProfile?.type === 'baby' ? formatAgeFromBirthDate(activeProfile.dateOfEvent, g.date) : null;
            return (
              <section key={g.date} aria-label={formatDayLabel(g.date, today)}>
                <DayFoldHeading
                  label={formatDayLabel(g.date, today)}
                  ageLabel={ageLabel}
                  totals={totalsText}
                  count={g.rows.length}
                  open={dayFolds.isOpen(g.date)}
                  onToggle={() => dayFolds.toggle(g.date)}
                />
                {dayFolds.isOpen(g.date) && (
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {g.rows.slice(0, dayFolds.rowLimit(g.date)).map((it) => {
                    const d = describe(it);
                    const style = DATA_KINDS[d.kind];
                    const Icon = d.firstTime ? Sparkles : style.icon;
                    const time = it.kind === 'routine' ? normalizeRoutineTimeHHMM(it.row.time) : hhmm(it.row.time);
                    const editLabel = `Edit ${style.label.toLowerCase()} entry ${formatDayLabel(it.date, today)} ${time}`;
                    const resume = resumeOf(it);
                    const openEdit = () =>
                      it.kind === 'routine'
                        ? onEditRoutine(it.row)
                        : askEdit(
                            it.kind === 'sleep'
                              ? { kind: 'sleep', record: it.row }
                              : it.kind === 'bath' || it.kind === 'activity' || it.kind === 'fussy'
                                ? { kind: 'activity', record: it.row }
                              : it.kind === 'medicine'
                                ? { kind: 'medicine', record: it.row }
                                : { kind: 'meal', record: it.row }
                          );
                    return (
                      <li
                        key={it.key}
                        // Tap anywhere on the row to edit it (round 3 review, P8); the buttons keep working.
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button, a, input, [role="tooltip"]')) return;
                          openEdit();
                        }}
                        className="px-4 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-stone-50/70 dark:hover:bg-stone-800/40"
                      >
                        <span className="w-11 shrink-0 font-mono text-[0.8125rem] font-bold tabular-nums text-stone-900 dark:text-white">
                          {time || '–'}
                        </span>
                        <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
                          <Icon className={`w-4 h-4 ${style.text}`} />
                        </span>
                        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span className="flex items-baseline justify-between gap-2 min-w-0">
                            <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white truncate">{d.title}</span>
                            {renderAmount(it)}
                          </span>
                          {(d.detail || it.row.remark) && (
                            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                              {d.detail && <span className="min-w-0">{d.detail}</span>}
                              {it.row.remark && <RemarkTooltipCell remark={it.row.remark} />}
                            </span>
                          )}
                          {renderExtras(it)}
                          {renderDoses(it)}
                          {renderDiapers(it)}
                        </div>
                        <div className="flex items-center shrink-0 -mr-1.5">
                          {resume && <ResumeButton what={`${d.title.toLowerCase()} ${time}`} onClick={resume} />}
                          <button
                            type="button"
                            onClick={openEdit}
                            className="p-2 min-w-9 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Edit entry"
                            aria-label={editLabel}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {(
                            <button
                              type="button"
                              onClick={() => remove(it, `${d.title.toLowerCase()} ${time}`)}
                              className="p-2 min-w-9 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Delete entry"
                              aria-label={`Delete ${style.label.toLowerCase()} entry ${formatDayLabel(it.date, today)} ${time}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                )}
                {dayFolds.isOpen(g.date) && <TodayShowAllButton folds={dayFolds} date={g.date} count={g.rows.length} />}
              </section>
            );
          })}
        </div>
      )}

      {canExpand && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="w-full px-5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>{expanded ? `Show latest ${dayLimit} days` : `Show all ${allGroups.length} days`}</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}

      <OlderHistoryNote className="mx-4 mb-4" />
      <RecentlyDeleted sources={DELETED_SOURCES} forms={ROUTINE_DRAFT_FORMS} />
      <EditAuthModal
        isOpen={Boolean(pendingEdit)}
        title={pendingEdit?.kind === 'sleep' ? 'Confirm Edit Sleep' : pendingEdit?.kind === 'activity' ? 'Confirm Edit Activity' : pendingEdit?.kind === 'medicine' ? 'Confirm Edit Dose' : 'Confirm Edit Meal'}
        description={
          pendingEdit
            ? `Check the box below to edit the ${
                pendingEdit.kind === 'medicine'
                  ? `${pendingEdit.record.medicine ?? 'medicine'} dose`
                  : pendingEdit.kind === 'activity'
                    ? activityTitle(pendingEdit.record).toLowerCase()
                    : pendingEdit.kind
              } from ${pendingEdit.record.date ?? ''} ${hhmm(pendingEdit.record.time)}.`
            : undefined
        }
        onClose={() => setPendingEdit(null)}
        onAuthenticated={() => {
          if (pendingEdit) {
            const target = pendingEdit;
            setPendingEdit(null);
            requestRecordEdit(target);
          }
        }}
      />
    </div>
  );
};
