/**
 * Fetches and reads the whole answer, and gives up when nothing arrives for `idleMs`.
 *
 * A plain fetch has no time limit. When a phone pauses the app or the signal drops halfway, it can
 * wait forever, and so does everything behind it. The limit is on silence, not on the total time,
 * so a slow connection that keeps sending may take as long as it needs.
 */
export async function completeFetch(
  realFetch: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  idleMs: number
): Promise<Response> {
  const stop = new AbortController();
  const caller = init?.signal ?? null;
  const onCallerAbort = () => stop.abort(caller?.reason);
  if (caller?.aborted) onCallerAbort();
  caller?.addEventListener('abort', onCallerAbort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let giveUp: (e: Error) => void = () => {};
  const silence = new Promise<never>((_, reject) => {
    giveUp = reject;
  });
  silence.catch(() => {});
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Not an AbortError: supabase-js tries this kind of failure again by itself.
      giveUp(new Error(`No answer from the database for ${Math.round(idleMs / 1000)} seconds`));
      stop.abort();
    }, idleMs);
  };
  try {
    heard();
    const res = await Promise.race([realFetch(input, { ...init, signal: stop.signal }), silence]);
    if (!res.body) return res;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      heard();
      const { done, value } = await Promise.race([reader.read(), silence]);
      if (done) break;
      chunks.push(value);
    }
    const headers = new Headers(res.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    return new Response(new Blob(chunks as BlobPart[]), { status: res.status, statusText: res.statusText, headers });
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', onCallerAbort);
  }
}
