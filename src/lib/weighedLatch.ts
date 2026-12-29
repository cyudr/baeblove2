import { APP_CONFIG } from '../appConfig';

/**
 * A latch weighed before and after (same clothes and diaper): the gain is the milk taken, about
 * 1 mL for each gram. The weights are kept as one line of the latch's remark, so no new column is
 * needed and an old copy of the app still shows them; the estimate goes to the linked Routine feed.
 */
const LINE = /Weighed (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?) kg, about (\d+) mL/;

export interface Weighing {
  beforeKg: number;
  afterKg: number;
  ml: number;
}

const toKg = (text: string): number | null => {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(n) ? n : null;
};

/** The two weights as typed, as an estimate; an error to show; or null while one is still empty. */
export function weigh(before: string, after: string): Weighing | { error: string } | null {
  const { minKg, maxKg, maxGainG } = APP_CONFIG.breastfeeding.weighedLatch;
  const beforeKg = toKg(before);
  const afterKg = toKg(after);
  if (beforeKg === null || afterKg === null) return null;
  if ([beforeKg, afterKg].some((kg) => kg < minKg || kg > maxKg)) return { error: `Enter both weights in kg, for example 5.960.` };
  const ml = Math.round((afterKg - beforeKg) * 1000);
  if (ml < 0) return { error: 'The weight after is lower than before. Check that clothes and diaper were the same.' };
  if (ml > maxGainG) return { error: `More than ${maxGainG} g in one feed is not likely. Check both weights.` };
  return { beforeKg, afterKg, ml };
}

export function weighingOf(remark: string | null | undefined): Weighing | null {
  const m = LINE.exec(remark ?? '');
  return m ? { beforeKg: Number(m[1]), afterKg: Number(m[2]), ml: Number(m[3]) } : null;
}

/** The remark with this weighing in it, or without one. Other words in the remark stay. */
export function withWeighing(remark: string, w: Weighing | null): string {
  const rest = remark.replace(LINE, '').replace(/^\s*·\s*|\s*·\s*$/g, '').trim();
  const line = w ? `Weighed ${w.beforeKg.toFixed(3)} to ${w.afterKg.toFixed(3)} kg, about ${w.ml} mL` : '';
  return [line, rest].filter(Boolean).join(' · ');
}
