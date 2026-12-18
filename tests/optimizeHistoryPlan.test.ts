import { PassThrough } from 'node:stream';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  allowedJobs,
  buildOptimizePlanInstruction,
  buildWorkRequest,
  groupIntoBatches,
  parsePlan,
  slimRow,
  splitNdjson,
  type OptimizeStreamEvent,
} from '../src/lib/optimizeHistoryPlan';

describe('Optimise History two-step plan (src/lib/optimizeHistoryPlan.ts)', () => {
  it('drops empty columns from a row', () => {
    expect(slimRow({ id: 1, emb_mL: null, remark: ' ', name: 'Mum', stool: undefined })).toEqual({ id: 1, name: 'Mum' });
  });

  it('only allows picked jobs, plus custom when there is own text', () => {
    expect(allowedJobs(['missing', 'notes'])).toEqual(['notes', 'missing']);
    expect(allowedJobs([], '  only feeds ')).toEqual(['custom']);
    expect(buildOptimizePlanInstruction(['missing'])).toContain('"missing"');
    expect(buildOptimizePlanInstruction(['missing'])).not.toContain('"notes":');
  });

  it('keeps only known rows and allowed jobs from the planner, merging repeats', () => {
    const plan = parsePlan(
      {
        rows: [
          { t: 'r', id: 1, j: ['notes'] },
          { t: 'r', id: 1, j: ['missing', 'tidy'] },
          { t: 'r', id: 99, j: ['notes'] },
          { t: 'g', id: 5, j: ['custom'] },
          { t: 'x', id: 2, j: ['notes'] },
        ],
      },
      ['notes', 'missing'],
      new Set([1]),
      new Set([5])
    );
    expect(plan).toEqual([{ table: 'routine', id: 1, jobs: ['notes', 'missing'] }]);
  });

  it('groups rows by job set and cuts batches', () => {
    const batches = groupIntoBatches(
      [
        { table: 'routine', id: 1, jobs: ['notes'] },
        { table: 'routine', id: 2, jobs: ['notes'] },
        { table: 'routine', id: 3, jobs: ['notes'] },
        { table: 'growth', id: 7, jobs: ['missing', 'notes'] },
      ],
      2
    );
    expect(batches).toEqual([
      { jobs: ['notes'], routineIds: [1, 2], growthIds: [] },
      { jobs: ['notes'], routineIds: [3], growthIds: [] },
      { jobs: ['notes', 'missing'], routineIds: [], growthIds: [7] },
    ]);
  });

  it('gives a batch only the rules for its jobs', () => {
    const { systemInstruction, prompt } = buildWorkRequest(
      { jobs: ['missing'], routineIds: [1], growthIds: [] },
      { custom: 'ignored here', caregiverCounts: [] },
      new Map([[1, { id: 1, remark: 'EBM 90ml', emb_mL: null }]]),
      new Map()
    );
    expect(systemInstruction).toContain('JOB: FIND MISSING DETAILS');
    expect(systemInstruction).not.toContain('JOB: MOVE NOTES INTO FIELDS');
    expect(systemInstruction).not.toContain('ignored here');
    expect(prompt).toContain('"remark":"EBM 90ml"');
    expect(prompt).not.toContain('emb_mL');
  });

  it('splits a streamed body into whole lines', () => {
    const { events, rest } = splitNdjson('{"type":"status","message":"a"}\n{"type":"do');
    expect(events).toEqual([{ type: 'status', message: 'a' }]);
    expect(rest).toBe('{"type":"do');
  });
});

// ---- The route, with Gemini mocked -----------------------------------------------------
const geminiCalls: Array<{ model: string; system: string; prompt: string }> = [];
let answer: (system: string, prompt: string) => unknown = () => ({});

vi.mock('../api/_siteAuth.ts', () => ({ checkSiteAccess: async () => ({ ok: true }) }));
vi.mock('../api/_geminiKeys.ts', () => ({
  getConfiguredGeminiKeys: () => [{ apiKey: 'k', source: 'GEMINI_API_KEY', tier: 'paid' }],
  getErrorStatus: () => 0,
  extractReadableErrorMessage: (e: unknown) => String(e),
  isGeminiLimitError: () => false,
  executeWithGeminiKeyFallback: async (op: (ai: unknown, c: unknown, f: boolean) => Promise<unknown>) => {
    const ai = {
      models: {
        generateContent: async (req: { model: string; contents: { parts: Array<{ text: string }> }; config: { systemInstruction: string } }) => {
          geminiCalls.push({ model: req.model, system: req.config.systemInstruction, prompt: req.contents.parts[0].text });
          return { text: JSON.stringify(answer(req.config.systemInstruction, req.contents.parts[0].text)) };
        },
      },
    };
    return { result: await op(ai, {}, false), keySource: 'GEMINI_API_KEY', usedFallback: false };
  },
}));

async function callRoute(body: unknown): Promise<OptimizeStreamEvent[]> {
  const { default: handler } = await import('../api/optimize-history');
  const req = Object.assign(new PassThrough(), { method: 'POST', headers: {}, body }) as never;
  let out = '';
  const res = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    flushHeaders() {},
    on() {},
    write(chunk: string) {
      out += chunk;
      return true;
    },
    end(chunk?: string) {
      if (chunk) out += chunk;
    },
  };
  await handler(req, res as never);
  return splitNdjson(`${out}\n`).events;
}

describe('POST /api/optimize-history (Gemini mocked)', () => {
  beforeEach(() => {
    geminiCalls.length = 0;
  });

  it('plans first, works only on planned rows and streams each batch', async () => {
    answer = (system) =>
      system.startsWith('You sort')
        ? { rows: [{ t: 'r', id: 2, j: ['notes'] }] }
        : { summary: 'Moved one amount.', routineEdits: [{ id: 2, emb_mL: 90 }], growthEdits: [], needsInput: [] };

    const events = await callRoute({
      presets: ['notes', 'missing'],
      routine: [
        { id: 1, date: '2026-12-18', time: '08:00', emb_mL: 60, feeding_method: 'bottle', remark: null },
        { id: 2, date: '2026-12-18', time: '09:00', remark: 'EBM 90ml' },
      ],
      growth: [],
      caregiverCounts: [],
    });

    expect(events.map((e) => e.type)).toEqual(['status', 'plan', 'batch', 'done']);
    expect(events[1]).toMatchObject({ type: 'plan', planned: 1, total: 2, batches: 1 });
    expect(events[2]).toMatchObject({ type: 'batch', routineEdits: [{ id: 2, emb_mL: 90 }] });

    const [plan, work] = geminiCalls;
    expect(plan.model).toBe('gemini-3.1-flash-lite');
    expect(work.prompt).toContain('"id":2');
    expect(work.prompt).not.toContain('"id":1,');
    // Row 2 only needs notes, so the missing-details rules are left out of its batch.
    expect(work.system).toContain('JOB: MOVE NOTES INTO FIELDS');
    expect(work.system).not.toContain('JOB: FIND MISSING DETAILS');
  });

  it('skips planning when a plan is passed back in', async () => {
    answer = () => ({ summary: '', routineEdits: [], growthEdits: [], needsInput: [{ table: 'routine', id: 3, fields: ['stool'], reason: 'x' }] });
    const events = await callRoute({
      presets: ['missing'],
      routine: [{ id: 3, diaper: 'Dirty' }],
      growth: [],
      caregiverCounts: [],
      plan: [{ table: 'routine', id: 3, jobs: ['missing'] }],
    });
    expect(geminiCalls).toHaveLength(1);
    expect(events.map((e) => e.type)).toEqual(['batch', 'done']);
  });
});
