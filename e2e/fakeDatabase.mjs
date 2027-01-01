/**
 * A small stand-in for the Supabase REST API, kept in memory and answered inside the browser page,
 * so the screens can be opened without a real database. All records are invented (testData.mjs).
 */
const NOT_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function matches(row, params) {
  for (const [key, value] of params) {
    if (NOT_FILTERS.has(key)) continue;
    const m = value.match(/^(not\.)?(eq|in|neq|is|gte|lte|gt|lt)\.(.*)$/);
    if (!m) continue;
    const [, not, op, raw] = m;
    // `payload->>__entry_type`: a field inside a JSON column.
    const [column, inside] = key.split('->>');
    const val = inside ? row[column]?.[inside] : row[key];
    const text = String(val);
    const ok =
      op === 'eq' ? text === raw
      : op === 'neq' ? text !== raw
      : op === 'in' ? raw.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')).includes(text)
      : op === 'is' ? (raw === 'null' ? val == null : text === raw)
      : val == null ? false
      : op === 'gte' ? text >= raw
      : op === 'lte' ? text <= raw
      : op === 'gt' ? text > raw
      : text < raw;
    if (not ? ok : !ok) return false;
  }
  return true;
}

export async function useFakeDatabase(page, tables) {
  const db = structuredClone(tables);
  let nextId = 900000;
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
    'access-control-expose-headers': 'Content-Range',
    'content-type': 'application/json',
  };
  await page.routeWebSocket(/\/realtime\//, () => {});
  await page.route(/\/auth\/v1\//, (route) => route.fulfill({ status: 400, headers, body: '{}' }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 404, headers, body: '{}' }));
  await page.route(/\/rest\/v1\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const url = new URL(req.url());
    const table = decodeURIComponent(url.pathname.split('/').pop());
    const rows = (db[table] ??= []);
    const params = [...url.searchParams.entries()];
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    let out;
    if (req.method() === 'POST') {
      const conflict = url.searchParams.get('on_conflict')?.split(',') ?? ['id'];
      out = (Array.isArray(body) ? body : [body]).map((item) => {
        const same = conflict.every((c) => item[c] != null) && rows.find((r) => conflict.every((c) => String(r[c]) === String(item[c])));
        if (same) return Object.assign(same, item);
        const row = { created_at: '2026-03-01T03:25:00Z', ...item, id: item.id ?? nextId++ };
        rows.push(row);
        return row;
      });
    } else {
      out = rows.filter((r) => matches(r, params));
      if (req.method() === 'PATCH') out.forEach((r) => Object.assign(r, body));
      if (req.method() === 'DELETE') db[table] = rows.filter((r) => !out.includes(r));
      if (req.method() === 'GET' || req.method() === 'HEAD') {
        const from = Number(url.searchParams.get('offset') || 0);
        const limit = url.searchParams.get('limit');
        out = out.slice(from, limit ? from + Number(limit) : undefined);
      }
    }
    const single = (req.headers().accept || '').includes('vnd.pgrst.object');
    return route.fulfill({
      status: 200,
      headers: { ...headers, 'content-range': `0-${Math.max(0, out.length - 1)}/${out.length}` },
      body: req.method() === 'HEAD' ? '' : JSON.stringify(single ? (out[0] ?? null) : out),
    });
  });
  return db;
}
