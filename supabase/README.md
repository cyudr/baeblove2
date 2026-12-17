# Supabase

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
emergency, run `close-database-undo.sql` (kept with the audit files) in the SQL Editor.
