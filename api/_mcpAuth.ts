import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { sendJson, type ApiRequest } from './_push.ts';

/**
 * Sign-in for the Claude connector (api/mcp.ts).
 *
 * Claude's custom connectors sign in with OAuth, so this file is a very small OAuth server for
 * one family: the "account" is the secret in BAEBLOVE_MCP_SECRET. Claude opens the page made by
 * `authorize`, the owner types the secret there once, and Claude gets tokens that only open the
 * read-only connector. The secret itself is never given to Claude and never put in an address.
 *
 * Nothing is stored. Codes and tokens are signed with a key made from the secret, so changing
 * the secret in Vercel (and redeploying) disconnects everything at once. The other side of
 * storing nothing: a single token cannot be cancelled on its own.
 */

/** Shorter secrets are refused: the sign-in page is public, so the secret must not be guessable. */
export const MIN_SECRET_LENGTH = 24;

const CODE_SECONDS = 120;
const ACCESS_SECONDS = 60 * 60;
const REFRESH_SECONDS = 90 * 86_400;
const WRONG_SECRET_DELAY_MS = 1000;
const SCOPE = 'read';
const MAX_FORM_BYTES = 16 * 1024;

const HOSTED_CALLBACKS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];

const clean = (v: string | undefined) => (v || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
const secret = () => clean(process.env.BAEBLOVE_MCP_SECRET);

/** What is missing before the connector can work, or null when it is ready. */
export function mcpSetupProblem(): string | null {
  if (!secret()) return 'The Claude connector is off. Set BAEBLOVE_MCP_SECRET in Vercel and redeploy.';
  if (secret().length < MIN_SECRET_LENGTH) return `BAEBLOVE_MCP_SECRET is too short. Use at least ${MIN_SECRET_LENGTH} characters.`;
  return null;
}

const digest = (text: string) => createHash('sha256').update(text).digest();
const sameText = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

// ---------------------------------------------------------------------------
// Signed codes and tokens
// ---------------------------------------------------------------------------

interface Claims {
  kind: 'code' | 'access' | 'refresh';
  /** Address of the connector the token is for. */
  aud: string;
  /** Client id it was given to. */
  cid: string;
  /** Expiry, seconds. */
  exp: number;
  /** Codes only: where the code was sent, and the PKCE challenge. */
  uri?: string;
  challenge?: string;
}

const signature = (body: string) =>
  createHmac('sha256', digest(`bae-mcp-v1\n${secret()}`)).update(body).digest('base64url');

const nowSeconds = () => Math.floor(Date.now() / 1000);

function issue(claims: Omit<Claims, 'exp'>, seconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...claims, exp: nowSeconds() + seconds, jti: randomUUID() })).toString('base64url');
  return `${body}.${signature(body)}`;
}

function verify(token: string, kind: Claims['kind'], aud: string): Claims | null {
  const [body, mac, extra] = token.split('.');
  if (!body || !mac || extra !== undefined || mcpSetupProblem() || !sameText(mac, signature(body))) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Claims;
    return claims.kind === kind && claims.aud === aud && claims.exp > nowSeconds() ? claims : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v || '').split(',')[0].trim();

export function originOf(req: IncomingMessage): string {
  const host = first(req.headers['x-forwarded-host']) || first(req.headers.host) || 'localhost';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${first(req.headers['x-forwarded-proto']) || (local ? 'http' : 'https')}://${host}`;
}

export const connectorUrl = (req: IncomingMessage) => `${originOf(req)}/api/mcp`;

/** Codes are only ever sent to Claude, or to a program on the person's own computer (Claude Code). */
export function isAllowedRedirect(uri: string): boolean {
  if (HOSTED_CALLBACKS.includes(uri)) return true;
  try {
    const u = new URL(uri);
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && !u.username && !u.password && !u.hash;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Checking a call
// ---------------------------------------------------------------------------

export function hasAccess(req: IncomingMessage): boolean {
  const bearer = first(req.headers.authorization).match(/^Bearer\s+(\S+)$/i)?.[1];
  return Boolean(bearer && verify(bearer, 'access', connectorUrl(req)));
}

/** The answer that makes Claude start the sign-in. */
export function askForSignIn(req: IncomingMessage, res: ServerResponse): void {
  const sent = Boolean(req.headers.authorization);
  res.setHeader(
    'WWW-Authenticate',
    `Bearer ${sent ? 'error="invalid_token", ' : ''}resource_metadata="${connectorUrl(req)}/resource-metadata", scope="${SCOPE}"`
  );
  sendJson(res, 401, { error: 'Sign in to use this connector.' });
}

// ---------------------------------------------------------------------------
// The sign-in steps
// ---------------------------------------------------------------------------

function resourceMetadata(req: IncomingMessage, res: ServerResponse): void {
  sendJson(res, 200, {
    resource: connectorUrl(req),
    resource_name: 'baeblove (read only)',
    authorization_servers: [originOf(req)],
    bearer_methods_supported: ['header'],
    scopes_supported: [SCOPE],
  });
}

function serverMetadata(req: IncomingMessage, res: ServerResponse): void {
  const base = connectorUrl(req);
  sendJson(res, 200, {
    issuer: originOf(req),
    authorization_endpoint: `${base}/authorize`,
    token_endpoint: `${base}/token`,
    registration_endpoint: `${base}/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [SCOPE],
  });
}

async function readText(req: ApiRequest): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_FORM_BYTES) return '';
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readForm(req: ApiRequest): Promise<URLSearchParams> {
  // Vercel hands over the parsed form; Express (server.ts) leaves the stream unread.
  if (typeof req.body === 'string') return new URLSearchParams(req.body);
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    const pairs = Object.entries(req.body as Record<string, unknown>).filter((p): p is [string, string] => typeof p[1] === 'string');
    return new URLSearchParams(pairs);
  }
  return new URLSearchParams(await readText(req));
}

/**
 * Registration (RFC 7591) without a list of clients: what protects the sign-in is the fixed list
 * of places a code may be sent to, so any client id is accepted.
 */
async function register(req: ApiRequest, res: ServerResponse): Promise<void> {
  let body: unknown = req.body;
  if (!body || typeof body !== 'object') {
    try {
      body = JSON.parse(typeof body === 'string' ? body : await readText(req));
    } catch {
      body = null;
    }
  }
  const uris = (body as { redirect_uris?: unknown } | null)?.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || !uris.every((u) => typeof u === 'string' && isAllowedRedirect(u))) {
    return sendJson(res, 400, { error: 'invalid_redirect_uri', error_description: 'Only Claude can connect here.' });
  }
  sendJson(res, 201, {
    client_id: randomUUID(),
    client_id_issued_at: nowSeconds(),
    redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function sendPage(res: ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>baeblove: connect Claude</title><style>
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;font:1rem/1.5 system-ui,sans-serif;background:light-dark(#faf7f2,#1c1917);color:light-dark(#292524,#f5f5f4)}
main{box-sizing:border-box;width:min(26rem,100%);padding:1.5rem}
h1{font-size:1.375rem;font-weight:600;margin:0 0 .75rem}
label{display:block;margin:1.25rem 0 .375rem;font-weight:500}
input{box-sizing:border-box;width:100%;padding:.75rem;font:inherit;border:1px solid light-dark(#a8a29e,#78716c);border-radius:.75rem;background:light-dark(#fff,#292524);color:inherit}
button{width:100%;margin-top:1rem;padding:.75rem;font:inherit;font-weight:600;border:0;border-radius:.75rem;background:#047857;color:#fff;cursor:pointer}
.error{color:light-dark(#b91c1c,#fca5a5)}.note{font-size:.875rem;color:light-dark(#57534e,#d6d3d1)}
</style></head><body><main>${body}</main></body></html>`);
}

const REQUEST_FIELDS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'];

async function authorize(req: ApiRequest, res: ServerResponse, query: URLSearchParams): Promise<void> {
  const posted = req.method === 'POST';
  const p = posted ? await readForm(req) : query;
  const get = (name: string) => p.get(name) ?? '';
  const uri = get('redirect_uri');
  const resource = get('resource').replace(/\/+$/, '');

  const problem = !isAllowedRedirect(uri)
    ? 'This sign-in did not come from Claude.'
    : get('response_type') !== 'code' || !get('client_id') || get('client_id').length > 500
      ? 'The sign-in request is incomplete. Start again from Claude.'
      : get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(get('code_challenge'))
        ? 'The sign-in request is not secure enough. Start again from Claude.'
        : resource && resource !== connectorUrl(req)
          ? `The sign-in is for another address. In Claude, use ${connectorUrl(req)}`
          : null;
  if (problem) return sendPage(res, 400, `<h1>Cannot connect</h1><p>${escapeHtml(problem)}</p>`);

  let error = '';
  if (posted) {
    if (sameText(clean(get('secret')), secret())) {
      const to = new URL(uri);
      to.searchParams.set('code', issue({ kind: 'code', aud: connectorUrl(req), cid: get('client_id'), uri, challenge: get('code_challenge') }, CODE_SECONDS));
      if (p.has('state')) to.searchParams.set('state', get('state'));
      to.searchParams.set('iss', originOf(req));
      res.statusCode = 303;
      res.setHeader('Location', to.toString());
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.end();
      return;
    }
    await new Promise((done) => setTimeout(done, WRONG_SECRET_DELAY_MS));
    error = '<p class="error" role="alert">That key does not match. Copy it again from BAEBLOVE_MCP_SECRET in Vercel.</p>';
  }

  const hidden = REQUEST_FIELDS.filter((f) => p.has(f))
    .map((f) => `<input type="hidden" name="${f}" value="${escapeHtml(get(f))}">`)
    .join('');
  const host = new URL(uri).hostname;
  const local = !HOSTED_CALLBACKS.includes(uri);
  sendPage(
    res,
    error ? 403 : 200,
    `<h1>Connect Claude to baeblove</h1>
<p>Claude will be able to read your baeblove records. It cannot add, change or delete anything.</p>
<p class="note">After this you go back to <strong>${escapeHtml(host)}</strong>.${local ? ' That is a program on this computer. Continue only if you started this from it yourself.' : ''}</p>
${error}<form method="post" action="/api/mcp/authorize">${hidden}
<label for="secret">Connector key</label>
<input id="secret" name="secret" type="password" autocomplete="off" required autofocus>
<p class="note">The value of BAEBLOVE_MCP_SECRET in Vercel.</p>
<button type="submit">Connect</button></form>`
  );
}

async function token(req: ApiRequest, res: ServerResponse): Promise<void> {
  const p = await readForm(req);
  const get = (name: string) => p.get(name) ?? '';
  const aud = connectorUrl(req);
  const refuse = (error: string) => sendJson(res, 400, { error });

  let claims: Claims | null;
  if (get('grant_type') === 'authorization_code') {
    claims = verify(get('code'), 'code', aud);
    const challenge = createHash('sha256').update(get('code_verifier')).digest('base64url');
    if (!claims || claims.uri !== get('redirect_uri') || !sameText(challenge, claims.challenge ?? '')) return refuse('invalid_grant');
  } else if (get('grant_type') === 'refresh_token') {
    claims = verify(get('refresh_token'), 'refresh', aud);
    if (!claims) return refuse('invalid_grant');
  } else {
    return refuse('unsupported_grant_type');
  }
  if (claims.cid !== get('client_id')) return refuse('invalid_grant');

  const cid = claims.cid;
  sendJson(res, 200, {
    access_token: issue({ kind: 'access', aud, cid }, ACCESS_SECONDS),
    token_type: 'Bearer',
    expires_in: ACCESS_SECONDS,
    refresh_token: issue({ kind: 'refresh', aud, cid }, REFRESH_SECONDS),
    scope: SCOPE,
  });
}

/** Answers one step of the sign-in. */
export async function handleAuthStep(step: string, req: ApiRequest, res: ServerResponse, query: URLSearchParams): Promise<void> {
  const methods: Record<string, string[]> = {
    'resource-metadata': ['GET'],
    'server-metadata': ['GET'],
    register: ['POST'],
    authorize: ['GET', 'POST'],
    token: ['POST'],
  };
  const allowed = methods[step];
  if (!allowed) return sendJson(res, 404, { error: 'Not found.' });
  if (!allowed.includes(req.method ?? '')) {
    res.setHeader('Allow', allowed.join(', '));
    return sendJson(res, 405, { error: `Use ${allowed.join(' or ')}.` });
  }
  if (step === 'resource-metadata') return resourceMetadata(req, res);
  if (step === 'server-metadata') return serverMetadata(req, res);
  if (step === 'register') return register(req, res);
  if (step === 'authorize') return authorize(req, res, query);
  return token(req, res);
}
