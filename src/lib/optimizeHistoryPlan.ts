/**
 * Two-step "Optimise History with Gemini" (server route `api/optimize-history.ts`).
 *
 * Step 1, plan: a fast, cheap Gemini call reads a slim copy of every selected record and
 * says which rows need which job. Clean rows are dropped here, so they never reach step 2.
 * Step 2, work: the planned rows are grouped by the jobs they need, and each group gets a
 * system instruction with only those jobs' rules. Batches run a few at a time and every
 * result is streamed to the browser as soon as it is ready (NDJSON, one event per line).
 *
 * Pure helpers only (no network), shared by the server route, the pop-up and the tests.
 */
import { APP_CONFIG } from '../appConfig.ts';
import {
  OPTIMIZE_PRESETS,
  buildOptimizePrompt,
  buildOptimizeSystemInstruction,
  cleanCustomInstruction,
  type OptimizePresetId,
} from './optimizeHistoryPrompt.ts';

/** A job the planner can give a row: the presets plus the parent's own instruction. */
export type OptimizeJob = OptimizePresetId | 'custom';
export type OptimizeTable = 'routine' | 'growth';

export type OptimizeRow = Record<string, unknown> & { id: number };

export interface OptimizeRequestBody {
  presets: OptimizePresetId[];
  custom?: string;
  routine: OptimizeRow[];
  growth: OptimizeRow[];
  caregiverCounts: Array<{ name: string; count: number }>;
  /** Rows already planned by an earlier call that ran out of time; skips step 1. */
  plan?: PlannedRow[];
}

export interface PlannedRow {
  table: OptimizeTable;
  id: number;
  jobs: OptimizeJob[];
}

export interface WorkBatch {
  jobs: OptimizeJob[];
  routineIds: number[];
  growthIds: number[];
}

/** Events the server streams, one JSON object per line. */
export type OptimizeStreamEvent =
  | { type: 'status'; message: string }
  | { type: 'plan'; planned: number; total: number; batches: number; jobCounts: Partial<Record<OptimizeJob, number>> }
  | {
      type: 'batch';
      index: number;
      batches: number;
      summary?: string;
      routineEdits: Array<Record<string, unknown>>;
      growthEdits: Array<Record<string, unknown>>;
      needsInput: Array<Record<string, unknown>>;
    }
  | { type: 'batchError'; index: number; message: string }
  | { type: 'remaining'; plan: PlannedRow[] }
  | { type: 'done'; batches: number; failed: number }
  | { type: 'error'; message: string };

const JOB_IDS: OptimizeJob[] = [...OPTIMIZE_PRESETS.map((p) => p.id), 'custom'];

/** Jobs that may run for this request: the picked presets, plus "custom" when there is own text. */
export function allowedJobs(presets: OptimizePresetId[], custom?: string): OptimizeJob[] {
  const jobs: OptimizeJob[] = OPTIMIZE_PRESETS.map((p) => p.id).filter((id) => presets.includes(id));
  if (cleanCustomInstruction(custom)) jobs.push('custom');
  return jobs;
}

/** Drops empty columns so each row costs fewer tokens; the prompts say a missing key is empty. */
export function slimRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    out[k] = v;
  }
  return out;
}

export const OPTIMIZE_PLAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    rows: {
      type: 'ARRAY',
      description: 'Only rows that need at least one job. Leave clean rows out.',
      items: {
        type: 'OBJECT',
        properties: {
          t: { type: 'STRING', enum: ['r', 'g'], description: '"r" routine, "g" growth.' },
          id: { type: 'INTEGER' },
          j: { type: 'ARRAY', items: { type: 'STRING', enum: JOB_IDS }, description: 'Jobs this row needs.' },
        },
        required: ['t', 'id', 'j'],
      },
    },
  },
  required: ['rows'],
};

const JOB_SIGNS: Record<OptimizeJob, string> = {
  notes: '"notes": the remark states a value that has its own empty column (a time, mL amount, minutes, feeding method, diaper type, stool colour, diaper count, weight, length or temperature).',
  tidy: '"tidy": a filled value looks inconsistent: diaper not exactly "Wet", "Dirty" or "Mixed"; a count inside stool; stool filled but diaper empty; a diaper row with no diaper_load; weight above 50 (grams); temperature between 90 and 110 (Fahrenheit); a caregiver spelling that differs from the usual one.',
  missing: '"missing": an empty column that should be filled: feed with no feeding_method; bottle, cup or stringe feed with no mL; latch with no feed_duration_min; Dirty or Mixed diaper with no stool; no time; growth row with no weight, length or temperature.',
  custom: '"custom": the row matters for the PARENT\'S OWN INSTRUCTION below.',
};

/** Short system instruction for the planning call; it only sorts rows, it never edits. */
export function buildOptimizePlanInstruction(jobs: OptimizeJob[], custom?: string): string {
  const customText = cleanCustomInstruction(custom);
  const lines = [
    'You sort a parent\'s baby-care log before a second pass fixes it. Do not fix anything yourself.',
    'Each row is JSON. A missing key means that column is empty. "remark" is free text.',
    `For every row decide which of these jobs it needs (only these): ${jobs.map((j) => `"${j}"`).join(', ')}.`,
    ...jobs.map((j) => `- ${JOB_SIGNS[j]}`),
    'List a row once with all the jobs it needs. Leave out rows that need none. When unsure whether a row needs a job, include it: the second pass checks carefully.',
  ];
  if (customText && jobs.includes('custom')) {
    lines.push('PARENT\'S OWN INSTRUCTION:', '"""', customText, '"""');
  }
  return lines.join('\n');
}

export function buildOptimizePlanPrompt(routine: OptimizeRow[], growth: OptimizeRow[]): string {
  return [
    `ROUTINE (t "r", ${routine.length}):`,
    routine.map((r) => JSON.stringify(slimRow(r))).join('\n') || '(none)',
    `GROWTH (t "g", ${growth.length}):`,
    growth.map((g) => JSON.stringify(slimRow(g))).join('\n') || '(none)',
  ].join('\n');
}

/** Reads the planner's answer, keeping only known rows and allowed jobs. */
export function parsePlan(
  raw: unknown,
  allowed: OptimizeJob[],
  routineIds: Set<number>,
  growthIds: Set<number>
): PlannedRow[] {
  const rows = (raw as { rows?: unknown })?.rows;
  if (!Array.isArray(rows)) return [];
  const seen = new Map<string, PlannedRow>();
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { t?: unknown; id?: unknown; j?: unknown };
    const table: OptimizeTable | null = rec.t === 'r' ? 'routine' : rec.t === 'g' ? 'growth' : null;
    const id = Number(rec.id);
    if (!table || !Number.isInteger(id)) continue;
    if (!(table === 'routine' ? routineIds : growthIds).has(id)) continue;
    const jobs = Array.isArray(rec.j) ? rec.j.filter((j): j is OptimizeJob => allowed.includes(j as OptimizeJob)) : [];
    if (jobs.length === 0) continue;
    const key = `${table}-${id}`;
    const prev = seen.get(key);
    seen.set(key, { table, id, jobs: sortJobs([...(prev?.jobs ?? []), ...jobs]) });
  }
  return Array.from(seen.values());
}

function sortJobs(jobs: OptimizeJob[]): OptimizeJob[] {
  return JOB_IDS.filter((j) => jobs.includes(j));
}

/**
 * Groups planned rows by the exact set of jobs they need, then cuts each group into batches,
 * so a batch's instruction carries only the rules its rows need.
 */
export function groupIntoBatches(plan: PlannedRow[], batchSize: number = APP_CONFIG.ai.optimizeHistory.batchSize): WorkBatch[] {
  const groups = new Map<string, PlannedRow[]>();
  for (const row of plan) {
    const key = sortJobs(row.jobs).join('+');
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const batches: WorkBatch[] = [];
  for (const [key, rows] of groups) {
    const jobs = key.split('+') as OptimizeJob[];
    for (let i = 0; i < rows.length; i += batchSize) {
      const slice = rows.slice(i, i + batchSize);
      batches.push({
        jobs,
        routineIds: slice.filter((r) => r.table === 'routine').map((r) => r.id),
        growthIds: slice.filter((r) => r.table === 'growth').map((r) => r.id),
      });
    }
  }
  return batches;
}

/** System instruction and request text for one step-2 batch. */
export function buildWorkRequest(
  batch: WorkBatch,
  body: Pick<OptimizeRequestBody, 'custom' | 'caregiverCounts'>,
  routineById: Map<number, OptimizeRow>,
  growthById: Map<number, OptimizeRow>
): { systemInstruction: string; prompt: string } {
  const presets = batch.jobs.filter((j): j is OptimizePresetId => j !== 'custom');
  const systemInstruction = buildOptimizeSystemInstruction({
    presets,
    custom: batch.jobs.includes('custom') ? body.custom : undefined,
  });
  const routine = batch.routineIds.map((id) => routineById.get(id)).filter((r): r is OptimizeRow => !!r).map(slimRow);
  const growth = batch.growthIds.map((id) => growthById.get(id)).filter((g): g is OptimizeRow => !!g).map(slimRow);
  const prompt = `A missing key in a row means that column is empty (null).\n${buildOptimizePrompt({
    routine,
    growth,
    caregiverCounts: body.caregiverCounts,
  })}`;
  return { systemInstruction, prompt };
}

/** Splits a streamed body into complete lines; returns the unfinished tail to keep. */
export function splitNdjson(buffer: string): { events: OptimizeStreamEvent[]; rest: string } {
  const parts = buffer.split('\n');
  const rest = parts.pop() ?? '';
  const events: OptimizeStreamEvent[] = [];
  for (const line of parts) {
    const t = line.trim();
    if (!t) continue;
    try {
      events.push(JSON.parse(t) as OptimizeStreamEvent);
    } catch {
      // A broken line is skipped; the next one still parses.
    }
  }
  return { events, rest };
}
