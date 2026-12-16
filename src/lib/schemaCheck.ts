import { supabase, isSupabaseConfigured, fetchRestOpenApi } from './supabase';

/**
 * Database check (History tools → Site diagnostics): compares the live Supabase database with
 * `supabase/schema.sql`, the single description of what the app expects. Read-only: it only
 * runs SELECTs (at most one row per table) and never writes.
 */


export interface ExpectedColumn {
  name: string;
  /** Canonical Postgres type, for example "character varying". */
  type: string;
  /** Other spellings the app also accepts (lowercase), for a few older columns. */
  variants?: string[];
}

export interface ExpectedTable {
  name: string;
  columns: ExpectedColumn[];
}

export type ColumnStatus = 'ok' | 'missing' | 'type-mismatch' | 'type-unknown';

export interface ColumnResult {
  name: string;
  expectedType: string;
  actualType: string | null;
  status: ColumnStatus;
  /** How the type was read: exact from the database description, or judged from a saved value. */
  typeSource: 'database' | 'sample' | null;
}

export interface TableResult {
  name: string;
  exists: boolean;
  /** Server-only table the app's key cannot read, by design. */
  isPrivate?: boolean;
  error?: string;
  columns: ColumnResult[];
  /** Columns in the database that schema.sql does not list (information only). */
  extraColumns: string[];
}

export interface SchemaCheckResult {
  configured: boolean;
  connected: boolean;
  connectionError?: string;
  latencyMs: number | null;
  /** True when exact column types came from the database's own description. */
  exactTypes: boolean;
  tables: TableResult[];
  /** Additive SQL for missing columns only. Never alters or drops anything. */
  fixSql: string;
  checkedAt: string;
}

const TYPE_ALIASES: Record<string, string> = {
  int8: 'bigint',
  bigint: 'bigint',
  int: 'integer',
  int4: 'integer',
  integer: 'integer',
  int2: 'smallint',
  smallint: 'smallint',
  float4: 'real',
  real: 'real',
  float8: 'double precision',
  'double precision': 'double precision',
  decimal: 'numeric',
  numeric: 'numeric',
  varchar: 'character varying',
  'character varying': 'character varying',
  text: 'text',
  bool: 'boolean',
  boolean: 'boolean',
  date: 'date',
  time: 'time without time zone',
  'time without time zone': 'time without time zone',
  timestamptz: 'timestamp with time zone',
  'timestamp with time zone': 'timestamp with time zone',
  timestamp: 'timestamp without time zone',
  'timestamp without time zone': 'timestamp without time zone',
  json: 'json',
  jsonb: 'jsonb',
  uuid: 'uuid',
};

export function canonicalType(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\(\s*\d+(\s*,\s*\d+)?\s*\)/g, '').replace(/\s+/g, ' ');
  const multi = ['double precision', 'character varying', 'time without time zone', 'timestamp with time zone', 'timestamp without time zone'];
  for (const m of multi) if (cleaned.startsWith(m)) return m;
  const first = cleaned.split(' ')[0];
  return TYPE_ALIASES[first] ?? first;
}

const unquote = (s: string) => s.replace(/^"|"$/g, '');
const IDENT = '(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*)';

/** Reads the expected tables and columns out of `supabase/schema.sql`. */
export function parseSchemaSql(sql: string): ExpectedTable[] {
  const text = sql
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');
  const tables = new Map<string, ExpectedTable>();
  const add = (table: string, column: string, type: string, variants?: string[]) => {
    const t = tables.get(table);
    if (!t) return;
    if (t.columns.some((c) => c.name === column)) return;
    t.columns.push({ name: column, type: canonicalType(type), ...(variants ? { variants } : {}) });
  };

  const createRe = new RegExp(`create table if not exists public\\.(${IDENT})\\s*\\(([\\s\\S]*?)\\n\\);`, 'gi');
  for (const m of text.matchAll(createRe)) {
    const name = unquote(m[1]);
    tables.set(name, { name, columns: [] });
    for (const rawLine of m[2].split('\n')) {
      const line = rawLine.trim().replace(/,$/, '');
      if (!line || /^(primary key|unique|constraint|foreign key|check)\b/i.test(line)) continue;
      const col = line.match(new RegExp(`^(${IDENT})\\s+(.+)$`));
      if (col) add(name, unquote(col[1]), col[2]);
    }
  }

  const alterRe = new RegExp(`alter table public\\.(${IDENT}) add column if not exists (${IDENT})\\s+([^;]+);`, 'gi');
  for (const m of text.matchAll(alterRe)) add(unquote(m[1]), unquote(m[2]), m[3]);

  // The "do $$" block that adds older columns: ('table', 'column', 'type', array['variant', ...])
  const specRe = /\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*array\[([^\]]*)\]\s*\)/gi;
  for (const m of text.matchAll(specRe)) {
    const variants = [...m[4].matchAll(/'([^']+)'/g)].map((v) => v[1].toLowerCase());
    add(m[1], m[2], m[3], variants);
  }
  return [...tables.values()];
}

type ValueClass = 'number' | 'text' | 'boolean' | 'date' | 'time' | 'timestamp' | 'json';

function classOfType(type: string): ValueClass {
  if (['bigint', 'integer', 'smallint', 'real', 'double precision', 'numeric'].includes(type)) return 'number';
  if (type === 'boolean') return 'boolean';
  if (type === 'date') return 'date';
  if (type.startsWith('time ')) return 'time';
  if (type.startsWith('timestamp')) return 'timestamp';
  if (type === 'json' || type === 'jsonb') return 'json';
  return 'text';
}

/** What a saved value looks like; null when it cannot tell (empty value). */
function classOfValue(value: unknown): { cls: ValueClass; label: string } | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return { cls: 'number', label: 'number' };
  if (typeof value === 'boolean') return { cls: 'boolean', label: 'boolean' };
  if (typeof value === 'object') return { cls: 'json', label: 'json' };
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { cls: 'date', label: 'date' };
  if (/^\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) return { cls: 'time', label: 'time' };
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) return { cls: 'timestamp', label: 'timestamp' };
  return { cls: 'text', label: 'text' };
}

/** A text column can hold anything that looks like a date or time, so only real conflicts count. */
function sampleConflicts(expected: ValueClass, actual: ValueClass): boolean {
  if (expected === actual) return false;
  // Some APIs send large numbers as text.
  if (expected === 'number' && actual === 'text') return false;
  if (expected === 'text') return actual === 'number' || actual === 'boolean' || actual === 'json';
  if (expected === 'json') return false;
  return true;
}

/** Rows read per table (read-only) to judge data types when the database does not describe them. */
const SAMPLE_ROWS = 20;

const quoteIdent = (name: string) => (/^[a-z_][a-z0-9_]*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);

const isMissingTable = (e: { code?: string | null; message?: string } | null) =>
  Boolean(e) && (e!.code === 'PGRST205' || e!.code === '42P01' || /could not find the table|does not exist/i.test(e!.message ?? '') && !/column/i.test(e!.message ?? ''));

async function loadExpected(): Promise<ExpectedTable[]> {
  const mod = await import('../../supabase/schema.sql?raw');
  return parseSchemaSql(mod.default);
}

export async function runSchemaCheck(): Promise<SchemaCheckResult> {
  const expected = await loadExpected();
  const base: SchemaCheckResult = {
    configured: isSupabaseConfigured,
    connected: false,
    latencyMs: null,
    exactTypes: false,
    tables: [],
    fixSql: '',
    checkedAt: new Date().toISOString(),
  };
  if (!supabase) return { ...base, connectionError: 'Supabase is not configured (VITE_SUPABASE_URL and key are missing).' };

  const openApi = await fetchRestOpenApi();
  const definitions = (openApi?.definitions ?? null) as Record<
    string,
    { properties?: Record<string, { format?: string; type?: string }> }
  > | null;

  const tables: TableResult[] = [];
  let connected = Boolean(definitions);
  let connectionError: string | undefined;
  let latencyMs: number | null = null;

  for (const table of expected) {
    const started = performance.now();
    const { data, error } = await supabase.from(table.name).select('*').limit(SAMPLE_ROWS);
    if (latencyMs === null) latencyMs = Math.round(performance.now() - started);

    if (error && (error.code === '42501' || /permission denied/i.test(error.message ?? ''))) {
      // A server-only table (for example push_subscriptions): present, and correctly closed to the app.
      connected = true;
      tables.push({ name: table.name, exists: true, isPrivate: true, columns: [], extraColumns: [] });
      continue;
    }
    if (error && !isMissingTable(error)) {
      // Could be the network, a wrong key, or missing access to this one table.
      if (!connected && /fetch|network|failed/i.test(error.message ?? '')) connectionError = error.message;
      else connected = true;
      tables.push({ name: table.name, exists: true, error: error.message, columns: [], extraColumns: [] });
      continue;
    }
    connected = true;
    const described = definitions?.[table.name]?.properties ?? null;
    if ((error && isMissingTable(error)) || (definitions && !described && error)) {
      tables.push({ name: table.name, exists: false, columns: [], extraColumns: [] });
      continue;
    }

    // One merged sample: for each column, the first saved value that is not empty.
    const rows = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
    const sample: Record<string, unknown> | null = rows.length ? {} : null;
    for (const r of rows) {
      for (const [k, v] of Object.entries(r)) {
        if (sample![k] === undefined || sample![k] === null) sample![k] = v;
      }
    }
    let actualNames: string[] | null = described ? Object.keys(described) : sample ? Object.keys(sample) : null;

    if (!actualNames) {
      // Empty table and no description: ask for each expected column by name.
      actualNames = [];
      for (const col of table.columns) {
        const candidates = [col.name, ...(col.variants ?? [])];
        for (const cand of [...new Set(candidates)]) {
          const probe = await supabase.from(table.name).select(quoteIdent(cand)).limit(1);
          if (!probe.error) {
            actualNames.push(cand);
            break;
          }
        }
      }
    }

    const findActual = (col: ExpectedColumn) =>
      actualNames!.find((n) => n === col.name) ??
      (col.variants ? actualNames!.find((n) => col.variants!.includes(n.toLowerCase())) : undefined);

    const matched = new Set<string>();
    const columns: ColumnResult[] = table.columns.map((col) => {
      const actual = findActual(col);
      if (!actual) return { name: col.name, expectedType: col.type, actualType: null, status: 'missing', typeSource: null };
      matched.add(actual);
      if (described) {
        const actualType = canonicalType(described[actual]?.format ?? described[actual]?.type ?? '');
        return {
          name: col.name,
          expectedType: col.type,
          actualType,
          status: actualType === col.type ? 'ok' : 'type-mismatch',
          typeSource: 'database',
        };
      }
      const seen = sample ? classOfValue(sample[actual]) : null;
      if (!seen) return { name: col.name, expectedType: col.type, actualType: null, status: 'type-unknown', typeSource: null };
      return {
        name: col.name,
        expectedType: col.type,
        actualType: seen.label,
        status: sampleConflicts(classOfType(col.type), seen.cls) ? 'type-mismatch' : 'ok',
        typeSource: 'sample',
      };
    });

    // Without a description or a saved row, only the expected columns were asked for.
    const extraColumns = described || sample ? actualNames.filter((n) => !matched.has(n)) : [];
    tables.push({ name: table.name, exists: true, columns, extraColumns });
  }

  const fixLines: string[] = [];
  for (const t of tables) {
    if (!t.exists) continue;
    for (const c of t.columns) {
      if (c.status === 'missing') {
        fixLines.push(`alter table public.${quoteIdent(t.name)} add column if not exists ${quoteIdent(c.name)} ${c.expectedType};`);
      }
    }
  }

  return {
    ...base,
    connected,
    connectionError: connected ? undefined : (connectionError ?? 'Could not reach the database.'),
    latencyMs: connected ? latencyMs : null,
    exactTypes: Boolean(definitions),
    tables,
    fixSql: fixLines.join('\n'),
  };
}
