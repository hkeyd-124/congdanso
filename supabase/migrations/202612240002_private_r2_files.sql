-- Private Cloudflare R2 object index.
-- Objects are never public; the API authorizes access and issues short-lived
-- presigned URLs. Keep this table backend-only (service_role).
create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.app_users(id) on delete cascade,
  key text not null unique,
  name text not null,
  size bigint not null check (size >= 0),
  content_type text,
  purpose text not null default 'user_upload'
    check (purpose in ('avatar','message_image','post_image','slide_image','user_upload')),
  created_at timestamptz not null default now()
);

create index if not exists files_owner_created_idx
  on public.files(owner_id, created_at desc);
create index if not exists files_purpose_created_idx
  on public.files(purpose, created_at desc);

alter table public.files enable row level security;
revoke all on table public.files from public, anon, authenticated;
grant all on table public.files to service_role;

-- Canonical object keys prevent path traversal and ambiguous object aliases.
do $$
begin
  if not exists (
    select 1
      from pg_catalog.pg_constraint
     where conname = 'files_key_canonical_check'
       and conrelid = 'public.files'::regclass
  ) then
    alter table public.files
      add constraint files_key_canonical_check
      check (
        key <> ''
        and key !~ '(^/|//|(^|/)\.($|/)|(^|/)\.\.($|/)|[%\\\\])'
      );
  end if;
end $$;
