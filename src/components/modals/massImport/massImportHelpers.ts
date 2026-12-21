import { APP_CONFIG } from '../../../appConfig';
import {
  DEFAULT_DIAPER_LOAD,
  formatDiaperLoad,
  formatFeedingMethodLabel,
  getGrowthRecordDate,
  normalizeFeedingMethod,
  normalizeRoutineTimeHHMM,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../../utils/careInterpreter';
import type {
  GrowthRecord,
  RoutineRecord,
} from '../../../types';
import {
  getLocalNowTimeStr as getCurrentTimeStr,
} from '../../../utils/ageCalculator';
import { parseMl } from '../../../utils/mlAmount';
import { type MassImportTable } from '../MassImportModal';

// Moved out of MassImportModal.tsx with the code unchanged.

export const DIAPER_PRESETS = APP_CONFIG.diaper.presets;

export function tempBadgeClasses(severity: 'low' | 'normal' | 'elevated' | 'fever'): string {
  switch (severity) {
    case 'normal':
      return 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'elevated':
      return 'bg-amber-100/80 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'fever':
      return 'bg-rose-100/80 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'low':
      return 'bg-sky-100/80 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
  }
}

export interface RoutineDraftRow {
  _key: string;
  selected: boolean;
  name: string;
  date: string;
  time: string;
  feedDurationMin: string;
  ebmMl: string;
  formulaMl: string;
  feedingMethod: string;
  methodTouched?: boolean;
  diaper: string;
  diaperLoad: string;
  stool: string;
  remark: string;
}

export interface GrowthDraftRow {
  _key: string;
  selected: boolean;
  name: string;
  date: string;
  time: string;
  dailyWeight: string;
  dailyLength: string;
  temperature: string;
  remark: string;
}

export interface BinaryAttachment {
  id: string;
  mimeType: string;
  data: string;
  fileName: string;
  previewUrl?: string;
}

export interface UploadedFileItem {
  id: string;
  fileName: string;
  kind: 'text' | 'binary';
  textContent?: string;
  binary?: BinaryAttachment;
}

export const MAX_MULTI_FILES = APP_CONFIG.ai.massImport.maxMultiFiles;

export function makeRowKey(prefix: string, idx: number): string {
  return `${prefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyRoutineRow(defaultDate: string, defaultLogger: string, idx = 0): RoutineDraftRow {
  return {
    _key: makeRowKey('rt', idx),
    selected: true,
    name: defaultLogger,
    date: defaultDate,
    time: getCurrentTimeStr(),
    feedDurationMin: '',
    ebmMl: '',
    formulaMl: '',
    feedingMethod: '',
    methodTouched: false,
    diaper: '',
    diaperLoad: DEFAULT_DIAPER_LOAD,
    stool: '',
    remark: '',
  };
}

export function createEmptyGrowthRow(defaultDate: string, defaultLogger: string, idx = 0): GrowthDraftRow {
  return {
    _key: makeRowKey('gr', idx),
    selected: true,
    name: defaultLogger,
    date: defaultDate,
    time: getCurrentTimeStr(),
    dailyWeight: '',
    dailyLength: '',
    temperature: '',
    remark: '',
  };
}

export const IMAGE_MIMES = new Set<string>(APP_CONFIG.ai.massImport.imageMimeTypes);
export const BINARY_FILE_MIMES = new Set<string>(APP_CONFIG.ai.massImport.binaryMimeTypes);

// ============================================================================
// Mass Import Gemini Prompts, Schemas, Normalizers & DB Duplicate Detection
// (All Mass Import prompt logic lives here; /api/gemini stays reusable)
// ============================================================================

const MASS_IMPORT_ROUTINE_ITEM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    date: { type: 'STRING', nullable: true, description: 'YYYY-MM-DD date' },
    time: { type: 'STRING', nullable: true, description: '24-hour HH:MM time' },
    ebmMl: { type: 'INTEGER', nullable: true, description: 'Expressed breast milk in mL' },
    formulaMl: { type: 'INTEGER', nullable: true, description: 'Infant formula in mL' },
    feedDurationMin: { type: 'INTEGER', nullable: true, description: 'Feed duration in minutes' },
    feedingMethod: {
      type: 'STRING',
      nullable: true,
      description: 'Feeding method: "bottle", "latch", "cup", or "stringe". Default "bottle" when ebmMl/formulaMl is present. feedDurationMin is only how long the feed took: never infer "latch" from it; use "latch" only when the source says breastfeeding or latching.',
    },
    diaper: { type: 'STRING', nullable: true, description: 'Wet, Dirty, Mixed, or custom' },
    diaperLoad: {
      type: 'STRING',
      nullable: true,
      description: 'Diaper/stool load multiplier formatted as "x1", "x2", "x3", etc. Default "x1" when diaper or stool is present.',
    },
    stool: {
      type: 'STRING',
      nullable: true,
      description: 'Stool color code ONLY: "M", "G", "GY", or "Y" (no x1/x2 behind it)',
    },
    name: { type: 'STRING', nullable: true, description: 'Caregiver who logged the entry' },
    remark: { type: 'STRING', nullable: true, description: 'Optional observation' },
  },
  required: [
    'date',
    'time',
    'ebmMl',
    'formulaMl',
    'feedDurationMin',
    'feedingMethod',
    'diaper',
    'diaperLoad',
    'stool',
    'name',
    'remark',
  ],
};

const MASS_IMPORT_GROWTH_ITEM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    date: { type: 'STRING', nullable: true, description: 'YYYY-MM-DD date' },
    time: { type: 'STRING', nullable: true, description: '24-hour HH:MM time' },
    dailyWeight: { type: 'NUMBER', nullable: true, description: 'Weight in kg' },
    dailyLength: { type: 'NUMBER', nullable: true, description: 'Length in cm' },
    temperature: { type: 'NUMBER', nullable: true, description: 'Temperature in °C' },
    name: { type: 'STRING', nullable: true, description: 'Caregiver who logged the entry' },
    remark: { type: 'STRING', nullable: true, description: 'Optional notes' },
  },
  required: ['date', 'time', 'dailyWeight', 'dailyLength', 'temperature', 'name', 'remark'],
};

export function buildMassImportGeminiPayload(params: {
  targetTable: MassImportTable;
  rawText: string;
  defaultDate: string;
  defaultLogger: string;
  attachments: Array<{ mimeType: string; data: string; fileName?: string }>;
}) {
  const { targetTable, rawText, defaultDate, defaultLogger, attachments } = params;
  const currentYear = defaultDate.slice(0, 4);
  const fileCount = attachments.length;

  const routineFieldRules = [
    'ROUTINE rows (feeding & diaper events):',
    '- date: YYYY-MM-DD format. Infer year from context or currentYear if only month/day is given; carry forward preceding date headings or use defaultDate.',
    '- time: 24-hour HH:MM format (e.g. "07:30", "19:45"). Convert AM/PM cleanly. Null if omitted.',
    '- ebmMl: integer milliliters of Expressed Breast Milk (EBM / breast milk / BM / pumped milk). Convert fl oz via 1 oz = 29.57 mL rounded to integer. Null if absent.',
    '- formulaMl: integer milliliters of infant formula (FM / formula). Convert fl oz to mL if needed. Null if absent.',
    '- feedDurationMin: integer minutes of feeding duration. Null if absent.',
    '- feedingMethod: feeding method ("bottle", "latch", "cup", or "stringe"). Use "bottle" by default when ebmMl or formulaMl is present. feedDurationMin is only how long the feed took: never infer "latch" from it; use "latch" only when the source says breastfeeding or latching. Null if not stated and no milk volume.',
    '- diaper: normalize to "Wet", "Dirty", or "Mixed" when clearly matching (pee/urine -> "Wet", poop/stool/BM -> "Dirty", both -> "Mixed"), or keep a concise custom label. Null if absent.',
    '- stool: baby stool color code ONLY using the legend M (Meconium), G (Greenish), GY (Greenish Yellow), Y (Yellow). Output ONLY the code ("M", "G", "GY", or "Y") with NO x1/x2/1x/2x behind it. Null if absent.',
    '- diaperLoad: multiplier/count formatted as "x1", "x2", "x3", "x4", etc. If a log writes "y x2", "m x4", "GY 3x", put the color code ("Y", "M", "GY") in stool and the multiplier ("x2", "x4", "x3") in diaperLoad. Use "x1" if diaper or stool is present with no explicit multiplier, or null if neither diaper nor stool is logged.',
    '- name: person who logged the entry (e.g. "Mom", "Dad", "Caregiver"). Do NOT put the baby name here. Use defaultLogger if omitted, or null if both empty.',
    '- remark: concise additional feeding/diaper notes. Null if none.',
  ].join('\n');

  const growthFieldRules = [
    'GROWTH rows (daily weight, length, & body temperature):',
    '- date: YYYY-MM-DD format. Infer year from context or currentYear if omitted; use defaultDate if absent.',
    '- time: 24-hour HH:MM format (e.g. "08:15", "19:30"). Convert AM/PM cleanly. Null if omitted.',
    '- dailyWeight: weight in kilograms (kg), decimal (e.g. 4.52). Convert grams (4520g -> 4.52) or lb/oz (1 lb = 0.453592 kg, 1 oz = 0.0283495 kg) to kg rounded to 2–3 decimals. Null if absent.',
    '- dailyLength: length/height in centimeters (cm), decimal (e.g. 58.5). Convert inches (1 in = 2.54 cm) or mm to cm rounded to 1 decimal. Null if absent.',
    '- temperature: body temperature in Celsius (°C), decimal (e.g. 36.8). Convert Fahrenheit (e.g. 98.6°F or values > 45) via (F - 32) * 5 / 9 rounded to 1 decimal. Null if absent.',
    '- name: person who logged the entry (e.g. "Mom", "Dad", "Nurse"). Do NOT put the baby name here. Use defaultLogger if omitted, or null if both empty.',
    '- remark: concise growth/vitals notes (e.g. "before feed", "post-vaccine check"). Null if none.',
  ].join('\n');

  const multiFileNote =
    fileCount > 1
      ? `Multiple files/images (${fileCount}) are attached. Read EVERY attachment thoroughly, combine all distinct entries in chronological order, and deduplicate exact duplicates that overlap between consecutive screenshots or pages.`
      : 'Read the provided input thoroughly and extract every distinct record.';

  const systemInstruction =
    targetTable === 'auto'
      ? [
          'You are a precise baby-care data classification and extraction engine.',
          'The provided photo(s), handwritten sheet(s), screenshot(s), PDF(s), or text file(s) may contain BOTH Routine records (feeds, milk volumes, durations, diapers) AND Growth records (weight, length/height, temperature), or only one of the two.',
          multiFileNote,
          'Carefully classify and extract EVERY Routine event into `routineRows` AND EVERY Growth/Vitals measurement into `growthRows`.',
          'If a single line/card contains both a feed/diaper AND a weight/length/temperature, place the feed/diaper fields into `routineRows` and the weight/length/temperature fields into `growthRows` using the same date/logger.',
          `Context: defaultDate="${defaultDate}", currentYear="${currentYear}", defaultLogger="${defaultLogger}".`,
          routineFieldRules,
          growthFieldRules,
          'Populate every recognized row object with all schema keys (using null for absent fields). Return empty arrays when a category has no records. Do not fabricate data.',
        ].join('\n\n')
      : targetTable === 'routine'
        ? [
            'You are a precise data extraction engine for a baby care Routine table.',
            'Extract EVERY distinct feeding or diaper log entry from all provided text, CSV, tables, chat logs, screenshots, photos, or PDFs into the rows array.',
            multiFileNote,
            `Context: defaultDate="${defaultDate}", currentYear="${currentYear}", defaultLogger="${defaultLogger}".`,
            routineFieldRules,
            'Populate every recognized row object with all fields (using null for absent fields). Do not fabricate rows. Skip header rows and empty lines.',
          ].join('\n\n')
        : [
            'You are a precise data extraction engine for a baby daily Growth & Vitals table.',
            'Extract EVERY distinct daily weight, length, or temperature measurement from all provided text, CSV, tables, chat logs, screenshots, photos, or PDFs into the rows array.',
            multiFileNote,
            `Context: defaultDate="${defaultDate}", currentYear="${currentYear}", defaultLogger="${defaultLogger}".`,
            growthFieldRules,
            'Populate every recognized row object with all fields (using null for absent fields). Do not fabricate rows. Skip header rows and empty lines.',
          ].join('\n\n');

  const responseSchema =
    targetTable === 'auto'
      ? {
          type: 'OBJECT',
          properties: {
            summary: {
              type: 'STRING',
              description:
                'Short 1-sentence summary of recognized routine rows and growth rows, including any unit conversions performed.',
            },
            routineRows: {
              type: 'ARRAY',
              description: 'All extracted routine (feeding/diaper) rows.',
              items: MASS_IMPORT_ROUTINE_ITEM_SCHEMA,
            },
            growthRows: {
              type: 'ARRAY',
              description: 'All extracted growth/vitals (weight/length/temperature) rows.',
              items: MASS_IMPORT_GROWTH_ITEM_SCHEMA,
            },
          },
          required: ['summary', 'routineRows', 'growthRows'],
        }
      : {
          type: 'OBJECT',
          properties: {
            summary: {
              type: 'STRING',
              description:
                'Short 1-sentence summary of recognized rows, detected columns, and any unit conversions performed.',
            },
            rows: {
              type: 'ARRAY',
              description: `All extracted ${targetTable} rows.`,
              items:
                targetTable === 'routine'
                  ? MASS_IMPORT_ROUTINE_ITEM_SCHEMA
                  : MASS_IMPORT_GROWTH_ITEM_SCHEMA,
            },
          },
          required: ['summary', 'rows'],
        };

  const prompt = [
    targetTable === 'auto'
      ? `Mode: AUTO-RECOGNIZE both "routine" (feeds/diapers) and "growth" (weight/length/temperature) records across ${fileCount > 1 ? `all ${fileCount} attached files` : 'this input'}.`
      : `Target table: "${targetTable}"`,
    `Default date if missing: ${defaultDate}`,
    defaultLogger ? `Default logger name if missing: ${defaultLogger}` : '',
    rawText
      ? `\nSource text data to parse:\n${rawText}`
      : fileCount > 1
        ? `\nExtract and combine all tabular or written records from all ${fileCount} attached documents/images.`
        : '\nExtract all tabular or written records from the attached document/image.',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    prompt,
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema,
    attachments: attachments.length > 0 ? attachments : null,
    thinkingLevel: 'LOW' as const,
  };
}

export function normalizeDateStr(val: unknown, fallback?: string): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const match = trimmed.match(/(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  if (fallback && /^\d{4}-\d{2}-\d{2}$/.test(fallback)) return fallback;
  return '';
}

export function normalizeTimeStr(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function normalizeIntStr(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return '';
  return String(Math.round(n));
}

export function normalizeFloatStr(val: unknown, decimals = 2): string {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '';
  const factor = Math.pow(10, decimals);
  return String(Math.round(n * factor) / factor);
}

export function normalizeTextStr(val: unknown, fallback = ''): string {
  if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  return fallback.trim();
}

export interface DuplicateMatch {
  level: 'duplicate' | 'conflict';
  reason: string;
}

function formatRoutineSummary(rec: RoutineRecord): string {
  const parts: string[] = [];
  if (rec.date) parts.push(rec.date);
  if (rec.time) parts.push(rec.time.slice(0, 5));
  if (rec.emb_mL !== null) parts.push(`EBM ${rec.emb_mL} mL`);
  if (rec.formula_mL !== null) parts.push(`Formula ${rec.formula_mL} mL`);
  if (rec.feed_duration_min !== null) parts.push(`${rec.feed_duration_min} min`);
  if (rec.feeding_method) parts.push(formatFeedingMethodLabel(rec.feeding_method));
  if (rec.diaper) parts.push(rec.diaper);
  if (rec['diaper load'] !== null) parts.push(formatDiaperLoad(rec['diaper load']));
  if (rec.stool) parts.push(`Stool ${rec.stool}`);
  return parts.join(' · ') || `Entry #${rec.id}`;
}

function formatRoutineDraftSummary(row: RoutineDraftRow): string {
  const parts: string[] = [];
  if (row.date) parts.push(row.date);
  const t = normalizeRoutineTimeHHMM(row.time);
  if (t) parts.push(t);
  if (row.ebmMl.trim() !== '') parts.push(`EBM ${row.ebmMl.trim()} mL`);
  if (row.formulaMl.trim() !== '') parts.push(`Formula ${row.formulaMl.trim()} mL`);
  if (row.feedDurationMin.trim() !== '') parts.push(`${row.feedDurationMin.trim()} min`);
  if (row.feedingMethod) parts.push(formatFeedingMethodLabel(row.feedingMethod));
  if (row.diaper.trim() !== '') parts.push(row.diaper.trim());
  const loadCount = parseDiaperLoadCount(row.diaperLoad, 1);
  if (row.diaper.trim() !== '' || row.stool.trim() !== '' || loadCount !== 1) {
    parts.push(formatDiaperLoad(loadCount));
  }
  if (row.stool.trim() !== '') parts.push(`Stool ${row.stool.trim()}`);
  return parts.join(' · ');
}

/**
 * Detect duplicated or conflicting routine entries strictly using Date and Time:
 * - Same date & time + identical data -> 'duplicate'
 * - Same date & time + differing data -> 'conflict'
 * Checks both existing DB records and other rows in the current import batch.
 */
export function findRoutineDuplicateMatch(
  row: RoutineDraftRow,
  existingRecords: RoutineRecord[],
  siblingRows: RoutineDraftRow[] = []
): DuplicateMatch | null {
  const rowDate = normalizeDateStr(row.date);
  if (!rowDate) return null;

  const rowTime = normalizeRoutineTimeHHMM(row.time);
  const rowLoadCount = parseDiaperLoadCount(row.diaperLoad, 1);
  const rowLoadChanged = rowLoadCount !== 1;
  const rowMethod = normalizeFeedingMethod(row.feedingMethod);
  const hasAnyMetric =
    row.ebmMl.trim() !== '' ||
    row.formulaMl.trim() !== '' ||
    row.feedDurationMin.trim() !== '' ||
    rowMethod !== '' ||
    row.diaper.trim() !== '' ||
    row.stool.trim() !== '' ||
    rowLoadChanged ||
    row.remark.trim() !== '';
  if (!hasAnyMetric) return null;

  const rowEbm = parseMl(row.ebmMl);
  const rowFormula = parseMl(row.formulaMl);
  const rowDur = row.feedDurationMin.trim() !== '' ? parseInt(row.feedDurationMin, 10) : null;
  const rowDiaper = row.diaper.trim().toLowerCase();
  const rowStool = normalizeStoolValue(row.stool).toLowerCase();
  const rowLoad: number | null =
    rowDiaper || rowStool || rowLoadChanged ? rowLoadCount : null;
  const rowRemark = row.remark.trim().toLowerCase();

  let conflictMatch: DuplicateMatch | null = null;
  const dateTimeLabel = rowTime ? `${rowDate} ${rowTime}` : rowDate;

  // 1. Check against existing database records by exact date & time
  for (const rec of existingRecords) {
    const recDate = normalizeDateStr(rec.date || rec.created_at);
    if (recDate !== rowDate) continue;

    const recTime = normalizeRoutineTimeHHMM(rec.time);
    if (rowTime !== recTime) continue;

    const recMethod = normalizeFeedingMethod(rec.feeding_method);
    const recDiaper = (rec.diaper || '').trim().toLowerCase();
    const recStool = normalizeStoolValue(rec.stool).toLowerCase();
    const recLoad = rec['diaper load'];
    const recRemark = (rec.remark || '').trim().toLowerCase();

    const allFieldsMatch =
      rowEbm === rec.emb_mL &&
      rowFormula === rec.formula_mL &&
      rowDur === rec.feed_duration_min &&
      rowMethod === recMethod &&
      rowDiaper === recDiaper &&
      rowStool === recStool &&
      rowLoad === recLoad &&
      rowRemark === recRemark;

    if (allFieldsMatch) {
      return {
        level: 'duplicate',
        reason: `Duplicate in DB (${dateTimeLabel}): ${formatRoutineSummary(rec)}`,
      };
    }

    if (!conflictMatch) {
      conflictMatch = {
        level: 'conflict',
        reason: `Conflicting DB entry at ${dateTimeLabel}: ${formatRoutineSummary(rec)}`,
      };
    }
  }

  // 2. Check against other rows in the same import batch by exact date & time
  for (let i = 0; i < siblingRows.length; i += 1) {
    const other = siblingRows[i];
    if (other._key === row._key) continue;

    const otherDate = normalizeDateStr(other.date);
    if (otherDate !== rowDate) continue;

    const otherTime = normalizeRoutineTimeHHMM(other.time);
    if (rowTime !== otherTime) continue;

    const otherLoadCount = parseDiaperLoadCount(other.diaperLoad, 1);
    const otherLoadChanged = otherLoadCount !== 1;
    const otherMethod = normalizeFeedingMethod(other.feedingMethod);
    const otherDiaper = other.diaper.trim().toLowerCase();
    const otherStool = normalizeStoolValue(other.stool).toLowerCase();
    const otherLoad: number | null =
      otherDiaper || otherStool || otherLoadChanged ? otherLoadCount : null;
    const otherEbm = parseMl(other.ebmMl);
    const otherFormula = parseMl(other.formulaMl);
    const otherDur = other.feedDurationMin.trim() !== '' ? parseInt(other.feedDurationMin, 10) : null;
    const otherRemark = other.remark.trim().toLowerCase();

    const otherHasMetric =
      otherEbm !== null ||
      otherFormula !== null ||
      otherDur !== null ||
      otherMethod !== '' ||
      otherDiaper !== '' ||
      otherStool !== '' ||
      otherLoadChanged ||
      otherRemark !== '';
    if (!otherHasMetric) continue;

    const allFieldsMatch =
      rowEbm === otherEbm &&
      rowFormula === otherFormula &&
      rowDur === otherDur &&
      rowMethod === otherMethod &&
      rowDiaper === otherDiaper &&
      rowStool === otherStool &&
      rowLoad === otherLoad &&
      rowRemark === otherRemark;

    if (allFieldsMatch) {
      return {
        level: 'duplicate',
        reason: `Duplicate of Routine Row #${i + 1} (${dateTimeLabel}): ${formatRoutineDraftSummary(other)}`,
      };
    }

    if (!conflictMatch) {
      conflictMatch = {
        level: 'conflict',
        reason: `Conflicting with Routine Row #${i + 1} at ${dateTimeLabel}: ${formatRoutineDraftSummary(other)}`,
      };
    }
  }

  return conflictMatch;
}

function formatGrowthSummary(rec: GrowthRecord, recDate: string): string {
  const recTime = normalizeRoutineTimeHHMM(rec.time);
  const parts: string[] = [recTime ? `${recDate} ${recTime}` : recDate];
  if (rec.daily_weight !== null) parts.push(`${rec.daily_weight} kg`);
  if (rec.daily_length !== null) parts.push(`${rec.daily_length} cm`);
  if (rec.temperature !== null) parts.push(`${rec.temperature}°C`);
  return parts.join(' · ');
}

function formatGrowthDraftSummary(row: GrowthDraftRow): string {
  const parts: string[] = [];
  const rowTime = normalizeRoutineTimeHHMM(row.time);
  if (row.date) parts.push(rowTime ? `${row.date} ${rowTime}` : row.date);
  if (row.dailyWeight.trim() !== '') parts.push(`${row.dailyWeight.trim()} kg`);
  if (row.dailyLength.trim() !== '') parts.push(`${row.dailyLength.trim()} cm`);
  if (row.temperature.trim() !== '') parts.push(`${row.temperature.trim()}°C`);
  return parts.join(' · ');
}

export function findGrowthDuplicateMatch(
  row: GrowthDraftRow,
  existingRecords: GrowthRecord[],
  siblingRows: GrowthDraftRow[] = []
): DuplicateMatch | null {
  const rowDate = normalizeDateStr(row.date);
  const rowTime = normalizeRoutineTimeHHMM(row.time);
  if (!rowDate || !rowTime) return null;

  const hasAnyMetric =
    row.dailyWeight.trim() !== '' ||
    row.dailyLength.trim() !== '' ||
    row.temperature.trim() !== '' ||
    row.remark.trim() !== '';
  if (!hasAnyMetric) return null;

  const rowWeight = row.dailyWeight.trim() !== '' ? parseFloat(row.dailyWeight) : null;
  const rowLength = row.dailyLength.trim() !== '' ? parseFloat(row.dailyLength) : null;
  const rowTemp = row.temperature.trim() !== '' ? parseFloat(row.temperature) : null;
  const rowRemark = row.remark.trim().toLowerCase();

  let conflictMatch: DuplicateMatch | null = null;
  const dateTimeLabel = `${rowDate} ${rowTime}`;

  // 1. Check against existing database records by exact Date & Time
  for (const rec of existingRecords) {
    const recDate = normalizeDateStr(getGrowthRecordDate(rec));
    if (recDate !== rowDate) continue;

    const recTime = normalizeRoutineTimeHHMM(rec.time);
    if (!recTime || recTime !== rowTime) continue;

    const sameWeight =
      rowWeight === null
        ? rec.daily_weight === null
        : rec.daily_weight !== null && Math.abs(rec.daily_weight - rowWeight) < 0.0005;
    const sameLength =
      rowLength === null
        ? rec.daily_length === null
        : rec.daily_length !== null && Math.abs(rec.daily_length - rowLength) <= 0.1;
    const sameTemp =
      rowTemp === null
        ? rec.temperature === null
        : rec.temperature !== null && Math.abs(rec.temperature - rowTemp) <= 0.1;
    const sameRemark = rowRemark === (rec.remark || '').trim().toLowerCase();

    if (sameWeight && sameLength && sameTemp && sameRemark) {
      return {
        level: 'duplicate',
        reason: `Duplicate in DB (${dateTimeLabel}): ${formatGrowthSummary(rec, recDate)}`,
      };
    }

    if (!conflictMatch) {
      conflictMatch = {
        level: 'conflict',
        reason: `Conflicting DB entry at ${dateTimeLabel}: ${formatGrowthSummary(rec, recDate)}`,
      };
    }
  }

  // 2. Check against other rows in the same import batch by exact Date & Time
  for (let i = 0; i < siblingRows.length; i += 1) {
    const other = siblingRows[i];
    if (other._key === row._key) continue;

    const otherDate = normalizeDateStr(other.date);
    if (otherDate !== rowDate) continue;

    const otherTime = normalizeRoutineTimeHHMM(other.time);
    if (!otherTime || otherTime !== rowTime) continue;

    const otherWeight = other.dailyWeight.trim() !== '' ? parseFloat(other.dailyWeight) : null;
    const otherLength = other.dailyLength.trim() !== '' ? parseFloat(other.dailyLength) : null;
    const otherTemp = other.temperature.trim() !== '' ? parseFloat(other.temperature) : null;
    const otherRemark = other.remark.trim().toLowerCase();

    const otherHasMetric =
      otherWeight !== null || otherLength !== null || otherTemp !== null || otherRemark !== '';
    if (!otherHasMetric) continue;

    const sameWeight =
      rowWeight === null
        ? otherWeight === null
        : otherWeight !== null && Math.abs(otherWeight - rowWeight) < 0.0005;
    const sameLength =
      rowLength === null
        ? otherLength === null
        : otherLength !== null && Math.abs(otherLength - rowLength) <= 0.1;
    const sameTemp =
      rowTemp === null
        ? otherTemp === null
        : otherTemp !== null && Math.abs(otherTemp - rowTemp) <= 0.1;
    const sameRemark = rowRemark === otherRemark;

    if (sameWeight && sameLength && sameTemp && sameRemark) {
      return {
        level: 'duplicate',
        reason: `Duplicate of Growth Row #${i + 1} (${dateTimeLabel}): ${formatGrowthDraftSummary(other)}`,
      };
    }

    if (!conflictMatch) {
      conflictMatch = {
        level: 'conflict',
        reason: `Conflicting with Growth Row #${i + 1} at ${dateTimeLabel}: ${formatGrowthDraftSummary(other)}`,
      };
    }
  }

  return conflictMatch;
}
