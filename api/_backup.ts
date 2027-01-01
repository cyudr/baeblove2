import { gzipSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import { getPushConfig } from './_push.ts';

/**
 * Automatic backup: every row of every app table in one compressed JSON file, kept in a
 * private Supabase Storage bucket ("backups"). The browser key cannot reach the bucket;
 * everything goes through SUPABASE_SERVICE_ROLE_KEY on the server.
 *
 * File: baelove-backup-<YYYY-MM-DD>.json.gz = { app, createdAt, tables: { <table>: rows[] } }
 * A second backup on the same day replaces that day's file. The newest KEEP_FILES are kept, and
 * the first file of every month stays for good.
 *
 * Journal photos are copied beside the files, as photos/<profileId>/<key>.jpg. A photo deleted in
 * the app stays in the backup.
 */

export const BACKUP_BUCKET = 'backups';
const KEEP_FILES = 60;
const PAGE = 1000;
const MAX_ROWS_PER_TABLE = 500000;
const LINK_SECONDS = 60 * 60;
const PHOTO_BUCKET = 'photos';
const PHOTO_FOLDER = 'photos';
/** New photos copied in one run. The rest follow the next day, so a run stays short. */
const MAX_PHOTOS_PER_RUN = 40;
const FILE_RE = /^baelove-backup-\d{4}-\d{2}-\d{2}\.json\.gz$/;

/** Used when the table list cannot be read from the database. Mirrors APP_CONFIG.storage.tables. */
const KNOWN_TABLES = [
  'entries', 'growth', 'routine', 'notes', 'nursing', 'songs', 'alarms', 'appConfig', 'sleep', 'health',
  'meals', 'immunisations', 'activities', 'active_timers', 'timer_drafts', 'bottle_plans', 'ai_messages',
  'app_versions',
];
/** Device push addresses: useless in a restore and private, so left out. */
const SKIP_TABLES = new Set(['push_subscriptions']);

const isMissingBucket = (message: string | undefined) => /bucket.*not.*found|not_found|does not exist/i.test(message || '');

export function backupConfig() {
  const cfg = getPushConfig();
  return { supabaseUrl: cfg.supabaseUrl, serviceKey: cfg.serviceKey, ready: Boolean(cfg.supabaseUrl && cfg.serviceKey) };
}

function client(cfg: ReturnType<typeof backupConfig>) {
  return createClient(cfg.supabaseUrl, cfg.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function listTables(cfg: ReturnType<typeof backupConfig>): Promise<string[]> {
  try {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/`, {
      headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, Accept: 'application/openapi+json' },
    });
    if (res.ok) {
      const doc = (await res.json()) as { definitions?: Record<string, unknown> };
      const names = Object.keys(doc.definitions ?? {}).filter((n) => !SKIP_TABLES.has(n));
      if (names.length > 0) return names.sort();
    }
  } catch {
    // Fall back to the known list.
  }
  return KNOWN_TABLES;
}

/** Files that may go: everything but the newest `keep` and the first one of each month. */
export function backupsToRemove(names: string[], keep = KEEP_FILES): string[] {
  const sorted = names.filter((n) => FILE_RE.test(n)).sort();
  const months = new Set<string>();
  return sorted.filter((name, i) => {
    const month = name.slice('baelove-backup-'.length, 'baelove-backup-'.length + 7);
    const firstOfMonth = !months.has(month);
    months.add(month);
    return !firstOfMonth && i < sorted.length - keep;
  });
}

type Storage = ReturnType<typeof client>['storage'];
interface StoredFile {
  name: string;
  updatedAt: number;
}

/** Everything in one storage folder, page by page. Folders themselves have no id. */
async function listFolder(storage: Storage, bucket: string, path: string) {
  const files: StoredFile[] = [];
  const folders: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await storage.from(bucket).list(path, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (page.error) throw new Error(page.error.message);
    for (const f of page.data ?? []) {
      if (f.id) files.push({ name: f.name, updatedAt: Date.parse(f.updated_at || f.created_at || '') || 0 });
      else folders.push(f.name);
    }
    if ((page.data ?? []).length < PAGE) return { files, folders };
  }
}

/** Copies photos that are new or were replaced since their copy. Returns what is still to do. */
async function copyPhotos(storage: Storage): Promise<{ copied: number; left: number; error?: string }> {
  let copied = 0;
  let left = 0;
  try {
    for (const folder of (await listFolder(storage, PHOTO_BUCKET, '')).folders) {
      const photos = (await listFolder(storage, PHOTO_BUCKET, folder)).files;
      const have = new Map((await listFolder(storage, BACKUP_BUCKET, `${PHOTO_FOLDER}/${folder}`)).files.map((f) => [f.name, f.updatedAt]));
      for (const photo of photos) {
        const copyTime = have.get(photo.name);
        if (copyTime !== undefined && copyTime >= photo.updatedAt) continue;
        if (copied >= MAX_PHOTOS_PER_RUN) {
          left += 1;
          continue;
        }
        const got = await storage.from(PHOTO_BUCKET).download(`${folder}/${photo.name}`);
        if (got.error) throw new Error(got.error.message);
        const put = await storage
          .from(BACKUP_BUCKET)
          .upload(`${PHOTO_FOLDER}/${folder}/${photo.name}`, Buffer.from(await got.data.arrayBuffer()), { contentType: 'image/jpeg', upsert: true });
        if (put.error) throw new Error(put.error.message);
        copied += 1;
      }
    }
    return { copied, left };
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    // No photo has been added yet.
    if (isMissingBucket(message)) return { copied, left };
    return { copied, left, error: 'The records are saved, but some photos could not be copied.' };
  }
}

export interface BackupResult {
  ok: boolean;
  file?: string;
  createdAt?: string;
  tables?: number;
  rows?: number;
  bytes?: number;
  /** The records are safe, but photos were not all copied. */
  photoProblem?: string;
  error?: string;
}

export async function runBackup(): Promise<BackupResult> {
  const cfg = backupConfig();
  if (!cfg.ready) return { ok: false, error: 'Backups are not set up yet.' };
  const db = client(cfg);
  const tables: Record<string, unknown[]> = {};
  let rows = 0;
  for (const table of await listTables(cfg)) {
    const all: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      if (from >= MAX_ROWS_PER_TABLE) return { ok: false, error: `The table "${table}" is larger than a backup can hold.` };
      let page = await db.from(table).select('*').order('id', { ascending: true }).range(from, from + PAGE - 1);
      // A table without an id column is read in the database's own order.
      if (page.error && page.error.code === '42703') page = await db.from(table).select('*').range(from, from + PAGE - 1);
      if (page.error) {
        // A table from the fallback list that this database does not have is not a failure.
        if (/does not exist|PGRST205|42P01|schema cache/i.test(`${page.error.code} ${page.error.message}`)) break;
        // Never save a backup that silently misses data.
        return { ok: false, error: `Could not read the table "${table}": ${page.error.message}` };
      }
      all.push(...(page.data ?? []));
      if ((page.data ?? []).length < PAGE) {
        tables[table] = all;
        rows += all.length;
        break;
      }
    }
  }
  if (Object.keys(tables).length === 0) return { ok: false, error: 'No table could be read.' };

  const createdAt = new Date().toISOString();
  const file = `baelove-backup-${createdAt.slice(0, 10)}.json.gz`;
  const bytes = gzipSync(Buffer.from(JSON.stringify({ app: 'baeblove', createdAt, tables })));
  const storage = db.storage;
  const put = () => storage.from(BACKUP_BUCKET).upload(file, bytes, { contentType: 'application/gzip', upsert: true });
  let saved = await put();
  if (saved.error && isMissingBucket(saved.error.message)) {
    const made = await storage.createBucket(BACKUP_BUCKET, { public: false });
    if (made.error && !/already exists/i.test(made.error.message)) {
      return { ok: false, error: `Could not create the backups bucket: ${made.error.message}` };
    }
    saved = await put();
  }
  if (saved.error) return { ok: false, error: `Could not save the backup: ${saved.error.message}` };

  const listed = await storage.from(BACKUP_BUCKET).list('', { limit: 1000 });
  const extra = backupsToRemove((listed.data ?? []).map((f) => f.name));
  if (extra.length > 0) await storage.from(BACKUP_BUCKET).remove(extra);

  const photos = await copyPhotos(storage);
  return {
    ok: true,
    file,
    createdAt,
    tables: Object.keys(tables).length,
    rows,
    bytes: bytes.length,
    ...(photos.error ? { photoProblem: photos.error } : {}),
  };
}

export interface BackupStatus {
  configured: boolean;
  count: number;
  /** `savedAt` is the moment the file was written. */
  latest: { file: string; date: string; savedAt: string | null; bytes: number | null; url: string | null } | null;
  error?: string;
}

export async function backupStatus(): Promise<BackupStatus> {
  const cfg = backupConfig();
  if (!cfg.ready) return { configured: false, count: 0, latest: null };
  const storage = client(cfg).storage.from(BACKUP_BUCKET);
  const listed = await storage.list('', { limit: 1000 });
  if (listed.error) {
    if (isMissingBucket(listed.error.message)) return { configured: true, count: 0, latest: null };
    return { configured: true, count: 0, latest: null, error: `Could not list backups: ${listed.error.message}` };
  }
  const files = (listed.data ?? []).filter((f) => FILE_RE.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  const last = files[files.length - 1];
  if (!last) return { configured: true, count: 0, latest: null };
  const signed = await storage.createSignedUrl(last.name, LINK_SECONDS, { download: last.name });
  const size = (last.metadata as { size?: number } | null)?.size;
  return {
    configured: true,
    count: files.length,
    latest: {
      file: last.name,
      date: last.name.slice('baelove-backup-'.length, 'baelove-backup-'.length + 10),
      savedAt: last.updated_at || last.created_at || null,
      bytes: typeof size === 'number' ? size : null,
      url: signed.error ? null : signed.data.signedUrl,
    },
  };
}

/** Links to every photo copy, for a download that holds records and photos. Links last one hour. */
export async function backupPhotoLinks(): Promise<Array<{ path: string; url: string }>> {
  const cfg = backupConfig();
  if (!cfg.ready) return [];
  const storage = client(cfg).storage;
  const paths: string[] = [];
  for (const folder of (await listFolder(storage, BACKUP_BUCKET, PHOTO_FOLDER)).folders) {
    const { files } = await listFolder(storage, BACKUP_BUCKET, `${PHOTO_FOLDER}/${folder}`);
    paths.push(...files.map((f) => `${PHOTO_FOLDER}/${folder}/${f.name}`));
  }
  if (paths.length === 0) return [];
  const signed = await storage.from(BACKUP_BUCKET).createSignedUrls(paths, LINK_SECONDS);
  if (signed.error || (signed.data ?? []).some((s) => !s.signedUrl || !s.path)) throw new Error('Could not open the photo copies.');
  return (signed.data ?? []).map((s) => ({ path: s.path as string, url: s.signedUrl as string }));
}

/** True when there is no backup yet or the newest one was saved at least `hours` ago. */
export async function isBackupDue(hours: number, now: number = Date.now()): Promise<boolean> {
  const status = await backupStatus();
  if (!status.configured || status.error) return false;
  if (!status.latest) return true;
  const age = now - Date.parse(status.latest.savedAt || `${status.latest.date}T00:00:00Z`);
  return !Number.isFinite(age) || age >= hours * 3600000;
}
