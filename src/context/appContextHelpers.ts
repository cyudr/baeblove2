import { cleanLabelList } from '../lib/songLabels';
import {
  ChildProfile,
  BabyMeasurement,
  FetalMeasurement,
  CompletedMilestone,
  KickSession,
  UnitSystem,
  LoveNote,
  FormulaSettings,
  ThemeMode,
  NursingRecord,
  NewNursingRecordInput,
  SongPlayerSettings,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  BreastSide,
  MilkStorageLocation,
  BreastComfortLevel,
  MilkStashItem,
  MedicineCourse,
  BreastfeedingScheduleSettings,
  MilkFreshnessConfig,
  DisplayZoomSettings,
  AutoRefreshSettings,
  BrowserPreferencesCache,
} from '../types';
import { APP_CONFIG } from '../appConfig';
import { getJSONCookie, setJSONCookie } from '../utils/cookieUtils';
import {
  type EntryRow,
  toProfileRow,
  toBabyMeasurementRow,
  toFetalMeasurementRow,
  toMilestoneRow,
  toKickSessionRow,
  toLoveNoteRow,
  toBreastfeedingSessionRow,
  toMilkStashItemRow,
  toMedicineCourseRow,
  toSettingRow,
} from '../lib/entriesStorage';

// Helpers of the app context. Moved out of AppContext.tsx with the code unchanged.

export function upsertById<T extends { id: string }>(
  items: T[],
  item: T,
  prependOnInsert = false
): T[] {
  const existingIndex = items.findIndex((existing) => existing.id === item.id);
  if (existingIndex >= 0) {
    const next = [...items];
    next[existingIndex] = item;
    return next;
  }
  return prependOnInsert ? [item, ...items] : [...items, item];
}

export function upsertMilestone(
  items: CompletedMilestone[],
  item: CompletedMilestone
): CompletedMilestone[] {
  const existingIndex = items.findIndex(
    (m) => m.profileId === item.profileId && m.milestoneId === item.milestoneId
  );
  if (existingIndex >= 0) {
    const next = [...items];
    next[existingIndex] = item;
    return next;
  }
  return [...items, item];
}

export function buildEntryRows(data: {
  profiles: ChildProfile[];
  babyMeasurements: BabyMeasurement[];
  fetalMeasurements: FetalMeasurement[];
  completedMilestones: CompletedMilestone[];
  kickSessions: KickSession[];
  loveNotes: LoveNote[];
  breastfeedingSessions: BreastfeedingSession[];
  milkStashItems: MilkStashItem[];
  medicineCourses: MedicineCourse[];
  unitSystem: UnitSystem;
  formulaSettings: FormulaSettings;
  breastfeedingSchedule: BreastfeedingScheduleSettings;
  milkFreshnessConfig: MilkFreshnessConfig;
  theme: ThemeMode;
  activeProfileId: string;
}): EntryRow[] {
  const profileNameById = new Map<string, string>();
  for (const p of data.profiles) {
    profileNameById.set(p.id, p.name);
  }
  const activeProfileName = profileNameById.get(data.activeProfileId) ?? null;

  return [
    ...data.profiles.map(toProfileRow),
    ...data.babyMeasurements.map((m) => toBabyMeasurementRow(m, profileNameById.get(m.profileId))),
    ...data.fetalMeasurements.map((m) => toFetalMeasurementRow(m, profileNameById.get(m.profileId))),
    ...data.completedMilestones.map((m) => toMilestoneRow(m, profileNameById.get(m.profileId))),
    ...data.kickSessions.map((s) => toKickSessionRow(s, profileNameById.get(s.profileId))),
    ...data.loveNotes.map((n) => toLoveNoteRow(n, profileNameById.get(n.profileId))),
    ...data.breastfeedingSessions.map((s) =>
      toBreastfeedingSessionRow(s, profileNameById.get(s.profileId))
    ),
    ...data.milkStashItems.map((item) =>
      toMilkStashItemRow(item, profileNameById.get(item.profileId))
    ),
    ...data.medicineCourses.map((c) => toMedicineCourseRow(c, profileNameById.get(c.profileId))),
    toSettingRow('units', data.unitSystem),
    toSettingRow('formula_settings', data.formulaSettings),
    toSettingRow('breastfeeding_schedule', data.breastfeedingSchedule),
    toSettingRow('breastfeeding_freshness', data.milkFreshnessConfig),
    toSettingRow('theme', data.theme),
    toSettingRow('active_profile', data.activeProfileId, activeProfileName),
  ];
}

export function mergeMilkFreshnessConfig(
  incoming?: Partial<MilkFreshnessConfig> | null
): MilkFreshnessConfig {
  const def = APP_CONFIG.breastfeeding.defaultFreshnessConfig;
  if (!incoming || typeof incoming !== 'object') {
    return {
      calculationMode: def.calculationMode,
      rules: {
        room: { ...def.rules.room },
        fridge: { ...def.rules.fridge },
        freezer: { ...def.rules.freezer },
        'deep-freezer': { ...def.rules['deep-freezer'] },
        thawedInFridge: { ...def.rules.thawedInFridge },
        thawedAtRoom: { ...def.rules.thawedAtRoom },
      },
    };
  }
  const incRules = incoming.rules ?? ({} as Partial<MilkFreshnessConfig['rules']>);
  return {
    calculationMode:
      incoming.calculationMode === 'movement_anchor' ||
      incoming.calculationMode === 'cumulative_fraction'
        ? incoming.calculationMode
        : def.calculationMode,
    rules: {
      room: { ...def.rules.room, ...(incRules.room ?? {}) },
      fridge: { ...def.rules.fridge, ...(incRules.fridge ?? {}) },
      freezer: { ...def.rules.freezer, ...(incRules.freezer ?? {}) },
      'deep-freezer': { ...def.rules['deep-freezer'], ...(incRules['deep-freezer'] ?? {}) },
      thawedInFridge: { ...def.rules.thawedInFridge, ...(incRules.thawedInFridge ?? {}) },
      thawedAtRoom: { ...def.rules.thawedAtRoom, ...(incRules.thawedAtRoom ?? {}) },
    },
    roomIsWarm: incoming.roomIsWarm === true,
  };
}

export function sanitizeZoomSettings(
  raw: Partial<DisplayZoomSettings> | null | undefined
): DisplayZoomSettings {
  const {
    defaultOverallPct,
    defaultWordPct,
    defaultFigurePct,
    minPct,
    maxPct,
    stepPct,
  } = APP_CONFIG.ui.zoom;
  const sanitize = (v: unknown, fb: number) => {
    const num = Number(v);
    if (!Number.isFinite(num)) return fb;
    return Math.max(minPct, Math.min(maxPct, Math.round(num / stepPct) * stepPct));
  };
  return {
    overallPct: sanitize(raw?.overallPct, defaultOverallPct),
    wordPct: sanitize(raw?.wordPct, defaultWordPct),
    figurePct: sanitize(raw?.figurePct, defaultFigurePct),
  };
}

export function sanitizeAutoRefreshSettings(
  raw: Partial<AutoRefreshSettings> | null | undefined
): AutoRefreshSettings {
  const { defaultEnabled, defaultIntervalMinutes, minMinutes, maxMinutes } =
    APP_CONFIG.ui.autoRefresh;
  const parsedMin = Number(raw?.intervalMinutes);
  const intervalMinutes = Number.isFinite(parsedMin)
    ? Math.max(minMinutes, Math.min(maxMinutes, Math.round(parsedMin)))
    : defaultIntervalMinutes;
  const enabled = typeof raw?.enabled === 'boolean' ? raw.enabled : defaultEnabled;
  return { enabled, intervalMinutes };
}

export function sanitizeSongPlayerSettings(
  raw: Partial<SongPlayerSettings> | null | undefined
): SongPlayerSettings {
  const def = APP_CONFIG.songs.defaultPlayerSettings;
  const loopMode =
    raw?.loopMode === 'off' ||
    raw?.loopMode === 'one' ||
    raw?.loopMode === 'all' ||
    raw?.loopMode === 'label'
      ? raw.loopMode
      : def.loopMode;
  const rateNum = Number(raw?.playbackRate);
  const { min: minRate, max: maxRate, step: rateStep } = APP_CONFIG.songs.playbackRateRange;
  const playbackRate =
    Number.isFinite(rateNum) && rateNum > 0
      ? Number(
          (Math.round(Math.max(minRate, Math.min(maxRate, rateNum)) / rateStep) * rateStep).toFixed(2)
        )
      : def.playbackRate;
  const volNum = Number(raw?.volume);
  const volume = Number.isFinite(volNum) ? Math.max(0, Math.min(100, Math.round(volNum))) : def.volume;
  const sleepNum = Number(raw?.sleepTimerMin);
  const sleepTimerMin =
    Number.isFinite(sleepNum) && sleepNum >= 0 && sleepNum <= 240
      ? Math.round(sleepNum)
      : def.sleepTimerMin;
  const selNum =
    raw?.selectedSongId !== null && raw?.selectedSongId !== undefined
      ? Number(raw.selectedSongId)
      : null;
  const selectedSongId = selNum !== null && Number.isFinite(selNum) ? selNum : null;

  return {
    loopMode,
    playbackRate,
    volume,
    muted: typeof raw?.muted === 'boolean' ? raw.muted : def.muted,
    shuffle: typeof raw?.shuffle === 'boolean' ? raw.shuffle : def.shuffle,
    autoNext: typeof raw?.autoNext === 'boolean' ? raw.autoNext : def.autoNext,
    sleepTimerMin,
    selectedSongId,
    loopLabels: cleanLabelList(raw?.loopLabels),
    loopLabelMatch: raw?.loopLabelMatch === 'any' ? 'any' : def.loopLabelMatch,
  };
}

/**
 * Takes only speed and mute from a database copy. The song, loop, labels, shuffle, volume and sleep
 * timer load from the database once, when the app opens; after that no other device changes them.
 */
export function mergeSharedSongPlayerSettings(
  current: SongPlayerSettings,
  remote: Partial<SongPlayerSettings>
): SongPlayerSettings {
  return sanitizeSongPlayerSettings({
    ...current,
    playbackRate: remote.playbackRate ?? current.playbackRate,
    muted: remote.muted ?? current.muted,
  });
}

/**
 * What to save after a song player change, or null when nothing needs saving. Once a song has
 * played on this device (`detached`), only speed and mute are saved: the stored song and loop stay
 * as they were, ready for the next time an app opens.
 */
export function songPlayerSettingsToStore(
  prev: SongPlayerSettings,
  next: SongPlayerSettings,
  stored: SongPlayerSettings | null,
  detached: boolean
): SongPlayerSettings | null {
  if (!detached) return next;
  if (next.playbackRate === prev.playbackRate && next.muted === prev.muted) return null;
  return mergeSharedSongPlayerSettings(stored ?? next, next);
}

export function nursingRecordToSession(
  record: NursingRecord,
  fallbackProfileId: string
): BreastfeedingSession {
  const validType: BreastfeedingSessionType =
    record.sessionType === 'latch' ? 'latch' : 'expression';
  const validMethod: ExpressionMethod | undefined =
    record.method === 'hand'
      ? 'hand'
      : record.method === 'pump'
        ? 'pump'
        : validType === 'expression'
          ? 'pump'
          : undefined;
  const validSide: BreastSide =
    record.side === 'left' || record.side === 'right' || record.side === 'both'
      ? record.side
      : 'both';
  const validStorage: MilkStorageLocation | undefined =
    record.storageLocation === 'fed-fresh' ||
    record.storageLocation === 'room' ||
    record.storageLocation === 'fridge' ||
    record.storageLocation === 'freezer' ||
    record.storageLocation === 'deep-freezer'
      ? record.storageLocation
      : undefined;
  const validComfort: BreastComfortLevel | undefined =
    record.comfortLevel === 'comfortable' ||
    record.comfortLevel === 'tender' ||
    record.comfortLevel === 'engorged' ||
    record.comfortLevel === 'clogged'
      ? record.comfortLevel
      : undefined;

  return {
    id: `nursing-${record.id}`,
    dbId: record.id,
    storageSource: 'nursing',
    profileId:
      record.profile_id !== null && record.profile_id !== undefined
        ? String(record.profile_id)
        : fallbackProfileId,
    date: record.date || record.created_at.slice(0, 10),
    time: record.time ? record.time.slice(0, 5) : record.created_at.slice(11, 16),
    sessionType: validType,
    method: validMethod,
    side: validSide,
    durationMin: record.durationMin ?? 0,
    leftDurationMin: record.leftDurationMin ?? undefined,
    rightDurationMin: record.rightDurationMin ?? undefined,
    durationSec: record.durationSec ?? undefined,
    leftDurationSec: record.leftDurationSec ?? undefined,
    rightDurationSec: record.rightDurationSec ?? undefined,
    volumeMl: record.volumeMl ?? undefined,
    leftVolumeMl: record.leftVolumeMl ?? undefined,
    rightVolumeMl: record.rightVolumeMl ?? undefined,
    storageLocation: validStorage,
    stashItemId: record.stashItemId ?? undefined,
    comfortLevel: validComfort,
    loggedBy: record.name ?? undefined,
    notes: record.remark ?? undefined,
    createdAt: record.created_at,
  };
}

export function sessionToNursingInput(
  session: Partial<BreastfeedingSession>,
  profileId?: string | number | null
): NewNursingRecordInput {
  const input: NewNursingRecordInput = {};
  if (profileId !== undefined) input.profile_id = profileId;
  if ('date' in session) input.date = session.date ?? null;
  if ('time' in session) input.time = session.time ?? null;
  if ('loggedBy' in session) input.name = session.loggedBy ?? null;
  if ('notes' in session) input.remark = session.notes ?? null;
  if ('sessionType' in session) input.sessionType = session.sessionType ?? null;
  if ('method' in session) input.method = session.method ?? null;
  if ('side' in session) input.side = session.side ?? null;
  if ('durationMin' in session) input.durationMin = session.durationMin ?? null;
  if ('leftDurationMin' in session) input.leftDurationMin = session.leftDurationMin ?? null;
  if ('rightDurationMin' in session) input.rightDurationMin = session.rightDurationMin ?? null;
  if ('durationSec' in session) input.durationSec = session.durationSec ?? null;
  if ('leftDurationSec' in session) input.leftDurationSec = session.leftDurationSec ?? null;
  if ('rightDurationSec' in session) input.rightDurationSec = session.rightDurationSec ?? null;
  if ('volumeMl' in session) input.volumeMl = session.volumeMl ?? null;
  if ('leftVolumeMl' in session) input.leftVolumeMl = session.leftVolumeMl ?? null;
  if ('rightVolumeMl' in session) input.rightVolumeMl = session.rightVolumeMl ?? null;
  if ('storageLocation' in session) input.storageLocation = session.storageLocation ?? null;
  if ('stashItemId' in session) input.stashItemId = session.stashItemId ?? null;
  if ('comfortLevel' in session) input.comfortLevel = session.comfortLevel ?? null;
  return input;
}

export function readCachedPreferencesFromBrowser(): {
  cache: Partial<BrowserPreferencesCache> | null;
  hasExplicitUnitSystem: boolean;
} {
  const { storageKey, cookieName } = APP_CONFIG.ui.preferencesCache;
  let parsed: Partial<BrowserPreferencesCache> | null = null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const json = JSON.parse(raw);
      if (json && typeof json === 'object') {
        parsed = json as Partial<BrowserPreferencesCache>;
      }
    }
  } catch {
    // Ignore storage access errors (private mode / sandbox)
  }

  if (!parsed) {
    const cookieVal = getJSONCookie<Partial<BrowserPreferencesCache>>(cookieName);
    if (cookieVal && typeof cookieVal === 'object') {
      parsed = cookieVal;
    }
  }

  const hasExplicitUnitSystem =
    parsed?.unitSystem === 'metric' || parsed?.unitSystem === 'imperial';

  return { cache: parsed, hasExplicitUnitSystem };
}

export function writeCachedPreferencesToBrowser(prefs: BrowserPreferencesCache): void {
  const { storageKey, cookieName } = APP_CONFIG.ui.preferencesCache;
  const { storageKey: legacyZoomKey, cookieName: legacyZoomCookie } = APP_CONFIG.ui.zoom;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(prefs));
    window.localStorage.setItem(legacyZoomKey, JSON.stringify(prefs.displayZoom));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  setJSONCookie(cookieName, prefs, APP_CONFIG.auth.defaultCookieDays);
  setJSONCookie(legacyZoomCookie, prefs.displayZoom, APP_CONFIG.auth.defaultCookieDays);
}


/** Caregiver names from a saved setting: trimmed, no blanks, no repeats; null when unusable. */
export function normalizeCaregiverList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.length > 0 ? out : null;
}
