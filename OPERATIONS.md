# Project operations

## Git and live deploys

The production branch is `main`. Work on a short-lived branch, push it, and open a pull request. Vercel should create a preview for the pull request; merging to `main` publishes production. Do not put credentials in Git. `.env*`, `.vercel/`, and `supabase/.temp/` are ignored.

The repository is connected to GitHub at `md-group/finante-familie` and to the Vercel project `finante-familie`. Production is served at `https://finante-familie.vercel.app`; Vercel is set to deploy `main` and provides pull request previews. The site is a static `index.html` app; no build command or output directory is needed.

## Supabase

The browser app uses the project's public anon key and directly reads and writes `public.transactions` and `public.app_state`. The current production policies are documented as allowing the `public` role, so the database remains publicly accessible until the authenticated-access rollout is completed. The frontend member-link permissions are only a display control, not a security boundary. Never put a `service_role` key in the browser or Git.

### Private family access rollout

The app sign-in accepts existing Supabase email/password accounts and keeps the browser session persistent. It has no public sign-up flow. Before deploying that code:

1. In Supabase Authentication settings, turn off **Allow new users to sign up**. Keep email/password sign-in enabled.
2. Create the two family accounts under **Authentication → Users**. Do not enable public registration; only accounts created by an administrator should be able to sign in.
3. Run `supabase/SECURE_FAMILY_ACCESS.sql` in the Supabase SQL Editor. It removes existing policies on `transactions` and `app_state`, revokes access from `anon`/`public`, and grants shared access to the `authenticated` role.
4. Verify both family accounts can read and write, and an unauthenticated request cannot read either table. Only then deploy the auth-gated frontend.

Both signed-in family accounts access the same shared rows and app state. The current member-link permissions remain UI-only; database access is granted to either family account. Avoid opening public sign-up while these policies grant access to all authenticated users.

The migration history starts with `supabase/migrations/20261128000100_app_state_conflict_protection.sql`. Apply it after `SECURE_FAMILY_ACCESS.sql` and before deploying the frontend that calls `patch_app_state`. It adds an optimistic revision to `app_state` and an RPC that merges only the top-level state sections changed by the caller.

The initial live schema predates the repository migration history. Its `transactions` and `app_state` tables are in the `supabase_realtime` publication. The Supabase CLI project link is set in `supabase/config.toml`. Install the CLI, then capture and commit the remaining live schema as a reviewed baseline migration:

```sh
supabase login
supabase link --project-ref mhewhrvnimstlgwssxej
supabase db pull
```

Review the generated migration and policies before committing. Future schema changes belong in migrations and can be applied with `supabase db push`. Do not replace the broad policies until the app has an authenticated family access flow: removing them now would break synchronization, while keeping them means financial data is accessible through the public API. The member-link UI is not a security boundary.

## Vercel

The Vercel Git connection is already active. The public Supabase URL and anon key have one source in `modules/supabase-public-config.js`, shared by the browser client and the Vercel API. The anon key is designed to be public; never put a `service_role` key in this file. Live exchange rates and crypto/stock prices use the Vercel serverless route at `/api/market-data`, which reads `TWELVE_DATA_API_KEY` from the Vercel environment. Add that variable to the Production and Preview environments in Vercel; never commit the key or expose it in `index.html`. The route requires a valid family-member session, limits upstream requests to six concurrent calls, and keeps each symbol set in function memory for five minutes. It uses Twelve Data's `/exchange_rate` endpoint for EUR/RON, USD/RON, and crypto/USD pairs, and `/price` for stock symbols. A push to `main` triggers a production deployment, and pull requests get preview deployments.

## Working loop

```sh
git switch -c codex/short-change-name
# edit files
git add <files>
git commit -m "Describe the change"
git push -u origin HEAD
```

Review the Vercel preview, then merge the pull request to publish the production site. For a small change explicitly intended for immediate release, commit and push directly to `main` only when the production deploy is intended.
