# Project operations

## Git and live deploys

The production branch is `main`. Work on a short-lived branch, push it, and open a pull request. Vercel should create a preview for the pull request; merging to `main` publishes production. Do not put credentials in Git. `.env*`, `.vercel/`, and `supabase/.temp/` are ignored.

The repository is connected to GitHub at `md-group/finante-familie` and to the Vercel project `finante-familie`. Production is served at `https://finante-familie.vercel.app`; Vercel is set to deploy `main` and provides pull request previews. The site is a static `index.html` app; no build command or output directory is needed.

## Supabase

The browser app uses the project's public anon key and reads/writes `public.transactions` and `public.app_state` through authenticated Supabase sessions. Row-level security restricts access to family accounts. Member-link permissions are also enforced by database policies and RPCs; they are not only a display control. Never put a `service_role` key in the browser or Git.

### Schema and migrations

`supabase/migrations/20261127000100_initial_family_schema.sql` is the reproducible baseline: it creates the application tables, RLS policies, functions, triggers, and Realtime publication entries. Later files apply incremental changes. Do not run the old one-off setup SQL; it has been replaced by this baseline.

For a new Supabase project:

1. Link the project and apply the migration chain with `supabase db push --remote`.
2. In Authentication settings, keep public sign-ups disabled and create the family accounts.
3. Replace the UUID placeholders in `supabase/SEED_FAMILY_MEMBERS.sql` with those accounts' Auth user IDs, then run that SQL once. User IDs are environment-specific and must not be stored in schema migrations.

The existing production database already has the baseline schema and the three later migrations, but its migration history does not yet record the baseline. After reviewing the baseline against that database, reconcile its history without re-running the DDL:

```sh
supabase migration repair --status applied 20261127000100 --remote
supabase db push --remote --dry-run
```

The repair updates migration bookkeeping only. Review the dry-run output before any subsequent `supabase db push --remote`. Future schema changes belong in new migration files; do not edit migrations already applied to a database.
Do not use `--include-all` against the existing production project before recording the baseline as applied; that would attempt to execute the initial schema migration against tables that already exist.

### Client-side sync and imports

Transaction writes and deletions are stored in a per-user browser outbox until Supabase confirms them. Where available, Web Locks serialize outbox updates and flushes across tabs; BroadcastChannel and storage events refresh other tabs. The app retries pending operations when connectivity returns. Users should keep the same browser profile until the sync status confirms completion. Browser-storage errors are surfaced in the sync status. Backup imports reject duplicate utility month/year periods; existing persisted utility data is preserved, and consumption is calculated against the nearest earlier period regardless of row order.

## Vercel

The Vercel Git connection is already active. The public Supabase URL and anon key have one source in `modules/supabase-public-config.js`, shared by the browser client and the Vercel API. The anon key is designed to be public; never put a `service_role` key in this file. Live exchange rates and crypto/stock prices use the Vercel serverless route at `/api/market-data`, which reads `TWELVE_DATA_API_KEY` from the Vercel environment. Add that variable to the Production and Preview environments in Vercel; never commit the key or expose it in `index.html`. The route requires a valid family-member session, limits upstream requests to six concurrent calls, and keeps each symbol set in function memory for five minutes. It uses Twelve Data's `/exchange_rate` endpoint for EUR/RON, USD/RON, and crypto/USD pairs, and `/price` for stock symbols. A push to `main` triggers a production deployment, and pull requests get preview deployments.

## Offline app updates

Static app files use a cache-first response with background refresh. When the shell changes, increment `CACHE_NAME` in `sw.js`; the new worker installs the shell, takes control, and open tabs show a reload button. Users can choose when to reload, so unsaved form entries are not interrupted. Keep `/sw.js` on `Cache-Control: public, max-age=0, must-revalidate` so browsers check for worker updates.

## Working loop

```sh
git switch -c codex/short-change-name
# edit files
git add <files>
git commit -m "Describe the change"
git push -u origin HEAD
```

Review the Vercel preview, then merge the pull request to publish the production site. For a small change explicitly intended for immediate release, commit and push directly to `main` only when the production deploy is intended.
