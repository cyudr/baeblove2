import { APP_CONFIG } from '../appConfig';
import type { RoutineRecord } from '../types';
import { parseRoutineRecordLocalTimestamp } from './care/routineBuckets';
import { classifyDiaperValue, formatStoolWord, isStoolWarning, parseDiaperLoadCount, parseStoolValue } from './care/routineValues';

/** A diaper with stool, drawn as a vertical line on the moving 24-hour charts. */
export interface StoolMark {
  id: number;
  ts: number;
  /** Diaper load: 1, 2, 3 ... */
  load: number;
  /** "Yellow stool", or "Stool, colour not logged". */
  label: string;
  colour: string;
  /** Pale, red or black: the doctor should hear about it. */
  warning: boolean;
}

/** Diapers with stool, oldest first, coloured as on the Rhythms Day chart. */
export function stoolMarks(records: RoutineRecord[], nowMs: number): StoolMark[] {
  const cfg = APP_CONFIG.diaper;
  const marks: StoolMark[] = [];
  for (const r of records) {
    const kind = classifyDiaperValue(r.diaper);
    if (!r.stool?.trim() && kind !== 'dirty' && kind !== 'mixed') continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts === null || ts > nowMs) continue;
    const colour = cfg.stoolChartColours[parseStoolValue(r.stool).type];
    const word = formatStoolWord(r.stool);
    marks.push({
      id: r.id,
      ts,
      load: parseDiaperLoadCount(r['diaper load'], 1),
      label: word ? `${word} stool` : 'Stool, colour not logged',
      colour: colour ?? cfg.stoolUnknownChartColour,
      warning: isStoolWarning(r.stool),
    });
  }
  return marks.sort((a, b) => a.ts - b.ts);
}

/** Share of the intake before it that a stool of this load takes off the estimated fullness. */
export function stoolEmptiedShare(load: number): number {
  const { emptiedPerLoad, emptiedMax } = APP_CONFIG.charts.movingTotal.fullness;
  return Math.min(emptiedMax, Math.max(1, load) * emptiedPerLoad);
}

/** Line thickness for a load: x1 is the thinnest, chartFullSizeLoad and above the thickest. */
export function stoolLineWidth(load: number, minPx: number, maxPx: number): number {
  const share = (load - 1) / Math.max(1, APP_CONFIG.diaper.chartFullSizeLoad - 1);
  return minPx + (maxPx - minPx) * Math.min(1, Math.max(0, share));
}
