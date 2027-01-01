import { APP_CONFIG } from '../appConfig';
import { canLabel, hasClientIds, isClientIdRefusal, withClientIds, withoutClientIds } from './clientId';
import { completeFetch } from './completeFetch';
import { isGmtRefusal, markGmtMissing, stampWrite, stripStamps } from './gmtTimes';
import { isPassingRefusal, markReadFinished, markReadUnfinished, SCREEN_READ_HEADER } from './unfinishedReads';

/**
 * Offline logging.
 *
 * A `fetch` wrapper for the Supabase client. It works below every table helper, so all
 * logging forms get the same behaviour without knowing about it:
 *
 * - While the device is offline, a new row (insert or upsert) is kept on this device in a
 *   queue and the form gets back the row with a temporary negative id, so it shows up at once.
 * - Reads are remembered (Cache Storage). Offline, the last remembered answer is used, with
 *   the waiting rows added, so the app still opens with its data.
 * - A read that gets no answer is given up after a while (completeFetch.ts). Reads that fill the
 *   screens are then noted as unfinished and asked again (unfinishedReads.ts); until then the last
 *   remembered answer is shown, but only when the table has not been read yet since the app opened.
 * - Back online, the queue is sent in order, then the app reloads its data.
 *
 * Data safety: every new row of a logging table carries its own label (client_id, see
 * clientId.ts) and the database ignores a row whose label it already has, so sending a
 * row twice saves it once. That makes it safe to also keep a save that got no answer on a
 * weak signal and send it again later. Where the database does not have the column yet,
 * a write is only queued when the browser reports it is offline, as before. A
 * queued write is removed only after the database accepted it; one the database refuses stays
 * in the queue with its error until the user retries or removes it. Edits and deletes of rows
 * that already exist in the database are not queued; they fail offline as before.
 */

const cfg = APP_CONFIG.storage.offline;
const REST_PATH = '/rest/v1/';
export const OFFLINE_SYNCED_EVENT = 'bae:offline-synced';

export interface QueuedWrite {
  key: string;
  table: string;
  url: string;
  headers: Record<string, string>;
  /** Rows exactly as they will be sent (no temporary ids). */
  body: Array<Record<string, unknown>>;
  /** The same rows as shown in the app while waiting (temporary id, created_at). */
  rows: Array<Record<string, unknown>>;
  isUpsert: boolean;
  queuedAt: string;
  error?: string;
}

export interface OfflineState {
  online: boolean;
  pending: number;
  failed: QueuedWrite[];
  syncing: boolean;
}

const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

let queue: QueuedWrite[] = loadQueue();
let syncing = false;
let snapshot: OfflineState = buildState();
const listeners = new Set<() => void>();

function loadQueue(): QueuedWrite[] {
  try {
    const raw = window.localStorage.getItem(cfg.queueStorageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQueue(): boolean {
  try {
    window.localStorage.setItem(cfg.queueStorageKey, JSON.stringify(queue));
    return true;
  } catch {
    return false;
  }
}

function buildState(): OfflineState {
  return {
    online: isOnline(),
    pending: queue.filter((q) => !q.error).length,
    failed: queue.filter((q) => q.error),
    syncing,
  };
}

function emit() {
  snapshot = buildState();
  listeners.forEach((fn) => fn());
}

export function subscribeOffline(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getOfflineState(): OfflineState {
  return snapshot;
}

function nextTempId(): number {
  let min = 0;
  for (const q of queue) for (const r of q.rows) if (typeof r.id === 'number' && r.id < min) min = r.id;
  return min - 1;
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
  });

function headersToObject(h: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!h) return out;
  new Headers(h).forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

interface Parsed {
  url: URL;
  table: string;
  method: string;
  headers: Record<string, string>;
}

function parse(input: RequestInfo | URL, init?: RequestInit): Parsed | null {
  if (typeof input !== 'string' && !(input instanceof URL)) return null;
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    return null;
  }
  const at = url.pathname.indexOf(REST_PATH);
  if (at < 0) return null;
  const table = decodeURIComponent(url.pathname.slice(at + REST_PATH.length));
  if (!table || table.includes('/')) return null;
  return { url, table, method: (init?.method ?? 'GET').toUpperCase(), headers: headersToObject(init?.headers) };
}

/** The temporary ids a PATCH or DELETE addresses (`id=eq.-3` or `id=in.(-3,-4)`), if any. */
function tempIdsOf(url: URL): number[] {
  const filter = url.searchParams.get('id');
  if (!filter) return [];
  const eq = filter.match(/^eq\.(-\d+)$/);
  if (eq) return [Number(eq[1])];
  const many = filter.match(/^in\.\(([^)]*)\)$/);
  if (!many) return [];
  const ids = many[1].split(',').map((s) => Number(s.trim()));
  return ids.length > 0 && ids.every((n) => Number.isInteger(n) && n < 0) ? ids : [];
}

const wantsRows = (headers: Record<string, string>) => /return=representation/i.test(headers.prefer ?? '');
const wantsObject = (headers: Record<string, string>) => /vnd\.pgrst\.object/i.test(headers.accept ?? '');

function respondWithRows(rows: Array<Record<string, unknown>>, headers: Record<string, string>, status: number): Response {
  if (!wantsRows(headers)) return new Response(null, { status: status === 200 ? 204 : status });
  return json(wantsObject(headers) ? (rows[0] ?? null) : rows, status);
}

/** A plain list read of a whole table (no row filters), first page. */
function isPlainList(p: Parsed): boolean {
  for (const key of p.url.searchParams.keys()) {
    if (!['select', 'order', 'limit', 'offset'].includes(key)) return false;
  }
  if (Number(p.url.searchParams.get('offset') ?? 0) > 0) return false;
  const range = p.headers.range ?? '';
  return !range || /^0-/.test(range);
}

function waitingRows(table: string): Array<Record<string, unknown>> {
  return queue.filter((q) => q.table === table && !q.isUpsert).flatMap((q) => q.rows);
}

async function withWaitingRows(res: Response, p: Parsed): Promise<Response> {
  const extra = isPlainList(p) && !wantsObject(p.headers) ? waitingRows(p.table) : [];
  if (extra.length === 0 || !res.ok) return res;
  try {
    const data = await res.clone().json();
    if (!Array.isArray(data)) return res;
    const headers = new Headers(res.headers);
    headers.delete('content-length');
    return new Response(JSON.stringify([...extra, ...data]), { status: res.status, headers });
  } catch {
    return res;
  }
}

const cacheKey = (p: Parsed) => `${p.url.toString()}${p.url.search ? '&' : '?'}__range=${encodeURIComponent(p.headers.range ?? '')}`;

/** Keeps a copy of a successful read. `copy` must be cloned before the caller reads the body. */
async function remember(p: Parsed, copy: Response): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const text = await copy.text();
    const headers: Record<string, string> = { 'Content-Type': copy.headers.get('content-type') ?? 'application/json' };
    const range = copy.headers.get('content-range');
    if (range) headers['Content-Range'] = range;
    headers['X-Bae-Stored'] = String(Date.now());
    const cache = await caches.open(cfg.readCacheName);
    // Stored as a plain 200: Cache Storage refuses partial (206) answers, which paged reads use.
    await cache.put(cacheKey(p), new Response(text, { status: 200, headers }));
  } catch {
    /* storage full or blocked: reads just won't be available offline */
  }
}

async function recall(p: Parsed): Promise<Response | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(cfg.readCacheName);
    const exact = await cache.match(cacheKey(p));
    if (exact) return exact;
    // The same table asked with another date window (the recent-history window moves on
    // each month, see historyWindow.ts): the newest remembered answer for the same page
    // is better than an empty app.
    const wanted = new URL(cacheKey(p));
    const isWindowed = (u: URL) => (u.searchParams.get('or') ?? '').startsWith('(date.gte.');
    if (!isWindowed(wanted)) return null;
    const rest = (u: URL) => {
      const q = new URLSearchParams(u.search);
      q.delete('or');
      q.sort();
      return q.toString();
    };
    let best: Response | null = null;
    let bestAt = -1;
    for (const req of await cache.keys()) {
      const u = new URL(req.url);
      if (u.pathname !== wanted.pathname || !isWindowed(u) || rest(u) !== rest(wanted)) continue;
      const hit = await cache.match(req);
      const at = Number(hit?.headers.get('X-Bae-Stored') ?? 0);
      if (hit && at > bestAt) {
        best = hit;
        bestAt = at;
      }
    }
    return best;
  } catch {
    return null;
  }
}

/** Whether this database has the client_id column: learnt from its answers, kept on the device. */
type LabelState = 'yes' | 'no' | 'unknown';
function labelState(): LabelState {
  try {
    const raw = window.localStorage.getItem(cfg.clientIdStateKey) ?? '';
    if (raw === 'yes') return 'yes';
    if (raw.startsWith('no:')) return Date.now() - Number(raw.slice(3)) < cfg.clientIdRecheckMs ? 'no' : 'unknown';
  } catch {
    /* no storage: ask each time */
  }
  return 'unknown';
}
function setLabelState(state: 'yes' | 'no'): void {
  try {
    window.localStorage.setItem(cfg.clientIdStateKey, state === 'yes' ? 'yes' : `no:${Date.now()}`);
  } catch {
    /* ignore */
  }
}

function enqueue(p: Parsed, init: RequestInit | undefined, labelled?: Array<Record<string, unknown>>): Response | null {
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(String(init?.body ?? ''));
  } catch {
    return null;
  }
  let body = (Array.isArray(parsedBody) ? parsedBody : [parsedBody]) as Array<Record<string, unknown>>;
  if (body.length === 0 || body.some((r) => !r || typeof r !== 'object')) return null;
  if (queue.length >= cfg.maxQueuedWrites) return null;
  let sendUrl = p.url.toString();
  let sendHeaders = { ...p.headers };
  if (labelState() !== 'no' && canLabel(p.table, p.headers, sendUrl)) {
    // `labelled` = the rows of a save that may already have reached the database: keep its labels.
    const req = withClientIds({ url: sendUrl, headers: sendHeaders, body: labelled ?? body });
    sendUrl = req.url;
    sendHeaders = req.headers;
    body = req.body;
  }
  const isUpsert = /resolution=/i.test(p.headers.prefer ?? '');
  const now = new Date().toISOString();
  let tempId = nextTempId();
  const rows = body.map((r) => (isUpsert ? { created_at: now, ...r } : { created_at: now, ...r, id: tempId-- }));
  const headers = sendHeaders;
  delete headers.accept; // replay always asks for the plain array form
  // A sign-in token expires within the hour and must not sit in device storage: the
  // replay adds a fresh one (see sendOne).
  delete headers.authorization;
  const item: QueuedWrite = {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    table: p.table,
    url: sendUrl,
    headers,
    body,
    rows,
    isUpsert,
    queuedAt: now,
  };
  queue.push(item);
  if (!saveQueue()) {
    // Could not keep it on the device: do not pretend it was saved.
    queue = queue.filter((q) => q !== item);
    return null;
  }
  emit();
  return respondWithRows(rows, p.headers, 201);
}

/** PATCH or DELETE that addresses rows still waiting in the queue: apply it to the queue itself. */
function editWaiting(p: Parsed, init: RequestInit | undefined, ids: number[]): Response | null {
  const touched: Array<Record<string, unknown>> = [];
  let patch: Record<string, unknown> = {};
  if (p.method === 'PATCH') {
    try {
      patch = JSON.parse(String(init?.body ?? '{}'));
    } catch {
      return null;
    }
  }
  let found = false;
  for (const q of queue) {
    if (q.table !== p.table || q.isUpsert) continue;
    for (let i = q.rows.length - 1; i >= 0; i--) {
      if (!ids.includes(q.rows[i].id as number)) continue;
      found = true;
      if (p.method === 'DELETE') {
        touched.push(q.rows[i]);
        q.rows.splice(i, 1);
        q.body.splice(i, 1);
      } else {
        q.rows[i] = { ...q.rows[i], ...patch, id: q.rows[i].id };
        q.body[i] = { ...q.body[i], ...patch };
        delete q.body[i].id;
        delete q.error;
        touched.push(q.rows[i]);
      }
    }
  }
  if (!found) return null;
  queue = queue.filter((q) => q.rows.length > 0);
  saveQueue();
  emit();
  return respondWithRows(touched, p.headers, 200);
}

let replayToken: (() => Promise<string | null>) | null = null;

/** Lets the Supabase client say who is signed in when queued logs are sent. */
export function setReplayTokenProvider(provider: () => Promise<string | null>): void {
  replayToken = provider;
}

async function sendOne(item: QueuedWrite, realFetch: typeof fetch): Promise<'sent' | 'offline' | 'refused'> {
  let res: Response;
  try {
    const headers = { ...item.headers };
    const token = (replayToken ? await replayToken() : null) ?? headers.apikey;
    if (token) headers.authorization = `Bearer ${token}`;
    res = await realFetch(item.url, { method: 'POST', headers, body: JSON.stringify(item.body) });
  } catch {
    return 'offline';
  }
  const labelled = hasClientIds(item);
  if (res.ok) {
    if (labelled) setLabelState('yes');
    return 'sent';
  }
  let detail = `HTTP ${res.status}`;
  let answer: unknown = null;
  try {
    answer = await res.json();
    const message = (answer as { message?: unknown } | null)?.message;
    if (message) detail = String(message);
  } catch {
    /* keep the status */
  }
  if (isGmtRefusal(item.table, res.status, answer)) {
    // The GMT columns are not there yet (gmtTimes.ts). Nothing was saved: send the row without them.
    markGmtMissing(item.table);
    Object.assign(item, stripStamps(item.table, item));
    saveQueue();
    return sendOne(item, realFetch);
  }
  if (labelled && (isClientIdRefusal(res.status, answer) || (res.status === 400 || res.status === 404))) {
    // A refusal saves nothing, so the plain form cannot duplicate the row.
    if (isClientIdRefusal(res.status, answer)) setLabelState('no');
    const plain = withoutClientIds(item);
    item.url = plain.url;
    item.headers = plain.headers;
    item.body = plain.body;
    saveQueue();
    return sendOne(item, realFetch);
  }
  item.error = detail;
  return 'refused';
}

/** Reads answered by the database since the app opened: what is on screen is newer than the copy. */
const answered = new Set<string>();

async function readRows(p: Parsed, input: RequestInfo | URL, init: RequestInit | undefined, realFetch: typeof fetch): Promise<Response> {
  const fillsScreen = SCREEN_READ_HEADER in p.headers;
  let request = init;
  if (fillsScreen) {
    delete p.headers[SCREEN_READ_HEADER];
    request = { ...init, headers: p.headers };
  }
  const key = cacheKey(p);
  const recallOr = async <F>(otherwise: () => F): Promise<Response | F> => {
    const cached = await recall(p);
    return cached ? withWaitingRows(cached, p) : otherwise();
  };
  let res: Response;
  try {
    res = await completeFetch(realFetch, input, request, APP_CONFIG.storage.reads.idleTimeoutMs);
  } catch (err) {
    if (fillsScreen) markReadUnfinished(p.table);
    if (isOnline() && !(fillsScreen && !answered.has(key))) throw err;
    return recallOr(() => {
      throw err;
    });
  }
  if (res.ok) {
    answered.add(key);
    void remember(p, res.clone());
  }
  if (fillsScreen) {
    if (!res.ok && isPassingRefusal(res.status)) {
      markReadUnfinished(p.table);
      if (!answered.has(key)) return recallOr(() => res);
    } else {
      markReadFinished(p.table);
    }
  }
  return withWaitingRows(res, p);
}

let realFetchRef: typeof fetch | null = null;

/** Sends everything that is waiting. Safe to call at any time; does nothing while offline. */
export async function flushOfflineQueue(retryFailed = false): Promise<void> {
  const realFetch = realFetchRef;
  if (!realFetch || syncing || !isOnline()) return;
  if (retryFailed) queue.forEach((q) => delete q.error);
  if (!queue.some((q) => !q.error)) {
    emit();
    return;
  }
  syncing = true;
  emit();
  let sent = 0;
  for (const item of [...queue]) {
    if (item.error) continue;
    const outcome = await sendOne(item, realFetch);
    if (outcome === 'offline') break;
    if (outcome === 'sent') {
      queue = queue.filter((q) => q.key !== item.key);
      sent += 1;
    }
    saveQueue();
  }
  syncing = false;
  emit();
  if (sent > 0) window.dispatchEvent(new CustomEvent(OFFLINE_SYNCED_EVENT));
  scheduleRetry();
}

let retryTimer: number | null = null;
/** Saves still waiting although the device says it is online (weak signal): try again soon. */
function scheduleRetry(): void {
  if (retryTimer !== null || !queue.some((q) => !q.error)) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    if (isOnline()) void flushOfflineQueue();
    else scheduleRetry();
  }, cfg.retryDelayMs);
}

/**
 * An insert sent while online. With the label on every row it is safe to keep the save on
 * the device when no answer comes (network error or too slow) and to send it again later.
 */
async function sendLabelled(p: Parsed, input: RequestInfo | URL, init: RequestInit | undefined, realFetch: typeof fetch): Promise<Response> {
  let rows: Array<Record<string, unknown>>;
  try {
    const parsedBody = JSON.parse(String(init?.body ?? ''));
    rows = (Array.isArray(parsedBody) ? parsedBody : [parsedBody]) as Array<Record<string, unknown>>;
    if (rows.length === 0 || rows.some((r) => !r || typeof r !== 'object')) return realFetch(input, init);
  } catch {
    return realFetch(input, init);
  }
  const known = labelState() === 'yes';
  const req = withClientIds({ url: p.url.toString(), headers: p.headers, body: rows });
  const timeout = new AbortController();
  const callerSignal = init?.signal ?? null;
  const onCallerAbort = () => timeout.abort();
  callerSignal?.addEventListener('abort', onCallerAbort);
  // Only give up waiting once we know the database has the column; otherwise a second
  // send could not be told apart from the first.
  const timer = known ? window.setTimeout(() => timeout.abort(), cfg.saveTimeoutMs) : null;
  let res: Response;
  try {
    res = await realFetch(req.url, { ...init, headers: req.headers, body: JSON.stringify(req.body), signal: timeout.signal });
  } catch (err) {
    if (known && !callerSignal?.aborted) {
      const queued = enqueue(p, init, req.body);
      if (queued) {
        scheduleRetry();
        return queued;
      }
    }
    throw err;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
  if (res.ok) {
    if (!known) setLabelState('yes');
    return res;
  }
  let answer: unknown = null;
  try {
    answer = await res.clone().json();
  } catch {
    /* not JSON */
  }
  if (isClientIdRefusal(res.status, answer)) {
    setLabelState('no');
    return realFetch(input, init);
  }
  if (res.status === 400 || res.status === 404) {
    // Refused for a reason we did not expect. A refusal saves nothing, so sending the row
    // the old way cannot duplicate it; if that works, stop labelling for a while.
    const plain = await realFetch(input, init);
    if (plain.ok) setLabelState('no');
    return plain;
  }
  return res;
}

/** Removes one write the database refused. Only called after the user confirms. */
export function discardQueuedWrite(key: string): void {
  queue = queue.filter((q) => q.key !== key);
  saveQueue();
  emit();
}

export function createOfflineFetch(realFetch: typeof fetch): typeof fetch {
  realFetchRef = realFetch;
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      emit();
      void flushOfflineQueue();
    });
    window.addEventListener('offline', emit);
    if (queue.length > 0) window.setTimeout(() => void flushOfflineQueue(), cfg.startupFlushDelayMs);
  }

  const send: typeof fetch = async (input, init) => {
    const p = parse(input, init);
    if (!p) {
      // Every read waits for the sign-in to be refreshed, so that must not wait forever either.
      if (/\/auth\/v1\/token\b/.test(String(input))) {
        return completeFetch(realFetch, input, init, APP_CONFIG.storage.reads.signInIdleTimeoutMs);
      }
      return realFetch(input, init);
    }

    if (p.method === 'PATCH' || p.method === 'DELETE') {
      const ids = tempIdsOf(p.url);
      if (ids.length > 0) {
        const handled = editWaiting(p, init, ids);
        if (handled) return handled;
      }
      return realFetch(input, init);
    }

    if (p.method === 'POST') {
      if (!isOnline()) {
        const queued = enqueue(p, init);
        if (queued) return queued;
      }
      if (labelState() !== 'no' && canLabel(p.table, p.headers, p.url.toString())) {
        return sendLabelled(p, input, init, realFetch);
      }
      return realFetch(input, init);
    }

    if (p.method !== 'GET') return realFetch(input, init);

    return readRows(p, input, init, realFetch);
  };

  // Every new or edited row also carries its times in GMT and the time zone (gmtTimes.ts).
  return async (input, init) => {
    const p = parse(input, init);
    const stamped = p && stampWrite(p, init?.body);
    if (!p || !stamped) return send(input, init);
    const res = await send(stamped.url, { ...init, body: stamped.body });
    if (res.ok) return res;
    let answer: unknown = null;
    try {
      answer = await res.clone().json();
    } catch {
      /* not JSON */
    }
    if (!isGmtRefusal(p.table, res.status, answer)) return res;
    markGmtMissing(p.table);
    return send(input, init);
  };
}
