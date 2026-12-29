import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { ChildProfile } from '../types';
import { getAllProfileNumericIds } from '../lib/entriesStorage';

/**
 * Reads the files the app exports (backup .zip of spreadsheets, backup .json, single
 * .xlsx/.csv sheets) or user-made files with the same columns, and sorts every row into
 * new / duplicate / conflict against what is already saved. Nothing here writes data:
 * src/lib/backupImportWriter.ts does that, only after the user confirms.
 */

// ---------------------------------------------------------------------------
// Table definitions
// ---------------------------------------------------------------------------

export type FieldKind = 'text' | 'num' | 'int' | 'date' | 'time' | 'bool' | 'json';

export type ImportTableKey =
  | 'growth'
  | 'routine'
  | 'nursing'
  | 'notes'
  | 'songs'
  | 'alarms'
  | 'sleep'
  | 'activities'
  | 'health'
  | 'meals'
  | 'immunisations'
  | 'baby_measurements'
  | 'fetal_measurements'
  | 'milestones'
  | 'kick_sessions'
  | 'love_notes'
  | 'milk_stash'
  | 'medicine_courses';

export interface ImportTableDef {
  key: ImportTableKey;
  label: string;
  /** 'db' = own Supabase table with bigint profile_id; 'entries' = row in public.entries. */
  storage: 'db' | 'entries';
  fields: Record<string, FieldKind>;
  /** Extra header spellings (normalized: lowercase letters and digits only) per field. */
  aliases?: Record<string, string[]>;
  /** Headers that point at this table when a sheet has no known file or sheet name. */
  signature: string[];
  /** Fields that say "this is the same event" (for conflicts). */
  identity: string[];
  /** Fields left out of the duplicate check (derived or changing bookkeeping). */
  ignoreInCompare?: string[];
  /** A row needs at least one of these filled in. */
  needsOneOf: string[];
  /** Fields that must be filled in. */
  needsAll?: string[];
  /** False when a second row with the same identity would overwrite the first. */
  allowAddOnConflict: boolean;
  /** File names (without extension) and sheet names that the app uses. */
  names: string[];
  /** Keys in the backup JSON. */
  jsonKeys: string[];
}

const CAREGIVER_ALIASES = ['loggedby', 'caregiver', 'by'];

export const IMPORT_TABLES: ImportTableDef[] = [
  {
    key: 'growth',
    label: 'Growth',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      daily_weight: 'num',
      raw_weight: 'num',
      clothes_weight: 'num',
      daily_length: 'num',
      temperature: 'num',
      remark: 'text',
      name: 'text',
    },
    aliases: {
      daily_weight: ['weight', 'weightkg', 'dailyweightkg'],
      raw_weight: ['rawweight', 'rawweightkg', 'scaleweight', 'scaleweightkg'],
      clothes_weight: ['clothesweight', 'clothesweightkg', 'clothes', 'clotheskg'],
      daily_length: ['length', 'lengthcm', 'height', 'heightcm', 'dailylengthcm'],
      temperature: ['temp', 'temperaturec', 'tempc'],
      name: CAREGIVER_ALIASES,
      remark: ['notes', 'note'],
    },
    signature: ['dailyweight', 'dailylength', 'temperature', 'weightkg', 'lengthcm'],
    identity: ['date', 'time'],
    needsOneOf: ['daily_weight', 'daily_length', 'temperature'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['growth'],
    jsonKeys: ['growthRecords'],
  },
  {
    key: 'routine',
    label: 'Feeds and diapers',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      emb_mL: 'num',
      formula_mL: 'num',
      diaper: 'text',
      'diaper load': 'int',
      stool: 'text',
      stool_texture: 'text',
      feed_duration_min: 'int',
      feeding_method: 'text',
      remark: 'text',
      name: 'text',
    },
    aliases: {
      emb_mL: ['ebm', 'ebmml', 'embml', 'breastmilkml'],
      formula_mL: ['formula', 'formulaml'],
      'diaper load': ['diaperload', 'load'],
      feed_duration_min: ['feedduration', 'durationmin', 'feeddurationmin'],
      feeding_method: ['method', 'feedingmethod'],
      name: CAREGIVER_ALIASES,
      remark: ['notes', 'note'],
    },
    signature: ['embml', 'formulaml', 'diaper', 'diaperload', 'stool', 'feeddurationmin', 'feedingmethod'],
    identity: ['date', 'time'],
    needsOneOf: ['emb_mL', 'formula_mL', 'diaper', 'stool', 'feed_duration_min'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['routine'],
    jsonKeys: ['routineRecords'],
  },
  {
    key: 'nursing',
    label: 'Nursing',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      sessionType: 'text',
      method: 'text',
      side: 'text',
      durationMin: 'num',
      leftDurationMin: 'num',
      rightDurationMin: 'num',
      volumeMl: 'num',
      leftVolumeMl: 'num',
      rightVolumeMl: 'num',
      storageLocation: 'text',
      stashItemId: 'text',
      comfortLevel: 'text',
      remark: 'text',
      name: 'text',
    },
    aliases: {
      sessionType: ['type', 'session'],
      name: CAREGIVER_ALIASES,
      remark: ['notes', 'note'],
    },
    signature: ['sessiontype', 'side', 'leftdurationmin', 'rightdurationmin', 'leftvolumeml', 'comfortlevel'],
    identity: ['date', 'time', 'sessionType'],
    ignoreInCompare: ['stashItemId'],
    needsOneOf: ['durationMin', 'leftDurationMin', 'rightDurationMin', 'volumeMl', 'leftVolumeMl', 'rightVolumeMl'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['nursing', 'breastfeedingsessionsentries', 'breastfeedingentries'],
    jsonKeys: ['nursingRecords', 'breastfeedingSessions'],
  },
  {
    key: 'notes',
    label: 'Notes',
    storage: 'db',
    fields: { notes: 'text', remark: 'text', name: 'text' },
    aliases: { notes: ['note', 'text', 'body'], name: CAREGIVER_ALIASES },
    signature: ['notes'],
    identity: ['notes'],
    needsOneOf: ['notes'],
    allowAddOnConflict: true,
    names: ['notes'],
    jsonKeys: ['noteRecords'],
  },
  {
    key: 'songs',
    label: 'Songs',
    storage: 'db',
    fields: { songName: 'text', songURL: 'text', volume: 'int', labels: 'text', remark: 'text', name: 'text' },
    aliases: { songName: ['song', 'title'], songURL: ['url', 'link', 'songurl'], name: CAREGIVER_ALIASES },
    signature: ['songname', 'songurl'],
    identity: ['songURL'],
    needsOneOf: ['songURL'],
    needsAll: ['songName', 'songURL'],
    allowAddOnConflict: true,
    names: ['songs'],
    jsonKeys: ['songRecords'],
  },
  {
    key: 'alarms',
    label: 'Reminders',
    storage: 'db',
    fields: {
      alarm_label: 'text',
      alarm_date: 'date',
      alarm_time: 'time',
      repeat_rule: 'text',
      category: 'text',
      status: 'text',
      alarm_sound: 'text',
      alarmVolume: 'int',
      snooze_minutes: 'int',
      remark: 'text',
      name: 'text',
    },
    aliases: { alarm_label: ['label', 'reminder'], name: CAREGIVER_ALIASES },
    signature: ['alarmlabel', 'alarmtime', 'repeatrule', 'alarmsound', 'snoozeminutes'],
    identity: ['alarm_label', 'alarm_time', 'repeat_rule'],
    ignoreInCompare: ['status'],
    needsOneOf: ['alarm_label'],
    needsAll: ['alarm_label', 'alarm_time'],
    allowAddOnConflict: true,
    names: ['alarms', 'reminders'],
    jsonKeys: ['alarmRecords'],
  },
  {
    key: 'sleep',
    label: 'Sleep',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      end_date: 'date',
      end_time: 'time',
      duration_min: 'int',
      sleep_type: 'text',
      place: 'text',
      remark: 'text',
      name: 'text',
    },
    aliases: {
      time: ['start', 'starttime'],
      end_time: ['end', 'endtime'],
      duration_min: ['duration', 'durationmin', 'minutes'],
      sleep_type: ['type', 'sleeptype'],
      name: CAREGIVER_ALIASES,
      remark: ['notes', 'note'],
    },
    signature: ['enddate', 'endtime', 'sleeptype', 'durationmin'],
    identity: ['date', 'time'],
    needsOneOf: ['time', 'duration_min', 'end_time'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['sleep'],
    jsonKeys: ['sleepRecords'],
  },
  {
    key: 'activities',
    label: 'Bath and activities',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      end_date: 'date',
      end_time: 'time',
      duration_min: 'int',
      kind: 'text',
      activity: 'text',
      remark: 'text',
      name: 'text',
    },
    aliases: {
      time: ['start', 'starttime'],
      end_time: ['end', 'endtime'],
      duration_min: ['duration', 'durationmin', 'minutes'],
      activity: ['what', 'activitytype'],
      name: CAREGIVER_ALIASES,
      remark: ['notes', 'note'],
    },
    signature: ['activity', 'kind', 'enddate', 'endtime', 'durationmin'],
    identity: ['date', 'time', 'kind'],
    needsOneOf: ['activity', 'kind'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['activities', 'activity', 'bath'],
    jsonKeys: ['activityRecords'],
  },
  {
    key: 'health',
    label: 'Medicine and symptoms',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      kind: 'text',
      medicine: 'text',
      dose: 'num',
      dose_unit: 'text',
      symptom: 'text',
      interval_hours: 'num',
      remark: 'text',
      name: 'text',
    },
    aliases: { dose_unit: ['unit', 'doseunit'], name: CAREGIVER_ALIASES, remark: ['notes', 'note'] },
    signature: ['medicine', 'dose', 'doseunit', 'symptom'],
    identity: ['date', 'time', 'kind'],
    needsOneOf: ['medicine', 'symptom'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['health', 'medicine'],
    jsonKeys: ['healthRecords'],
  },
  {
    key: 'meals',
    label: 'Solids',
    storage: 'db',
    fields: {
      date: 'date',
      time: 'time',
      food: 'text',
      amount: 'text',
      first_time: 'bool',
      allergen: 'text',
      reaction: 'text',
      recipe_id: 'text',
      remark: 'text',
      name: 'text',
    },
    aliases: { first_time: ['firsttime', 'first'], name: CAREGIVER_ALIASES, remark: ['notes', 'note'] },
    signature: ['food', 'amount', 'firsttime', 'allergen', 'reaction', 'recipeid'],
    identity: ['date', 'time', 'food'],
    needsOneOf: ['food'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['meals', 'solids'],
    jsonKeys: ['mealRecords'],
  },
  {
    key: 'immunisations',
    label: 'Immunisations',
    storage: 'db',
    fields: {
      vaccine: 'text',
      dose_label: 'text',
      due_date: 'date',
      due_date_to: 'date',
      given_date: 'date',
      place: 'text',
      batch: 'text',
      stage: 'text',
      tag: 'text',
      remark: 'text',
      name: 'text',
    },
    aliases: {
      dose_label: ['dose', 'doselabel'],
      given_date: ['given', 'givendate', 'date'],
      due_date: ['due', 'duedate'],
      name: CAREGIVER_ALIASES,
      remark: ['notes', 'note'],
    },
    signature: ['vaccine', 'doselabel', 'duedate', 'givendate', 'batch'],
    identity: ['vaccine', 'dose_label'],
    needsOneOf: ['vaccine'],
    allowAddOnConflict: true,
    names: ['immunisations', 'immunizations', 'vaccines'],
    jsonKeys: ['immunisationRecords'],
  },
  {
    key: 'baby_measurements',
    label: 'Growth chart measurements',
    storage: 'entries',
    fields: {
      date: 'date',
      ageInDays: 'int',
      ageInWeeks: 'num',
      ageInMonths: 'num',
      weightKg: 'num',
      lengthCm: 'num',
      headCircumferenceCm: 'num',
      pediatricianVisit: 'bool',
      loggedBy: 'text',
      notes: 'text',
    },
    aliases: {
      headCircumferenceCm: ['headcm', 'head', 'headcircumference'],
      loggedBy: ['name', 'caregiver'],
      notes: ['remark', 'note'],
    },
    signature: ['weightkg', 'lengthcm', 'headcircumferencecm', 'pediatricianvisit', 'ageinmonths'],
    identity: ['date'],
    ignoreInCompare: ['ageInDays', 'ageInWeeks', 'ageInMonths'],
    needsOneOf: ['weightKg', 'lengthCm', 'headCircumferenceCm'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['babymeasurements'],
    jsonKeys: ['babyMeasurements'],
  },
  {
    key: 'fetal_measurements',
    label: 'Scan measurements',
    storage: 'entries',
    fields: {
      date: 'date',
      gestationalWeeks: 'int',
      gestationalDays: 'int',
      efwGrams: 'num',
      crlMm: 'num',
      bpdMm: 'num',
      hcMm: 'num',
      acMm: 'num',
      flMm: 'num',
      fundalHeightCm: 'num',
      maternalWeightKg: 'num',
      scanLocation: 'text',
      loggedBy: 'text',
      notes: 'text',
    },
    aliases: { loggedBy: ['name', 'caregiver'], notes: ['remark', 'note'] },
    signature: ['gestationalweeks', 'efwgrams', 'bpdmm', 'hcmm', 'acmm', 'flmm', 'crlmm'],
    identity: ['date'],
    needsOneOf: [
      'efwGrams',
      'crlMm',
      'bpdMm',
      'hcMm',
      'acMm',
      'flMm',
      'fundalHeightCm',
      'maternalWeightKg',
    ],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['fetalmeasurements'],
    jsonKeys: ['fetalMeasurements'],
  },
  {
    key: 'milestones',
    label: 'Milestones',
    storage: 'entries',
    fields: {
      milestoneId: 'text',
      dateAchieved: 'date',
      isCustom: 'bool',
      customTitle: 'text',
      customCategory: 'text',
      loggedBy: 'text',
      notes: 'text',
      photoUrl: 'text',
    },
    aliases: { dateAchieved: ['date', 'achieved'], loggedBy: ['name', 'caregiver'], notes: ['remark', 'note'] },
    signature: ['milestoneid', 'dateachieved', 'customtitle'],
    identity: ['milestoneId'],
    needsOneOf: ['milestoneId'],
    needsAll: ['milestoneId', 'dateAchieved'],
    // Milestones are saved one per milestone, so a second copy would overwrite the first.
    allowAddOnConflict: false,
    names: ['milestones'],
    jsonKeys: ['completedMilestones'],
  },
  {
    key: 'kick_sessions',
    label: 'Kick counts',
    storage: 'entries',
    fields: {
      date: 'date',
      startTime: 'time',
      durationSeconds: 'int',
      kicksCount: 'int',
      targetReached: 'bool',
      loggedBy: 'text',
      notes: 'text',
    },
    aliases: { startTime: ['time', 'start'], kicksCount: ['kicks'], loggedBy: ['name', 'caregiver'] },
    signature: ['kickscount', 'durationseconds', 'targetreached'],
    identity: ['date', 'startTime'],
    needsOneOf: ['kicksCount'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['kicksessions'],
    jsonKeys: ['kickSessions'],
  },
  {
    key: 'love_notes',
    label: 'Wishes',
    storage: 'entries',
    fields: { date: 'date', stageLabel: 'text', author: 'text', emoji: 'text', content: 'text' },
    aliases: { content: ['wish', 'message', 'text'], author: ['from', 'name'] },
    signature: ['stagelabel', 'author', 'content', 'emoji'],
    identity: ['date', 'author'],
    needsOneOf: ['content'],
    needsAll: ['date'],
    allowAddOnConflict: true,
    names: ['lovenotes', 'wishes'],
    jsonKeys: ['loveNotes'],
  },
  {
    key: 'milk_stash',
    label: 'Milk stash',
    storage: 'entries',
    fields: {
      expressedDate: 'date',
      expressedTime: 'time',
      initialVolumeMl: 'num',
      remainingVolumeMl: 'num',
      containerType: 'text',
      containerCount: 'int',
      containerLabel: 'text',
      location: 'text',
      status: 'text',
      lastMovedAt: 'text',
      thawedAt: 'text',
      usedAt: 'text',
      sourceSessionId: 'text',
      sourceMethod: 'text',
      loggedBy: 'text',
      notes: 'text',
      createdAt: 'text',
      movementHistory: 'json',
    },
    aliases: { movementHistory: ['movementhistoryjson'], loggedBy: ['name', 'caregiver'] },
    signature: ['expresseddate', 'initialvolumeml', 'remainingvolumeml', 'containertype'],
    identity: ['expressedDate', 'expressedTime'],
    ignoreInCompare: ['movementHistory', 'lastMovedAt', 'createdAt', 'sourceSessionId'],
    needsOneOf: ['initialVolumeMl'],
    needsAll: ['expressedDate'],
    allowAddOnConflict: true,
    names: ['milkstash'],
    jsonKeys: ['milkStashItems'],
  },
  {
    key: 'medicine_courses',
    label: 'Medicine courses',
    storage: 'entries',
    fields: {
      medicine: 'text',
      dose: 'num',
      doseUnit: 'text',
      timesPerDay: 'int',
      times: 'text',
      intervalHours: 'num',
      asNeeded: 'bool',
      maxPer24h: 'int',
      feedTiming: 'text',
      feedOffsetMin: 'int',
      feedOffsetMaxMin: 'int',
      startDate: 'date',
      endDate: 'date',
      stoppedAt: 'date',
      loggedBy: 'text',
      remark: 'text',
      createdAt: 'text',
    },
    aliases: { medicine: ['medicinename', 'name'], loggedBy: ['caregiver'] },
    signature: ['medicine', 'timesperday', 'feedtiming', 'startdate'],
    identity: ['medicine', 'startDate'],
    ignoreInCompare: ['createdAt'],
    needsOneOf: ['medicine'],
    needsAll: ['startDate'],
    allowAddOnConflict: true,
    names: ['medicinecourses'],
    jsonKeys: ['medicineCourses'],
  },
];

export const IMPORT_TABLES_BY_KEY: Record<ImportTableKey, ImportTableDef> = Object.fromEntries(
  IMPORT_TABLES.map((t) => [t.key, t])
) as Record<ImportTableKey, ImportTableDef>;

/** Sheets and JSON keys the app exports that are settings, not logs. They are listed, not imported. */
const SETTINGS_NAMES = new Set([
  'appconfig',
  'settingssnapshot',
  'generalsettings',
  'breastfeedingschedule',
  'milkfreshnessrules',
  'alarmpreferences',
  'songplayersettings',
  'backupsummary',
]);
const SETTINGS_JSON_KEYS = [
  'milkFormulaRecords',
  'songPlayerSettings',
  'breastfeedingSchedule',
  'dayTimes',
  'milkFreshnessConfig',
  'unitSystem',
];

const PROFILE_REF_HEADERS = ['profileid', 'profile', 'child', 'childname', 'baby', 'babyname'];

// ---------------------------------------------------------------------------
// Parsed result types
// ---------------------------------------------------------------------------

export interface ImportRow {
  uid: string;
  table: ImportTableKey;
  /** Canonical fields that the source had a column for. */
  values: Record<string, unknown>;
  /** The profile id / name the row pointed at, as written in the file. */
  profileRef: string | null;
  source: string;
  rowNumber: number;
}

export interface SourceProfile {
  key: string;
  name: string;
  data: Partial<ChildProfile>;
  refs: Set<string>;
}

export interface ParsedSourceNote {
  source: string;
  text: string;
  kind: 'read' | 'skipped' | 'error';
}

export interface ParsedImport {
  rows: ImportRow[];
  profiles: SourceProfile[];
  notes: ParsedSourceNote[];
}

// ---------------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------------

export const normHeader = (h: string): string => h.toLowerCase().replace(/[^a-z0-9]/g, '');

const baseName = (fileName: string): string => {
  const last = fileName.split('/').pop() ?? fileName;
  return last.replace(/\.[^.]+$/, '');
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Turns a cell or JSON value into the field's kind, or null when empty or unreadable. */
export function coerceValue(value: unknown, kind: FieldKind): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;

  switch (kind) {
    case 'num':
    case 'int': {
      const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
      if (!Number.isFinite(n)) return null;
      return kind === 'int' ? Math.round(n) : n;
    }
    case 'bool': {
      if (typeof value === 'boolean') return value;
      const s = String(value).trim().toLowerCase();
      if (['true', 'yes', 'y', '1'].includes(s)) return true;
      if (['false', 'no', 'n', '0'].includes(s)) return false;
      return null;
    }
    case 'date': {
      if (typeof value === 'number') {
        const p = XLSX.SSF.parse_date_code(value);
        return p ? `${p.y}-${pad2(p.m)}-${pad2(p.d)}` : null;
      }
      if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
      }
      const s = String(value).trim();
      const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (iso) return `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;
      // Day first (as written in Singapore): 31/12/2026 or 31-12-2026
      const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
      if (dmy) {
        const d = Number(dmy[1]);
        const m = Number(dmy[2]);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${dmy[3]}-${pad2(m)}-${pad2(d)}`;
      }
      return null;
    }
    case 'time': {
      if (typeof value === 'number') {
        const p = XLSX.SSF.parse_date_code(value);
        if (!p) return null;
        // Round to the nearest minute (Excel stores times as fractions of a day).
        const totalMin = Math.round(p.H * 60 + p.M + p.S / 60) % (24 * 60);
        return `${pad2(Math.floor(totalMin / 60))}:${pad2(totalMin % 60)}`;
      }
      const s = String(value).trim().toLowerCase();
      const m = s.match(/(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?/);
      if (!m) return null;
      let hh = Number(m[1]);
      const mm = Number(m[2]);
      if (m[3] === 'pm' && hh < 12) hh += 12;
      if (m[3] === 'am' && hh === 12) hh = 0;
      if (hh > 23 || mm > 59) return null;
      return `${pad2(hh)}:${pad2(mm)}`;
    }
    case 'json': {
      if (typeof value === 'string') {
        try {
          return JSON.parse(value);
        } catch {
          return null;
        }
      }
      return value;
    }
    default: {
      const s = typeof value === 'string' ? value.trim() : String(value);
      return s ? s : null;
    }
  }
}

/** A comparable string form of a value (so 3 == "3.0", "08:30:00" == "08:30", case ignored). */
export function canonical(value: unknown, kind: FieldKind): string {
  const v = coerceValue(value, kind);
  if (v === null || v === undefined) return '';
  switch (kind) {
    case 'num':
      return String(Math.round((v as number) * 1000) / 1000);
    case 'json':
      return JSON.stringify(v);
    case 'bool':
      // Exports write "false" for flags the app leaves unset, so treat the two alike.
      return v ? 'true' : '';
    case 'text':
      return String(v).trim().toLowerCase().replace(/\s+/g, ' ');
    default:
      return String(v);
  }
}

function buildHeaderMap(def: ImportTableDef): Map<string, string> {
  const map = new Map<string, string>();
  for (const field of Object.keys(def.fields)) map.set(normHeader(field), field);
  for (const [field, aliases] of Object.entries(def.aliases ?? {})) {
    for (const a of aliases) if (!map.has(a)) map.set(a, field);
  }
  return map;
}

const HEADER_MAPS = new Map<ImportTableKey, Map<string, string>>(
  IMPORT_TABLES.map((t) => [t.key, buildHeaderMap(t)])
);

function findProfileRefKey(rawKeys: string[]): string | null {
  for (const key of rawKeys) if (PROFILE_REF_HEADERS.includes(normHeader(key))) return key;
  return null;
}

let uidCounter = 0;
const rowsText = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`;
const nextUid = () => `imp-${Date.now().toString(36)}-${(uidCounter += 1)}`;

/** Maps raw objects (sheet rows or JSON items) into canonical rows of one table. */
function toImportRows(
  def: ImportTableDef,
  rawRows: Record<string, unknown>[],
  source: string
): ImportRow[] {
  const headerMap = HEADER_MAPS.get(def.key)!;
  const out: ImportRow[] = [];
  rawRows.forEach((raw, idx) => {
    const keys = Object.keys(raw);
    const values: Record<string, unknown> = {};
    for (const key of keys) {
      const field = headerMap.get(normHeader(key));
      if (!field || field in values) continue;
      values[field] = coerceValue(raw[key], def.fields[field]);
    }
    const refKey = findProfileRefKey(keys);
    const refValue = refKey ? raw[refKey] : null;
    const profileRef =
      refValue === null || refValue === undefined || String(refValue).trim() === ''
        ? null
        : String(refValue).trim();
    out.push({ uid: nextUid(), table: def.key, values, profileRef, source, rowNumber: idx + 2 });
  });
  return out;
}

// ---------------------------------------------------------------------------
// Profiles found in a file
// ---------------------------------------------------------------------------

function makeSourceProfile(raw: Record<string, unknown>): SourceProfile | null {
  const id = coerceValue(raw.id, 'text') as string | null;
  const name = coerceValue(raw.name, 'text') as string | null;
  if (!id && !name) return null;
  const data: Partial<ChildProfile> = {};
  const textFields = [
    'name',
    'type',
    'gender',
    'notes',
    'loggedBy',
    'avatarColor',
    'avatarIcon',
    'attachedFetalProfileId',
    'attachedToBabyId',
    'graduatedAt',
  ] as const;
  for (const f of textFields) {
    const v = coerceValue(raw[f], 'text');
    if (v !== null) (data as Record<string, unknown>)[f] = v;
  }
  const dateOfEvent = coerceValue(raw.dateOfEvent, 'date');
  if (dateOfEvent) data.dateOfEvent = dateOfEvent as string;
  const dueDate = coerceValue(raw.dueDate, 'date');
  if (dueDate) data.dueDate = dueDate as string;
  const numFields = [
    'birthWeightKg',
    'birthLengthCm',
    'birthHeadCircumferenceCm',
    'prePregnancyWeightKg',
    'maternalHeightCm',
  ] as const;
  for (const f of numFields) {
    const v = coerceValue(raw[f], 'num');
    if (v !== null) (data as Record<string, unknown>)[f] = v;
  }
  const archived = coerceValue(raw.isArchivedFetus, 'bool');
  if (archived !== null) data.isArchivedFetus = archived as boolean;
  if (raw.prenatalSnapshot && typeof raw.prenatalSnapshot === 'object') {
    data.prenatalSnapshot = raw.prenatalSnapshot as ChildProfile['prenatalSnapshot'];
  }

  const refs = new Set<string>();
  if (id) {
    data.id = id;
    refs.add(id);
    for (const n of getAllProfileNumericIds(id)) refs.add(String(n));
  }
  const numeric = coerceValue(raw.numeric_profile_id, 'int');
  if (numeric !== null) refs.add(String(numeric));
  if (name) refs.add(name.toLowerCase());
  return { key: id || `name:${name!.toLowerCase()}`, name: name || id!, data, refs };
}

function addProfiles(target: SourceProfile[], raws: unknown[]) {
  for (const raw of raws) {
    if (!raw || typeof raw !== 'object') continue;
    const p = makeSourceProfile(raw as Record<string, unknown>);
    if (p && !target.some((t) => t.key === p.key)) target.push(p);
  }
}

// ---------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------

function detectTableByName(name: string): ImportTableDef | null {
  const n = normHeader(name);
  return IMPORT_TABLES.find((t) => t.names.includes(n)) ?? null;
}

function detectTableByHeaders(headers: string[]): ImportTableDef | null {
  const normed = new Set(headers.map(normHeader));
  let best: { def: ImportTableDef; score: number; total: number } | null = null;
  for (const def of IMPORT_TABLES) {
    const score = def.signature.filter((s) => normed.has(s)).length;
    if (score === 0) continue;
    const map = HEADER_MAPS.get(def.key)!;
    const total = Array.from(normed).filter((h) => map.has(h)).length;
    if (!best || score > best.score || (score === best.score && total > best.total)) {
      best = { def, score, total };
    }
  }
  return best ? best.def : null;
}

function sheetRows(ws: XLSX.WorkSheet): Record<string, unknown>[] {
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: true });
}

function sheetHeaders(ws: XLSX.WorkSheet): string[] {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false });
  return Array.isArray(rows[0]) ? (rows[0] as unknown[]).map((h) => String(h ?? '')) : [];
}

function readWorkbook(wb: XLSX.WorkBook, fileName: string, result: ParsedImport) {
  const fileBase = baseName(fileName);
  const fileNorm = normHeader(fileBase);
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const label = wb.SheetNames.length > 1 ? `${fileName} › ${sheetName}` : fileName;
    const sheetNorm = normHeader(sheetName);

    if (sheetNorm === 'profile' || sheetNorm === 'profiles') {
      addProfiles(result.profiles, sheetRows(ws));
      result.notes.push({ source: label, text: 'Child profile details', kind: 'read' });
      continue;
    }
    if (sheetNorm === 'backupsummary') continue;
    if (SETTINGS_NAMES.has(sheetNorm) || (wb.SheetNames.length === 1 && SETTINGS_NAMES.has(fileNorm))) {
      result.notes.push({ source: label, text: 'Settings are not imported', kind: 'skipped' });
      continue;
    }

    const headers = sheetHeaders(ws);
    const def =
      detectTableByName(sheetName) ??
      (wb.SheetNames.length === 1 ? detectTableByName(fileBase) : null) ??
      detectTableByHeaders(headers);
    if (!def) {
      if (headers.length > 0) {
        result.notes.push({ source: label, text: 'Columns did not match any log', kind: 'skipped' });
      }
      continue;
    }
    const rows = toImportRows(def, sheetRows(ws), label);
    result.rows.push(...rows);
    result.notes.push({ source: label, text: `${def.label}: ${rowsText(rows.length)}`, kind: 'read' });
  }
}

function readJsonBackup(text: string, fileName: string, result: ParsedImport) {
  const data = JSON.parse(text) as unknown;
  if (Array.isArray(data)) {
    // A bare list: guess the table from the first item's keys.
    const first = data.find((d) => d && typeof d === 'object') as Record<string, unknown> | undefined;
    const def = (first && detectTableByHeaders(Object.keys(first))) || detectTableByName(baseName(fileName));
    if (!def) throw new Error('The list in this file did not match any log.');
    const rows = toImportRows(def, data as Record<string, unknown>[], fileName);
    result.rows.push(...rows);
    result.notes.push({ source: fileName, text: `${def.label}: ${rowsText(rows.length)}`, kind: 'read' });
    return;
  }
  if (!data || typeof data !== 'object') throw new Error('This is not a baeblove backup file.');
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.profiles)) addProfiles(result.profiles, obj.profiles);

  let matched = 0;
  for (const def of IMPORT_TABLES) {
    for (const key of def.jsonKeys) {
      let list = obj[key];
      if (!Array.isArray(list)) continue;
      if (key === 'breastfeedingSessions') {
        // The backup lists nursing-table sessions twice (also under nursingRecords); keep only old ones.
        list = list.filter(
          (s) => !(s && typeof s === 'object' && /^nursing-\d+$/.test(String((s as { id?: unknown }).id ?? '')))
        );
        if ((list as unknown[]).length === 0) continue;
      }
      matched += 1;
      const rows = toImportRows(def, list as Record<string, unknown>[], `${fileName} › ${key}`);
      result.rows.push(...rows);
      result.notes.push({ source: `${fileName} › ${key}`, text: `${def.label}: ${rowsText(rows.length)}`, kind: 'read' });
    }
  }
  if (SETTINGS_JSON_KEYS.some((k) => k in obj)) {
    result.notes.push({ source: fileName, text: 'Settings in this backup are not imported', kind: 'skipped' });
  }
  if (matched === 0 && !Array.isArray(obj.profiles)) {
    throw new Error('This file has no baeblove logs in it.');
  }
}

async function readOneFile(name: string, data: ArrayBuffer, result: ParsedImport, depth = 0) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) {
    if (depth > 0) {
      result.notes.push({ source: name, text: 'Zip files inside a zip are not read', kind: 'skipped' });
      return;
    }
    const zip = await JSZip.loadAsync(data);
    const entries = Object.values(zip.files).filter(
      (f) => !f.dir && !f.name.startsWith('__MACOSX/') && !baseName(f.name).startsWith('.')
    );
    for (const entry of entries) {
      const bytes = await entry.async('arraybuffer');
      await readOneFile(entry.name, bytes, result, depth + 1);
    }
    return;
  }
  if (lower.endsWith('.json')) {
    readJsonBackup(new TextDecoder().decode(data), name, result);
    return;
  }
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = new TextDecoder().decode(data);
    const wb = XLSX.read(text, { type: 'string', raw: true, FS: lower.endsWith('.tsv') ? '\t' : undefined });
    readWorkbook(wb, name, result);
    return;
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.xlsm') || lower.endsWith('.ods')) {
    const wb = XLSX.read(data, { type: 'array' });
    readWorkbook(wb, name, result);
    return;
  }
  result.notes.push({ source: name, text: 'This file type is not supported', kind: 'skipped' });
}

/** Reads every chosen file. Files that fail are listed in `notes` and the rest still load. */
export async function parseImportFiles(files: File[]): Promise<ParsedImport> {
  const result: ParsedImport = { rows: [], profiles: [], notes: [] };
  for (const file of files) {
    try {
      const data = await file.arrayBuffer();
      await readOneFile(file.name, data, result);
    } catch (err) {
      result.notes.push({
        source: file.name,
        text: err instanceof Error ? err.message : 'This file could not be read',
        kind: 'error',
      });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Matching rows to profiles
// ---------------------------------------------------------------------------

export const NO_PROFILE_GROUP = '__none__';

export interface ProfileGroup {
  key: string;
  label: string;
  source?: SourceProfile;
  rowCount: number;
}

/** 'skip', 'new' (create the profile from the file), or an existing profile id. */
export type ProfileTarget = string;
export const TARGET_SKIP = '__skip__';
export const TARGET_NEW = '__new__';

export function groupKeyForRow(row: ImportRow, profiles: SourceProfile[]): string {
  if (!row.profileRef) return NO_PROFILE_GROUP;
  const ref = row.profileRef.trim();
  const lower = ref.toLowerCase();
  const found = profiles.find((p) => p.refs.has(ref) || p.refs.has(lower));
  return found ? found.key : `ref:${ref}`;
}

export function buildProfileGroups(parsed: ParsedImport): ProfileGroup[] {
  const counts = new Map<string, number>();
  for (const row of parsed.rows) {
    const key = groupKeyForRow(row, parsed.profiles);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const groups: ProfileGroup[] = [];
  for (const p of parsed.profiles) {
    groups.push({ key: p.key, label: p.name, source: p, rowCount: counts.get(p.key) ?? 0 });
  }
  for (const [key, rowCount] of counts) {
    if (groups.some((g) => g.key === key)) continue;
    groups.push({
      key,
      label: key === NO_PROFILE_GROUP ? 'Rows with no child named' : `Child "${key.slice(4)}"`,
      rowCount,
    });
  }
  return groups;
}

function profileMatchesRef(profile: ChildProfile, ref: string): boolean {
  const lower = ref.toLowerCase();
  if (profile.id === ref || profile.name.trim().toLowerCase() === lower) return true;
  if (/^\d+$/.test(ref)) return getAllProfileNumericIds(profile.id).some((n) => String(n) === ref);
  return false;
}

/** Best guess of where each group's rows go. The user can change it before importing. */
export function guessProfileTargets(
  groups: ProfileGroup[],
  existing: ChildProfile[],
  activeProfileId: string
): Record<string, ProfileTarget> {
  const out: Record<string, ProfileTarget> = {};
  const fallback = existing.some((p) => p.id === activeProfileId) ? activeProfileId : existing[0]?.id ?? TARGET_NEW;
  for (const g of groups) {
    if (g.source) {
      const src = g.source;
      const byId = src.data.id ? existing.find((p) => p.id === src.data.id) : undefined;
      const byNameDate = existing.find(
        (p) =>
          p.name.trim().toLowerCase() === src.name.trim().toLowerCase() &&
          (!src.data.dateOfEvent || p.dateOfEvent === src.data.dateOfEvent)
      );
      const match = byId ?? byNameDate;
      out[g.key] = match ? match.id : g.rowCount === 0 ? TARGET_SKIP : TARGET_NEW;
    } else if (g.key === NO_PROFILE_GROUP) {
      out[g.key] = fallback;
    } else {
      const ref = g.key.slice(4);
      const match = existing.find((p) => profileMatchesRef(p, ref));
      out[g.key] = match ? match.id : fallback;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sorting rows into new / duplicate / conflict
// ---------------------------------------------------------------------------

export type RowStatus = 'new' | 'duplicate' | 'conflict' | 'invalid' | 'skipped';

export interface ClassifiedRow {
  row: ImportRow;
  status: RowStatus;
  /** Where the row goes: an existing profile id or `new:<group key>`. */
  targetKey: string | null;
  /** Why a row is a duplicate / invalid, for the review list. */
  reason?: string;
  /** For conflicts: the saved row with the same date/time (or name) and the fields that differ. */
  existing?: Record<string, unknown>;
  differences?: string[];
}

/** Saved rows of every table for one profile, in the same field names as the import tables. */
export type ExistingRowsFor = (table: ImportTableKey, profileId: string) => Record<string, unknown>[];

function comparableFields(def: ImportTableDef, row: ImportRow): string[] {
  const ignore = new Set(def.ignoreInCompare ?? []);
  // Blank cells in the file say nothing, so only filled-in values are compared.
  return Object.keys(row.values).filter((f) => !ignore.has(f) && f in def.fields && isFilled(row.values[f]));
}

function sameOn(def: ImportTableDef, fields: string[], a: Record<string, unknown>, b: Record<string, unknown>) {
  return fields.every((f) => canonical(a[f], def.fields[f]) === canonical(b[f], def.fields[f]));
}

function isFilled(v: unknown): boolean {
  return v !== null && v !== undefined && !(typeof v === 'string' && v.trim() === '');
}

export function validateRow(def: ImportTableDef, row: ImportRow): string | null {
  const missing = (def.needsAll ?? []).filter((f) => !isFilled(row.values[f]));
  if (missing.length > 0) return `Missing ${missing.join(', ')}`;
  if (!def.needsOneOf.some((f) => isFilled(row.values[f]))) return 'Nothing to log in this row';
  return null;
}

export function classifyRows(
  parsed: ParsedImport,
  targets: Record<string, ProfileTarget>,
  existingFor: ExistingRowsFor
): ClassifiedRow[] {
  const out: ClassifiedRow[] = [];
  const acceptedByTarget = new Map<string, ImportRow[]>();

  for (const row of parsed.rows) {
    const def = IMPORT_TABLES_BY_KEY[row.table];
    const groupKey = groupKeyForRow(row, parsed.profiles);
    const target = targets[groupKey] ?? TARGET_SKIP;
    if (target === TARGET_SKIP) {
      out.push({ row, status: 'skipped', targetKey: null, reason: 'Child set to skip' });
      continue;
    }
    const targetKey = target === TARGET_NEW ? `new:${groupKey}` : target;

    const invalid = validateRow(def, row);
    if (invalid) {
      out.push({ row, status: 'invalid', targetKey, reason: invalid });
      continue;
    }

    const fields = comparableFields(def, row);
    const bucketKey = `${row.table}|${targetKey}`;
    const accepted = acceptedByTarget.get(bucketKey) ?? [];
    if (accepted.some((a) => sameOn(def, fields, a.values, row.values))) {
      out.push({ row, status: 'duplicate', targetKey, reason: 'Repeated in the import' });
      continue;
    }
    accepted.push(row);
    acceptedByTarget.set(bucketKey, accepted);

    const saved = target === TARGET_NEW ? [] : existingFor(row.table, target);
    if (saved.some((s) => sameOn(def, fields, s, row.values))) {
      out.push({ row, status: 'duplicate', targetKey, reason: 'Already saved' });
      continue;
    }

    const identity = def.identity.filter((f) => f in row.values && isFilled(row.values[f]));
    const sameEvent =
      identity.length > 0 ? saved.find((s) => sameOn(def, identity, s, row.values)) : undefined;
    if (sameEvent) {
      const differences = fields.filter(
        (f) => canonical(sameEvent[f], def.fields[f]) !== canonical(row.values[f], def.fields[f])
      );
      out.push({ row, status: 'conflict', targetKey, existing: sameEvent, differences });
      continue;
    }

    out.push({ row, status: 'new', targetKey });
  }
  return out;
}

/** Short one-line description of a row for the review list. */
export function describeRow(def: ImportTableDef, values: Record<string, unknown>, limit = 4): string {
  const parts: string[] = [];
  for (const field of Object.keys(def.fields)) {
    if (def.fields[field] === 'json') continue;
    const v = values[field];
    if (!isFilled(v)) continue;
    parts.push(`${field}: ${String(v)}`);
    if (parts.length >= limit) break;
  }
  return parts.join(' · ');
}

export function formatValue(def: ImportTableDef, field: string, value: unknown): string {
  const v = coerceValue(value, def.fields[field] ?? 'text');
  if (v === null || v === undefined) return 'empty';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
