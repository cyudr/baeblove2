import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type {
  AlarmPreferences,
  AlarmRecord,
  BabyMeasurement,
  BreastfeedingScheduleSettings,
  DayTimes,
  BreastfeedingSession,
  ChildProfile,
  CompletedMilestone,
  FetalMeasurement,
  FormulaSettings,
  GrowthRecord,
  HealthRecord,
  ImmunisationRecord,
  KickSession,
  LoveNote,
  MilkFormulaTableRecord,
  MilkFreshnessConfig,
  MealRecord,
  MilkStashItem,
  MedicineCourse,
  NoteRecord,
  NursingRecord,
  RoutineRecord,
  SleepRecord,
  ActivityRecord,
  SongPlayerSettings,
  SongRecord,
  UnitSystem,
} from '../types';
import { getProfileNumericId } from '../lib/entriesStorage';
import { doesNoteMatchProfile, doesRecordMatchProfile } from './careInterpreter';
import { getLocalTodayDateStr } from './ageCalculator';

export interface ProfileBackupDataset {
  profile: ChildProfile;
  allProfiles: ChildProfile[];
  growthRecords: GrowthRecord[];
  routineRecords: RoutineRecord[];
  nursingRecords: NursingRecord[];
  noteRecords: NoteRecord[];
  songRecords: SongRecord[];
  alarmRecords: AlarmRecord[];
  milkFormulaRecords: MilkFormulaTableRecord[];
  babyMeasurements: BabyMeasurement[];
  fetalMeasurements: FetalMeasurement[];
  completedMilestones: CompletedMilestone[];
  kickSessions: KickSession[];
  loveNotes: LoveNote[];
  breastfeedingSessions: BreastfeedingSession[];
  milkStashItems: MilkStashItem[];
  medicineCourses?: MedicineCourse[];
  breastfeedingSchedule: BreastfeedingScheduleSettings;
  dayTimes: DayTimes;
  milkFreshnessConfig: MilkFreshnessConfig;
  formulaSettings: FormulaSettings;
  songPlayerSettings: SongPlayerSettings;
  alarmPreferences: AlarmPreferences;
  unitSystem: UnitSystem;
  sleepRecords?: SleepRecord[];
  activityRecords?: ActivityRecord[];
  healthRecords?: HealthRecord[];
  mealRecords?: MealRecord[];
  immunisationRecords?: ImmunisationRecord[];
}

export interface ProfileBackupExportResult {
  fileName: string;
  spreadsheetCount: number;
  totalRows: number;
}

type SpreadsheetRow = Record<string, string | number | boolean | null>;

function sanitizeFilenameSlug(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'profile';
}

function toCellValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function buildWorksheet(rows: SpreadsheetRow[], headers: string[]): XLSX.WorkSheet {
  const normalizedRows = rows.map((row) => {
    const out: Record<string, string | number | boolean | null> = {};
    for (const col of headers) {
      out[col] = toCellValue(row[col]);
    }
    return out;
  });

  const ws = XLSX.utils.json_to_sheet(normalizedRows, { header: headers });

  // Auto-size columns within comfortable readability bounds
  ws['!cols'] = headers.map((header) => {
    let maxLen = header.length;
    for (const row of normalizedRows) {
      const val = row[header];
      if (val !== null && val !== undefined) {
        const str = String(val);
        // Measure longest single line in multiline text
        const longestLine = str.split(/\r?\n/).reduce((m, line) => Math.max(m, line.length), 0);
        if (longestLine > maxLen) maxLen = longestLine;
      }
    }
    return { wch: Math.min(Math.max(maxLen + 2, 10), 48) };
  });

  return ws;
}

function workbookToUint8Array(wb: XLSX.WorkBook): Uint8Array {
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

function createSingleSheetWorkbookBytes(
  sheetName: string,
  rows: SpreadsheetRow[],
  headers: string[]
): Uint8Array {
  const wb = XLSX.utils.book_new();
  const safeSheetName = sheetName.slice(0, 31) || 'Data';
  const ws = buildWorksheet(rows, headers);
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  return workbookToUint8Array(wb);
}

function matchesSharedOrProfile(
  record: { profile_id?: string | number | null; name?: string | null },
  profile: ChildProfile
): boolean {
  if (record.profile_id === null || record.profile_id === undefined) return true;
  return doesRecordMatchProfile(record, profile);
}

export async function exportProfileBackupZip(
  dataset: ProfileBackupDataset
): Promise<ProfileBackupExportResult> {
  const {
    profile,
    allProfiles,
    growthRecords,
    routineRecords,
    nursingRecords,
    noteRecords,
    songRecords,
    alarmRecords,
    milkFormulaRecords,
    babyMeasurements,
    fetalMeasurements,
    completedMilestones,
    kickSessions,
    loveNotes,
    breastfeedingSessions,
    milkStashItems,
    breastfeedingSchedule,
    dayTimes,
    milkFreshnessConfig,
    formulaSettings,
    songPlayerSettings,
    alarmPreferences,
    unitSystem,
  } = dataset;

  const exportedAt = new Date().toISOString();
  const todayStr = getLocalTodayDateStr();
  const attachedFetalProfile = profile.attachedFetalProfileId
    ? allProfiles.find((p) => p.id === profile.attachedFetalProfileId)
    : undefined;

  const relevantProfileIds = new Set<string>([profile.id]);
  if (profile.attachedFetalProfileId) {
    relevantProfileIds.add(profile.attachedFetalProfileId);
  }

  // Scope every loaded table to this profile
  const scopedGrowth = growthRecords
    .filter((r) => doesRecordMatchProfile(r, profile))
    .sort((a, b) => `${a.date ?? ''}T${a.time ?? ''}`.localeCompare(`${b.date ?? ''}T${b.time ?? ''}`));

  const scopedRoutine = routineRecords
    .filter((r) => doesRecordMatchProfile(r, profile))
    .sort((a, b) => `${a.date ?? ''}T${a.time ?? ''}`.localeCompare(`${b.date ?? ''}T${b.time ?? ''}`));

  const scopedNursing = nursingRecords
    .filter((r) => matchesSharedOrProfile({ profile_id: r.profile_id, name: r.name }, profile))
    .sort((a, b) => `${a.date ?? ''}T${a.time ?? ''}`.localeCompare(`${b.date ?? ''}T${b.time ?? ''}`));

  const scopedNotes = noteRecords
    .filter((n) => doesNoteMatchProfile(n, profile))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const scopedSongs = songRecords
    .filter((s) => matchesSharedOrProfile({ profile_id: s.profile_id, name: s.name }, profile))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const scopedAlarms = alarmRecords
    .filter((a) => matchesSharedOrProfile({ profile_id: a.profile_id, name: a.name }, profile))
    .sort((a, b) => (a.alarm_time ?? '99:99').localeCompare(b.alarm_time ?? '99:99'));

  const scopedAppConfig = milkFormulaRecords
    .filter((r) => matchesSharedOrProfile({ profile_id: r.profile_id, name: r.name }, profile))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const scopedBabyMeasurements = babyMeasurements
    .filter((m) => m.profileId === profile.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  const scopedFetalMeasurements = fetalMeasurements
    .filter((m) => relevantProfileIds.has(m.profileId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const scopedMilestones = completedMilestones
    .filter((m) => relevantProfileIds.has(m.profileId))
    .sort((a, b) => a.dateAchieved.localeCompare(b.dateAchieved));

  const scopedKickSessions = kickSessions
    .filter((k) => relevantProfileIds.has(k.profileId))
    .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));

  const scopedLoveNotes = loveNotes
    .filter((n) => relevantProfileIds.has(n.profileId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const scopedLegacyBreastfeeding = breastfeedingSessions
    .filter((s) => s.profileId === profile.id)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

  const scopedMilkStash = milkStashItems
    .filter((item) => item.profileId === profile.id)
    .sort((a, b) =>
      `${a.expressedDate}T${a.expressedTime}`.localeCompare(`${b.expressedDate}T${b.expressedTime}`)
    );

  const zip = new JSZip();
  const summaryRows: SpreadsheetRow[] = [];
  let spreadsheetCount = 0;
  let totalRows = 0;

  const addTableSpreadsheet = (
    fileName: string,
    tableSource: string,
    sheetName: string,
    headers: string[],
    rows: SpreadsheetRow[]
  ) => {
    zip.file(fileName, createSingleSheetWorkbookBytes(sheetName, rows, headers));
    spreadsheetCount += 1;
    totalRows += rows.length;
    summaryRows.push({
      file: fileName,
      source_table: tableSource,
      row_count: rows.length,
    });
  };

  // 1. public.growth
  addTableSpreadsheet(
    'growth.xlsx',
    'public.growth',
    'growth',
    ['id', 'created_at', 'profile_id', 'date', 'time', 'daily_weight', 'raw_weight', 'clothes_weight', 'daily_length', 'temperature', 'remark', 'name'],
    scopedGrowth.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      profile_id: r.profile_id,
      date: r.date,
      time: r.time,
      daily_weight: r.daily_weight,
      raw_weight: r.raw_weight,
      clothes_weight: r.clothes_weight,
      daily_length: r.daily_length,
      temperature: r.temperature,
      remark: r.remark,
      name: r.name,
    }))
  );

  // 2. public.routine
  addTableSpreadsheet(
    'routine.xlsx',
    'public.routine',
    'routine',
    [
      'id',
      'created_at',
      'profile_id',
      'date',
      'time',
      'emb_mL',
      'formula_mL',
      'diaper',
      'diaper load',
      'stool',
      'stool_texture',
      'feed_duration_min',
      'feeding_method',
      'remark',
      'name',
      'linked_table',
      'linked_id',
    ],
    scopedRoutine.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      profile_id: r.profile_id,
      date: r.date,
      time: r.time,
      emb_mL: r.emb_mL,
      formula_mL: r.formula_mL,
      diaper: r.diaper,
      'diaper load': r['diaper load'],
      stool: r.stool,
      stool_texture: r.stool_texture ?? null,
      feed_duration_min: r.feed_duration_min,
      feeding_method: r.feeding_method,
      remark: r.remark,
      name: r.name,
      linked_table: r.linked_table ?? null,
      linked_id: r.linked_id ?? null,
    }))
  );

  // 3. public.nursing
  addTableSpreadsheet(
    'nursing.xlsx',
    'public.nursing',
    'nursing',
    [
      'id',
      'created_at',
      'profile_id',
      'date',
      'time',
      'sessionType',
      'method',
      'side',
      'durationMin',
      'leftDurationMin',
      'rightDurationMin',
      'volumeMl',
      'leftVolumeMl',
      'rightVolumeMl',
      'storageLocation',
      'stashItemId',
      'comfortLevel',
      'remark',
      'name',
    ],
    scopedNursing.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      profile_id: r.profile_id,
      date: r.date,
      time: r.time,
      sessionType: r.sessionType,
      method: r.method,
      side: r.side,
      durationMin: r.durationMin,
      leftDurationMin: r.leftDurationMin,
      rightDurationMin: r.rightDurationMin,
      volumeMl: r.volumeMl,
      leftVolumeMl: r.leftVolumeMl,
      rightVolumeMl: r.rightVolumeMl,
      storageLocation: r.storageLocation,
      stashItemId: r.stashItemId,
      comfortLevel: r.comfortLevel,
      remark: r.remark,
      name: r.name,
    }))
  );

  // 4. public.notes
  addTableSpreadsheet(
    'notes.xlsx',
    'public.notes',
    'notes',
    ['id', 'created_at', 'profile_id', 'name', 'notes', 'remark'],
    scopedNotes.map((n) => ({
      id: n.id,
      created_at: n.created_at,
      profile_id: n.profile_id,
      name: n.name,
      notes: n.notes,
      remark: n.remark,
    }))
  );

  // 5. public.songs
  addTableSpreadsheet(
    'songs.xlsx',
    'public.songs',
    'songs',
    ['id', 'created_at', 'profile_id', 'songName', 'songURL', 'volume', 'labels', 'name', 'remark'],
    scopedSongs.map((s) => ({
      id: s.id,
      created_at: s.created_at,
      profile_id: s.profile_id,
      songName: s.songName,
      songURL: s.songURL,
      volume: s.volume,
      labels: s.labels.join(','),
      name: s.name,
      remark: s.remark,
    }))
  );

  // 6. public.alarms
  addTableSpreadsheet(
    'alarms.xlsx',
    'public.alarms',
    'alarms',
    [
      'id',
      'created_at',
      'profile_id',
      'alarm_label',
      'alarm_date',
      'alarm_time',
      'repeat_rule',
      'category',
      'status',
      'alarm_sound',
      'alarmVolume',
      'snooze_minutes',
      'last_triggered_at',
      'name',
      'remark',
    ],
    scopedAlarms.map((a) => ({
      id: a.id,
      created_at: a.created_at,
      profile_id: a.profile_id,
      alarm_label: a.alarm_label,
      alarm_date: a.alarm_date,
      alarm_time: a.alarm_time,
      repeat_rule: a.repeat_rule,
      category: a.category,
      status: a.status,
      alarm_sound: a.alarm_sound,
      alarmVolume: a.alarmVolume,
      snooze_minutes: a.snooze_minutes,
      last_triggered_at: a.last_triggered_at,
      name: a.name,
      remark: a.remark,
    }))
  );

  // 7. public."appConfig"
  addTableSpreadsheet(
    'appConfig.xlsx',
    'public."appConfig"',
    'appConfig',
    [
      'id',
      'created_at',
      'profile_id',
      'name',
      'remark',
      'minMlPerKg',
      'maxMlPerKg',
      'feedsPerDay',
      'targetRangePct',
      'waterMl',
      'scoops',
      'powderG',
      'resultantMl',
      'prepNote',
      'caloriesKcal',
      'growthSmooth',
      'growthDays',
      'velocityDays',
      'default_alarm_sound',
      'default_alarm_volume',
      'default_snooze_minutes',
      'quiet_hours_enabled',
      'quiet_hours_start',
      'quiet_hours_end',
      'quiet_hours_mode',
      'auto_cleanup_enabled',
      'auto_cleanup_hours',
    ],
    scopedAppConfig.map((r) => ({
      id: r.id,
      created_at: r.created_at,
      profile_id: r.profile_id,
      name: r.name,
      remark: r.remark,
      minMlPerKg: r.minMlPerKg,
      maxMlPerKg: r.maxMlPerKg,
      feedsPerDay: r.feedsPerDay,
      targetRangePct: r.targetRangePct,
      waterMl: r.waterMl,
      scoops: r.scoops,
      powderG: r.powderG,
      resultantMl: r.resultantMl,
      prepNote: r.prepNote,
      caloriesKcal: r.caloriesKcal,
      growthSmooth: r.growthSmooth ?? null,
      growthDays: r.growthDays ?? null,
      velocityDays: r.velocityDays ?? null,
      default_alarm_sound: r.default_alarm_sound ?? null,
      default_alarm_volume: r.default_alarm_volume ?? null,
      default_snooze_minutes: r.default_snooze_minutes ?? null,
      quiet_hours_enabled: r.quiet_hours_enabled ?? null,
      quiet_hours_start: r.quiet_hours_start ?? null,
      quiet_hours_end: r.quiet_hours_end ?? null,
      quiet_hours_mode: r.quiet_hours_mode ?? null,
      auto_cleanup_enabled: r.auto_cleanup_enabled ?? null,
      auto_cleanup_hours: r.auto_cleanup_hours ?? null,
    }))
  );

  // 8. baby_measurements (from public.entries)
  if (profile.type === 'baby' || scopedBabyMeasurements.length > 0) {
    addTableSpreadsheet(
      'baby_measurements.xlsx',
      'public.entries (baby_measurement)',
      'baby_measurements',
      [
        'id',
        'profileId',
        'date',
        'ageInDays',
        'ageInWeeks',
        'ageInMonths',
        'weightKg',
        'lengthCm',
        'headCircumferenceCm',
        'pediatricianVisit',
        'loggedBy',
        'notes',
      ],
      scopedBabyMeasurements.map((m) => ({
        id: m.id,
        profileId: m.profileId,
        date: m.date,
        ageInDays: m.ageInDays ?? null,
        ageInWeeks: m.ageInWeeks ?? null,
        ageInMonths: m.ageInMonths,
        weightKg: m.weightKg ?? null,
        lengthCm: m.lengthCm ?? null,
        headCircumferenceCm: m.headCircumferenceCm ?? null,
        pediatricianVisit: m.pediatricianVisit ?? false,
        loggedBy: m.loggedBy ?? null,
        notes: m.notes ?? null,
      }))
    );
  }

  // 9. milk_stash (from public.entries)
  if (profile.type === 'baby' || scopedMilkStash.length > 0) {
    addTableSpreadsheet(
      'milk_stash.xlsx',
      'public.entries (milk_stash)',
      'milk_stash',
      [
        'id',
        'profileId',
        'expressedDate',
        'expressedTime',
        'initialVolumeMl',
        'remainingVolumeMl',
        'containerType',
        'containerCount',
        'containerLabel',
        'location',
        'status',
        'lastMovedAt',
        'thawedAt',
        'usedAt',
        'sourceSessionId',
        'sourceMethod',
        'loggedBy',
        'notes',
        'createdAt',
        'movementCount',
        'movementHistoryJson',
      ],
      scopedMilkStash.map((item) => ({
        id: item.id,
        profileId: item.profileId,
        expressedDate: item.expressedDate,
        expressedTime: item.expressedTime,
        initialVolumeMl: item.initialVolumeMl,
        remainingVolumeMl: item.remainingVolumeMl,
        containerType: item.containerType ?? null,
        containerCount: item.containerCount ?? null,
        containerLabel: item.containerLabel ?? null,
        location: item.location,
        status: item.status,
        lastMovedAt: item.lastMovedAt ?? null,
        thawedAt: item.thawedAt ?? null,
        usedAt: item.usedAt ?? null,
        sourceSessionId: item.sourceSessionId ?? null,
        sourceMethod: item.sourceMethod ?? null,
        loggedBy: item.loggedBy ?? null,
        notes: item.notes ?? null,
        createdAt: item.createdAt ?? null,
        movementCount: item.movementHistory?.length ?? 0,
        movementHistoryJson: item.movementHistory?.length
          ? JSON.stringify(item.movementHistory)
          : null,
      }))
    );
  }

  // 9b. medicine_courses (from public.entries)
  const scopedCourses = (dataset.medicineCourses ?? [])
    .filter((c) => c.profileId === profile.id)
    .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
  if (scopedCourses.length > 0) {
    addTableSpreadsheet(
      'medicine_courses.xlsx',
      'public.entries (medicine_course)',
      'medicine_courses',
      [
        'id',
        'profileId',
        'medicine',
        'dose',
        'doseUnit',
        'timesPerDay',
        'times',
        'intervalHours',
        'asNeeded',
        'maxPer24h',
        'feedTiming',
        'feedOffsetMin',
        'feedOffsetMaxMin',
        'startDate',
        'endDate',
        'stoppedAt',
        'loggedBy',
        'remark',
        'createdAt',
      ],
      scopedCourses.map((c) => ({
        id: c.id,
        profileId: c.profileId,
        medicine: c.medicine,
        dose: c.dose ?? null,
        doseUnit: c.doseUnit ?? null,
        timesPerDay: c.timesPerDay,
        times: c.times?.length ? c.times.join(' ') : null,
        intervalHours: c.intervalHours ?? null,
        asNeeded: c.asNeeded ?? false,
        maxPer24h: c.maxPer24h ?? null,
        feedTiming: c.feedTiming,
        feedOffsetMin: c.feedOffsetMin ?? null,
        feedOffsetMaxMin: c.feedOffsetMaxMin ?? null,
        startDate: c.startDate,
        endDate: c.endDate ?? null,
        stoppedAt: c.stoppedAt ?? null,
        loggedBy: c.loggedBy ?? null,
        remark: c.remark ?? null,
        createdAt: c.createdAt ?? null,
      }))
    );
  }

  // 10. milestones (from public.entries)
  if (profile.type === 'baby' || scopedMilestones.length > 0) {
    addTableSpreadsheet(
      'milestones.xlsx',
      'public.entries (milestone)',
      'milestones',
      [
        'milestoneId',
        'profileId',
        'dateAchieved',
        'isCustom',
        'customTitle',
        'customCategory',
        'loggedBy',
        'notes',
        'photoUrl',
      ],
      scopedMilestones.map((m) => ({
        milestoneId: m.milestoneId,
        profileId: m.profileId,
        dateAchieved: m.dateAchieved,
        isCustom: m.isCustom ?? false,
        customTitle: m.customTitle ?? null,
        customCategory: m.customCategory ?? null,
        loggedBy: m.loggedBy ?? null,
        notes: m.notes ?? null,
        photoUrl: m.photoUrl ?? null,
      }))
    );
  }

  // 11. love_notes (from public.entries)
  addTableSpreadsheet(
    'love_notes.xlsx',
    'public.entries (love_note)',
    'love_notes',
    ['id', 'profileId', 'date', 'stageLabel', 'author', 'emoji', 'content'],
    scopedLoveNotes.map((n) => ({
      id: n.id,
      profileId: n.profileId,
      date: n.date,
      stageLabel: n.stageLabel,
      author: n.author,
      emoji: n.emoji ?? null,
      content: n.content,
    }))
  );

  // 12. fetal_measurements & kick_sessions (included for pregnancy profiles, graduated babies, or if non-empty)
  const includePrenatalTables =
    profile.type === 'fetal' ||
    Boolean(profile.attachedFetalProfileId) ||
    scopedFetalMeasurements.length > 0 ||
    scopedKickSessions.length > 0;

  if (includePrenatalTables) {
    addTableSpreadsheet(
      'fetal_measurements.xlsx',
      'public.entries (fetal_measurement)',
      'fetal_measurements',
      [
        'id',
        'profileId',
        'date',
        'gestationalWeeks',
        'gestationalDays',
        'efwGrams',
        'crlMm',
        'bpdMm',
        'hcMm',
        'acMm',
        'flMm',
        'fundalHeightCm',
        'maternalWeightKg',
        'scanLocation',
        'loggedBy',
        'notes',
      ],
      scopedFetalMeasurements.map((m) => ({
        id: m.id,
        profileId: m.profileId,
        date: m.date,
        gestationalWeeks: m.gestationalWeeks,
        gestationalDays: m.gestationalDays,
        efwGrams: m.efwGrams ?? null,
        crlMm: m.crlMm ?? null,
        bpdMm: m.bpdMm ?? null,
        hcMm: m.hcMm ?? null,
        acMm: m.acMm ?? null,
        flMm: m.flMm ?? null,
        fundalHeightCm: m.fundalHeightCm ?? null,
        maternalWeightKg: m.maternalWeightKg ?? null,
        scanLocation: m.scanLocation ?? null,
        loggedBy: m.loggedBy ?? null,
        notes: m.notes ?? null,
      }))
    );

    addTableSpreadsheet(
      'kick_sessions.xlsx',
      'public.entries (kick_session)',
      'kick_sessions',
      [
        'id',
        'profileId',
        'date',
        'startTime',
        'durationSeconds',
        'kicksCount',
        'targetReached',
        'loggedBy',
        'notes',
      ],
      scopedKickSessions.map((k) => ({
        id: k.id,
        profileId: k.profileId,
        date: k.date,
        startTime: k.startTime,
        durationSeconds: k.durationSeconds,
        kicksCount: k.kicksCount,
        targetReached: k.targetReached,
        loggedBy: k.loggedBy ?? null,
        notes: k.notes ?? null,
      }))
    );
  }

  // 13. Legacy entries-backed breastfeeding sessions (only if present)
  if (scopedLegacyBreastfeeding.length > 0) {
    addTableSpreadsheet(
      'breastfeeding_sessions_entries.xlsx',
      'public.entries (breastfeeding_session)',
      'breastfeeding_entries',
      [
        'id',
        'profileId',
        'date',
        'time',
        'sessionType',
        'method',
        'side',
        'durationMin',
        'leftDurationMin',
        'rightDurationMin',
        'volumeMl',
        'leftVolumeMl',
        'rightVolumeMl',
        'storageLocation',
        'stashItemId',
        'comfortLevel',
        'loggedBy',
        'notes',
        'createdAt',
      ],
      scopedLegacyBreastfeeding.map((s) => ({
        id: s.id,
        profileId: s.profileId,
        date: s.date,
        time: s.time,
        sessionType: s.sessionType,
        method: s.method ?? null,
        side: s.side,
        durationMin: s.durationMin,
        leftDurationMin: s.leftDurationMin ?? null,
        rightDurationMin: s.rightDurationMin ?? null,
        volumeMl: s.volumeMl ?? null,
        leftVolumeMl: s.leftVolumeMl ?? null,
        rightVolumeMl: s.rightVolumeMl ?? null,
        storageLocation: s.storageLocation ?? null,
        stashItemId: s.stashItemId ?? null,
        comfortLevel: s.comfortLevel ?? null,
        loggedBy: s.loggedBy ?? null,
        notes: s.notes ?? null,
        createdAt: s.createdAt ?? null,
      }))
    );
  }

  // 13b. Newer care tables (sleep, activities, health, meals, immunisations), same columns as in Supabase
  const careTableSheets: Array<{ table: string; rows: unknown[] | undefined; columns: string[] }> = [
    {
      table: 'sleep',
      rows: dataset.sleepRecords,
      columns: ['date', 'time', 'end_date', 'end_time', 'duration_min', 'sleep_type', 'place'],
    },
    {
      table: 'activities',
      rows: dataset.activityRecords,
      columns: ['date', 'time', 'end_date', 'end_time', 'duration_min', 'kind', 'activity'],
    },
    {
      table: 'health',
      rows: dataset.healthRecords,
      columns: ['date', 'time', 'kind', 'medicine', 'dose', 'dose_unit', 'symptom', 'interval_hours', 'feed_table', 'feed_id'],
    },
    {
      table: 'meals',
      rows: dataset.mealRecords,
      columns: ['date', 'time', 'food', 'amount', 'first_time', 'allergen', 'reaction', 'recipe_id'],
    },
    {
      table: 'immunisations',
      rows: dataset.immunisationRecords,
      columns: ['vaccine', 'dose_label', 'due_date', 'due_date_to', 'given_date', 'place', 'batch', 'stage', 'tag'],
    },
  ];
  for (const sheet of careTableSheets) {
    if (!sheet.rows) continue;
    const headers = ['id', 'created_at', 'profile_id', ...sheet.columns, 'name', 'remark'];
    const scoped = (sheet.rows as Array<Record<string, unknown> & { profile_id: string | null }>)
      .filter((r) => doesRecordMatchProfile({ profile_id: r.profile_id, name: null }, profile))
      .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
    if (scoped.length === 0 && profile.type !== 'baby') continue;
    addTableSpreadsheet(
      `${sheet.table}.xlsx`,
      `public.${sheet.table}`,
      sheet.table,
      headers,
      scoped.map((r) => {
        const out: SpreadsheetRow = {};
        for (const h of headers) out[h] = toCellValue(r[h]);
        return out;
      })
    );
  }

  // 14. Settings snapshot workbook (multi-sheet)
  const settingsWb = XLSX.utils.book_new();
  const generalSettingsRows: SpreadsheetRow[] = [
    { setting: 'exportedAt', value: exportedAt },
    { setting: 'unitSystem', value: unitSystem },
    { setting: 'fetalEfwFormula', value: formulaSettings.fetalEfwFormula },
    { setting: 'gestationalMethod', value: formulaSettings.gestationalMethod },
    { setting: 'customGestationalDays', value: formulaSettings.customGestationalDays },
    { setting: 'growthStandard', value: formulaSettings.growthStandard },
    { setting: 'projectionTrendDays', value: formulaSettings.projectionTrendDays ?? null },
    { setting: 'dayStart', value: dayTimes.dayStart },
    { setting: 'nightStart', value: dayTimes.nightStart },
    { setting: 'weekStart (0 = Sunday)', value: dayTimes.weekStart },
    { setting: 'feedGroupMin (minutes)', value: dayTimes.feedGroupMin },
    { setting: 'milkFreshnessCalculationMode', value: milkFreshnessConfig.calculationMode },
  ];
  XLSX.utils.book_append_sheet(
    settingsWb,
    buildWorksheet(generalSettingsRows, ['setting', 'value']),
    'General_Settings'
  );

  const bfScheduleRows: SpreadsheetRow[] = [
    {
      intervalHours: breastfeedingSchedule.intervalHours,
      dailySessionsTarget: breastfeedingSchedule.dailySessionsTarget,
      dailyVolumeTargetMl: breastfeedingSchedule.dailyVolumeTargetMl,
      preferredMethod: breastfeedingSchedule.preferredMethod,
      firstSessionTime: breastfeedingSchedule.firstSessionTime,
    },
  ];
  XLSX.utils.book_append_sheet(
    settingsWb,
    buildWorksheet(bfScheduleRows, [
      'intervalHours',
      'dailySessionsTarget',
      'dailyVolumeTargetMl',
      'preferredMethod',
      'firstSessionTime',
    ]),
    'Breastfeeding_Schedule'
  );

  const freshnessRulesRows: SpreadsheetRow[] = Object.entries(milkFreshnessConfig.rules).map(
    ([condition, rule]) => ({
      condition,
      maxHours: rule.maxHours,
      warnHours: rule.warnHours,
    })
  );
  XLSX.utils.book_append_sheet(
    settingsWb,
    buildWorksheet(freshnessRulesRows, ['condition', 'maxHours', 'warnHours']),
    'Milk_Freshness_Rules'
  );

  const alarmPrefRows: SpreadsheetRow[] = [
    {
      defaultSound: alarmPreferences.defaultSound,
      defaultVolumePct: alarmPreferences.defaultVolumePct,
      defaultSnoozeMinutes: alarmPreferences.defaultSnoozeMinutes,
      quietHoursEnabled: alarmPreferences.quietHoursEnabled,
      quietHoursStart: alarmPreferences.quietHoursStart,
      quietHoursEnd: alarmPreferences.quietHoursEnd,
      quietHoursMode: alarmPreferences.quietHoursMode,
      autoCleanupEnabled: alarmPreferences.autoCleanupEnabled,
      autoCleanupHours: alarmPreferences.autoCleanupHours,
    },
  ];
  XLSX.utils.book_append_sheet(
    settingsWb,
    buildWorksheet(alarmPrefRows, [
      'defaultSound',
      'defaultVolumePct',
      'defaultSnoozeMinutes',
      'quietHoursEnabled',
      'quietHoursStart',
      'quietHoursEnd',
      'quietHoursMode',
      'autoCleanupEnabled',
      'autoCleanupHours',
    ]),
    'Alarm_Preferences'
  );

  const songPrefRows: SpreadsheetRow[] = [
    {
      loopMode: songPlayerSettings.loopMode,
      playbackRate: songPlayerSettings.playbackRate,
      volume: songPlayerSettings.volume,
      muted: songPlayerSettings.muted,
      shuffle: songPlayerSettings.shuffle,
      autoNext: songPlayerSettings.autoNext,
      sleepTimerMin: songPlayerSettings.sleepTimerMin,
      selectedSongId: songPlayerSettings.selectedSongId,
      loopLabels: songPlayerSettings.loopLabels.join(','),
      loopLabelMatch: songPlayerSettings.loopLabelMatch,
    },
  ];
  XLSX.utils.book_append_sheet(
    settingsWb,
    buildWorksheet(songPrefRows, [
      'loopMode',
      'playbackRate',
      'volume',
      'muted',
      'shuffle',
      'autoNext',
      'sleepTimerMin',
      'selectedSongId',
      'loopLabels',
      'loopLabelMatch',
    ]),
    'Song_Player_Settings'
  );

  zip.file('settings_snapshot.xlsx', workbookToUint8Array(settingsWb));
  spreadsheetCount += 1;
  summaryRows.push({
    file: 'settings_snapshot.xlsx',
    source_table: 'App & Browser Preferences',
    row_count:
      generalSettingsRows.length +
      bfScheduleRows.length +
      freshnessRulesRows.length +
      alarmPrefRows.length +
      songPrefRows.length,
  });

  // 15. profile.xlsx (Profile metadata + attached fetal profile + Backup_Summary sheet)
  const profilesToInclude = attachedFetalProfile ? [profile, attachedFetalProfile] : [profile];
  const profileHeaders = [
    'id',
    'numeric_profile_id',
    'name',
    'type',
    'gender',
    'dateOfEvent',
    'birthWeightKg',
    'birthLengthCm',
    'birthHeadCircumferenceCm',
    'prePregnancyWeightKg',
    'maternalHeightCm',
    'loggedBy',
    'notes',
    'attachedFetalProfileId',
    'attachedToBabyId',
    'isArchivedFetus',
    'graduatedAt',
  ];
  const profileRows: SpreadsheetRow[] = profilesToInclude.map((p) => ({
    id: p.id,
    numeric_profile_id: getProfileNumericId(p.id),
    name: p.name,
    type: p.type,
    gender: p.gender,
    dateOfEvent: p.dateOfEvent,
    birthWeightKg: p.birthWeightKg ?? null,
    birthLengthCm: p.birthLengthCm ?? null,
    birthHeadCircumferenceCm: p.birthHeadCircumferenceCm ?? null,
    prePregnancyWeightKg: p.prePregnancyWeightKg ?? null,
    maternalHeightCm: p.maternalHeightCm ?? null,
    loggedBy: p.loggedBy ?? null,
    notes: p.notes ?? null,
    attachedFetalProfileId: p.attachedFetalProfileId ?? null,
    attachedToBabyId: p.attachedToBabyId ?? null,
    isArchivedFetus: p.isArchivedFetus ?? false,
    graduatedAt: p.graduatedAt ?? null,
  }));

  const profileWb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(profileWb, buildWorksheet(profileRows, profileHeaders), 'Profile');

  const finalSummaryRows: SpreadsheetRow[] = [
    { file: 'profile.xlsx', source_table: 'public.entries (profile)', row_count: profileRows.length },
    ...summaryRows,
  ];
  const backupMetaRows: SpreadsheetRow[] = [
    { file: 'EXPORTED_AT', source_table: exportedAt, row_count: totalRows + profileRows.length },
    { file: 'PROFILE_NAME', source_table: profile.name, row_count: null },
    { file: 'PROFILE_ID', source_table: profile.id, row_count: getProfileNumericId(profile.id) },
    { file: '', source_table: '', row_count: null },
    ...finalSummaryRows,
  ];
  XLSX.utils.book_append_sheet(
    profileWb,
    buildWorksheet(backupMetaRows, ['file', 'source_table', 'row_count']),
    'Backup_Summary'
  );

  zip.file('profile.xlsx', workbookToUint8Array(profileWb));
  spreadsheetCount += 1;
  totalRows += profileRows.length;

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const fileName = `${sanitizeFilenameSlug(profile.name)}-backup-${todayStr}.zip`;
  const url = URL.createObjectURL(zipBlob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return {
    fileName,
    spreadsheetCount,
    totalRows,
  };
}
