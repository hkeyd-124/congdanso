-- Supabase Auth becomes the sole identity provider for the clean deployment.
-- Existing business rows are empty; app_users mirrors Auth UUIDs for FK integrity.
alter table public.app_users
  add column if not exists email text,
  add column if not exists role text not null default 'user'
    check (role in ('user','admin'));

create unique index if not exists app_users_email_lower_idx
  on public.app_users (lower(email))
  where email is not null;

-- Profile remains the source of the student's public username and display name.
-- Auth users are created through the server-side Supabase Admin API only.
