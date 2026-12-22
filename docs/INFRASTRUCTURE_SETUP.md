# Supabase + R2 clean-start setup

This repository is being migrated with a clean business-data reset. Existing platform authentication remains in place; no old application records are migrated.

## Supabase bootstrap

1. Create a new Supabase project.
2. Open SQL Editor and run `supabase/migrations/202612230001_initial_schema.sql`.
3. Save the Project URL and service_role key as GitHub Actions repository secrets:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Never put the service_role key in frontend code, committed files, issue comments, or chat.
5. The migration enables RLS and revokes anon/authenticated access to business tables. Backend access uses service_role only.

The existing platform Auth remains the identity provider. Backend code must create the matching `app_users` row using the authenticated platform user's UUID before creating a profile or other user-owned data.

## Keep Alive

The workflow `.github/workflows/supabase-keepalive.yml` calls the restricted `keepalive_ping()` RPC once daily at 03:00 UTC (10:00 Vietnam time). Run it manually with Actions → Supabase Keep Alive → Run workflow after adding secrets.

This is a best-effort inactivity mitigation, not an uptime guarantee from Supabase.

## Cloudflare R2

Create a private R2 bucket. Do not add public bucket access. The R2 Worker and credentials are intentionally not included in this bootstrap PR; the next implementation phase will add signed upload/download endpoints and CORS for the production app origin.
