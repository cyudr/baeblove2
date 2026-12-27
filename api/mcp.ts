import type { ServerResponse } from 'node:http';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { askForSignIn, connectorUrl, handleAuthStep, hasAccess, mcpSetupProblem } from './_mcpAuth.ts';
import { createMcpServer } from './_mcpTools.ts';
import { getPushConfig, readJsonBody, sendJson, type ApiRequest } from './_push.ts';

/**
 * /api/mcp: the Claude connector (an MCP server). The owner adds this address in Claude under
 * Customize, Connectors, and can then ask Claude about the family's records.
 *
 * Read only: api/_mcpData.ts is the only file that talks to the database for it, and it can only
 * send GET. Off until BAEBLOVE_MCP_SECRET is set. Sign-in: api/_mcpAuth.ts. Tools: api/_mcpTools.ts.
 *
 * The sign-in steps are /api/mcp/<step>, and two fixed /.well-known addresses; vercel.json (and
 * server.ts) send them all here, as one function.
 */

const mcp = createMcpHandler(createMcpServer, {
  // Nothing here changes by itself, and an open stream would hold the function: no subscriptions.
  maxSubscriptions: 0,
  onerror: (err) => console.error('MCP connector:', err.message),
});

function stepOf(url: URL): string {
  if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) return 'resource-metadata';
  if (url.pathname.startsWith('/.well-known/oauth-authorization-server')) return 'server-metadata';
  // Vercel may pass the address before or after its rewrite.
  return url.pathname.match(/^\/api\/mcp\/([^/]+)\/?$/)?.[1] ?? url.searchParams.get('step') ?? '';
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    const setup = mcpSetupProblem();
    if (setup) return sendJson(res, 503, { error: setup });

    const url = new URL(req.url || '/', 'http://localhost');
    const step = stepOf(url);
    if (step) return await handleAuthStep(step, req, res, url.searchParams);

    if (!hasAccess(req)) return askForSignIn(req, res);
    const cfg = getPushConfig();
    if (!cfg.supabaseUrl || !cfg.serviceKey) {
      return sendJson(res, 503, { error: 'The database is not set up for the server (SUPABASE_SERVICE_ROLE_KEY).' });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendJson(res, 405, { error: 'Use POST.' });
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      // The body was read already, so its size and encoding no longer apply; the token stays here.
      if (value === undefined || ['content-length', 'transfer-encoding', 'connection', 'authorization', 'cookie'].includes(name)) continue;
      headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    const body = await readJsonBody(req);
    const answer = await mcp.fetch(new Request(connectorUrl(req), { method: 'POST', headers, body: JSON.stringify(body) }), {
      parsedBody: body,
    });
    res.statusCode = answer.status;
    answer.headers.forEach((value, name) => res.setHeader(name, value));
    res.setHeader('Cache-Control', 'no-store');
    res.end(Buffer.from(await answer.arrayBuffer()));
  } catch (err) {
    console.error('MCP connector:', err instanceof Error ? err.message : err);
    if (!res.headersSent) sendJson(res, 500, { error: 'The connector had a problem. Try again.' });
  }
}
