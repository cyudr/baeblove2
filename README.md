# baeblove

Companion app for pregnancy, newborn and toddler care (current focus: newborn and toddler).
A web app for logging and following a baby's care: feeds, diapers, sleep, nursing, growth,
medicine, vaccines and milestones. Several caregivers can use it at once from their own phones,
and every change shows up on the other phones within seconds. React 19 + Vite + Tailwind SPA,
Gemini-powered API routes, Supabase for data, hosted on Vercel.

> **Status:** living document · **Last checked against code:** 2026-12-19 (`main` @ `0591f88`)
> **Rule for editors:** update this guide in the same change when setup steps, environment variables or a tab's main features change (`AGENTS.md` rule 3).

## Start here

1. **Supabase:** create a project, open **SQL Editor**, paste all of
   [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. Copy the Project URL, the
   publishable key and the secret (service role) key. ([section 2](#2-set-up-supabase-the-database))
2. **Vercel:** **Add New → Project**, import this GitHub repository (settings come from
   `vercel.json`). ([section 3](#3-put-the-app-online-with-vercel))
3. **Environment variables** in Vercel (Production and Preview): `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUB_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `baepass_Key=1`, `bae_Key` (the family
   password). Optional: `VITE_GEMINI_KEY_FREE` for the AI features, push keys for reminders.
   All names are in [`.env.example`](.env.example). Then **Redeploy**. ([section 3.3](#33-environment-variables))
4. **Open the app**, enter the password, check **Settings → Data and History → History tools →
   Site diagnostics**, then add your child under **Settings → Family**. ([section 7](#7-first-start))
5. **Optional:** reminders while the app is closed ([section 4](#4-optional-reminders-while-the-app-is-closed-web-push)),
   install it on your phone ([section 7.1](#71-install-it-on-your-phone)).

To work on the code locally: `bun install`, `npx vercel env pull .env.local`, `bun run dev`
([section 6](#6-run-it-on-your-own-computer-developers)).

When an update changes `supabase/schema.sql`, run the whole file again in the SQL Editor. It only
adds what is missing and never deletes or changes existing data.

AI agents: read [`AGENTS.md`](AGENTS.md) first.

## Docs

| File | What it covers |
| :--- | :--- |
| `README.md` (this file) | Part 1: install (Supabase, Vercel, push, backups, local dev, how the database is managed in 2.6). Part 2: how to use each tab. |
| [`docs/architecture.md`](docs/architecture.md) | System structure, runtime, deployment, security, decisions (ADRs), risks. |
| [`docs/design.md`](docs/design.md) | Product, screens, design tokens, components, accessibility. |
| [`docs/data-model.md`](docs/data-model.md) | Every logged datapoint: Supabase table/column or browser key, type, and proposed data-structure improvements. |
| [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) | Rules for the AI tools that edit this repo, and how code flows from AI Studio and Claude through GitHub to Vercel. |

---

# Part 1: Install

## 1. What you need

| What | Why | Cost |
| :--- | :--- | :--- |
| A [GitHub](https://github.com) account | Holds the code. Vercel deploys from it. | Free |
| A [Supabase](https://supabase.com) account | The database, sign-in and file storage (photos, backups). | Free plan is enough |
| A [Vercel](https://vercel.com) account | Hosts the app and its small server functions. | Free (Hobby) plan is enough |
| A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) | Optional. Only for Ask Gemini, Import many logs and Optimise History. | Free key works; a paid key is used only when the free one hits its limit |
| [Bun](https://bun.sh) and [Node.js](https://nodejs.org) 20 or newer | Only to run or change the code on your own computer. | Free |

How the parts fit together:

```
Phone or computer browser ──► Vercel (the app + /api functions) ──► Gemini (AI features only)
          │                                   │
          └──────────── Supabase ◄────────────┘
         (database, sign-in, live updates, photo and backup storage)
```

## 2. Set up Supabase (the database)

### 2.1 Create the project

1. Sign in at [supabase.com](https://supabase.com) and choose **New project**.
2. Pick a name (for example `baelove`), a strong database password (keep it somewhere safe),
   and the region nearest to you (for Singapore: *Southeast Asia (Singapore)*).
3. Wait a minute or two until the project is ready.

### 2.2 Create the tables

1. In the project, open **SQL Editor** (left menu) and choose **New query**.
2. Open [`supabase/schema.sql`](supabase/schema.sql) from this repository, copy **all** of it,
   paste it into the editor and press **Run**.
3. It should finish with "Success". Open **Table Editor**: you should see 19 tables, among them
   `entries`, `growth`, `routine`, `nursing`, `sleep`, `activities`, `meals`, `health`,
   `immunisations`, `alarms`, `songs`, `appConfig`, `notes`, `active_timers`, `timer_drafts`,
   `bottle_plans`, `ai_messages`, `app_versions` and `push_subscriptions`.

What the file does, in short:

- creates every table and column the app uses;
- turns on live updates (Supabase Realtime) for them, so other phones see changes at once;
- closes the tables to the public key: only signed-in sessions can read or write (see 3.3);
- keeps a private copy of every row before it is edited or deleted (the recycle bin,
  `backup.row_history`), which only you can read, from the SQL Editor.

The file is **safe to run again** at any time. It only adds what is missing and never deletes or
changes your data. When a later update of the app adds a table or column, the pull request will
say so: run the whole file again the same way.

### 2.3 Copy the keys

Open **Project Settings → API Keys** (older projects: **Project Settings → API**) and
**Project Settings → Data API** and note:

| Supabase shows | Goes into Vercel as | Secret? |
| :--- | :--- | :--- |
| Project URL (`https://xxxx.supabase.co`) | `VITE_SUPABASE_URL` | No |
| Publishable key (`sb_publishable_...`) or the legacy `anon` key | `VITE_SUPABASE_PUB_KEY` (or `VITE_SUPABASE_ANON_KEY`) | No, it is meant for the browser |
| Secret key (`sb_secret_...`) or the legacy `service_role` key | `SUPABASE_SERVICE_ROLE_KEY` | **Yes.** Server only. Never give it a `VITE_` name. |

### 2.4 Sign-in settings

The app has two ways in. You can use either or both.

- **Site password (simplest, recommended to start).** One password for the whole family. The
  server checks it and then signs the device in to the database as one shared "family" user.
  The server creates that user by itself the first time; you do not add anything in Supabase.
- **Email and password per person (optional).** Turn it on with `VITE_REQUIRE_SIGN_IN=1` (see 3.3).
  Create each person's account yourself in Supabase under **Authentication → Users → Add user →
  Create new user**, with **Auto Confirm User** ticked. There is no sign-up form in the app.

Both need the **Email** provider, which is on by default
(**Authentication → Sign In / Providers → Email**). Leave it on.

**Close new sign-ups. Do not skip this.** Every signed-in account can read and change all records,
and the public key is inside the website, so strangers must not be able to make an account. In
**Authentication → Sign In / Providers**, under **User Signups**, turn off **Allow new users to sign
up** and **Allow anonymous sign-ins**, then save. Accounts that exist, and ones you add yourself, keep
working. **History tools → Site diagnostics** shows whether sign-ups are closed, how many accounts
there are and how old the last backup is.

### 2.5 Storage (nothing to do)

Journal photos and the daily automatic backups are kept in two private storage buckets,
`photos` and `backups`. The app's server creates them the first time they are needed.

### 2.6 How the database is managed (reference)

`supabase/schema.sql` is the single source of truth for the database. Every statement uses
`if not exists` or a guarded `do` block, so the whole file can be re-run at any time. It was
tested on a fresh Postgres 16 database and re-run on top of itself. What each table and column
holds, and proposed (not yet applied) changes, are in [`docs/data-model.md`](docs/data-model.md); proposals
there are not in `schema.sql` until the owner approves them.

| File in `supabase/` | What | When to run |
| :--- | :--- | :--- |
| `schema.sql` | Every table, column, index, access rule, Realtime setting and the recycle bin. | First setup, and after any update that changes it. Always the whole file. |
| `push-schedule.sql` | Optional every-minute job (`pg_cron` + `pg_net`) that calls `/api/push-run`. Two placeholders: your app address and `PUSH_CRON_SECRET`. | Once, after the push variables are in Vercel (section 4). |

Part 10 saves times in GMT: `logged_at`, `ended_at` and `alarm_at` hold the moment, `time_zone` the
zone the clock was in. The older `date` and `time` columns keep the clock time as typed.

Part 7 of `schema.sql` adds a short description to every table and column; they show in the
Supabase Table Editor (in a column's details).

Deploys never change the database. When a pull request adds a table or column, run the file
again; until then the app keeps working and leaves the new field out.

Not created by SQL: the private storage buckets `photos` and `backups` (made by `api/photos.ts`
and `api/_backup.ts`) and the shared "family" sign-in user (`api/_familySession.ts`). The server
creates each the first time it is needed.

There is deliberately no `supabase/migrations/` folder: Google AI Studio edits `schema.sql`
directly, and a second schema source would drift. If the project later adopts the Supabase CLI,
generate the first migration from the live database at that point.

**Who can reach the data.** The public key on its own reaches no table:
`sync_app_table_access()` in `schema.sql` gives every app table to signed-in sessions
(`authenticated`) only. A device gets a session through the site password (`/api/login`, which
needs `SUPABASE_SERVICE_ROLE_KEY` on the server) or through email sign-in (2.4). Site diagnostics
shows "Family database sign-in" and "Database sign-in on this device". To reopen the tables to the
public key in an emergency, run `close-database-undo.sql` (kept with the owner's December 2026
audit files, not in this repository) in the SQL Editor.

**Recycle bin.** The app's own **Recently deleted** (section 8) covers the last three days. For anything older, part 4 of `schema.sql` copies every row to the private table
`backup.row_history` before it is edited or deleted (all public tables except
`push_subscriptions` and `active_timers`). Only the SQL Editor can read it. Example:

```sql
select changed_at, operation, old_row from backup.row_history
where table_name = 'routine' order by changed_at desc limit 20;
```

## 3. Put the app online with Vercel

### 3.1 Get the code into your GitHub

If you are not the owner of `cyudr/baeblove2`, fork or copy the repository into your own GitHub
account first.

### 3.2 Create the Vercel project

1. Sign in at [vercel.com](https://vercel.com) with GitHub and choose **Add New → Project**.
2. Import the repository. Vercel reads `vercel.json` and picks the right settings
   (framework *Vite*, build `vite build`, output `dist`). Do not change them.
3. Before the first deploy, add the environment variables below (you can also add them later
   and then redeploy).

### 3.3 Environment variables

Add them in **Vercel → Project → Settings → Environment Variables**, for **Production** and
**Preview**. Names are also listed, with one-line notes, in [`.env.example`](.env.example).

**Needed for the app to work**

| Name | Value |
| :--- | :--- |
| `VITE_SUPABASE_URL` | Project URL from 2.3. |
| `VITE_SUPABASE_PUB_KEY` | Publishable key from 2.3 (or set `VITE_SUPABASE_ANON_KEY` to the legacy anon key). |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key from 2.3. Without it, devices that use the site password get no database session and the app opens **with no data**. |
| `baepass_Key` | `1` to ask for the site password before the app opens. |
| `bae_Key` | The site password. You can add more passwords as further variables whose names start with `bae_Key` (for example `bae_Key_Admin`). They are checked on the server only and never reach the browser. |

**Optional**

| Name | Value | Turns on |
| :--- | :--- | :--- |
| `VITE_GEMINI_KEY_FREE` | Gemini key from Google AI Studio. | Ask Gemini, Import many logs, Optimise History. Tried first. |
| `VITE_GEMINI_KEY` or `GEMINI_API_KEY` | A paid Gemini key. | Used only when the free key hits its limit. |
| `GEMINI_MODEL` | A model id, for example `gemini-3.1-flash-lite`. | Changes the default model. |
| `VITE_REQUIRE_SIGN_IN` | `1` | Email sign-in screen, with the site password offered below it. Set it only after the accounts exist (2.4). |
| `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Push key pair and a contact (`mailto:you@example.com`). | Reminders that arrive while the app is closed (see 4). |
| `PUSH_CRON_SECRET` | Any long random text. | Lets the scheduler call `/api/push-run`; also forces a backup from `/api/backup-run`. |
| `PUSH_TIMEZONE` | For example `Asia/Singapore`. | Time zone for push reminder times while Settings → Time zone is Automatic. A zone picked in Settings wins. |
| `BAEBLOVE_MCP_SECRET` | Long random text, at least 24 characters. | The read-only Claude connector (see 5b). |
| `BAEBLOVE_LOG_KEY` | Long random text, at least 24 characters. Not the same as any other key. | Voice logging from an iPhone (see 5c). |

Despite the `VITE_` in their names, the Gemini keys are secrets: only the server reads them.

**For developers: which code reads each variable.** "Public" means Vite puts it in the JavaScript
every visitor downloads; everything else stays on the server.

| Variable | Read by | Exposure | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | `src/lib/supabase.ts`, `api/_push.ts` | **Public** (bundled) | Supabase project URL, normalised to its origin. |
| `VITE_SUPABASE_PUB_KEY` / `VITE_SUPABASE_ANON_KEY` | `src/lib/supabase.ts`, `api/_familySession.ts` | **Public** (bundled) | Publishable/anon key. Reaches no table on its own (`docs/architecture.md` §8.5). |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/_push.ts` (photos, backups, push, family session) | Server only | Service role key. Without it the site-password path gets no database session. |
| `baepass_Key` | `vite.config.ts` → `__BAEPASS_KEY__` | **Public** (bundled) | `1` turns on the site password screen. |
| `bae_Key*` | `api/_siteAuth.ts` | Server only | Site passwords, checked by `/api/login`. `vite.config.ts` keeps them out of the bundle. |
| `VITE_REQUIRE_SIGN_IN` | `src/` | **Public** (bundled) | `1` shows the email sign-in screen. |
| `VITE_GEMINI_KEY_FREE`, `VITE_GEMINI_KEY`, `GEMINI_API_KEY` | `api/_geminiKeys.ts` | Server only *(despite the prefix)* | Gemini keys. |
| `GEMINI_MODEL` | `api/gemini.ts`, `api/health.ts` | Server only | Default model id. |
| `VITE_VAPID_PUBLIC_KEY` | `src/lib/pushClient.ts`, `api/_push.ts` | **Public** (bundled) | Web push public key. |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `api/_push.ts` | Server only | Web push signing key and contact. |
| `PUSH_CRON_SECRET`, `PUSH_TIMEZONE` | `api/push-run.ts`, `api/backup-run.ts` | Server only | Scheduler secret; time zone for reminder times. |
| `BAEBLOVE_MCP_SECRET` | `api/_mcpAuth.ts` | Server only | Key typed once when connecting Claude; also signs the connector's tokens. |
| `BAEBLOVE_LOG_KEY` | `api/quick-add.ts` | Server only | Key kept in the iPhone shortcut; can only add a diaper or a bottle. |
| `APP_URL`, `DISABLE_HMR`, `PORT` | AI Studio / `server.ts` / `vite.config.ts` | Server/build | AI Studio runtime settings. |

After adding or changing a variable, redeploy: **Deployments → … on the latest → Redeploy**.

### 3.4 Check it works

1. Open the address Vercel gives you (for example `https://baelove.vercel.app`).
2. Enter the site password.
3. Go to **Settings → Data and History → History tools → Site diagnostics**. It shows which
   settings are present and compares your database with `schema.sql`. Every table should be
   "OK". If a column is missing it gives you the SQL to add it.

### 3.5 Other Vercel settings worth checking

| Where in Vercel | Setting | Why |
| :--- | :--- | :--- |
| **Settings → Git** | Production branch: `main` | Every push to `main` goes live. Other branches (for example `claude/*` pull requests) get their own preview address and do not touch the live app. |
| **Settings → Functions** | Function region: the one nearest your Supabase region (Singapore: `sin1`) | The `/api` functions talk to Supabase; nearby is faster. |
| **Settings → Domains** | Add your own domain if you have one | Optional. The free `*.vercel.app` address works fine. If you change the address, update it in `supabase/push-schedule.sql` too (section 4). |
| **Settings → Deployment Protection** | Vercel Authentication on previews (default) | Preview addresses ask for a Vercel sign-in. Leave it on: previews use the same database as the live app. |
| **Settings → Cron Jobs** | `/api/backup-run`, daily | Comes from `vercel.json`; nothing to set. Shows when it last ran. |
| **Deployments** | Build logs, Redeploy, Promote, Instant Rollback | If a deploy breaks the app, open an earlier deployment and choose **Instant Rollback**. |
| **Logs** | Function logs | Errors from `/api/*` (login, Gemini, push, backups) show here. |

The free Hobby plan is enough for one family. It allows one run per day for cron jobs, and the
daily backup fits within that. `/api/optimize-history` may run up to 60 seconds (set in
`vercel.json`).

From now on every push to the `main` branch deploys automatically, and every other branch gets
its own preview address.

## 4. Optional: reminders while the app is closed (web push)

Reminders always ring while the app is open. To also get them when it is closed:

1. Make a push key pair on your computer: `npx web-push generate-vapid-keys`.
2. In Vercel, set `VITE_VAPID_PUBLIC_KEY` (public key), `VAPID_PRIVATE_KEY` (private key),
   `VAPID_SUBJECT` (`mailto:` plus your email), `PUSH_CRON_SECRET` (any long random text) and,
   if you like, `PUSH_TIMEZONE`. Redeploy.
3. In Supabase, open the SQL Editor, paste [`supabase/push-schedule.sql`](supabase/push-schedule.sql),
   replace `YOUR-APP-ADDRESS` and `YOUR-CRON-SECRET` with your own values, and run it. It adds one
   scheduled job that calls the app once a minute. It changes no table.
4. On each phone, open **Settings → Reminders** and switch on reminders when the app is closed.
   On an iPhone this only works after the app is added to the Home Screen (see 7.1).

## 5. Optional: daily automatic backup

`vercel.json` already asks Vercel to call `/api/backup-run` every day at 18:00 UTC
(02:00 in Singapore). With `SUPABASE_SERVICE_ROLE_KEY` set, it saves a compressed copy of
every table into the private `backups` bucket and keeps the newest 60, plus the first one of every month.
Journal photos are copied there too, and stay when a photo is deleted in the app. Download the
latest or make one now under **Settings → Reports & backup**. The files sit in the same Supabase
project as the records, so download one now and then and keep it somewhere else.

## 5b. Optional: ask Claude about your data (connector)

The app can act as a **read-only connector** for Claude, so you can ask things like "how did feeds
go this week?" in any Claude chat with your own Claude plan. Claude can look at records (feeds,
diapers, sleep, nursing, growth, medicine, meals, vaccines, milestones, journal notes, reminders,
timers, lullabies, Ask Gemini chats, settings: everything the app loads from the database) and can never add, change or delete one.

1. In Vercel, set `BAEBLOVE_MCP_SECRET` to a long random text (24 characters or more) and redeploy.
2. In Claude on the web, open **Customize → Connectors → Add custom connector**. Name: `baeblove`.
   Address: `https://YOUR-APP-ADDRESS/api/mcp`. Leave the OAuth client fields empty and choose **Add**.
3. Choose **Connect**. A baeblove page opens: paste the value of `BAEBLOVE_MCP_SECRET` there.
4. In a chat, check that the connector is on (**+ → Connectors**) and ask. It also works in the
   Claude phone app after this.

What Claude reads becomes part of that chat. To disconnect everything, change or remove
`BAEBLOVE_MCP_SECRET` and redeploy; the connector then asks for the new key. Previews on Vercel ask
for a Vercel sign-in, so use the live address. Code: `api/mcp.ts`, `api/_mcpAuth.ts` (sign-in),
`api/_mcpData.ts` (reading), `api/_mcpTools.ts` (what Claude can ask).

## 5c. Optional: log by voice on an iPhone

Say "Hey Siri, wet diaper" and it is saved, without opening the app. The key can only **add** a diaper
or a bottle; it cannot edit or delete, and the answer only repeats what was just saved.

1. In Vercel, set `BAEBLOVE_LOG_KEY` to a long random text (24 characters or more) and redeploy.
2. In the iPhone's **Shortcuts** app, make a new shortcut and add **Get Contents of URL**.
   Address: `https://YOUR-APP-ADDRESS/api/quick-add`. Method: POST. Header: `x-log-key` with the key.
   Request body: JSON, with the text field `say` set to `wet diaper` and, if you like, `by` set to `Mum`.
3. Add **Get Dictionary Value** for `message`, then **Speak Text**, so Siri says what was saved.
4. Name the shortcut "Wet diaper": the name is what you say to Siri.

For bottles, put **Dictate Text** first and use its result for `say`. It understands wet, dirty or mixed
diapers, "90 formula", "60 breast milk and 30 formula", and "20 minutes ago". Anything unclear is not
saved, and Siri says so. The entry goes to the child open in the app, with the remark "Added by voice".
Anyone with the key can add entries: to stop it, change or remove the key and redeploy.

## 6. Run it on your own computer (developers)

```bash
git clone https://github.com/cyudr/baeblove2.git
cd baeblove2
bun install                       # the lockfile is bun.lock; do not use npm install
npx vercel link                   # once, pick the existing Vercel project
npx vercel env pull .env.local    # copies the environment variables (file is git-ignored)
bun run dev                       # http://localhost:3000 (app and /api routes together)
```

Without Vercel, copy `.env.example` to `.env.local` and fill in the values by hand.

Checks (the same run on every pull request):

```bash
npx tsc --noEmit      # type check (also: bun run lint)
npx vitest run        # unit tests in tests/ (also: bun run test)
npx vite build        # production build (also: bun run build)
```

Rules for changing the code, for people and AI tools alike, are in [`AGENTS.md`](AGENTS.md), including
where each kind of code goes and how versions and upgrades are handled. Which build a phone
runs is shown in Settings as "Version 1.4.2 · built <date>": the first
number goes up for a big change, the second for a new feature, the third for a fix. An open app checks for a new
version when it starts, is opened again or comes back online, and every 5 minutes. It reloads itself when it has just
been opened or was left alone for a minute, never while a form is open or a song plays. Every version, with its time
and what changed, is kept in the `app_versions` table.
Google AI Studio can also edit this app: it commits to `main`, and needs the same variables
under **AI Studio → Settings → Secrets**.

---

# Part 2: Use

## 7. First start

### 7.1 Install it on your phone

baeblove works in any browser, but it is nicer as an installed app (full screen, own icon):

- **Android / Chrome, and computers:** tap **Install app** at the top right of the Overview, or
  use the browser menu → *Install app*.
- **iPhone / iPad:** open the address in Safari, tap **Share → Add to Home Screen**.

On Android, press and hold the installed icon for **Feed, Diaper, Sleep** and **Fussy**. The same
links work anywhere: add `/?log=feed` to the address (also `diaper`, `sleep`, `fussy`, `medicine`, `bath`,
`activity`, `latch`, `pump`, `weight`, `temperature`, `note`). An iPhone has no such menu for web apps.

The installed icon shows a number while a feed or a daily medicine is due (on an iPhone only when
notifications are allowed). The app works it out while it is open; when it is closed, a reminder
that arrives (section 4) puts a 1 there.

### 7.2 Add your child

1. Open **Settings** (gear at the top) → **Family**.
2. Add a profile: name, baby or pregnancy, birth date (or due date), sex. The icon defaults to the
   Chinese zodiac animal of the birth date; tap it to pick another.
3. Under the profile, set the **feeding stage**: Milk only, Milk and meals, or Meals only. It
   decides what the Feed form, Records and charts offer. The meal cards wait until about 4 months or
   the first logged meal; **Show them now** brings them earlier.
4. Still under Family, check the **caregivers** list (Mum and Dad by default) and add others,
   such as a grandparent or helper.

With several children, switch between them from the name at the top of the screen.

### 7.3 Share it with the family

Give the other caregivers the address and the site password (or, with email sign-in, create
their accounts as in 2.4). Each phone then sees the same records, running timers and plans.

## 8. The tabs

The bar at the bottom has three tabs, and two of them have sub tabs under their title:

| Tab | Sub tabs |
| --- | --- |
| **Overview** | none |
| **Rhythms** | Routine, Nursing |
| **Growth** | Measures, Health, This stage, Milestones, Journal (a pregnancy: Scans, This stage, Pregnancy Hub, Journal) |

A tab opens on the sub tab you used last.

The round **+** button at the bottom right logs anything from any tab.

**Recently deleted.** A deleted record and a cancelled timer are kept for three days, under **Recently
deleted** at the bottom of the list they came from (Routine, Growth and Nursing Records, the Journal, Milestones,
Lullabies, Reminders; Data and History has every deleted record). It shows only when there is something to
put back. **Restore** brings a record back as it was, with what was deleted along with it.

**Resume a timer.** The play button on a sleep, bath, activity, fussy spell, timed feed, latch or pump from the
last 24 hours runs its timer again; deleted records and cancelled timers have **Resume** too. Sleep, bath,
activity and fussy timers go on from their original start; feed, latch and pump timers go on from
the minutes already counted. Finishing changes that same record. Cancelling leaves it as it was.

### Overview
The green card shows whether the baby is asleep or awake and for how long, with **Woke up** or **Fell asleep**, and beside it the next
feed (time and amount): tap either one to log it. While that card is on screen the floating Asleep button is hidden.
Below it: milk so far against the daily target and
against what is usual by this time of day (middle of the last 7 days), as a ring that fills towards the target (each piece is one feed with its time beside it, dashed pieces are today's projected feeds, tap a piece for details; the small line on it is the usual amount), the latest weight, a daily
medicine until its dose is logged, the next medicine dose allowed, **Day at a glance** with feeds, diapers, sleep and medicine for each day, the time of each feed and today's projected feeds as dashed rings (scroll sideways or use the arrows for earlier days, **Today** comes back, pinch to zoom, tap a mark for details, **Rhythms** opens the Rhythm charts card),
and small cards that open each tab, two by two, each with a small drawing of its own records (a drop for each diaper, today's sleep on a 24-hour dial, the last 7 days of nursing and meals, a ruler, the skills seen so far, the reminder's clock or calendar day), with **Measures due** when length or head size has waited about 4 weeks (longer after the first year). Tap the words under the day number (by default "3 months 26
days of loving you") to write your own; `{age}` stands for the age. Each child keeps their own words.

**Reports** at the bottom (also in Settings, Reports & backup) opens the **daily** and the **weekly**
report. Daily opens on yesterday: totals against what is usual (middle of the 7 days before), a
timeline, every feed, sleep, diapers, meals, medicine, measurements and notes. Weekly opens on the last
full week (the running week on its last day): averages per day against the week before, a bar for each
day (tap one for its daily report), the weight change and medicine doses. Fever, reactions and
unusual stool colours come first. The arrows go to other days and weeks. **Share as text** sends it
to another caregiver; **Print or PDF** prints the report alone. Items that were not logged are said to be
not logged, never counted as zero.

**Worth checking** shows only when the last 24 hours differ from the baby's own usual (first year): less milk
than usual, fewer wet diapers, watery stool, a pale, red or black stool, or a fever, with what to do. The x hides
it until the next day, or until something new turns up.

### Rhythms: Routine
Daily care.
- **Log tiles:** Feed, Diaper, Sleep, Medicine. A feed can be Milk, Meal or Both.
  The Feed tile, here and on Overview, starts the feed timer
  and shows it on the **Feed in progress** card. **Finish** there opens the form to enter the amount and
  save; **Cancel** stops the timer and saves nothing. To type a feed in without timing it, use
  Feed in the + menu or **Log feed** on the Milk intake card. A feed finished within a minute has no duration. The form can also log a diaper change and any medicine given with the
  feed (folded until you open it). The diaper has its own time, **Changed at**, which follows the feed's time until you change it. When
  editing a feed saved with a diaper, **Remove diaper, keep the feed** takes only the diaper off. The
  **EBM / Formula / Both** tabs in the milk part show one amount or both; a new feed opens on what
  the last milk feed had, and a hidden amount is not saved. Within 40 minutes of a small first bottle,
  the suggested button is the **rest of this feed**. Repeat last and Edit last sit
  under the tiles. Every Sleep button (the tile here and on Overview, the Sleep chip in a log form
  and Sleep in the + menu) starts a sleep, or opens Woke up while one runs; log a past sleep with
  **Log an activity**, whose form switches between Sleep, Bath and Activity at the top.
  A diaper with stool can also say how it was: **watery, loose, soft, firm or hard**. EBM comes out of
  the stash by itself, oldest bottle first, unless you pick a bottle or **Not from stash**. The forms point out
  times that cannot both be right (a feed that would end in the future, a sleep over a bath or feed), with one tap to correct them.
- **Next feed:** suggested amount and time, learnt from the baby's own rhythm, weight and recent
  diapers. At night, when the gaps between feeds vary by hours, it shows a range such as 04:00 to 06:45
  and is due only after the range ends. Tap it to change its time or amount, or skip it (the same pop-up as the next feed on
  the Milk intake bar). While a feed is timed the card shows its clock with **Pause** and
  **Finish**, which stops the clock and opens the feed to check the amount and save.
- **Milk intake:** today's total against the target range (weight × mL per kg per day), a
  sideways-scrolling timeline of past days and tomorrow's plan. It opens on today, and shows today again when you come back to the app after five minutes or more. The plan can hold more feeds than
  your feeds per day when hours or milk are left. Each bottle shows in the colour of its own milk, green for EBM and
  amber for formula (a bottle with both shows both). A breastfeed logged in Routine shows as a **violet slice** with a
  baby icon, and its time and minutes next to it, in between the bottles: it counts as a feed and moves the next feed time (switch this off under
  **Formula**, **Count a breastfeed towards the next feed time**, to time it from the last bottle), but has no
  millilitres, so a longer breastfeed gets a wider slice. Under the bar are the EBM and
  formula in mL, then the gap to the target and the day's breastfeed total, such as Breastfeed 1 h 10 min. **Log feed** logs a feed
  that was given, on the day in view. Tap a feed to edit it; tap a
  planned feed to change or skip it, or to log it once given. The **+** (**Plan feed**) under the bar, or a tap on an empty part of
  today's or tomorrow's bar, adds an extra planned feed. The suggested feed times adjust around every feed you move or add, also the first and last of the day, and keep your baby's usual gap for each time of day. The formula behind the numbers is in the **How it works**
  tab of its pop-up.
- **Feed plan** (only when needed): when your feeds a day and largest feed cannot reach the recommended amount, it says so
  and offers more feeds, a larger maximum, or **Keep my limits** (asked again after 0.5 kg). Ask your doctor before raising a baby's milk.
- **Activity:** Sleep, Bath, Activity and Fussy timers and logs. **Fussy** in the + menu starts at once; while it runs, a
  quick check from your records lists the last feed, time awake, last diaper and stool, and when medicine is next allowed.
  **Calm now** saves it. After two weeks of logs it shows the usual time of day. The Activity sub tab adds up today's tummy time beside the AAP's daily range, and **+5 min** adds the few minutes just done. Logging a feed or diaper while a sleep timer runs asks whether the baby woke then. A timer keeps running if you close the
  app and shows on the other phones. If your sleeping baby changes place, tap **Moved**, pick the new
  place and the time (now, or earlier if you log it late) and confirm: each place keeps its own record, and together they count as one nap. After 4 hours
  without a logged sleep the card says so, with **Add sleep** to fill it in. **Fill in** lists the long gaps of the last two
  weeks with the quiet times between feeds and diapers; say Asleep, Awake or Do not know for each, and only what you save is added. The Sleep sub tab also shows the usual daytime awake
  time (the middle half of the last two weeks) and the longest stretch of each night; neither predicts the next nap. **Finish later** keeps an unfinished log to complete later.
- **Meals** (from the milk-and-meals stage), **Medicine** (doses, when the next one is allowed,
  courses, including only-when-needed courses with a most-doses-in-24-hours limit, and **Past courses** with the doses given in each), **Rhythm charts** (day timeline, with today's projected feeds as dashed rings, where feeds counted as the same feed are one dot that lists each of them with its own edit and breastfeeds are violet, and daily, weekly, monthly charts, **Align** lines up the time of day of the rhythms you choose by date, day number or day of the week, with a shape and colour for each rhythm (key under the chart), the rhythm switched on last on top and diapers as all or stool only, pinch to zoom, Feed always shows milk as a moving 24-hour total, and Both adds solid food the same way (a feed's milk is spread over its duration) with stool as coloured vertical lines; tap a point and the
  pencil to edit that record) and **Records** (everything in one list, filtered by kind and
  caregiver).

### Rhythms: Nursing
Pumping and latching. Live timers for left and right with Pause, Resume and Finish (tap **Started** to
set when it really began, and the minutes follow), a guided power pump, the pump schedule and
daily goal (**Schedule** can count a latch towards the next pump time). The card at the top always leads with the next recommended pump, over a line of today with pumps, latches and the pumps still planned. Goals follow your last 7 days until you type your own. **Insights** also
shows latching minutes a day against the week before. The tab keeps the **milk stash**: bags and bottles with where they are kept, how long they stay
good (CDC/AAP guidance). Small pumps can join the open **fridge bottle**, which keeps the date of its
oldest milk, or make a new one. Expired milk is not counted and waits under **Show**, where one button
discards it all (the feed form never offers it). There is also moving and thawing, and a "bottles for tomorrow" plan. Correcting a pump also corrects its
unused bottle, and a timer that was never saved is shown until you save or clear it. A night mode dims
the screen during night feeds. A latch, or milk fed fresh, can also be logged as a feed in Routine; edit
the session to add that feed later or take it out again. Deleting the session deletes that feed too.
On the latch form, **Weigh before and after** turns two weights (same clothes and diaper) into an estimate
of the milk taken, about 1 mL for each gram. It goes into the remark and, with "Also log in Routine", into the day's milk.
The weight before stays on that phone for 3 hours, until after the latch. For past pumps, **Add several
past pumps at once** on the pump form is one list with one Save.

### Growth: Measures and Health
**Measures** has weight, length, head size and temperature, with the charts and Records. **Health** has the Vaccines card and the
questions for the doctor. Both have log tiles for Measure, Vaccine and Visit (paediatric
check-up). Measure takes the scale reading (raw weight) and the clothes weight (grams by default,
tap the unit to use kg), and saves the baby's weight as raw minus clothes; all three are kept in
the database. Length and temperature open from their chips in the same form,
and a diaper change can be logged with it (it counts in Routine like any other diaper). When you
edit a record, the bin next to its diaper removes only the diaper. The growth chart shows WHO 2006 or Singapore percentiles with a smoothed trend and a
projection; pinch to zoom, tap to inspect. Under it, the growth velocity chart shows how fast the baby grows: weight in g/day,
length and head size in cm/month, as logged (x), fitted (line) and against the median. The gain in g/day, on Growth and on Overview, is
how much the smoothed weight changed over the last 14 days (change the days in the formulas pop-up), so
one odd weigh-in hardly moves it. The weight projection also follows the trend of the
fitted weight over the last month, and the shaded range around it shows where about 2 in 3
weigh-ins are expected, judged by how well earlier ones could be predicted; pick another window, or turn it off, under Projection
follows in the chart settings (saved for all devices). The Vaccines card follows the Singapore national
schedule, one foldable row per stage with the next stage open;
past stages, and stages more than 6 months away, are each folded together in one row, and the card itself opens folded. Add your own vaccines to any stage
and tag each dose Required, Recommended or Optional; optional doses do not hold back the next stage.
**Questions for the doctor** keeps a question from the moment it comes up. The Visit form lists the open
ones with room for the answer, which is saved in the visit notes; an empty one stays for the next visit.

### Growth: This stage, Milestones and Journal
**This stage:** what to expect now, with guidance from AAP, CDC and WHO and the Singapore Child
Health Booklet. **Skills to look for** (here and under Milestones) is one list from the CDC and the
Singapore booklet: skills not seen yet come first, nearest age on top. Tap + when you see one; it is
saved with today's date, and tapping it changes the date or adds a note or photo. A skill whose usual
age has passed is listed apart, to mention at a checkup. The Overview shows the next skill.
Under the list is one play idea for the day, for a skill not seen yet; **Start** runs the Activity timer.
**Milestones:** the full list, your own milestones, and activities by age. **Journal:** notes and
wishes, with photos.
**Leap calendar** (folded, only for the current stage) shows the weeks in which some babies are said to be fussier, how
weak the evidence for each is, and what the studies found. It counts from the due date once you add it on the card,
and compares the calendar with your own fussy logs when there are enough. It sends no alerts and predicts nothing.

### Settings
- **Family:** children, caregivers, feeding stage, spreadsheet export per child.
- **Data and History:** every record in one place, with History tools: Import many logs (from a
  spreadsheet or text, read by Gemini), Optimise History (Gemini suggests tidy-ups that you approve
  one by one) and Site diagnostics.
- **Reports & backup:** growth standard and chart settings, reports, full backup and restore,
  automatic backups.
- **Check records:** logs that look like a slip, found by fixed rules: a weigh-in whose remark gives other weights, two
  pumps at the same minute, sleeps that overlap, breastfeeds not marked as one. Each shows the old and the new value;
  nothing changes until you save, **Undo** takes it back, and **This is right** stops it from being asked again.
- **Reminders:** feed, pump and medicine reminders with sounds, repeat, quiet hours and push.
- **Lullabies:** up to 30 songs (YouTube, Spotify, SoundCloud, audio links), each with up to 5
  labels such as Bedtime or Piano. Loop one song, all songs, or only the songs that have all (or
  any) of the labels you pick. Sleep timer, speed from 0.5x to 2x, shuffle and volume per song.
  To add labels, tap the pencil next to a song. The app opens with the last saved song and
  loop. Once you press play, the song, loop, shuffle and sleep timer belong to that device until the
  app is opened again; the song list, speed and mute stay shared.
- **Day, units & display:** for the whole family, the time zone, when the day, the night and the week start,
  and when the daily totals start again. The night
  decides nap or night sleep, the night band in the rhythm charts, the pump gap at night, the next feed time
  and the automatic theme; quiet hours can follow it too. The week start is used in the weekly
  charts. **Daily totals start at** is midnight unless you change it, and is separate from day and
  night: at 7 AM, a feed at 3 AM counts on the day before in every total, feed plan, forecast and
  chart day, while the record keeps its real date and time. **Count feeds as one within** (30 minutes
  unless you change it) sets how close small feeds must be to count as the same feed. **Time zone** is automatic (each device
  uses its own) or one zone picked for every device; older records are then shown in that zone too.
  Metric or imperial, light, dark or automatic theme, text and chart size and auto-reload are saved
  for all your devices; sizes are kept apart for phones, tablets and computers.
- **Privacy & lock:** lock the app on this device, sign out.

## 9. Good to know

- **Deleting** a record always asks first. Even after that, the database keeps a private copy of
  the old row (2.2), so a mistake can be undone from the SQL Editor.
- **Weak signal?** Each card fills as soon as its own records are in. What did not come in is asked again by
  itself until it does, and a strip at the bottom says so; "Try now" asks straight away.
- **No signal?** Logs made offline are kept on the phone and sent when it is back online, without
  creating duplicates.
- **Ask Gemini** (the round button on each tab) answers questions using your recent records.
  It gives information, not medical advice: talk to your paediatrician about health concerns.
- **Lullabies and YouTube's rules.** YouTube songs play with the video hidden, which YouTube's
  [developer policies](https://developers.google.com/youtube/terms/developer-policies) do not
  allow, so YouTube could limit playback in the app. This is a known choice by the owner (details:
  `docs/architecture.md` §11, R10). For audio file links, use only recordings you own or may play.

## 10. When something is wrong

| What you see | What to do |
| :--- | :--- |
| The app opens but shows no records | Check that `SUPABASE_SERVICE_ROLE_KEY`, `baepass_Key=1` and `bae_Key` are set in Vercel, redeploy, then **Lock now** in Settings → Privacy & lock and enter the password again. |
| "The … table is not in Supabase yet" | Run `supabase/schema.sql` again (2.2). |
| A save fails with a column error, or Site diagnostics shows a missing column | Run `supabase/schema.sql` again, or the SQL that Site diagnostics shows. |
| "Song saved, but not its labels" | Run `supabase/schema.sql` again (it adds the `labels` column in part 8). |
| Ask Gemini says it is not set up | Add `VITE_GEMINI_KEY_FREE` in Vercel and redeploy. |
| Push reminders do not arrive | Check the four push variables, that `push-schedule.sql` ran with your own address and secret, that reminders are switched on on that phone, and on iPhone that the app was opened from the Home Screen. |
| Changed a variable but nothing changed | Redeploy in Vercel: variables are read when the app is built. |
