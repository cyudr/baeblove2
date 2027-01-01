import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://db.example/rest/v1/';
const SCREEN = { headers: { 'x-bae-screen-read': '1' } };

/** A stand-in for Cache Storage. */
function fakeCaches() {
  const kept = new Map<string, Response>();
  const cache = {
    put: async (key: string, res: Response) => void kept.set(key, res),
    match: async (key: string | Request) => kept.get(typeof key === 'string' ? key : key.url)?.clone(),
    keys: async () => [...kept.keys()].map((url) => new Request(url)),
  };
  return { open: async () => cache };
}

type Answer = 'hang' | 'cut' | 'fail' | 'halfway' | number | unknown[];

async function setup() {
  vi.resetModules();
  const { createOfflineFetch } = await import('../src/lib/offlineQueue');
  const reads = await import('../src/lib/unfinishedReads');
  const state: { answer: Answer; headers: Headers[] } = { answer: [{ id: 1 }], headers: [] };
  const send = createOfflineFetch((async (_input: RequestInfo | URL, init?: RequestInit) => {
    state.headers.push(new Headers(init?.headers));
    const a = state.answer;
    if (a === 'hang') return new Promise(() => {});
    if (a === 'fail') throw new TypeError('Failed to fetch');
    if (a === 'halfway' || a === 'cut') {
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode('[{"id":1},'));
            if (a === 'cut') c.error(new TypeError('network error'));
          },
        })
      );
    }
    if (typeof a === 'number') return new Response('{"message":"no"}', { status: a });
    return new Response(JSON.stringify(a), { status: 200 });
  }) as typeof fetch);
  return { send, reads, state };
}

beforeEach(() => {
  vi.useFakeTimers();
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (t: number) => clearTimeout(t),
  });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('caches', fakeCaches());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('reads that stop halfway', () => {
  for (const answer of ['hang', 'halfway', 'cut', 'fail'] as const) {
    it(`gives up and remembers the table as unfinished (${answer})`, async () => {
      const { send, reads, state } = await setup();
      state.answer = answer;
      const read = send(`${BASE}sleep?select=*`, SCREEN);
      const failed = expect(read).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(8000);
      await failed;
      expect(reads.getUnfinishedReads()).toEqual(['sleep']);
      state.answer = [{ id: 1 }];
      expect(await (await send(`${BASE}sleep?select=*`, SCREEN)).json()).toEqual([{ id: 1 }]);
      expect(reads.getUnfinishedReads()).toEqual([]);
      expect(state.headers.some((h) => h.has('x-bae-screen-read'))).toBe(false);
    });
  }

  it('lets a slow answer finish as long as it keeps coming', async () => {
    const { completeFetch } = await import('../src/lib/completeFetch');
    const slow = (async () =>
      new Response(
        new ReadableStream({
          async start(c) {
            for (const part of ['[1', ',2', ',3', ']']) {
              await new Promise((r) => setTimeout(r, 5000));
              c.enqueue(new TextEncoder().encode(part));
            }
            c.close();
          },
        })
      )) as unknown as typeof fetch;
    const read = completeFetch(slow, BASE, undefined, 8000);
    await vi.advanceTimersByTimeAsync(20000);
    expect(await (await read).json()).toEqual([1, 2, 3]);
  });

  it('shows the copy from last time only until the table has been read once', async () => {
    const first = await setup();
    await first.send(`${BASE}sleep?select=*`, SCREEN);
    await vi.advanceTimersByTimeAsync(0);
    // The app is opened again on a broken connection.
    const { send, reads, state } = await setup();
    state.answer = 'fail';
    expect(await (await send(`${BASE}sleep?select=*`, SCREEN)).json()).toEqual([{ id: 1 }]);
    expect(reads.getUnfinishedReads()).toEqual(['sleep']);
    // A read that is not for the screens (made before saving) never gets the older copy.
    await expect(send(`${BASE}sleep?select=*`)).rejects.toThrow();
    state.answer = [{ id: 1 }, { id: 2 }];
    await send(`${BASE}sleep?select=*`, SCREEN);
    state.answer = 'fail';
    await expect(send(`${BASE}sleep?select=*`, SCREEN)).rejects.toThrow();
  });

  it('asks again after a passing refusal, not after a real one', async () => {
    const { send, reads, state } = await setup();
    for (const [status, unfinished] of [[503, 1], [401, 1], [404, 0], [400, 0], [403, 0]] as const) {
      state.answer = status;
      expect((await send(`${BASE}meals?select=*`, SCREEN)).status).toBe(status);
      expect(reads.getUnfinishedReads().length).toBe(unfinished);
    }
  });
});

describe('asking again', () => {
  it('reloads only what is missing, until it is in', async () => {
    const { reads } = await setup();
    const asked: string[][] = [];
    const stop = reads.startUnfinishedRetry(async (tables) => {
      asked.push([...tables]);
      if (asked.length === 2) reads.markReadFinished('sleep');
    });
    reads.markReadUnfinished('sleep');
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked).toEqual([['sleep']]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked.length).toBe(2);
    await vi.advanceTimersByTimeAsync(600000);
    expect(asked.length).toBe(2);
    stop();
  });

  it('waits while the app is hidden or offline', async () => {
    const { reads } = await setup();
    const reload = vi.fn(async () => {});
    const stop = reads.startUnfinishedRetry(reload);
    vi.stubGlobal('navigator', { onLine: false });
    reads.markReadUnfinished('sleep');
    await vi.advanceTimersByTimeAsync(100000);
    expect(reload).not.toHaveBeenCalled();
    stop();
  });
});
