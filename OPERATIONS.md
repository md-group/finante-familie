# Project operations

## Git and live deploys

The production branch is `main`. Work on a short-lived branch, push it, and open a pull request. Vercel should create a preview for the pull request; merging to `main` publishes production. Do not put credentials in Git. `.env*`, `.vercel/`, and `supabase/.temp/` are ignored.

The repository is connected to GitHub at `md-group/finante-familie` and to the Vercel project `finante-familie`. Production is served at `https://finante-familie.vercel.app`; Vercel is set to deploy `main` and provides pull request previews. The site is a static `index.html` app; no build command or output directory is needed.

## Supabase

The browser app uses the project's public anon key and directly reads and writes `public.transactions` and `public.app_state`. Both tables have RLS enabled, but their current policies allow all operations to the `public` role. Since the anon key is embedded in the app, the database is effectively open to anyone who can reach the API. Member-link permissions are enforced only in the browser. This is not private per-user authorization. Never put a `service_role` key in the browser or Git.

The live project currently has no migration history. Its `transactions` and `app_state` tables are in the `supabase_realtime` publication. The Supabase CLI project link is set in `supabase/config.toml`. Install the CLI, then capture the live schema as the initial migration:

```sh
supabase login
supabase link --project-ref mhewhrvnimstlgwssxej
supabase db pull
```

Review the generated migration and policies before committing. Future schema changes belong in migrations and can be applied with `supabase db push`. Do not replace the broad policies until the app has an authenticated family access flow: removing them now would break synchronization, while keeping them means financial data is accessible through the public API. The member-link UI is not a security boundary.

## Vercel

The Vercel Git connection is already active. Supabase client values are currently in the frontend. Live exchange rates and crypto/stock prices use the Vercel serverless route at `/api/market-data`, which reads `TWELVE_DATA_API_KEY` from the Vercel environment. Add that variable to the Production and Preview environments in Vercel; never commit the key or expose it in `index.html`. The route uses Twelve Data's `/exchange_rate` endpoint for EUR/RON, USD/RON, and crypto/USD pairs, and `/price` for stock symbols. A push to `main` triggers a production deployment, and pull requests get preview deployments.

## Working loop

```sh
git switch -c codex/short-change-name
# edit files
git add <files>
git commit -m "Describe the change"
git push -u origin HEAD
```

Review the Vercel preview, then merge the pull request to publish the production site. For a small change explicitly intended for immediate release, commit and push directly to `main` only when the production deploy is intended.
