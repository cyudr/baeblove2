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
const SHORTCUT_CONFIG_KEY = 'baelove_apple_shortcut_cfg_v1';
const PROMPT_EVENT = 'baelove:open-alarm-prompt';
const CHANGE_EVENT = 'baelove:alarms-changed';

export interface AppleShortcutConfig {
  shortcutName: string;
  isConfigured: boolean;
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
// Safari-reliable Alarm Chime Engine (HTML5 <audio> PCM WAV + Web Audio fallback)
// ---------------------------------------------------------------------------

let cachedChimeWavUrl: string | null = null;
let cachedSilentWavUrl: string | null = null;
let sharedChimeAudio: HTMLAudioElement | null = null;
let sharedAudioUnlocked = false;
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
  // 50ms of pure digital silence played UNMUTED so iOS/macOS Safari permanently unlocks unmuted playback on this <audio> element
  cachedSilentWavUrl = encodePcm16MonoWavDataUrl(new Int16Array(1100), 22050);
  return cachedSilentWavUrl;
}

/**
 * Generates an in-memory 16-bit PCM WAV data URL of a pleasant 4-note ascending
 * nursery chime (C5-E5-G5-C6). HTML5 <audio> playback of a WAV data URI works
 * reliably in iOS Safari, macOS Safari, and Chrome even when AudioContext is suspended.
 */
function getAlarmChimeWavDataUrl(): string {
  if (cachedChimeWavUrl) return cachedChimeWavUrl;

  const sampleRate = 22050;
  const durationSec = 1.25;
  const numSamples = Math.floor(sampleRate * durationSec);
  const samples = new Int16Array(numSamples);

  const notes = [
    { freq: 523.25, start: 0.0, dur: 0.45 }, // C5
    { freq: 659.25, start: 0.16, dur: 0.45 }, // E5
    { freq: 783.99, start: 0.32, dur: 0.45 }, // G5
    { freq: 1046.5, start: 0.48, dur: 0.72 }, // C6
  ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const note of notes) {
      const dt = t - note.start;
      if (dt >= 0 && dt < note.dur) {
        const attack = Math.min(1, dt / 0.015);
        const decay = Math.exp(-dt * 5.2);
        const env = attack * decay;
        sample +=
          (Math.sin(2 * Math.PI * note.freq * dt) * 0.75 +
            Math.sin(2 * Math.PI * note.freq * 2 * dt) * 0.25) *
          env *
          0.5;
      }
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    samples[i] = Math.round(clamped * 32767);
  }

  cachedChimeWavUrl = encodePcm16MonoWavDataUrl(samples, sampleRate);
  return cachedChimeWavUrl;
}

function getOrCreateChimeAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedChimeAudio) {
    const audio = new Audio(getAlarmChimeWavDataUrl());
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
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks both HTML5 <audio> (via an UNMUTED 50ms silent WAV so iOS/macOS Safari unlocks
 * unmuted future playback) and Web Audio API synchronously inside a user click gesture.
 */
export function unlockAlarmAudio(): void {
  const audio = getOrCreateChimeAudio();
  if (audio && !sharedAudioUnlocked) {
    try {
      const chimeUrl = getAlarmChimeWavDataUrl();
      audio.muted = false;
      audio.volume = 1;
      audio.src = getSilentWavDataUrl();
      audio.currentTime = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            sharedAudioUnlocked = true;
            audio.pause();
            audio.src = chimeUrl;
            audio.load();
          })
          .catch(() => {
            audio.src = chimeUrl;
          });
      } else {
        sharedAudioUnlocked = true;
        audio.src = chimeUrl;
      }
    } catch {
      audio.src = getAlarmChimeWavDataUrl();
    }
  }

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore AudioContext unlock errors
    }
  }
}

function playWebAudioChimeFallback(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  const scheduleNotes = () => {
    try {
      const now = ctx.currentTime + 0.02;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.16;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.28, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.6);
      });
    } catch {
      // Ignore oscillator errors
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(scheduleNotes)
      .catch(() => {
        // Ignore resume rejection
      });
  } else {
    scheduleNotes();
  }
}

/**
 * Plays the alarm chime immediately via HTML5 <audio> PCM WAV (unlocked unmuted for iOS/macOS
 * Safari and Chrome), falling back to awaited AudioContext synthesis if needed.
 */
export function playAlarmChime(): void {
  const audio = getOrCreateChimeAudio();
  if (audio) {
    try {
      const chimeUrl = getAlarmChimeWavDataUrl();
      if (audio.src !== chimeUrl) {
        audio.src = chimeUrl;
      }
      audio.pause();
      audio.muted = false;
      audio.volume = 1;
      audio.currentTime = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            sharedAudioUnlocked = true;
          })
          .catch(() => {
            playWebAudioChimeFallback();
          });
      }
      return;
    } catch {
      // Fall through to Web Audio fallback
    }
  }
  playWebAudioChimeFallback();
}
