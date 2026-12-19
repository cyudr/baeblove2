# Supabase

First-time setup of a new project, step by step: [`../INSTALL-AND-USE.md`](../INSTALL-AND-USE.md) §2.

`schema.sql` is the single source of truth for the database. It is **idempotent**: every
statement uses `if not exists` / guarded `do` blocks, so it is safe to re-run in full.

What each table and column holds, which data is still kept only in the browser, and
proposed (not yet applied) schema improvements are documented in
[`../data-model.md`](../data-model.md). Proposals there are **not** in `schema.sql` until the
owner approves them.

## Applying changes

1. Open Supabase Dashboard → SQL Editor.
2. Paste the whole of `schema.sql` and run it. Existing tables and data are kept; new
   tables, columns, realtime publications and policies are added.

The same steps set up a **new, empty project** (tested on a fresh Postgres 16 database, and
re-run on top of itself). The full first-time setup, keys and Vercel variables included, is in
[`../INSTALL-AND-USE.md`](../INSTALL-AND-USE.md).

Deploys never change the database. When a pull request adds a table or column, run the file
again; until then the app keeps working and leaves the new field out.

## Files here

| File | What | When to run |
| :--- | :--- | :--- |
| `schema.sql` | Every table, column, index, access rule, Realtime setting and the recycle bin. | First setup, and after any update that changes it. Always the whole file. |
| `push-schedule.sql` | Optional every-minute job (`pg_cron` + `pg_net`) that calls `/api/push-run` for reminders while the app is closed. Has two placeholders: your app address and `PUSH_CRON_SECRET`. | Once, after the push variables are in Vercel. |

Not created by SQL: the private storage buckets `photos` (Journal photos) and `backups` (weekly
automatic backups) are made by the server (`api/photos.ts`, `api/_backup.ts`) the first time
they are needed, and so is the shared "family" sign-in user (`api/_familySession.ts`).

We deliberately don't use timestamped `supabase/migrations/` files yet: Google AI Studio
edits `schema.sql` directly, and a second schema source would drift. If the project later
adopts the Supabase CLI (`supabase db diff`, GitHub integration), generate the initial
migration from the live database at that point.

## Keys

The browser uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or the newer
publishable key, `VITE_SUPABASE_PUB_KEY`). Both are public by design; Row Level Security
policies in `schema.sql` decide what they can do. Never put the `service_role` / secret
key in a `VITE_*` variable.

## Who can reach the data (since December 2026)

The public key on its own reaches **no table**. `sync_app_table_access()` in `schema.sql`
gives every app table to signed-in sessions (`authenticated`) only. A device gets a session
in one of two ways:

- **Site password:** `/api/login` checks the password on the server and returns a session of
  one shared "family" user (`api/_familySession.ts`). The server creates that user by itself
  with `SUPABASE_SERVICE_ROLE_KEY`; there is nothing to set up.
- **Email sign-in** (`VITE_REQUIRE_SIGN_IN=1`): the person's own Supabase Auth account.

So a deployment needs `SUPABASE_SERVICE_ROLE_KEY` on the server (Vercel, or AI Studio
Secrets) for the site password way in to work. Without it, and without an email sign-in, the
app opens but shows no data.

Site diagnostics (Settings, Data and History, History tools) shows "Family database
sign-in" and "Database sign-in on this device". To reopen the tables to the public key in an
emergency, run `close-database-undo.sql` (kept with the owner's December 2026 audit files, not in
this repository) in the SQL Editor.

## Recycle bin

Part 4 of `schema.sql` copies every row to the private table `backup.row_history` before it is
edited or deleted (all public tables except `push_subscriptions` and `active_timers`). Only the
SQL Editor can read it; the app and the browser keys cannot. Example:

```sql
select changed_at, operation, old_row from backup.row_history
where table_name = 'routine' order by changed_at desc limit 20;
```
