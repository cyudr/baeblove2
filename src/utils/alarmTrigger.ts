export type AlarmCategory = 'feed' | 'expression';

export interface AlarmRequest {
  category: AlarmCategory;
  title: string;
  targetDate: Date;
  notes?: string;
}

export interface ScheduledAlarm {
  id: string;
  category: AlarmCategory;
  title: string;
  notes?: string;
  timeLabel: string; // HH:MM
  triggerAtMs: number;
  createdAtMs: number;
}

export type DevicePlatform = 'ios' | 'macos' | 'android' | 'windows' | 'other';

const STORAGE_KEY = 'baelove_scheduled_alarms_v1';
const PROMPT_EVENT = 'baelove:open-alarm-prompt';
const CHANGE_EVENT = 'baelove:alarms-changed';

export function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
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
  const base = referenceDate && !Number.isNaN(referenceDate.getTime()) ? new Date(referenceDate) : new Date(now);
  base.setHours(hh, mm, 0, 0);

  // If the selected time is already in the past (by more than 15 seconds), schedule for tomorrow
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

export function detectDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const platformStr = navigator.platform || '';
  const isIOS =
    /iP(hone|ad|od)/i.test(ua) ||
    (/Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/windows/i.test(ua) || /win/i.test(platformStr)) return 'windows';
  if (/macintosh|mac os x/i.test(ua) || /mac/i.test(platformStr)) return 'macos';
  return 'other';
}

export function buildAppleShortcutAlarmUrl(timeHHMM: string, shortcutName = 'Set Care Alarm'): string {
  const params = new URLSearchParams({
    name: shortcutName,
    input: 'text',
    text: timeHHMM,
  });
  return `shortcuts://run-shortcut?${params.toString()}`;
}

export function loadScheduledAlarms(): ScheduledAlarm[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ScheduledAlarm =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        (item.category === 'feed' || item.category === 'expression') &&
        typeof item.title === 'string' &&
        typeof item.timeLabel === 'string' &&
        typeof item.triggerAtMs === 'number'
    );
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
  const existing = loadScheduledAlarms().filter((a) => a.category !== alarm.category);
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

/**
 * Opens the interactive Set Alarm confirmation modal pre-filled with the requested
 * time & label (works consistently in Safari & Chrome across phone and desktop without
 * triggering Safari "invalid address" errors or Chrome blocked intents).
 */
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

// Shared Web Audio chime synthesizer — unlocked inside the user's click gesture so Safari & Chrome play reliably
let sharedAudioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockAlarmAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    // Play a 1-sample silent buffer inside the click gesture to unlock iOS/macOS Safari Web Audio
    const buffer = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore audio context errors
  }
}

export function playAlarmChime(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6 gentle nursery bell
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  } catch {
    // Ignore playback errors
  }
}
