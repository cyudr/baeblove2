import type {
  AlarmCategoryType,
  AlarmPreferences,
  AlarmRecord,
  AlarmRepeatRule,
  AlarmSoundPreset,
  QuietHoursMode,
} from '../types';
import { APP_CONFIG } from '../appConfig';

export type AlarmCategory = AlarmCategoryType;

export interface AlarmRequest {
  category: AlarmCategory;
  title: string;
  targetDate: Date;
  notes?: string;
  sound?: AlarmSoundPreset;
  volumePct?: number;
  repeatRule?: AlarmRepeatRule;
  snoozeMinutes?: number;
  existingAlarmId?: number;
}

export interface ScheduledAlarm {
  id: string;
  dbId?: number;
  category: AlarmCategory;
  title: string;
  notes?: string;
  sound: AlarmSoundPreset;
  repeatRule?: AlarmRepeatRule;
  snoozeMinutes?: number;
  quietModeApplied?: QuietHoursMode | null;
  volumePct?: number;
  timeLabel: string; // HH:MM
  dateLabel?: string; // YYYY-MM-DD
  triggerAtMs: number;
  createdAtMs: number;
}

export type DevicePlatform = 'ios' | 'macos' | 'android' | 'windows' | 'other';

const STORAGE_KEY = 'baelove_scheduled_alarms_v1';
const SHORTCUT_CONFIG_KEY = APP_CONFIG.alarms.appleShortcutStorageKey;
const PROMPT_EVENT = 'baelove:open-alarm-prompt';
const CHANGE_EVENT = 'baelove:alarms-changed';

export interface AppleShortcutConfig {
  shortcutName: string;
  isConfigured: boolean;
}

export function normalizeAlarmSound(raw?: string | null): AlarmSoundPreset {
  const cleaned = (raw ?? '').trim().toLowerCase();
  const valid = APP_CONFIG.alarms.soundOptions.map((o) => o.value) as string[];
  if (valid.includes(cleaned)) return cleaned as AlarmSoundPreset;
  return APP_CONFIG.alarms.defaultSound;
}

export function getAlarmSoundLabel(raw?: string | null): string {
  const normalized = normalizeAlarmSound(raw);
  return (
    APP_CONFIG.alarms.soundOptions.find((o) => o.value === normalized)?.label ?? 'Nursery Chime'
  );
}

export function loadAppleShortcutConfig(): AppleShortcutConfig {
  if (typeof window === 'undefined') {
    return { shortcutName: 'Set Care Alarm', isConfigured: false };
  }
  try {
    const raw = window.localStorage.getItem(SHORTCUT_CONFIG_KEY);
    if (!raw) return { shortcutName: 'Set Care Alarm', isConfigured: false };
    const parsed = JSON.parse(raw);
    return {
      shortcutName:
        typeof parsed?.shortcutName === 'string' && parsed.shortcutName.trim()
          ? parsed.shortcutName.trim()
          : 'Set Care Alarm',
      isConfigured: Boolean(parsed?.isConfigured),
    };
  } catch {
    return { shortcutName: 'Set Care Alarm', isConfigured: false };
  }
}

export function saveAppleShortcutConfig(cfg: AppleShortcutConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHORTCUT_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors
  }
}

export function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

export function normalizeRepeatRule(raw?: string | null): AlarmRepeatRule {
  const cleaned = (raw ?? '').trim().toLowerCase();
  const valid = APP_CONFIG.alarms.repeatRuleOptions.map((o) => o.value) as string[];
  if (valid.includes(cleaned)) return cleaned as AlarmRepeatRule;
  return APP_CONFIG.alarms.defaultRepeatRule;
}

export function getRepeatRuleLabel(raw?: string | null): string {
  const normalized = normalizeRepeatRule(raw);
  return (
    APP_CONFIG.alarms.repeatRuleOptions.find((o) => o.value === normalized)?.label ?? 'Once'
  );
}

export function normalizeAlarmCategory(raw?: string | null): AlarmCategoryType {
  const cleaned = (raw ?? '').trim().toLowerCase();
  const valid = APP_CONFIG.alarms.categoryOptions.map((o) => o.value) as string[];
  if (valid.includes(cleaned)) return cleaned as AlarmCategoryType;
  return APP_CONFIG.alarms.defaultCategory;
}

export function getAlarmCategoryLabel(raw?: string | null): string {
  const normalized = normalizeAlarmCategory(raw);
  return (
    APP_CONFIG.alarms.categoryOptions.find((o) => o.value === normalized)?.label ?? 'Custom'
  );
}

export function sanitizeAlarmPreferences(
  raw?: Partial<AlarmPreferences> | null
): AlarmPreferences {
  const defaults = APP_CONFIG.alarms.defaultPreferences;
  const volRaw = Number(raw?.defaultVolumePct);
  const snoozeRaw = Number(raw?.defaultSnoozeMinutes);
  const cleanupHoursRaw = Number(raw?.autoCleanupHours);
  const modeRaw = (raw?.quietHoursMode ?? defaults.quietHoursMode).toLowerCase();
  const cleanHHMM = (v: unknown, fallback: string): string => {
    if (typeof v !== 'string') return fallback;
    const m = v.trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return fallback;
    const hh = Math.max(0, Math.min(23, parseInt(m[1], 10)));
    const mm = Math.max(0, Math.min(59, parseInt(m[2], 10)));
    return `${pad2(hh)}:${pad2(mm)}`;
  };

  return {
    defaultSound: normalizeAlarmSound(raw?.defaultSound ?? defaults.defaultSound),
    defaultVolumePct: Number.isFinite(volRaw)
      ? Math.max(0, Math.min(100, Math.round(volRaw)))
      : defaults.defaultVolumePct,
    defaultSnoozeMinutes: Number.isFinite(snoozeRaw)
      ? Math.max(1, Math.min(120, Math.round(snoozeRaw)))
      : defaults.defaultSnoozeMinutes,
    quietHoursEnabled:
      typeof raw?.quietHoursEnabled === 'boolean'
        ? raw.quietHoursEnabled
        : defaults.quietHoursEnabled,
    quietHoursStart: cleanHHMM(raw?.quietHoursStart, defaults.quietHoursStart),
    quietHoursEnd: cleanHHMM(raw?.quietHoursEnd, defaults.quietHoursEnd),
    quietHoursMode:
      modeRaw === 'gentle-low' || modeRaw === 'visual-only'
        ? (modeRaw as QuietHoursMode)
        : defaults.quietHoursMode,
    autoCleanupEnabled:
      typeof raw?.autoCleanupEnabled === 'boolean'
        ? raw.autoCleanupEnabled
        : defaults.autoCleanupEnabled,
    autoCleanupHours: Number.isFinite(cleanupHoursRaw)
      ? Math.max(1, Math.min(720, Math.round(cleanupHoursRaw)))
      : defaults.autoCleanupHours,
  };
}

export function formatDateYYYYMMDD(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatTimeHHMM(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseLocalDateTime(dateStr: string, timeStr: string): Date | null {
  const [y, m, d] = dateStr.trim().slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Given an HH:MM string and an optional reference Date, computes the next upcoming
 * Date matching HH:MM (today if still in the future, otherwise tomorrow).
 */
export function resolveUpcomingAlarmDate(timeHHMM: string, referenceDate?: Date): Date {
  const [hhRaw, mmRaw] = timeHHMM.split(':');
  const hh = Number.isFinite(Number(hhRaw)) ? Math.max(0, Math.min(23, parseInt(hhRaw, 10))) : 0;
  const mm = Number.isFinite(Number(mmRaw)) ? Math.max(0, Math.min(59, parseInt(mmRaw, 10))) : 0;

  const now = new Date();
  const base =
    referenceDate && !Number.isNaN(referenceDate.getTime())
      ? new Date(referenceDate)
      : new Date(now);
  base.setHours(hh, mm, 0, 0);

  if (base.getTime() <= now.getTime() - 15_000) {
    const tomorrow = new Date(now);
    tomorrow.setHours(hh, mm, 0, 0);
    if (tomorrow.getTime() <= now.getTime()) {
      tomorrow.setDate(tomorrow.getDate() + 1);
    }
    return tomorrow;
  }
  return base;
}

/**
 * Resolves a stored alarm's `alarm_date` + `alarm_time` to a Date (falling back to next upcoming time).
 */
export function resolveAlarmRecordDate(
  alarm: Pick<AlarmRecord, 'alarm_date' | 'alarm_time'>
): Date | null {
  if (!alarm.alarm_time) return null;
  if (alarm.alarm_date) {
    const explicit = parseLocalDateTime(alarm.alarm_date, alarm.alarm_time);
    if (explicit) return explicit;
  }
  return resolveUpcomingAlarmDate(alarm.alarm_time);
}

/**
 * Computes the next scheduled Date/time for a recurring alarm after it triggers.
 * Returns null for one-off (`once`) alarms.
 */
export function computeNextRecurrenceDate(
  repeatRuleRaw: string | null | undefined,
  fromDate: Date
): { nextDate: string; nextTime: string } | null {
  const rule = normalizeRepeatRule(repeatRuleRaw);
  if (rule === 'once') return null;

  const next = new Date(fromDate.getTime());
  next.setSeconds(0, 0);

  if (rule === 'every_2h' || rule === 'every_3h' || rule === 'every_4h') {
    const hrs = rule === 'every_2h' ? 2 : rule === 'every_3h' ? 3 : 4;
    next.setTime(next.getTime() + hrs * 60 * 60_000);
    return { nextDate: formatDateYYYYMMDD(next), nextTime: formatTimeHHMM(next) };
  }

  if (rule === 'daily') {
    next.setDate(next.getDate() + 1);
    return { nextDate: formatDateYYYYMMDD(next), nextTime: formatTimeHHMM(next) };
  }

  if (rule === 'weekdays') {
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getDay() === 0 || next.getDay() === 6);
    return { nextDate: formatDateYYYYMMDD(next), nextTime: formatTimeHHMM(next) };
  }

  if (rule === 'weekends') {
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getDay() !== 0 && next.getDay() !== 6);
    return { nextDate: formatDateYYYYMMDD(next), nextTime: formatTimeHHMM(next) };
  }

  return null;
}

function parseMinutesOfDay(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(':').map((n) => parseInt(n, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/**
 * Checks whether `nowDate` falls inside the configured Quiet Hours window
 * (supports overnight wrap-around such as 22:00 -> 06:30 as well as same-day windows).
 */
export function isWithinQuietHours(
  prefs: AlarmPreferences,
  nowDate: Date = new Date()
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const startMin = parseMinutesOfDay(prefs.quietHoursStart);
  const endMin = parseMinutesOfDay(prefs.quietHoursEnd);
  if (startMin === endMin) return false;

  const curMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (startMin < endMin) {
    return curMin >= startMin && curMin < endMin;
  }
  // Overnight window (e.g. 22:00 to 06:30)
  return curMin >= startMin || curMin < endMin;
}

/**
 * Resolves a per-alarm volume percentage (0–100) with fallback to preferences / default (80%).
 */
export function resolveAlarmVolumePct(
  alarmVolume: number | null | undefined,
  fallbackVolumePct?: number | null
): number {
  if (alarmVolume !== null && alarmVolume !== undefined && Number.isFinite(Number(alarmVolume))) {
    return Math.max(0, Math.min(100, Math.round(Number(alarmVolume))));
  }
  if (
    fallbackVolumePct !== null &&
    fallbackVolumePct !== undefined &&
    Number.isFinite(Number(fallbackVolumePct))
  ) {
    return Math.max(0, Math.min(100, Math.round(Number(fallbackVolumePct))));
  }
  return APP_CONFIG.alarms.defaultVolume;
}

/**
 * Computes effective playback sound & volume respecting per-alarm volume, Default Preferences & Quiet Hours.
 */
export function resolveEffectiveAlarmPlayback(
  alarmSoundRaw: string | null | undefined,
  prefs: AlarmPreferences,
  nowDate: Date = new Date(),
  alarmVolumeOverride?: number | null
): { sound: AlarmSoundPreset; volumePct: number; quietModeApplied: QuietHoursMode | null } {
  const sound = normalizeAlarmSound(alarmSoundRaw ?? prefs.defaultSound);
  const baseVolume = resolveAlarmVolumePct(alarmVolumeOverride, prefs.defaultVolumePct);
  if (sound === 'silent' || baseVolume <= 0) {
    return { sound: 'silent', volumePct: 0, quietModeApplied: null };
  }

  if (isWithinQuietHours(prefs, nowDate)) {
    if (prefs.quietHoursMode === 'visual-only') {
      return { sound: 'silent', volumePct: 0, quietModeApplied: 'visual-only' };
    }
    const gentleVol = Math.max(10, Math.round(baseVolume * 0.25));
    return { sound, volumePct: gentleVol, quietModeApplied: 'gentle-low' };
  }

  return { sound, volumePct: baseVolume, quietModeApplied: null };
}

/**
 * Determines whether a stored alarm is eligible for automatic cleanup:
 * only one-off (`once`) alarms in `'triggered'` or `'dismissed'` state older than `autoCleanupHours`.
 */
export function isAlarmEligibleForAutoCleanup(
  alarm: AlarmRecord,
  prefs: AlarmPreferences,
  nowMs: number = Date.now()
): boolean {
  const st = (alarm.status ?? '').toLowerCase();
  if (st !== 'triggered' && st !== 'dismissed') return false;
  if (normalizeRepeatRule(alarm.repeat_rule) !== 'once') return false;

  const refIso = alarm.last_triggered_at || alarm.created_at;
  const refMs = Date.parse(refIso);
  if (!Number.isFinite(refMs)) return false;

  const cutoffMs = Math.max(1, prefs.autoCleanupHours) * 60 * 60_000;
  return nowMs - refMs >= cutoffMs;
}

export function detectDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const platformStr = navigator.platform || '';
  const isIOS =
    /iP(hone|ad|od)/i.test(ua) ||
    (/Macintosh/i.test(ua) &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/windows/i.test(ua) || /win/i.test(platformStr)) return 'windows';
  if (/macintosh|mac os x/i.test(ua) || /mac/i.test(platformStr)) return 'macos';
  return 'other';
}

export function buildAppleShortcutRunUrl(timeHHMM: string, shortcutName = 'Set Care Alarm'): string {
  const params = new URLSearchParams({
    name: shortcutName.trim() || 'Set Care Alarm',
    input: 'text',
    text: timeHHMM,
  });
  return `shortcuts://run-shortcut?${params.toString()}`;
}

export function buildAppleShortcutCreateUrl(): string {
  return 'shortcuts://create-shortcut';
}

export function buildNativeDeviceAlarmUrl(
  platform: DevicePlatform,
  timeHHMM: string,
  title: string,
  shortcutCfg?: AppleShortcutConfig
): string {
  const [hhRaw, mmRaw] = timeHHMM.split(':');
  const hh = Number.isFinite(Number(hhRaw)) ? Math.max(0, Math.min(23, parseInt(hhRaw, 10))) : 0;
  const mm = Number.isFinite(Number(mmRaw)) ? Math.max(0, Math.min(59, parseInt(mmRaw, 10))) : 0;

  if (platform === 'windows') {
    return 'ms-clock:';
  }
  if (platform === 'android') {
    return (
      `intent:#Intent;action=android.intent.action.SET_ALARM;` +
      `i.android.intent.extra.alarm.HOUR=${hh};` +
      `i.android.intent.extra.alarm.MINUTES=${mm};` +
      `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(title)};` +
      `B.android.intent.extra.alarm.SKIP_UI=false;end`
    );
  }
  if (platform === 'ios' || platform === 'macos') {
    if (shortcutCfg?.isConfigured) {
      return buildAppleShortcutRunUrl(timeHHMM, shortcutCfg.shortcutName);
    }
    return buildAppleShortcutCreateUrl();
  }
  return 'ms-clock:';
}

/**
 * Finds the active/snoozed Supabase AlarmRecord matching a care category ('feed' or 'expression').
 * Prefers the explicit `category` column and falls back to label/remark keyword matching for legacy rows.
 */
export function findActiveDbAlarmForCategory(
  alarms: AlarmRecord[],
  category: 'feed' | 'expression'
): AlarmRecord | null {
  const isLive = (a: AlarmRecord) => {
    const st = (a.status ?? 'active').toLowerCase();
    return st === 'active' || st === 'snoozed';
  };

  const directMatch = alarms.find(
    (a) => isLive(a) && (a.category ?? '').trim().toLowerCase() === category
  );
  if (directMatch) return directMatch;

  const keyword = category === 'feed' ? 'feed' : 'expression';
  return (
    alarms.find((a) => {
      if (!isLive(a)) return false;
      const haystack = `${a.alarm_label ?? ''} ${a.remark ?? ''}`.toLowerCase();
      return haystack.includes(keyword);
    }) ?? null
  );
}

export function loadScheduledAlarms(): ScheduledAlarm[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ScheduledAlarm =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.timeLabel === 'string' &&
          typeof item.triggerAtMs === 'number'
      )
      .map((item) => ({
        ...item,
        sound: normalizeAlarmSound(item.sound),
      }));
  } catch {
    return [];
  }
}

export function saveScheduledAlarms(alarms: ScheduledAlarm[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: alarms }));
}

export function upsertScheduledAlarm(alarm: ScheduledAlarm): ScheduledAlarm[] {
  const existing = loadScheduledAlarms().filter((a) =>
    alarm.dbId ? a.dbId !== alarm.dbId : a.category !== alarm.category || alarm.category === 'custom'
  );
  const next = [...existing, alarm];
  saveScheduledAlarms(next);
  return next;
}

export function removeScheduledAlarm(idOrCategory: string): ScheduledAlarm[] {
  const next = loadScheduledAlarms().filter(
    (a) => a.id !== idOrCategory && a.category !== idOrCategory
  );
  saveScheduledAlarms(next);
  return next;
}

export function getActiveAlarmForCategory(category: AlarmCategory): ScheduledAlarm | null {
  const now = Date.now();
  return (
    loadScheduledAlarms().find((a) => a.category === category && a.triggerAtMs > now - 60_000) ?? null
  );
}

export function subscribeScheduledAlarms(listener: (alarms: ScheduledAlarm[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onChange = () => listener(loadScheduledAlarms());
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function openAlarmPrompt(req: AlarmRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AlarmRequest>(PROMPT_EVENT, { detail: req }));
}

export function subscribeAlarmPrompt(listener: (req: AlarmRequest) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const customEv = ev as CustomEvent<AlarmRequest>;
    if (customEv.detail) {
      listener(customEv.detail);
    }
  };
  window.addEventListener(PROMPT_EVENT, handler);
  return () => window.removeEventListener(PROMPT_EVENT, handler);
}

// ---------------------------------------------------------------------------
// Non-Interrupting Multi-Sound Alarm Chime Engine (Web Audio API Primary)
// Uses Web Audio API (AudioBufferSourceNode + GainNode) so alarm chimes mix
// smoothly on top of active YouTube / HTML5 song playback without taking over
// the OS media playback session on iOS/iPadOS/macOS Safari or Chrome.
// ---------------------------------------------------------------------------

const cachedSoundWavUrls: Partial<Record<AlarmSoundPreset, string>> = {};
const cachedWebAudioBuffers: Partial<Record<AlarmSoundPreset, AudioBuffer>> = {};
let cachedSilentWavUrl: string | null = null;
let sharedChimeAudio: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;

function encodePcm16MonoWavDataUrl(samples: Int16Array, sampleRate: number): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    view.setInt16(44 + i * 2, samples[i], true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function getSilentWavDataUrl(): string {
  if (cachedSilentWavUrl) return cachedSilentWavUrl;
  cachedSilentWavUrl = encodePcm16MonoWavDataUrl(new Int16Array(1100), 22050);
  return cachedSilentWavUrl;
}

interface ToneNote {
  freq: number;
  start: number;
  dur: number;
  decay?: number;
  harmonic?: number;
  gain?: number;
}

const SOUND_PATTERNS: Record<Exclude<AlarmSoundPreset, 'silent'>, { durationSec: number; notes: ToneNote[] }> = {
  'nursery-chime': {
    durationSec: 1.25,
    notes: [
      { freq: 523.25, start: 0.0, dur: 0.45 }, // C5
      { freq: 659.25, start: 0.16, dur: 0.45 }, // E5
      { freq: 783.99, start: 0.32, dur: 0.45 }, // G5
      { freq: 1046.5, start: 0.48, dur: 0.72 }, // C6
    ],
  },
  'gentle-bell': {
    durationSec: 1.4,
    notes: [
      { freq: 880.0, start: 0.0, dur: 0.65, decay: 3.6, harmonic: 0.3, gain: 0.45 }, // A5
      { freq: 1318.5, start: 0.42, dur: 0.9, decay: 3.2, harmonic: 0.28, gain: 0.48 }, // E6
    ],
  },
  'lullaby-box': {
    durationSec: 1.55,
    notes: [
      { freq: 523.25, start: 0.0, dur: 0.35, decay: 6.2, harmonic: 0.18 }, // C5
      { freq: 783.99, start: 0.2, dur: 0.35, decay: 6.2, harmonic: 0.18 }, // G5
      { freq: 659.25, start: 0.4, dur: 0.35, decay: 6.2, harmonic: 0.18 }, // E5
      { freq: 880.0, start: 0.6, dur: 0.4, decay: 5.5, harmonic: 0.18 }, // A5
      { freq: 783.99, start: 0.85, dur: 0.65, decay: 4.5, harmonic: 0.2 }, // G5
    ],
  },
  'soft-pulse': {
    durationSec: 1.25,
    notes: [
      { freq: 698.46, start: 0.0, dur: 0.26, decay: 7.5, harmonic: 0.12, gain: 0.52 }, // F5
      { freq: 880.0, start: 0.3, dur: 0.26, decay: 7.5, harmonic: 0.12, gain: 0.52 }, // A5
      { freq: 698.46, start: 0.6, dur: 0.26, decay: 7.5, harmonic: 0.12, gain: 0.52 }, // F5
      { freq: 1046.5, start: 0.9, dur: 0.32, decay: 6.5, harmonic: 0.15, gain: 0.55 }, // C6
    ],
  },
};

function synthesizeFloatSamples(
  sound: Exclude<AlarmSoundPreset, 'silent'>,
  sampleRate: number
): Float32Array {
  const pattern = SOUND_PATTERNS[sound] ?? SOUND_PATTERNS['nursery-chime'];
  const numSamples = Math.floor(sampleRate * pattern.durationSec);
  const samples = new Float32Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const note of pattern.notes) {
      const dt = t - note.start;
      if (dt >= 0 && dt < note.dur) {
        const attack = Math.min(1, dt / 0.015);
        const decay = Math.exp(-dt * (note.decay ?? 5.2));
        const env = attack * decay;
        const harmonic = note.harmonic ?? 0.25;
        const gain = note.gain ?? 0.5;
        sample +=
          (Math.sin(2 * Math.PI * note.freq * dt) * (1 - harmonic) +
            Math.sin(2 * Math.PI * note.freq * 2 * dt) * harmonic) *
          env *
          gain;
      }
    }
    samples[i] = Math.max(-1, Math.min(1, sample));
  }

  return samples;
}

function getAlarmSoundWavDataUrl(sound: AlarmSoundPreset): string {
  if (sound === 'silent') return getSilentWavDataUrl();
  const cached = cachedSoundWavUrls[sound];
  if (cached) return cached;

  const sampleRate = 22050;
  const floatSamples = synthesizeFloatSamples(sound, sampleRate);
  const pcmSamples = new Int16Array(floatSamples.length);
  for (let i = 0; i < floatSamples.length; i++) {
    pcmSamples[i] = Math.round(floatSamples[i] * 32767);
  }

  const encoded = encodePcm16MonoWavDataUrl(pcmSamples, sampleRate);
  cachedSoundWavUrls[sound] = encoded;
  return encoded;
}

function getOrCreateWebAudioBuffer(
  ctx: AudioContext,
  sound: Exclude<AlarmSoundPreset, 'silent'>
): AudioBuffer {
  const cached = cachedWebAudioBuffers[sound];
  if (cached && cached.sampleRate === ctx.sampleRate) {
    return cached;
  }
  const sampleRate = ctx.sampleRate || 44100;
  const floatSamples = synthesizeFloatSamples(sound, sampleRate);
  const audioBuffer = ctx.createBuffer(1, floatSamples.length, sampleRate);
  audioBuffer.getChannelData(0).set(floatSamples);
  cachedWebAudioBuffers[sound] = audioBuffer;
  return audioBuffer;
}

function getOrCreateChimeAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedChimeAudio) {
    const audio = new Audio(getAlarmSoundWavDataUrl(APP_CONFIG.alarms.defaultSound));
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    sharedChimeAudio = audio;
  }
  return sharedChimeAudio;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio API synchronously inside a user click/touch gesture.
 * Deliberately avoids touching HTML5 `<audio>` so unlocking alarm chimes does not
 * pause the song by itself (a ringing alarm pauses the song explicitly instead).
 */
export function unlockAlarmAudio(): void {
  // Already running and primed: nothing to do (cheap no-op on every tap).
  if (sharedAudioCtx && sharedAudioCtx.state === 'running' && audioCtxPrimed) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  audioCtxPrimed = true;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore AudioContext unlock errors
  }
}

let audioCtxPrimed = false;

type AudioSessionType = 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';

/**
 * While an alarm rings, ask Safari (16.4+/iOS 17+, `navigator.audioSession`) to treat page audio
 * as `playback` so the Web Audio chime is not silenced by the iPhone ring/silent switch.
 * Restores `auto` afterwards. No-op on browsers without the Audio Session API.
 */
export function setAlarmAudioSessionActive(active: boolean): void {
  if (typeof navigator === 'undefined') return;
  const session = (navigator as unknown as { audioSession?: { type: AudioSessionType } }).audioSession;
  if (!session) return;
  try {
    session.type = active ? 'playback' : 'auto';
  } catch {
    // Ignore unsupported audio session types
  }
}

function playWebAudioBufferChime(
  ctx: AudioContext,
  sound: Exclude<AlarmSoundPreset, 'silent'>,
  clampedVol: number
): void {
  const startBuffer = () => {
    try {
      const buffer = getOrCreateWebAudioBuffer(ctx, sound);
      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();
      source.buffer = buffer;
      gainNode.gain.setValueAtTime(Math.max(0.0001, clampedVol), ctx.currentTime);
      source.connect(gainNode);
      gainNode.connect(ctx.destination);
      source.start(0);
    } catch {
      // Ignore transient Web Audio playback errors
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(startBuffer)
      .catch(() => {
        // Ignore resume rejection
      });
  } else {
    startBuffer();
  }
}

/**
 * Plays the selected alarm sound preset via Web Audio API (`AudioContext` + `AudioBufferSourceNode`)
 * so it mixes seamlessly alongside active song playback without pausing or interrupting music.
 * Falls back to HTML5 `<audio>` only if Web Audio API is unavailable in the browser.
 * `volumePct` scales playback volume (0–100, default 100).
 */
export function playAlarmChime(soundInput?: string | null, volumePct = 100): void {
  const sound = normalizeAlarmSound(soundInput);
  const clampedVol = Math.max(0, Math.min(1, (Number.isFinite(volumePct) ? volumePct : 100) / 100));
  if (sound === 'silent' || clampedVol <= 0) return;

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    playWebAudioBufferChime(ctx, sound, clampedVol);
    return;
  }

  // Last-resort fallback only when Web Audio API is completely unavailable
  const audio = getOrCreateChimeAudio();
  if (audio) {
    try {
      const soundUrl = getAlarmSoundWavDataUrl(sound);
      if (audio.src !== soundUrl) {
        audio.src = soundUrl;
      }
      audio.pause();
      audio.muted = false;
      audio.volume = clampedVol;
      audio.currentTime = 0;
      void audio.play().catch(() => {
        // Ignore autoplay rejection
      });
    } catch {
      // Ignore HTML5 audio errors
    }
  }
}

/** True when an alarm is switched on (status `active` or `snoozed`). */
export function isAlarmLive(alarm: Pick<AlarmRecord, 'status'>): boolean {
  const st = (alarm.status ?? 'active').toLowerCase();
  return st === 'active' || st === 'snoozed';
}

/**
 * Finds the live alarm that rings next, with the Date it rings at.
 * Returns null when no alarm is switched on.
 */
export function findNextLiveAlarm<T extends AlarmRecord>(
  alarms: T[]
): { alarm: T; at: Date } | null {
  let best: { alarm: T; at: Date } | null = null;
  const now = Date.now();
  for (const alarm of alarms) {
    if (!isAlarmLive(alarm)) continue;
    let at = resolveAlarmRecordDate(alarm);
    if (!at) continue;
    if (at.getTime() < now - 60_000 && alarm.alarm_time) {
      // A past dated alarm that repeats rings again at its next time of day.
      if (normalizeRepeatRule(alarm.repeat_rule) === 'once') continue;
      at = resolveUpcomingAlarmDate(alarm.alarm_time);
    }
    if (!best || at.getTime() < best.at.getTime()) best = { alarm, at };
  }
  return best;
}
