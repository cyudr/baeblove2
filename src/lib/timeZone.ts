/**
 * The time zone the app works in (Settings, Day, units & display; saved with the day settings as
 * `day_times.timeZone`). "auto" follows the device. A zone picked by hand is used on every device
 * of the family, whatever the device itself is set to.
 *
 * The whole app reads clock times through `Date` (getHours, new Date(y, m, d) and so on), which
 * always means the device's zone. With a zone picked by hand, and only then, `applyTimeZone`
 * makes those local readings use the picked zone. The moment a Date stands for (getTime,
 * toISOString, Date.now) is never changed, and on "auto" the browser's own Date is left alone.
 */

export const AUTO_TIME_ZONE = 'auto';

const NativeDate = Date;
const NativeDateTimeFormat = Intl.DateTimeFormat;
const proto = NativeDate.prototype as unknown as Record<string, unknown>;

function readDeviceZone(): string {
  try {
    return new NativeDateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

let device = readDeviceZone();

/** The zone this device is set to, for example "Asia/Singapore". */
export const deviceTimeZone = (): string => device;

/** Looks again, after the app was in the background: the phone may have landed somewhere else. */
export const refreshDeviceTimeZone = (): string => (device = readDeviceZone());

export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone === AUTO_TIME_ZONE) return false;
  try {
    new NativeDateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Every zone the picker offers. */
export function listTimeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    return intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Offsets
// ---------------------------------------------------------------------------

/** Offsets only change on a quarter hour, so one answer covers 15 minutes. */
const BUCKET_MS = 15 * 60_000;
const MAX_CACHED = 50_000;
const DAY_MS = 86_400_000;
const formats = new Map<string, Intl.DateTimeFormat>();
const offsets = new Map<string, Map<number, number>>();

/** How far a zone's clock is ahead of GMT at a moment, in ms. */
export function zoneOffsetMs(ms: number, zone: string): number {
  if (!Number.isFinite(ms)) return NaN;
  let known = offsets.get(zone);
  if (!known) offsets.set(zone, (known = new Map()));
  const bucket = Math.floor(ms / BUCKET_MS);
  const hit = known.get(bucket);
  if (hit !== undefined) return hit;
  let format = formats.get(zone);
  if (!format) {
    format = new NativeDateTimeFormat('en-US', {
      timeZone: zone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23', era: 'short',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formats.set(zone, format);
  }
  const at = bucket * BUCKET_MS;
  const p: Record<string, string> = {};
  for (const part of format.formatToParts(at)) p[part.type] = part.value;
  const wall = new NativeDate(0);
  wall.setUTCFullYear(p.era === 'BC' ? 1 - Number(p.year) : Number(p.year), Number(p.month) - 1, Number(p.day));
  wall.setUTCHours(Number(p.hour), Number(p.minute), Number(p.second));
  const offset = wall.getTime() - at;
  if (known.size >= MAX_CACHED) known.clear();
  known.set(bucket, offset);
  return offset;
}

/**
 * The moment a clock in `zone` shows `wallMs` (a clock time written as if it were GMT). Follows
 * the rules of JavaScript's own Date: a time that happens twice is the first one, a time skipped
 * when clocks go forward moves on by the skipped hour.
 */
export function wallToUtcMs(wallMs: number, zone: string): number {
  const before = zoneOffsetMs(wallMs - DAY_MS, zone);
  const after = zoneOffsetMs(wallMs + DAY_MS, zone);
  const first = wallMs - before;
  if (before === after || zoneOffsetMs(first, zone) === before) return first;
  const second = wallMs - after;
  return zoneOffsetMs(second, zone) === after ? second : first;
}

/** A clock date and time in a zone as a moment (ms), or null when either is missing or unreadable. */
export function zonedToUtcMs(ymd: unknown, time: unknown, zone: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof ymd === 'string' ? ymd : '');
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(typeof time === 'string' ? time : '');
  if (!d || !t) return null;
  const wall = NativeDate.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]), Number(t[3] ?? 0));
  return wallToUtcMs(wall, zone);
}

/** The clock date (YYYY-MM-DD) and time (HH:MM:SS) a zone shows at a moment. */
export function utcMsToZoned(ms: number, zone: string): { date: string; time: string } {
  const iso = new NativeDate(ms + zoneOffsetMs(ms, zone)).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
}

/** "GMT+8", "GMT-3:30", "GMT". */
export function zoneOffsetLabel(zone: string, at: number = NativeDate.now()): string {
  const min = Math.round(zoneOffsetMs(at, zone) / 60_000);
  if (!min) return 'GMT';
  const abs = Math.abs(min);
  return `GMT${min > 0 ? '+' : '-'}${Math.floor(abs / 60)}${abs % 60 ? `:${String(abs % 60).padStart(2, '0')}` : ''}`;
}

/** "Asia/Singapore" as "Singapore", "America/New_York" as "New York". */
export const zoneCity = (zone: string): string => (zone.split('/').pop() ?? zone).replace(/_/g, ' ');

// ---------------------------------------------------------------------------
// Using a picked zone everywhere
// ---------------------------------------------------------------------------

let override: string | null = null;

/** The zone clock times are shown and typed in right now. */
export const activeTimeZone = (): string => override ?? deviceTimeZone();

const GETTERS = ['FullYear', 'Month', 'Date', 'Day', 'Hours', 'Minutes', 'Seconds', 'Milliseconds'] as const;
const SETTERS = ['FullYear', 'Month', 'Date', 'Hours', 'Minutes', 'Seconds', 'Milliseconds'] as const;
const LOCALE_METHODS = ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number, size = 2) => String(n).padStart(size, '0');

/** The browser's own versions of everything replaced below, to call and to put back. */
const natives = new Map<string, unknown>();

/** The clock in the picked zone, held in a Date's GMT fields. */
const wallOf = (d: Date): Date => {
  const ms = d.getTime();
  return new NativeDate(ms + zoneOffsetMs(ms, override!));
};

/** Text with its own zone, or a bare date (which JavaScript reads as GMT). */
const HAS_ZONE = /(?:Z|GMT|UTC?|[+-]\d{2}:?\d{2})\s*(?:\([^)]*\))?$/i;
const DATE_ONLY = /^[+-]?\d{4,6}(-\d{2}){0,2}$/;
const ISO_LOCAL = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

function parseText(text: string): number {
  const s = text.trim();
  if (DATE_ONLY.test(s)) return NativeDate.parse(s);
  if (ISO_LOCAL.test(s)) return wallToUtcMs(NativeDate.parse(`${s.replace(' ', 'T')}Z`), override!);
  if (/\d{1,2}:\d{2}/.test(s) && HAS_ZONE.test(s)) return NativeDate.parse(s);
  // Anything else was read in the device's zone: take the clock it shows and read that in the picked zone.
  const read = new NativeDate(s);
  const get = (name: string) => (natives.get(`get${name}`) as () => number).call(read);
  if (Number.isNaN(read.getTime())) return NaN;
  const wall = new NativeDate(0);
  wall.setUTCFullYear(get('FullYear'), get('Month'), get('Date'));
  wall.setUTCHours(get('Hours'), get('Minutes'), get('Seconds'), get('Milliseconds'));
  return wallToUtcMs(wall.getTime(), override!);
}

function construct(args: unknown[]): Date {
  if (args.length === 0) return new NativeDate();
  if (args.length === 1) {
    const only = args[0];
    return typeof only === 'string' ? new NativeDate(parseText(only)) : new NativeDate(only as number);
  }
  const wall = (NativeDate.UTC as (...n: unknown[]) => number)(...args);
  return new NativeDate(Number.isNaN(wall) ? NaN : wallToUtcMs(wall, override!));
}

const ZonedDate = new Proxy(NativeDate, {
  construct: (_target, args) => construct(args),
  apply: () => new NativeDate().toString(),
  get: (target, key, receiver) =>
    key === 'parse' ? (text: unknown) => parseText(String(text)) : Reflect.get(target, key, receiver),
});

/** Date formatters made without a zone of their own use the picked one. */
const withZone = (args: unknown[]): unknown[] => {
  const options = (args[1] ?? {}) as Intl.DateTimeFormatOptions;
  return options.timeZone ? args : [args[0], { ...options, timeZone: override! }];
};
const ZonedFormat = new Proxy(NativeDateTimeFormat, {
  construct: (target, args) => Reflect.construct(target, withZone(args)),
  apply: (target, _self, args) => Reflect.construct(target, withZone(args)),
});

function replace(name: string, value: unknown): void {
  natives.set(name, proto[name]);
  Object.defineProperty(proto, name, { value, writable: true, configurable: true, enumerable: false });
}

function install(): void {
  for (const name of GETTERS) {
    const utc = proto[`getUTC${name}`] as () => number;
    replace(`get${name}`, function (this: Date) {
      return utc.call(wallOf(this));
    });
  }
  for (const name of SETTERS) {
    const utc = proto[`setUTC${name}`] as (...n: number[]) => number;
    replace(`set${name}`, function (this: Date, ...values: number[]) {
      // Like the browser: only setFullYear brings an invalid date back to life.
      const wall = Number.isNaN(this.getTime()) && name === 'FullYear' ? new NativeDate(0) : wallOf(this);
      utc.apply(wall, values);
      const ms = wall.getTime();
      return this.setTime(Number.isNaN(ms) ? NaN : wallToUtcMs(ms, override!));
    });
  }
  replace('getTimezoneOffset', function (this: Date) {
    return 0 - zoneOffsetMs(this.getTime(), override!) / 60_000;
  });
  for (const name of LOCALE_METHODS) {
    const native = proto[name] as (...a: unknown[]) => string;
    replace(name, function (this: Date, ...args: unknown[]) {
      return native.apply(this, withZone(args));
    });
  }
  const dayText = (d: Date) => {
    const w = wallOf(d);
    return `${WEEKDAYS[w.getUTCDay()]} ${MONTHS[w.getUTCMonth()]} ${pad(w.getUTCDate())} ${pad(w.getUTCFullYear(), 4)}`;
  };
  const clockText = (d: Date) => {
    const min = Math.round(zoneOffsetMs(d.getTime(), override!) / 60_000);
    const abs = Math.abs(min);
    return `${wallOf(d).toISOString().slice(11, 19)} GMT${min < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
  };
  const bad = (d: Date) => Number.isNaN(d.getTime());
  replace('toDateString', function (this: Date) {
    return bad(this) ? 'Invalid Date' : dayText(this);
  });
  replace('toTimeString', function (this: Date) {
    return bad(this) ? 'Invalid Date' : clockText(this);
  });
  replace('toString', function (this: Date) {
    return bad(this) ? 'Invalid Date' : `${dayText(this)} ${clockText(this)}`;
  });
  replace('constructor', ZonedDate);
  globalThis.Date = ZonedDate;
  Intl.DateTimeFormat = ZonedFormat;
}

function uninstall(): void {
  natives.forEach((value, name) => {
    Object.defineProperty(proto, name, { value, writable: true, configurable: true, enumerable: false });
  });
  natives.clear();
  globalThis.Date = NativeDate;
  Intl.DateTimeFormat = NativeDateTimeFormat;
}

/**
 * Switches the app to a zone picked by hand, or back to the device's own ("auto", or a zone this
 * browser does not know). Cheap when nothing changed. Returns the zone now in use.
 */
export function applyTimeZone(choice: string | null | undefined): string {
  const next = isValidTimeZone(choice) ? choice : null;
  if (next !== override) {
    const wasOn = override !== null;
    override = next;
    if (next && !wasOn) install();
    else if (!next && wasOn) uninstall();
  }
  return activeTimeZone();
}
