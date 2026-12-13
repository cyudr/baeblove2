# Supabase

`schema.sql` is the single source of truth for the database. It is **idempotent**: every
statement uses `if not exists` / guarded `do` blocks, so it is safe to re-run in full.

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
