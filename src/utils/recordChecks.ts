import { APP_CONFIG } from '../appConfig';
import type { BreastfeedingSession, GrowthRecord, NewGrowthRecordInput, NewRoutineRecordInput, RoutineRecord, SleepRecord } from '../types';
import { formatClock, formatDateWords } from './formatDate';
import { formatSleepMinutes, getSleepSpans, sleepSpan } from './sleepSummary';

/**
 * Settings → Check records: fixed rules that find records that look wrong. Nothing is changed here:
 * each item carries what would be saved and what is saved now, so the page can show both and undo.
 */
export type RecordFix =
  | { table: 'growth'; id: number; updates: NewGrowthRecordInput; before: NewGrowthRecordInput }
  | { table: 'sleep'; id: number; updates: Partial<SleepRecord>; before: Partial<SleepRecord> }
  | { table: 'routine'; id: number; updates: NewRoutineRecordInput; before: NewRoutineRecordInput };

export interface RecordCheck {
  /** Stays the same while the records stay the same; "This is right" remembers it. */
  key: string;
  title: string;
  text: string;
  /** Changes offered; empty = only something to look at. */
  fixes: RecordFix[];
  /** Old and new values, or the details to look at. */
  details: { label: string; from: string; to?: string }[];
  /** Tab that holds the record. */
  tab: string;
  sortKey: string;
}

const cfg = APP_CONFIG.recordChecks;
const MINUTE = 60_000;
const kg = (v: number | null) => (v === null ? 'empty' : `${v.toFixed(3)} kg`);
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const hhmm = (t: string | null | undefined) => (t ?? '').slice(0, 5);

/** "Raw 5.090kg, jumpsuit 0.085" → scale 5.09, clothes 0.085. Null unless both are plainly there. */
export function weightsInRemark(remark: string | null): { scaleKg: number; clothesKg: number } | null {
  if (!remark) return null;
  const numbers = [...remark.matchAll(/(\d+(?:\.\d+)?)\s*(kg|g)?(?![\w.])/gi)].map((m) => ({
    at: m.index,
    kg: m[2]?.toLowerCase() === 'g' ? Number(m[1]) / 1000 : Number(m[1]),
  }));
  const raw = /\b(?:raw|scale)\b[\s:=-]*/i.exec(remark);
  if (!raw) return null;
  const scale = numbers.find((n) => n.at === raw.index + raw[0].length);
  const others = numbers.filter((n) => n !== scale);
  if (!scale || others.length !== 1) return null;
  const clothes = others[0].kg;
  if (scale.kg < cfg.minScaleKg || clothes <= 0 || clothes > cfg.maxClothesKg) return null;
  return { scaleKg: round3(scale.kg), clothesKg: round3(clothes) };
}

function weighIns(rows: GrowthRecord[]): RecordCheck[] {
  const out: RecordCheck[] = [];
  for (const r of rows) {
    const said = r.daily_weight !== null && r.date ? weightsInRemark(r.remark) : null;
    if (!said) continue;
    const same = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 0.0015;
    if (same(r.raw_weight, said.scaleKg) && same(r.clothes_weight, said.clothesKg)) continue;
    const weight = round3(said.scaleKg - said.clothesKg);
    const weightSame = same(r.daily_weight, weight);
    out.push({
      key: `weigh-in:${r.id}`,
      title: `${formatDateWords(r.date)}, weigh-in`,
      text: `The remark says scale ${kg(said.scaleKg)} and clothes ${kg(said.clothesKg)}. The fields say ${kg(r.raw_weight)} and ${kg(r.clothes_weight)}.`,
      fixes: [{
        table: 'growth',
        id: r.id,
        updates: { raw_weight: said.scaleKg, clothes_weight: said.clothesKg, ...(weightSame ? {} : { daily_weight: weight }) },
        before: { raw_weight: r.raw_weight, clothes_weight: r.clothes_weight, ...(weightSame ? {} : { daily_weight: r.daily_weight }) },
      }],
      details: [
        { label: 'Scale weight', from: kg(r.raw_weight), to: kg(said.scaleKg) },
        { label: 'Clothes', from: kg(r.clothes_weight), to: kg(said.clothesKg) },
        { label: 'Weight', from: kg(r.daily_weight), to: weightSame ? 'stays the same' : kg(weight) },
      ],
      tab: 'charts',
      sortKey: `${r.date}T${hhmm(r.time)}`,
    });
  }
  return out;
}

function samePumps(sessions: BreastfeedingSession[]): RecordCheck[] {
  const groups = new Map<string, BreastfeedingSession[]>();
  for (const s of sessions) {
    if (s.sessionType !== 'expression' || !s.time) continue;
    const at = `${s.date}T${hhmm(s.time)}`;
    groups.set(at, [...(groups.get(at) ?? []), s]);
  }
  const out: RecordCheck[] = [];
  for (const [at, list] of groups) {
    // Left and right logged apart are one pump each side, not a mistake.
    const sides = list.map((s) => s.side);
    if (list.length < 2 || (list.length === 2 && sides.includes('left') && sides.includes('right'))) continue;
    const ids = list.map((s) => String(s.dbId ?? s.id)).sort();
    const amounts = list.map((s) => `${s.volumeMl ?? 0} mL`);
    out.push({
      key: `pumps:${ids.join('+')}`,
      title: `${formatDateWords(at.slice(0, 10))}, ${at.slice(11)}`,
      text: `${list.length === 2 ? 'Two' : list.length} pumps at the same time, ${amounts.slice(0, -1).join(', ')} and ${amounts.at(-1)}.`,
      fixes: [],
      details: list.map((s, i) => ({
        label: `Pump ${i + 1}`,
        from: [amounts[i], `${s.durationMin} min`, s.loggedBy, s.notes].filter(Boolean).join(' · '),
      })),
      tab: 'breastfeeding',
      sortKey: at,
    });
  }
  return out;
}

function sleepOverlaps(rows: SleepRecord[]): RecordCheck[] {
  const spans = getSleepSpans(rows).reverse();
  const out: RecordCheck[] = [];
  for (let i = 1; i < spans.length; i += 1) {
    const a = spans[i - 1];
    const b = spans[i];
    const min = Math.round((Math.min(a.span.end, b.span.end) - b.span.start) / MINUTE);
    if (min < 1) continue;
    const range = (s: { start: number; end: number }) => `${formatClock(new Date(s.start))} to ${formatClock(new Date(s.end))}`;
    // A short overlap: the first sleep really ended when the next began. Anything else needs a look.
    const canFix = min <= cfg.maxOverlapFixMin && b.span.end > a.span.end && b.span.start > a.span.start;
    const r = a.record;
    const end = new Date(b.span.start);
    const endDate = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    const duration = r.duration_min === null ? null : Math.max(1, r.duration_min - min);
    out.push({
      key: `sleeps:${a.record.id}+${b.record.id}`,
      title: `${formatDateWords(b.record.date)}, ${formatClock(end)}`,
      text: `Two sleeps overlap by ${formatSleepMinutes(min)}.`,
      fixes: canFix
        ? [{
            table: 'sleep',
            id: r.id,
            updates: { end_date: endDate, end_time: `${formatClock(end)}:00`, duration_min: duration },
            before: { end_date: r.end_date, end_time: r.end_time, duration_min: r.duration_min },
          }]
        : [],
      details: canFix
        ? [
            { label: 'First sleep', from: range(a.span), to: range({ start: a.span.start, end: b.span.start }) },
            { label: 'Next sleep', from: range(b.span), to: 'stays the same' },
          ]
        : [
            { label: 'First sleep', from: range(a.span) },
            { label: 'Next sleep', from: range(b.span) },
          ],
      tab: 'routine',
      sortKey: `${b.record.date}T${hhmm(b.record.time)}`,
    });
  }
  return out;
}

/** The remark names the breast, and not expressed milk: "L/R breast", "breastfed", "latch". */
const saysBreastfeed = (remark: string | null) => /\blatch|\bbreast(?!\s*(?:milk|pump))/i.test(remark ?? '');

function unmarkedBreastfeeds(rows: RoutineRecord[]): RecordCheck[] {
  const list = rows
    .filter(
      (r) =>
        r.date &&
        !r.feeding_method &&
        (r.feed_duration_min ?? 0) > 0 &&
        !((r.emb_mL ?? 0) > 0) &&
        !((r.formula_mL ?? 0) > 0) &&
        saysBreastfeed(r.remark)
    )
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  if (list.length === 0) return [];
  const first = formatDateWords(list[0].date);
  const last = formatDateWords(list.at(-1)!.date);
  const n = list.length;
  return [{
    key: `breastfeeds:${list.map((r) => r.id).join('+')}`,
    title: first === last ? first : `${first} to ${last}`,
    text: `${n === 1 ? 'A breastfeed is' : `${n} breastfeeds are`} saved without “breastfeed”, so ${n === 1 ? 'it counts' : 'they count'} only as time.`,
    fixes: list.map((r) => ({
      table: 'routine' as const,
      id: r.id,
      updates: { feeding_method: 'latch' },
      before: { feeding_method: r.feeding_method ?? null },
    })),
    details: list.map((r) => ({
      label: `${formatDateWords(r.date)}, ${hhmm(r.time)}`,
      from: `${r.feed_duration_min} min · “${r.remark}”`,
      to: 'Breastfeed',
    })),
    tab: 'routine',
    sortKey: `${list.at(-1)!.date}T${hhmm(list.at(-1)!.time)}`,
  }];
}

/** Everything that looks wrong, newest first, without what was marked "This is right". */
export function findRecordChecks(
  records: { growth: GrowthRecord[]; nursing: BreastfeedingSession[]; sleep: SleepRecord[]; routine: RoutineRecord[] },
  right: string[]
): RecordCheck[] {
  const done = new Set(right);
  return [
    ...weighIns(records.growth),
    ...samePumps(records.nursing),
    ...sleepOverlaps(records.sleep.filter((r) => sleepSpan(r) !== null)),
    ...unmarkedBreastfeeds(records.routine),
  ]
    .filter((c) => !done.has(c.key))
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
}
