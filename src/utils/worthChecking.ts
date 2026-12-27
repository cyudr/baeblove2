import { APP_CONFIG } from '../appConfig';
import type { GrowthRecord, ImmunisationRecord, RoutineRecord } from '../types';
import {
  classifyDiaperValue,
  classifyTemperature,
  formatStoolWord,
  getGrowthRecordDate,
  isStoolWarning,
} from './careInterpreter';
import { parseRoutineRecordLocalTimestamp } from './care/routineBuckets';
import { roundMl } from './mlAmount';
import { isWateryStool } from './stoolTexture';

/**
 * What differs from this baby's own usual in the last 24 hours (Dec 27 2026: on a day with less milk
 * and watery stool the parents had to ask a chat to compare it). Facts from the records only; an
 * empty list means the card is not shown.
 */
const cfg = APP_CONFIG.worthChecking;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface WorthCheckingItem {
  id: 'temperature' | 'colour' | 'milk' | 'watery' | 'wet';
  text: string;
  detail: string;
  urgent?: boolean;
}

export interface WorthChecking {
  items: WorthCheckingItem[];
  /** What to do, once per kind of finding. */
  advice: string[];
  /** "Vaccines given 4 days ago", when recent. */
  context: string | null;
}

const NOTHING: WorthChecking = { items: [], advice: [], context: null };

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (ms: number) => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;

const middle = (values: number[]): number | null => {
  if (values.length < cfg.usualMinDays) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function findWorthChecking(input: {
  routine: RoutineRecord[];
  growth: GrowthRecord[];
  vaccines: ImmunisationRecord[];
  ageDays: number | null;
  /** Breastfeeds are not measured in mL, so milk is not compared. */
  breastfeeds: boolean;
  nowMs: number;
}): WorthChecking {
  const { nowMs, ageDays } = input;
  if (ageDays === null || ageDays < 0 || ageDays > cfg.maxAgeDays) return NOTHING;
  const rows = input.routine
    .map((r) => ({ r, ts: parseRoutineRecordLocalTimestamp(r) }))
    .filter((x): x is { r: RoutineRecord; ts: number } => x.ts !== null && x.ts <= nowMs);
  const windowMs = cfg.windowHours * HOUR;
  const inWindow = (back: number) => rows.filter(({ ts }) => ts > nowMs - back * DAY - windowMs && ts <= nowMs - back * DAY);
  const last = inWindow(0);
  const quiet = !rows.some(({ ts }) => ts > nowMs - cfg.quietHours * HOUR);

  const milkOf = (list: typeof rows) => list.reduce((sum, { r }) => sum + (r.emb_mL ?? 0) + (r.formula_mL ?? 0), 0);
  const wetOf = (list: typeof rows) =>
    list.filter(({ r }) => ['wet', 'mixed'].includes(classifyDiaperValue(r.diaper) ?? '')).length;
  const before = Array.from({ length: cfg.usualDays }, (_, i) => inWindow(i + 1));

  const items: WorthCheckingItem[] = [];
  const advice: string[] = [];

  const temps = input.growth
    .filter((g) => (g.temperature ?? 0) > 0 && g.time)
    .map((g) => ({ c: g.temperature as number, ts: new Date(`${getGrowthRecordDate(g)}T${g.time!.slice(0, 5)}`).getTime() }))
    .filter((t) => t.ts <= nowMs && t.ts > nowMs - windowMs)
    .sort((a, b) => b.ts - a.ts);
  // The newest reading decides: a fever that has gone down is not brought up again.
  if (temps[0]) {
    const t = classifyTemperature(temps[0].c, ageDays);
    if (t.severity === 'fever') {
      items.push({ id: 'temperature', text: `Temperature ${temps[0].c.toFixed(1)}°C`, detail: `at ${clock(temps[0].ts)}`, urgent: t.urgent });
      advice.push(t.guidance);
    }
  }

  const colour = last.filter(({ r }) => isStoolWarning(r.stool)).sort((a, b) => b.ts - a.ts)[0];
  if (colour) {
    items.push({ id: 'colour', text: `${formatStoolWord(colour.r.stool)} stool`, detail: `at ${clock(colour.ts)}`, urgent: true });
    advice.push(APP_CONFIG.diaper.stoolWarningText);
  }

  let fluids = false;
  const usualMilk = middle(before.map(milkOf).filter((ml) => ml > 0));
  const milk = roundMl(milkOf(last));
  if (!quiet && !input.breastfeeds && usualMilk && milk < usualMilk * cfg.lowMilkRatio) {
    items.push({ id: 'milk', text: `Less milk: ${milk} mL`, detail: `usually about ${Math.round(usualMilk)} mL in 24 hours` });
    fluids = true;
  }

  const watery = last.filter(({ r }) => isWateryStool(r)).sort((a, b) => b.ts - a.ts);
  if (watery.length > 0) {
    items.push({
      id: 'watery',
      text: watery.length === 1 ? 'Watery stool' : `Watery stool, ${watery.length} times`,
      detail: `${watery.length === 1 ? 'at' : 'last at'} ${clock(watery[0].ts)}`,
    });
    fluids = true;
  }

  const usualWet = middle(before.filter((list) => list.length > 0).map(wetOf));
  const wet = wetOf(last);
  if (!quiet && usualWet !== null && wet <= cfg.lowWetCount && wet < usualWet) {
    items.push({ id: 'wet', text: `Fewer wet diapers: ${wet}`, detail: `usually about ${Math.round(usualWet)} in 24 hours` });
    fluids = true;
  }
  if (fluids) advice.push(cfg.fluidAdvice);
  if (items.length === 0) return NOTHING;

  const today = new Date(nowMs);
  const noon = (d: string) => new Date(`${d.slice(0, 10)}T12:00`).getTime();
  const todayNoon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).getTime();
  const days = input.vaccines
    .filter((v) => v.given_date)
    .map((v) => Math.round((todayNoon - noon(v.given_date!)) / DAY))
    .filter((n) => n >= 0 && n <= cfg.vaccineDays);
  const since = days.length ? Math.min(...days) : null;
  const context =
    since === null
      ? null
      : `Vaccines were given ${since === 0 ? 'today' : since === 1 ? 'yesterday' : `${since} days ago`}. Tell the doctor if you call.`;
  return { items, advice, context };
}
