import { afterEach, describe, expect, it } from 'vitest';
import { applyTimeZone, isValidTimeZone, utcMsToZoned, zonedToUtcMs, zoneOffsetLabel } from '../src/lib/timeZone';
import { careDayOf, sanitizeDayTimes } from '../src/lib/dayTimes';
import { pickedTimeZone } from '../api/push-run';

afterEach(() => applyTimeZone('auto'));

/** A day of readings around every offset change of 2026 in the zones that have one, plus plain days. */
const MOMENTS = [
  '2026-01-01T00:00:00Z', '2026-03-08T06:30:00Z', '2026-03-08T07:30:00Z', '2026-03-29T00:59:59Z', '2026-03-29T01:00:00Z',
  '2026-06-15T12:34:56.789Z', '2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', '2026-11-01T05:30:00Z', '2026-11-01T06:30:00Z',
  '2026-12-26T16:10:00Z', '1999-12-31T23:59:59Z',
].map((s) => Date.parse(s));
const ZONES = ['Asia/Singapore', 'Europe/London', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe'];

const reading = (ms: number) => {
  const d = new Date(ms);
  const moved = new Date(ms);
  moved.setDate(moved.getDate() - 1);
  moved.setHours(2, 30, 0, 0);
  return [
    d.getFullYear(), d.getMonth(), d.getDate(), d.getDay(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds(),
    d.getTimezoneOffset(), d.toDateString(), d.toLocaleTimeString('en-GB'), d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(d),
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(),
    new Date(d.getFullYear(), d.getMonth(), d.getDate(), 1, 30).getTime(),
    new Date(d.getFullYear(), d.getMonth(), d.getDate(), 2, 15).getTime(),
    new Date('2026-03-29T01:30:00').getTime(), new Date('2026-12-26 08:05').getTime(), new Date('Dec 26, 2026 08:05').getTime(),
    new Date('2026-12-26').getTime(), Date.parse('2026-12-26T08:05:00+08:00'), moved.getTime(), d.toISOString(),
  ];
};

describe('time zone picked by hand', () => {
  it('reads every date exactly as a device set to that zone would', () => {
    const before = process.env.TZ;
    try {
      for (const zone of ZONES) {
        process.env.TZ = zone;
        new Date().getHours();
        const native = MOMENTS.map(reading);
        for (const device of ['UTC', 'America/Los_Angeles']) {
          process.env.TZ = device;
          applyTimeZone(zone);
          expect(MOMENTS.map(reading)).toEqual(native);
          applyTimeZone('auto');
        }
      }
    } finally {
      process.env.TZ = before;
    }
  });

  it('leaves the browser alone on Automatic and for an unknown zone', () => {
    const own = Date;
    const ownFormat = Intl.DateTimeFormat;
    applyTimeZone('Asia/Tokyo');
    expect(Date).not.toBe(own);
    expect(new Date() instanceof own).toBe(true);
    expect(new Date(NaN).getTime()).toBeNaN();
    applyTimeZone('Nowhere/Land');
    expect(Date).toBe(own);
    expect(Intl.DateTimeFormat).toBe(ownFormat);
    expect(new Date(0).constructor).toBe(own);
  });

  it('moves the care day with the zone', () => {
    const at = Date.parse('2026-12-26T16:10:00Z');
    applyTimeZone('Asia/Singapore');
    expect(careDayOf(at)).toBe('2026-12-27');
    applyTimeZone('Europe/London');
    expect(careDayOf(at)).toBe('2026-12-26');
  });

  it('keeps only a zone that exists', () => {
    expect(sanitizeDayTimes(null).timeZone).toBe('auto');
    expect(sanitizeDayTimes({ timeZone: 'Asia/Singapore' }).timeZone).toBe('Asia/Singapore');
    expect(sanitizeDayTimes({ timeZone: 'x' }).timeZone).toBe('auto');
    expect(isValidTimeZone('auto')).toBe(false);
  });

  it('converts both ways', () => {
    expect(new Date(zonedToUtcMs('2026-12-26', '08:05', 'Asia/Singapore')!).toISOString()).toBe('2026-12-26T00:05:00.000Z');
    expect(zonedToUtcMs('2026-12-26', null, 'Asia/Singapore')).toBeNull();
    expect(utcMsToZoned(Date.parse('2026-12-26T00:05:00Z'), 'Europe/London')).toEqual({ date: '2026-12-26', time: '00:05:00' });
    expect(zoneOffsetLabel('Asia/Singapore')).toBe('GMT+8');
    expect(zoneOffsetLabel('Asia/Kolkata')).toBe('GMT+5:30');
  });

  it('gives the reminder job the picked zone', () => {
    expect(pickedTimeZone([{ payload: { data: { key: 'day_times', value: { timeZone: 'Europe/London' } } } }])).toBe('Europe/London');
    expect(pickedTimeZone([{ payload: { data: { value: { timeZone: 'auto' } } } }])).toBeNull();
    expect(pickedTimeZone(null)).toBeNull();
  });
});
