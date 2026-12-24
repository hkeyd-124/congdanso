# Supabase + Cloudflare R2 setup

This guide covers the private R2 adapter now implemented on the migration branch. The storage adapter, chat/profile data access, slideshow, and social/feed data access now use Supabase + Cloudflare R2 on this branch. Runtime validation is pending until R2 credentials are configured and the migrations are applied.

## Supabase

1. Open the Supabase SQL Editor for the project.
2. Apply `supabase/migrations/202612240002_private_r2_files.sql`.\n3. Apply `supabase/migrations/202612240003_social_engagement_rpc.sql` for efficient feed reaction/comment aggregates.
3. Confirm that `public.files` exists and RLS is enabled.
4. Do not add anon/authenticated policies for this table. The server uses the service-role key and must enforce owner checks in every operation.

## Cloudflare R2

1. Create an R2 bucket for this application. Keep **Public Development URL** and custom public domain access disabled.
2. Create an R2 API token scoped to this bucket with Object Read and Object Write permissions. Do not use an account-wide token if a bucket-scoped token is available.
3. Record the account ID, access key ID, secret access key, and bucket name. Store them only in the server's deployment environment; never commit them or send them in chat.
4. The current slideshow upload path sends bytes from the application server to R2, so browser-to-R2 CORS is not required for that flow. Configure CORS only if a future route deliberately uploads directly from the browser; then allow exact origins and only required methods/headers.
5. Keep the bucket private. Application reads and writes must go through short-lived presigned URLs issued only after the API verifies the user/session capability and the file record.

## Required application configuration (for the R2 adapter)

The implemented adapter reads these server-only variables:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`

The migration branch's storage adapter reads these values at runtime. Add them to Vercel only after the migration branch is deployed. Never put the secret access key in a `VITE_*` variable.

## Security and rollout checks

- User uploads: verify the authenticated user owns the file key before issuing a download or delete URL.
- Guest slideshow uploads: preserve the existing session-code + host-token capability check; do not make the route public merely because the uploader has no account.
- Generate unpredictable object keys on the server. Never accept an arbitrary client-supplied bucket key as authorization.
- Enforce maximum size and content-type allowlists server-side, and verify uploaded object metadata before committing a file row.
- Use short URL lifetimes (typically 5–10 minutes), and never log signed URLs or credentials.
- Test cross-user access denial, expired URLs, missing objects, malformed keys, oversized uploads, and slideshow guest uploads before production rollout.
