/**
 * POST /api/optimize-history: two-step "Optimise History with Gemini".
 *
 * 1. Plan: a fast model reads slim rows and returns which rows need which job (clean rows
 *    are dropped, so they cost nothing in step 2).
 * 2. Work: planned rows are grouped by job set; each batch gets only the rules it needs.
 *    A few batches run at once and each result is written and flushed as one NDJSON line
 *    the moment it is ready, so the pop-up fills in while Gemini is still working.
 *
 * Gemini only proposes edits; the browser still checks every edit and the parent approves
 * each one before anything is saved. Near the time limit the route stops starting batches
 * and sends the unfinished plan back (`remaining`), and the browser calls again with it.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { APP_CONFIG } from '../src/appConfig.ts';
import {
  OPTIMIZE_PLAN_SCHEMA,
  allowedJobs,
  buildOptimizePlanInstruction,
  buildOptimizePlanPrompt,
  buildWorkRequest,
  groupIntoBatches,
  parsePlan,
  type OptimizeJob,
  type OptimizeRequestBody,
  type OptimizeRow,
  type OptimizeStreamEvent,
  type PlannedRow,
  type WorkBatch,
} from '../src/lib/optimizeHistoryPlan.ts';
import { OPTIMIZE_RESPONSE_SCHEMA } from '../src/lib/optimizeHistoryPrompt.ts';
import type { OptimizePresetId } from '../src/lib/optimizeHistoryPrompt.ts';
import { executeWithGeminiKeyFallback, extractReadableErrorMessage, getConfiguredGeminiKeys, getErrorStatus } from './_geminiKeys.ts';
import { checkSiteAccess } from './_siteAuth.ts';
import {
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODEL,
  generateWithRetry,
  mapGeminiError,
  readJsonBody,
  resolveThinkingLevel,
  sendJson,
  stripJsonFence,
} from './gemini.ts';

export const config = {
  api: { bodyParser: { sizeLimit: '4mb' } },
};

const CFG = APP_CONFIG.ai.optimizeHistory;
const MAX_ROWS = 5000;
const PRESET_IDS = new Set<string>(['notes', 'tidy', 'missing']);

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

/** One Gemini JSON call with the shared key fallback, one retry, and the lite model on overload. */
async function geminiJson(opts: {
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: unknown;
  thinkingLevel: 'LOW' | 'MEDIUM' | 'HIGH';
}): Promise<unknown> {
  const run = (model: string) =>
    executeWithGeminiKeyFallback((ai, _c, hasFallbackKey) =>
      generateWithRetry(
        () =>
          ai.models.generateContent({
            model,
            contents: { parts: [{ text: opts.prompt }] },
            config: {
              systemInstruction: opts.systemInstruction,
              responseMimeType: 'application/json',
              // The SDK's Schema type is a superset of the plain object used here.
              responseSchema: opts.schema as never,
              thinkingConfig: { thinkingLevel: resolveThinkingLevel(opts.thinkingLevel) },
            },
          }),
        1,
        hasFallbackKey
      )
    );
  let model = opts.model;
  let execution;
  try {
    execution = await run(model);
  } catch (err) {
    const status = getErrorStatus(err);
    const msg = extractReadableErrorMessage(err);
    const overloaded = status === 503 || status === 404 || msg.includes('UNAVAILABLE') || msg.includes('NOT_FOUND') || msg.includes('high demand');
    if (!overloaded || model === FALLBACK_GEMINI_MODEL) throw err;
    model = FALLBACK_GEMINI_MODEL;
    execution = await run(model);
  }
  const text = stripJsonFence((execution.result.text ?? '').trim());
  if (!text) return {};
  return JSON.parse(text) as unknown;
}

/** Runs tasks with at most `limit` in flight; `shouldStart` can stop new ones from starting. */
async function runPool<T>(items: T[], limit: number, shouldStart: () => boolean, work: (item: T, index: number) => Promise<void>): Promise<number[]> {
  const notStarted: number[] = [];
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      if (!shouldStart()) {
        notStarted.push(i);
        continue;
      }
      await work(items[i], i);
    }
  });
  await Promise.all(lanes);
  return notStarted.sort((a, b) => a - b);
}

function cleanRows(raw: unknown): OptimizeRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is OptimizeRow => !!r && typeof r === 'object' && Number.isInteger(Number((r as { id?: unknown }).id))).slice(0, MAX_ROWS);
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed. Use POST /api/optimize-history.' });
    return;
  }
  const access = await checkSiteAccess(req);
  if (!access.ok) {
    sendJson(res, 401, { error: 'Please reload the app and enter the site password again to use Gemini.' });
    return;
  }
  if (getConfiguredGeminiKeys().length === 0) {
    sendJson(res, 500, { error: 'Gemini API key is not configured on the server.' });
    return;
  }

  let body: OptimizeRequestBody;
  try {
    const raw = await readJsonBody<Partial<OptimizeRequestBody>>(req);
    body = {
      presets: (Array.isArray(raw.presets) ? raw.presets : []).filter((p): p is OptimizePresetId => typeof p === 'string' && PRESET_IDS.has(p)),
      custom: typeof raw.custom === 'string' ? raw.custom : undefined,
      routine: cleanRows(raw.routine),
      growth: cleanRows(raw.growth),
      caregiverCounts: Array.isArray(raw.caregiverCounts) ? raw.caregiverCounts.slice(0, 50) : [],
      plan: Array.isArray(raw.plan) ? raw.plan : undefined,
    };
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request payload.' });
    return;
  }

  const jobs = allowedJobs(body.presets, body.custom);
  if (jobs.length === 0) {
    sendJson(res, 400, { error: 'Pick at least one job or write your own instruction.' });
    return;
  }

  // From here on the answer is a stream: one JSON event per line, flushed as it happens.
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  let closed = false;
  res.on('close', () => {
    closed = true;
  });
  const send = (event: OptimizeStreamEvent) => {
    if (closed) return;
    res.write(`${JSON.stringify(event)}\n`);
    (res as ServerResponse & { flush?: () => void }).flush?.();
  };

  const started = Date.now();
  const inTime = () => !closed && Date.now() - started < CFG.timeBudgetMs;
  const routineById = new Map(body.routine.map((r) => [Number(r.id), r]));
  const growthById = new Map(body.growth.map((g) => [Number(g.id), g]));

  try {
    // ---- Step 1: plan -------------------------------------------------------------
    let plan: PlannedRow[];
    if (body.plan) {
      plan = parsePlan(
        { rows: body.plan.map((p) => ({ t: p.table === 'growth' ? 'g' : 'r', id: p.id, j: p.jobs })) },
        jobs,
        new Set(routineById.keys()),
        new Set(growthById.keys())
      );
    } else {
      const total = body.routine.length + body.growth.length;
      send({ type: 'status', message: `Planning: sorting ${total} records...` });
      const planInstruction = buildOptimizePlanInstruction(jobs, body.custom);
      const chunks: Array<{ routine: OptimizeRow[]; growth: OptimizeRow[] }> = [];
      for (let i = 0; i < body.routine.length; i += CFG.planBatchSize) chunks.push({ routine: body.routine.slice(i, i + CFG.planBatchSize), growth: [] });
      for (let i = 0; i < body.growth.length; i += CFG.planBatchSize) chunks.push({ routine: [], growth: body.growth.slice(i, i + CFG.planBatchSize) });

      plan = [];
      await runPool(chunks, CFG.concurrency, () => !closed, async (chunk) => {
        const rIds = new Set(chunk.routine.map((r) => Number(r.id)));
        const gIds = new Set(chunk.growth.map((g) => Number(g.id)));
        try {
          const raw = await geminiJson({
            model: CFG.planModel,
            systemInstruction: planInstruction,
            prompt: buildOptimizePlanPrompt(chunk.routine, chunk.growth),
            schema: OPTIMIZE_PLAN_SCHEMA,
            thinkingLevel: 'LOW',
          });
          plan.push(...parsePlan(raw, jobs, rIds, gIds));
        } catch (err) {
          // Planning is only a filter: if it fails, send the whole chunk to step 2 with every job.
          console.warn('[optimize-history] plan chunk failed, sending all rows on:', extractReadableErrorMessage(err));
          for (const id of rIds) plan.push({ table: 'routine', id, jobs });
          for (const id of gIds) plan.push({ table: 'growth', id, jobs });
        }
      });
      const jobCounts: Partial<Record<OptimizeJob, number>> = {};
      for (const row of plan) for (const j of row.jobs) jobCounts[j] = (jobCounts[j] ?? 0) + 1;
      const batchesPreview = groupIntoBatches(plan).length;
      send({ type: 'plan', planned: plan.length, total, batches: batchesPreview, jobCounts });
    }

    // ---- Step 2: work, streamed ---------------------------------------------------------
    const batches: WorkBatch[] = groupIntoBatches(plan);
    let failed = 0;
    let done = 0;
    const notStarted = await runPool(batches, CFG.concurrency, inTime, async (batch, index) => {
      const { systemInstruction, prompt } = buildWorkRequest(batch, body, routineById, growthById);
      try {
        const raw = (await geminiJson({
          model: DEFAULT_GEMINI_MODEL,
          systemInstruction,
          prompt,
          schema: OPTIMIZE_RESPONSE_SCHEMA,
          thinkingLevel: CFG.thinkingLevel,
        })) as { summary?: unknown; routineEdits?: unknown; growthEdits?: unknown; needsInput?: unknown };
        done += 1;
        send({
          type: 'batch',
          index: done,
          batches: batches.length,
          summary: typeof raw.summary === 'string' ? raw.summary : undefined,
          routineEdits: Array.isArray(raw.routineEdits) ? raw.routineEdits : [],
          growthEdits: Array.isArray(raw.growthEdits) ? raw.growthEdits : [],
          needsInput: Array.isArray(raw.needsInput) ? raw.needsInput : [],
        });
      } catch (err) {
        failed += 1;
        done += 1;
        const mapped = mapGeminiError(err, DEFAULT_GEMINI_MODEL);
        send({ type: 'batchError', index, message: mapped.message });
      }
    });

    if (notStarted.length > 0 && !closed) {
      const remaining: PlannedRow[] = [];
      for (const i of notStarted) {
        const b = batches[i];
        for (const id of b.routineIds) remaining.push({ table: 'routine', id, jobs: b.jobs });
        for (const id of b.growthIds) remaining.push({ table: 'growth', id, jobs: b.jobs });
      }
      send({ type: 'remaining', plan: remaining });
    }
    send({ type: 'done', batches: batches.length - notStarted.length, failed });
  } catch (err) {
    console.error('[optimize-history] failed:', err);
    send({ type: 'error', message: mapGeminiError(err, DEFAULT_GEMINI_MODEL).message });
  } finally {
    if (!closed) res.end();
  }
}
