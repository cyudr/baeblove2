import type {
  BabyMeasurement,
  ChildProfile,
  CompletedMilestone,
  FetalMeasurement,
  KickSession,
  LoveNote,
  MilkStashItem,
  MedicineCourse,
  NewGrowthRecordInput,
  NewNursingRecordInput,
  NewRoutineRecordInput,
} from '../types';
import {
  getProfileNumericId,
  toBabyMeasurementRow,
  toFetalMeasurementRow,
  toKickSessionRow,
  toLoveNoteRow,
  toMilestoneRow,
  toMilkStashItemRow,
  toMedicineCourseRow,
  toProfileRow,
  upsertEntries,
  type EntryRow,
} from './entriesStorage';
import {
  insertAlarmRecord,
  insertGrowthRecordsBulk,
  insertNoteRecord,
  insertNursingRecord,
  insertRoutineRecordsBulk,
  insertSongRecord,
} from './careTablesStorage';
import {
  IMPORT_TABLES_BY_KEY,
  type ClassifiedRow,
  type ImportTableKey,
  type SourceProfile,
} from '../utils/backupImport';
import { computeExactAgeFromBirth, getLocalTodayDateStr } from '../utils/ageCalculator';
import { APP_CONFIG } from '../appConfig';

/**
 * Writes the rows the user confirmed in the import review. It only ever ADDS rows:
 * every row gets a fresh id, nothing saved is updated or deleted.
 */

export interface NewProfileToCreate {
  /** `new:<group key>` as used in ClassifiedRow.targetKey. */
  targetKey: string;
  source: SourceProfile;
}

type AddFn = (input: Record<string, unknown>) => Promise<{ record: unknown; error?: string }>;

export interface ImportWriteContext {
  profiles: ChildProfile[];
  /** Adders of the newer care tables from AppContext (they keep the screen in step). */
  addSleep: AddFn;
  addActivities: AddFn;
  addHealth: AddFn;
  addMeals: AddFn;
  addImmunisations: AddFn;
  /** How many more songs fit under the app's song limit. */
  songRoom: number;
  onProgress?: (done: number, total: number) => void;
}

export interface ImportWriteResult {
  added: number;
  addedByTable: Partial<Record<ImportTableKey, number>>;
  createdProfiles: ChildProfile[];
  errors: string[];
}

let idCounter = 0;
const freshId = (prefix: string) =>
  `${prefix}-imp-${Date.now().toString(36)}-${(idCounter += 1)}-${Math.random().toString(36).slice(2, 6)}`;

function stripEmpty<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== null && v !== undefined && v !== '') out[k] = v;
  return out as T;
}

function pick(values: Record<string, unknown>, table: ImportTableKey): Record<string, unknown> {
  const fields = IMPORT_TABLES_BY_KEY[table].fields;
  const out: Record<string, unknown> = {};
  for (const f of Object.keys(fields)) if (f in values) out[f] = values[f];
  return out;
}

function buildNewProfile(
  source: SourceProfile,
  existing: ChildProfile[],
  index: number
): ChildProfile {
  const d = source.data;
  const idTaken = !d.id || existing.some((p) => p.id === d.id);
  const gender = d.gender === 'boy' || d.gender === 'girl' ? d.gender : 'undisclosed';
  const type = d.type === 'fetal' ? 'fetal' : 'baby';
  return stripEmpty({
    ...d,
    id: idTaken ? `profile-${Date.now() + index}` : d.id!,
    name: d.name || source.name,
    type,
    gender,
    dateOfEvent: d.dateOfEvent || getLocalTodayDateStr(),
    avatarColor: d.avatarColor || (gender === 'girl' ? 'bg-rose-600' : 'bg-emerald-600'),
    avatarIcon: d.avatarIcon || (type === 'fetal' ? 'Heart' : 'Baby'),
  }) as ChildProfile;
}

export async function writeImport(
  rows: ClassifiedRow[],
  newProfiles: NewProfileToCreate[],
  ctx: ImportWriteContext
): Promise<ImportWriteResult> {
  const result: ImportWriteResult = { added: 0, addedByTable: {}, createdProfiles: [], errors: [] };
  const total = rows.length;
  let done = 0;
  const tick = (n: number) => {
    done += n;
    ctx.onProgress?.(done, total);
  };
  const count = (table: ImportTableKey, n: number) => {
    result.added += n;
    result.addedByTable[table] = (result.addedByTable[table] ?? 0) + n;
  };

  // 1. Create the profiles the user chose to add from the file.
  const targetToProfile = new Map<string, ChildProfile>();
  for (const p of ctx.profiles) targetToProfile.set(p.id, p);
  const created: ChildProfile[] = newProfiles.map((np, i) =>
    buildNewProfile(np.source, [...ctx.profiles], i)
  );
  // Keep pregnancy and baby links only when both sides end up in the app.
  const sourceIdToNewId = new Map<string, string>();
  newProfiles.forEach((np, i) => {
    if (np.source.data.id) sourceIdToNewId.set(np.source.data.id, created[i].id);
  });
  const knownIds = new Set([...ctx.profiles.map((p) => p.id), ...created.map((p) => p.id)]);
  for (const p of created) {
    for (const link of ['attachedFetalProfileId', 'attachedToBabyId'] as const) {
      const ref = p[link];
      if (!ref) continue;
      const mapped = sourceIdToNewId.get(ref) ?? ref;
      if (knownIds.has(mapped)) p[link] = mapped;
      else delete p[link];
    }
  }
  if (created.length > 0) {
    const res = await upsertEntries(created.map(toProfileRow));
    if (res.error) {
      result.errors.push(`New child profiles: ${res.error}`);
      // Without the profiles, their rows have nowhere to go.
      const failedKeys = new Set(newProfiles.map((np) => np.targetKey));
      rows = rows.filter((r) => !failedKeys.has(r.targetKey ?? ''));
    } else {
      result.createdProfiles = created;
      newProfiles.forEach((np, i) => targetToProfile.set(np.targetKey, created[i]));
    }
  }

  // 2. Group rows by table.
  const byTable = new Map<ImportTableKey, { row: ClassifiedRow; profile: ChildProfile }[]>();
  for (const r of rows) {
    const profile = r.targetKey ? targetToProfile.get(r.targetKey) : undefined;
    if (!profile) continue;
    const list = byTable.get(r.row.table) ?? [];
    list.push({ row: r, profile });
    byTable.set(r.row.table, list);
  }

  const entryRows: { table: ImportTableKey; row: EntryRow }[] = [];
  const milestoneKeys = new Set<string>();

  for (const [table, items] of byTable) {
    const label = IMPORT_TABLES_BY_KEY[table].label;
    try {
      switch (table) {
        case 'growth':
        case 'routine': {
          // Same profile_id form the app's own logging uses for these tables.
          const inputs = items.map(({ row, profile }) => ({
            ...pick(row.row.values, table),
            profile_id: profile.id,
          }));
          const res =
            table === 'growth'
              ? await insertGrowthRecordsBulk(inputs as NewGrowthRecordInput[])
              : await insertRoutineRecordsBulk(inputs as NewRoutineRecordInput[]);
          count(table, res.records.length);
          if (res.error) result.errors.push(`${label}: ${res.error}`);
          tick(items.length);
          break;
        }
        case 'nursing':
        case 'notes':
        case 'songs':
        case 'alarms':
        case 'sleep':
        case 'activities':
        case 'health':
        case 'meals':
        case 'immunisations': {
          let added = 0;
          let songRoom = ctx.songRoom;
          const failures: string[] = [];
          for (const { row, profile } of items) {
            const values = pick(row.row.values, table);
            let res: { record: unknown; error?: string };
            if (table === 'nursing') {
              res = await insertNursingRecord({ ...values, profile_id: profile.id } as NewNursingRecordInput);
            } else if (table === 'notes') {
              res = await insertNoteRecord({ ...values, profile_id: getProfileNumericId(profile.id) });
            } else if (table === 'songs') {
              if (songRoom <= 0) {
                failures.push(`the song limit of ${APP_CONFIG.songs.maxSongs} was reached`);
                tick(1);
                continue;
              }
              songRoom -= 1;
              res = await insertSongRecord({ ...values, profile_id: getProfileNumericId(profile.id) });
            } else if (table === 'alarms') {
              res = await insertAlarmRecord({
                ...values,
                profile_id: getProfileNumericId(profile.id),
                last_triggered_at: null,
              });
            } else {
              const add =
                table === 'sleep'
                  ? ctx.addSleep
                  : table === 'activities'
                    ? ctx.addActivities
                  : table === 'health'
                    ? ctx.addHealth
                    : table === 'meals'
                      ? ctx.addMeals
                      : ctx.addImmunisations;
              res = await add({ ...values, profile_id: String(getProfileNumericId(profile.id)) });
            }
            if (res.record) added += 1;
            else if (res.error) failures.push(res.error);
            tick(1);
          }
          count(table, added);
          if (failures.length > 0) {
            const unique = Array.from(new Set(failures));
            result.errors.push(`${label}: ${failures.length} not added (${unique.slice(0, 2).join('; ')})`);
          }
          break;
        }
        default: {
          for (const { row, profile } of items) {
            const v = pick(row.row.values, table);
            const er = buildEntryRow(table, v, profile, milestoneKeys);
            if (er) entryRows.push({ table, row: er });
            else tick(1);
          }
        }
      }
    } catch (err) {
      result.errors.push(`${label}: ${err instanceof Error ? err.message : 'could not be saved'}`);
    }
  }

  // 3. Entries-backed logs go up in one call (every row has a new id, so nothing is overwritten).
  if (entryRows.length > 0) {
    const res = await upsertEntries(entryRows.map((e) => e.row));
    if (res.error) {
      result.errors.push(`Growth chart, milestones and other logs: ${res.error}`);
    } else {
      for (const e of entryRows) count(e.table, 1);
    }
    tick(entryRows.length);
  }

  return result;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function buildEntryRow(
  table: ImportTableKey,
  v: Record<string, unknown>,
  profile: ChildProfile,
  milestoneKeys: Set<string>
): EntryRow | null {
  const profileId = profile.id;
  switch (table) {
    case 'baby_measurements': {
      const date = str(v.date)!;
      const age = computeExactAgeFromBirth(profile.dateOfEvent, date);
      const m: BabyMeasurement = stripEmpty({
        id: freshId('bm'),
        profileId,
        date,
        ageInDays: num(v.ageInDays) ?? age?.totalDays,
        ageInWeeks: num(v.ageInWeeks) ?? (age ? Math.round((age.totalDays / 7) * 10) / 10 : undefined),
        ageInMonths: num(v.ageInMonths) ?? age?.exactMonths ?? 0,
        weightKg: num(v.weightKg),
        lengthCm: num(v.lengthCm),
        headCircumferenceCm: num(v.headCircumferenceCm),
        pediatricianVisit: typeof v.pediatricianVisit === 'boolean' ? v.pediatricianVisit : undefined,
        loggedBy: str(v.loggedBy),
        notes: str(v.notes),
      }) as BabyMeasurement;
      return toBabyMeasurementRow(m, profile.name);
    }
    case 'fetal_measurements': {
      const date = str(v.date)!;
      let weeks = num(v.gestationalWeeks);
      let days = num(v.gestationalDays);
      if (weeks === undefined && profile.type === 'fetal' && profile.dateOfEvent) {
        // Gestational age from the due date (due date = 40 weeks).
        const due = Date.parse(`${profile.dateOfEvent}T00:00:00Z`);
        const at = Date.parse(`${date}T00:00:00Z`);
        if (Number.isFinite(due) && Number.isFinite(at)) {
          const gaDays = 280 - Math.round((due - at) / 86400000);
          if (gaDays > 0) {
            weeks = Math.floor(gaDays / 7);
            days = gaDays % 7;
          }
        }
      }
      const m: FetalMeasurement = stripEmpty({
        id: freshId('fm'),
        profileId,
        date,
        gestationalWeeks: weeks ?? 0,
        gestationalDays: days ?? 0,
        efwGrams: num(v.efwGrams),
        crlMm: num(v.crlMm),
        bpdMm: num(v.bpdMm),
        hcMm: num(v.hcMm),
        acMm: num(v.acMm),
        flMm: num(v.flMm),
        fundalHeightCm: num(v.fundalHeightCm),
        maternalWeightKg: num(v.maternalWeightKg),
        scanLocation: str(v.scanLocation),
        loggedBy: str(v.loggedBy),
        notes: str(v.notes),
      }) as FetalMeasurement;
      return toFetalMeasurementRow(m, profile.name);
    }
    case 'milestones': {
      const milestoneId = str(v.milestoneId)!;
      // One saved row per milestone and child: never write the same one twice.
      const key = `${profileId}|${milestoneId}`;
      if (milestoneKeys.has(key)) return null;
      milestoneKeys.add(key);
      const m: CompletedMilestone = stripEmpty({
        milestoneId,
        profileId,
        dateAchieved: str(v.dateAchieved)!,
        isCustom: typeof v.isCustom === 'boolean' ? v.isCustom : undefined,
        customTitle: str(v.customTitle),
        customCategory: str(v.customCategory) as CompletedMilestone['customCategory'],
        loggedBy: str(v.loggedBy),
        notes: str(v.notes),
        photoUrl: str(v.photoUrl),
      }) as CompletedMilestone;
      return toMilestoneRow(m, profile.name);
    }
    case 'kick_sessions': {
      const kicks = num(v.kicksCount) ?? 0;
      const k: KickSession = stripEmpty({
        id: freshId('kick'),
        profileId,
        date: str(v.date)!,
        startTime: str(v.startTime) ?? '00:00',
        durationSeconds: num(v.durationSeconds) ?? 0,
        kicksCount: kicks,
        targetReached: typeof v.targetReached === 'boolean' ? v.targetReached : kicks >= 10,
        loggedBy: str(v.loggedBy),
        notes: str(v.notes),
      }) as KickSession;
      return toKickSessionRow(k, profile.name);
    }
    case 'love_notes': {
      const n: LoveNote = {
        id: freshId('note'),
        profileId,
        date: str(v.date)!,
        stageLabel: str(v.stageLabel) ?? '',
        author: str(v.author) ?? '',
        content: str(v.content)!,
        ...(str(v.emoji) ? { emoji: str(v.emoji) } : {}),
      };
      return toLoveNoteRow(n, profile.name);
    }
    case 'milk_stash': {
      const initial = num(v.initialVolumeMl) ?? 0;
      const location = str(v.location);
      const status = str(v.status);
      const item: MilkStashItem = stripEmpty({
        id: freshId('stash'),
        profileId,
        expressedDate: str(v.expressedDate)!,
        expressedTime: str(v.expressedTime) ?? '00:00',
        initialVolumeMl: initial,
        remainingVolumeMl: num(v.remainingVolumeMl) ?? initial,
        containerType: str(v.containerType),
        containerCount: num(v.containerCount),
        containerLabel: str(v.containerLabel),
        location: ['room', 'fridge', 'freezer', 'deep-freezer'].includes(location ?? '') ? location : 'freezer',
        status: ['available', 'thawing', 'used', 'discarded'].includes(status ?? '') ? status : 'available',
        lastMovedAt: str(v.lastMovedAt),
        movementHistory: Array.isArray(v.movementHistory) ? v.movementHistory : undefined,
        thawedAt: str(v.thawedAt),
        usedAt: str(v.usedAt),
        sourceMethod: str(v.sourceMethod),
        loggedBy: str(v.loggedBy),
        notes: str(v.notes),
        createdAt: str(v.createdAt) ?? new Date().toISOString(),
      }) as MilkStashItem;
      return toMilkStashItemRow(item, profile.name);
    }
    case 'medicine_courses': {
      const timing = str(v.feedTiming);
      const course: MedicineCourse = stripEmpty({
        id: freshId('course'),
        profileId,
        medicine: str(v.medicine)!,
        dose: num(v.dose),
        doseUnit: str(v.doseUnit),
        timesPerDay: Math.min(Math.max(num(v.timesPerDay) ?? 1, 1), 12),
        times: (str(v.times) ?? '').split(/[\s,]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)),
        intervalHours: num(v.intervalHours),
        asNeeded: v.asNeeded === true,
        maxPer24h: v.asNeeded === true ? num(v.maxPer24h) : null,
        feedTiming: ['none', 'with', 'relative', 'before', 'after'].includes(timing ?? '') ? timing : 'none',
        feedOffsetMin: num(v.feedOffsetMin),
        feedOffsetMaxMin: num(v.feedOffsetMaxMin),
        startDate: str(v.startDate)!,
        endDate: str(v.endDate),
        stoppedAt: str(v.stoppedAt),
        loggedBy: str(v.loggedBy),
        remark: str(v.remark),
        createdAt: str(v.createdAt) ?? new Date().toISOString(),
      }) as MedicineCourse;
      return toMedicineCourseRow(course, profile.name);
    }
    default:
      return null;
  }
}
