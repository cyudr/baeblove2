import type { PerFeedTarget } from '../feedSizeLimits';
import {
  APP_CONFIG,
  type MilkFormulaConfig,
} from '../../appConfig.ts';
import {
  parseCalendarDateUTC,
} from '../ageCalculator.ts';
import type {
  RoutineRecord,
} from '../../types';

// Moved out of careInterpreter.ts with the code unchanged.

/** One record inside a feed that holds a breastfeed and a bottle, in time order. */
export interface FeedPart {
  id: number;
  time: string;
  /** Millilitres of the record (0 for a breastfeed). */
  ml: number;
  /** How much of it is EBM; the rest is formula. */
  ebmMl: number;
  /** Minutes at the breast (0 for a bottle). */
  breastMin: number;
  isLatch: boolean;
  name: string;
}

export interface DailyFeedEntry {
  sortKey: string;
  time: string;
  ebmMl: number;
  formulaMl: number;
  totalMl: number;
  /** True when the feed also held a breastfeed (a latch, then a bottle), with its minutes. */
  hasBreastfeed?: boolean;
  breastfeedMin?: number;
  /** Each breastfeed in the feed, and when its milk began, so the two are drawn apart. */
  breastfeeds?: { time: string; durationMin: number }[];
  milkTime?: string;
  /** The records of such a feed, so the Milk intake bar draws each at its own place and time. */
  parts?: FeedPart[];
  /** How long the feed took, in minutes (0 when not logged). Feed marks stretch over it. */
  durationMin?: number;
  /** Caregivers who logged the feeds in this session ("Logged by" in the bar tip). */
  loggedBy?: string[];
  /** Routine row ids merged into this feed (tap a Milk intake bar slice to edit them). */
  recordIds?: number[];
}

export interface DailyRoutineBucket {
  date: string;
  ebmMl: number;
  formulaMl: number;
  totalMl: number;
  feedCount: number;
  feedEntries: DailyFeedEntry[];
  /** Feeds with a breastfeed (latch), alone or with a bottle: counted in feedCount, its minutes in no mL total. */
  breastfeedCount: number;
  breastfeedMin: number;
  /** Breastfeeds without any millilitres; one with a bottle is in feedEntries (hasBreastfeed). */
  breastfeedEntries: { sortKey: string; time: string; durationMin: number; loggedBy?: string[]; recordIds?: number[] }[];
  /** Feeds logged with only how long they took (no millilitres, not a latch): amount not known. */
  unmeasuredFeedEntries?: { sortKey: string; time: string; durationMin: number }[];
  totalDurationMin: number;
  avgDurationMin: number | null;
  wetDiapers: number;
  dirtyDiapers: number;
  mixedDiapers: number;
  totalDiapers: number;
  /**
   * Diapers with stool, by stool colour code ('Y', 'BR', ...). Key '' = stool with no colour
   * logged. Wet-only diapers are not in here. Drives the stool colour stacks on the Diapers trend.
   */
  stoolByColour: Record<string, number>;
}

export const DEFAULT_MILK_FORMULA: MilkFormulaConfig = APP_CONFIG.feeding.defaultMilkFormula;

export const MIN_MILK_TARGET_AGE_DAYS = APP_CONFIG.feeding.minMilkTargetAgeDays;

export function getAgeDaysOnDate(
  dateStr: string,
  birthDate?: string | null
): number | null {
  if (!birthDate) return null;
  const dateUtc = parseCalendarDateUTC(dateStr);
  const birthUtc = parseCalendarDateUTC(birthDate);
  if (dateUtc === null || birthUtc === null) return null;
  return Math.round((dateUtc - birthUtc) / APP_CONFIG.calendar.msPerDay);
}

export function isMilkTargetEligibleOnDate(
  dateStr: string,
  birthDate?: string | null
): boolean {
  const ageDays = getAgeDaysOnDate(dateStr, birthDate);
  if (ageDays === null) return true;
  return ageDays >= MIN_MILK_TARGET_AGE_DAYS;
}

export interface RoutineInterpretation {
  activeDateLabel: string;
  isToday: boolean;
  todayBucket: DailyRoutineBucket;
  sevenDayAvgMl: number | null;
  ebmSharePct: number;
  formulaSharePct: number;
  avgMlPerFeed: number | null;
  milkTargetEligible: boolean;
  focusAgeDays: number | null;
  minRateMlPerKg: number;
  maxRateMlPerKg: number;
  effectiveTargetMlPerKg: number | null;
  estimatedTargetMl: number | null;
  targetMinMl: number | null;
  targetMaxMl: number | null;
  perFeedMinMl: number | null;
  perFeedMaxMl: number | null;
  /** The user's minimum and maximum feed size (mL) from the milk formula settings; null = not set. */
  minFeedSettingMl: number | null;
  maxFeedSettingMl: number | null;
  /** False: breastfeeds are left out of the next feed (milk formula settings). */
  breastfeedsCountForNextFeed: boolean;
  /** Suggested mL per feed: the baby's own recent median kept inside the per-feed range, else the target share. */
  recommendedFeedMl: number | null;
  recommendedFeedSource: 'own' | 'target' | null;
  /** Daily target divided by feeds a day, at most the maximum feed size (perFeedTargetFor). */
  targetFeedMl: number | null;
  /** The same with the feeds it is shared over and its range. */
  perFeedTarget: PerFeedTarget | null;
  /** 'toddler': flat daily range by age instead of weight × mL per kg. */
  dailyTargetSource: 'weight' | 'toddler';
  /** True when the daily min, target or max was held at the daily cap (feeding.maxDailyMilkMl). */
  dailyTargetCapped: boolean;
  /** Median of recent bottle-only feeds (mL), before clamping; null with too few feeds. */
  ownMedianFeedMl: number | null;
  /** Feeds a day from the milk formula settings, used for the per-feed amount and timing cadence. */
  feedsPerDay: number;
  targetProgressPct: number | null;
  lastFeedLabel: string | null;
  dailySeries: DailyRoutineBucket[];
  insights: string[];
}



export interface BoxPlotStats {
  count: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean: number;
  total: number;
}

export interface RoutinePeriodBoxPlotBucket {
  key: string;
  label: string;
  rangeLabel: string;
  daysWithFeeds: number;
  daysWithDiapers: number;
  milkStats: BoxPlotStats | null;
  diaperStats: BoxPlotStats | null;
  ebmTotalMl: number;
  formulaTotalMl: number;
  avgFeedsPerDay: number | null;
  wetTotal: number;
  mixedTotal: number;
  dirtyTotal: number;
  avgWetPerDay: number | null;
}

export function getRoutineRecordDate(record: RoutineRecord): string {
  if (record.date && /^\d{4}-\d{2}-\d{2}/.test(record.date)) {
    return record.date.slice(0, 10);
  }
  return record.created_at.slice(0, 10);
}

export const STOOL_TYPE_OPTIONS = APP_CONFIG.diaper.stoolTypeOptions;

export const FEEDING_METHOD_OPTIONS = APP_CONFIG.feeding.methodOptions;

export type FeedingMethodValue = (typeof FEEDING_METHOD_OPTIONS)[number]['value'];

export function normalizeFeedingMethod(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'bottle' || lower.includes('bottle')) return 'bottle';
  if (
    lower === 'latch' ||
    lower.includes('latch') ||
    lower === 'breast' ||
    lower === 'breastfeed' ||
    lower === 'breastfeeding' ||
    lower === 'nursing' ||
    lower === 'direct'
  ) {
    return 'latch';
  }
  if (lower === 'cup' || lower.includes('cup')) return 'cup';
  if (lower === 'stringe' || lower === 'syringe' || lower.includes('stringe') || lower.includes('syringe')) {
    return 'stringe';
  }
  return trimmed;
}

export function formatFeedingMethodLabel(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return '';
  const normalized = normalizeFeedingMethod(raw);
  const found = FEEDING_METHOD_OPTIONS.find((opt) => opt.value === normalized);
  if (found) return found.label;
  return raw.trim();
}

function parsePositiveMetric(value: number | string | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

/**
 * Auto-detect default feeding method from feeding inputs:
 * - EBM (mL) or Formula (mL) detected -> "bottle"
 * - Otherwise -> "" (a duration alone is how long the feed took, not a sign of breastfeeding;
 *   only a feed logged in Routine with the latch method is a breastfeed)
 */
export function detectDefaultFeedingMethod(params: {
  ebmMl?: number | string | null;
  formulaMl?: number | string | null;
  feedDurationMin?: number | string | null;
}): FeedingMethodValue | '' {
  const hasEbm = parsePositiveMetric(params.ebmMl) > 0;
  const hasFormula = parsePositiveMetric(params.formulaMl) > 0;

  if (hasEbm || hasFormula) return 'bottle';
  return '';
}

export function normalizeRoutineTimeHHMM(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const DEFAULT_DIAPER_LOAD = APP_CONFIG.diaper.defaultLoad;

export type StoolTypeCode = (typeof STOOL_TYPE_OPTIONS)[number]['code'];

export interface ParsedStoolValue {
  type: StoolTypeCode | '';
  custom: string;
}

export function parseStoolValue(raw: string | null | undefined): ParsedStoolValue {
  if (!raw || !raw.trim()) {
    return { type: '', custom: '' };
  }
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  let type: StoolTypeCode | '' = '';
  if (/\bp\b/i.test(trimmed) || lower.includes('pale') || lower.includes('white') || lower.includes('clay')) {
    type = 'P';
  } else if (/\bbl\b/i.test(trimmed) || lower.includes('black')) {
    type = 'BL';
  } else if (/\bbr\b/i.test(trimmed) || lower.includes('brown')) {
    type = 'BR';
  } else if (/\br\b/i.test(trimmed) || /\bred\b/i.test(lower) || lower.includes('bloody')) {
    type = 'R';
  } else if (
    /\bgy\b/i.test(trimmed) ||
    lower.includes('greenish yellow') ||
    lower.includes('green-yellow') ||
    lower.includes('green yellow')
  ) {
    type = 'GY';
  } else if (/\bm\b/i.test(trimmed) || lower.includes('meconium')) {
    type = 'M';
  } else if (/\bg\b/i.test(trimmed) || lower.includes('greenish') || /\bgreen\b/i.test(lower)) {
    type = 'G';
  } else if (/\by\b/i.test(trimmed) || lower.includes('yellow')) {
    type = 'Y';
  }

  if (type) {
    return { type, custom: '' };
  }

  const strippedCount = trimmed.replace(/\b(?:\d+\s*x|x\s*\d+)\b/gi, '').trim();
  return { type: '', custom: strippedCount || trimmed };
}

export function normalizeStoolValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const parsed = parseStoolValue(trimmed);
  return parsed.type || parsed.custom;
}

export function parseDiaperLoadCount(raw: unknown, fallback = 1): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const match = trimmed.match(/(?:^|\b)(?:x\s*(\d+)|(\d+)\s*x|(\d+))(?:\b|$)/i);
  if (!match) return fallback;
  const parsed = Number(match[1] || match[2] || match[3]);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : fallback;
}

/** On-screen diaper load: "×2" (H9). Imports and AI prompts keep formatDiaperLoad's "x2". */
export function formatDiaperLoadText(count: number): string {
  return formatDiaperLoad(count).replace(/^x/, '×');
}

export function formatDiaperLoad(count: number): string {
  const safe = Number.isFinite(count) && count >= 1 ? Math.round(count) : 1;
  return `x${safe}`;
}

export function getDiaperLoadBadgeClass(raw: unknown): string {
  const count = parseDiaperLoadCount(raw, 1);
  if (count <= 1) {
    return 'text-emerald-700 dark:text-emerald-300 [text-shadow:0_0_10px_rgba(16,185,129,0.55)] dark:[text-shadow:0_0_12px_rgba(52,211,153,0.75)]';
  }
  if (count === 2) {
    return 'text-sky-700 dark:text-sky-300 [text-shadow:0_0_10px_rgba(14,165,233,0.6)] dark:[text-shadow:0_0_12px_rgba(56,189,248,0.8)]';
  }
  if (count === 3) {
    return 'text-amber-700 dark:text-amber-300 [text-shadow:0_0_10px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_12px_rgba(251,191,36,0.85)]';
  }
  if (count === 4) {
    return 'text-orange-700 dark:text-orange-300 [text-shadow:0_0_10px_rgba(249,115,22,0.65)] dark:[text-shadow:0_0_12px_rgba(251,146,60,0.85)]';
  }
  return 'text-rose-700 dark:text-rose-300 [text-shadow:0_0_10px_rgba(244,63,94,0.65)] dark:[text-shadow:0_0_12px_rgba(251,113,133,0.85)]';
}

export function getFeedingMethodBadgeClass(raw: string | null | undefined): string {
  const normalized = normalizeFeedingMethod(raw);
  switch (normalized) {
    case 'bottle':
      return 'text-sky-700 dark:text-sky-300 [text-shadow:0_0_10px_rgba(14,165,233,0.6)] dark:[text-shadow:0_0_12px_rgba(56,189,248,0.8)]';
    case 'latch':
      return 'text-rose-700 dark:text-rose-300 [text-shadow:0_0_10px_rgba(244,63,94,0.6)] dark:[text-shadow:0_0_12px_rgba(251,113,133,0.8)]';
    case 'cup':
      return 'text-violet-700 dark:text-violet-300 [text-shadow:0_0_10px_rgba(139,92,246,0.6)] dark:[text-shadow:0_0_12px_rgba(167,139,250,0.85)]';
    case 'stringe':
      return 'text-teal-700 dark:text-teal-300 [text-shadow:0_0_10px_rgba(20,184,166,0.6)] dark:[text-shadow:0_0_12px_rgba(45,212,191,0.8)]';
    default:
      return 'text-indigo-700 dark:text-indigo-300 [text-shadow:0_0_10px_rgba(99,102,241,0.6)] dark:[text-shadow:0_0_12px_rgba(129,140,248,0.8)]';
  }
}

export function getDiaperBadgeClass(diaper: string | null | undefined): string {
  const kind = classifyDiaperValue(diaper ?? null);
  switch (kind) {
    case 'wet':
      return 'text-blue-700 dark:text-blue-300 [text-shadow:0_0_10px_rgba(59,130,246,0.6)] dark:[text-shadow:0_0_12px_rgba(96,165,250,0.85)]';
    case 'dirty':
      return 'text-amber-700 dark:text-amber-300 [text-shadow:0_0_10px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_12px_rgba(251,191,36,0.85)]';
    case 'mixed':
      return 'text-purple-700 dark:text-purple-300 [text-shadow:0_0_10px_rgba(168,85,247,0.6)] dark:[text-shadow:0_0_12px_rgba(192,132,252,0.85)]';
    default:
      return 'text-stone-600 dark:text-stone-300 [text-shadow:0_0_8px_rgba(120,113,108,0.35)] dark:[text-shadow:0_0_10px_rgba(168,162,158,0.45)]';
  }
}

/** Plain word for a stool value ('Y' becomes 'Yellow'); free text is returned as typed. */
export function formatStoolWord(raw: string | null | undefined): string {
  const parsed = parseStoolValue(raw);
  if (parsed.type) return APP_CONFIG.diaper.stoolTypeWords[parsed.type] ?? parsed.type;
  return parsed.custom;
}

/** True when the stool value is one the doctor should hear about (pale, red, black). */
export function isStoolWarning(raw: string | null | undefined): boolean {
  const parsed = parseStoolValue(raw);
  return Boolean(parsed.type) && APP_CONFIG.diaper.stoolWarningCodes.includes(parsed.type);
}

export function getStoolBadgeClass(raw: string | null | undefined): string {
  const parsed = parseStoolValue(raw);
  switch (parsed.type) {
    case 'BR':
      return 'text-amber-800 dark:text-amber-300';
    case 'P':
    case 'R':
    case 'BL':
      return 'text-red-700 dark:text-red-300 underline decoration-dotted';
    case 'M':
      return 'text-zinc-800 dark:text-zinc-200 [text-shadow:0_0_10px_rgba(63,63,70,0.55)] dark:[text-shadow:0_0_12px_rgba(212,212,216,0.65)]';
    case 'G':
      return 'text-green-700 dark:text-green-300 [text-shadow:0_0_10px_rgba(34,197,94,0.6)] dark:[text-shadow:0_0_12px_rgba(74,222,128,0.8)]';
    case 'GY':
      return 'text-lime-700 dark:text-lime-300 [text-shadow:0_0_10px_rgba(132,204,22,0.65)] dark:[text-shadow:0_0_12px_rgba(163,230,53,0.85)]';
    case 'Y':
      return 'text-yellow-700 dark:text-yellow-300 [text-shadow:0_0_10px_rgba(234,179,8,0.7)] dark:[text-shadow:0_0_12px_rgba(250,204,21,0.85)]';
    default:
      return 'text-orange-700 dark:text-orange-300 [text-shadow:0_0_10px_rgba(249,115,22,0.6)] dark:[text-shadow:0_0_12px_rgba(251,146,60,0.8)]';
  }
}

export function normalizeDiaperLoad(raw: unknown, fallback = ''): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return formatDiaperLoad(raw);
  }
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const match = raw.trim().match(/(?:^|\b)(?:x\s*(\d+)|(\d+)\s*x|(\d+))(?:\b|$)/i);
  if (!match) return fallback;
  const parsed = Number(match[1] || match[2] || match[3]);
  return Number.isFinite(parsed) && parsed >= 1 ? formatDiaperLoad(parsed) : fallback;
}

export function extractDiaperLoadFromText(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const match = raw.trim().match(/\b(?:x\s*(\d+)|(\d+)\s*x)\b/i);
  if (!match) return '';
  const parsed = Number(match[1] || match[2]);
  return Number.isFinite(parsed) && parsed >= 1 ? formatDiaperLoad(parsed) : '';
}

export function classifyDiaperValue(diaper: string | null): 'wet' | 'dirty' | 'mixed' | 'other' | null {
  if (!diaper) return null;
  const val = diaper.trim().toLowerCase();
  if (!val || val === 'none' || val === '-' || val === 'dry') return 'other';

  const hasWet = /\b(wet|pee|urine|u|w)\b/.test(val) || val.includes('wet') || val.includes('pee');
  const hasDirty =
    /\b(dirty|poop|poo|stool|bm|soiled|d|p)\b/.test(val) ||
    val.includes('poop') ||
    val.includes('dirty') ||
    val.includes('stool');
  const isMixed = val.includes('mix') || val.includes('both') || (hasWet && hasDirty);

  if (isMixed) return 'mixed';
  if (hasWet) return 'wet';
  if (hasDirty) return 'dirty';
  return 'other';
}
