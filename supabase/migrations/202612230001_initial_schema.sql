-- Clean-start schema for CongDanSo business data.
-- Existing platform authentication remains authoritative. app_users stores the
-- external auth UUID only; no passwords or session data are copied here.

create extension if not exists pgcrypto;

create table if not exists public.app_users (
  id uuid primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.app_users(id) on delete cascade,
  username text not null unique,
  display_name text not null,
  avatar_key text,
  public_id text not null unique,
  theme text not null default 'hong',
  created_at timestamptz not null default now()
);
create index if not exists profiles_public_id_idx on public.profiles(public_id);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dm','group')),
  title text,
  theme text not null default 'hong',
  created_by uuid not null references public.app_users(id) on delete cascade,
  dm_key text unique,
  created_at timestamptz not null default now()
);
create index if not exists conversations_created_by_idx on public.conversations(created_by);

create table if not exists public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.app_users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  unique(conversation_id,user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.app_users(id) on delete cascade,
  body text not null,
  image_key text,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages(conversation_id,created_at);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  contact_user_id uuid not null references public.app_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id,contact_user_id)
);
create index if not exists contacts_user_idx on public.contacts(user_id);

create table if not exists public.slide_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_token text not null,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
create index if not exists slide_sessions_activity_idx on public.slide_sessions(last_activity_at);

create table if not exists public.slide_images (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.slide_sessions(id) on delete cascade,
  key text not null unique,
  name text not null,
  size bigint not null,
  content_type text,
  created_at timestamptz not null default now()
);
create index if not exists slide_images_session_idx on public.slide_images(session_id,created_at);

create table if not exists public.slide_uploads (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.slide_sessions(id) on delete cascade,
  name text not null,
  content_type text not null,
  size bigint not null,
  part_count integer not null check (part_count > 0),
  created_at timestamptz not null default now()
);
create index if not exists slide_uploads_session_idx on public.slide_uploads(session_id);

create table if not exists public.slide_upload_chunks (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.slide_uploads(id) on delete cascade,
  idx integer not null check (idx >= 0),
  data text not null,
  created_at timestamptz not null default now(),
  unique(upload_id,idx)
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.app_users(id) on delete cascade,
  body text not null default '',
  image_key text,
  shared_from_post_id uuid references public.posts(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists posts_author_idx on public.posts(author_id);
create index if not exists posts_created_idx on public.posts(created_at);
create index if not exists posts_shared_from_idx on public.posts(shared_from_post_id);

create table if not exists public.post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null check (kind in ('like','heart','haha','wow','sad','angry')),
  created_at timestamptz not null default now(),
  unique(post_id,user_id)
);
create index if not exists post_reactions_post_idx on public.post_reactions(post_id);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.app_users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments(post_id,created_at);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  actor_id uuid not null references public.app_users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  comment_id uuid,
  kind text not null check (kind in ('like','comment','share')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications(user_id,created_at desc);

-- Keepalive: only service_role may execute this RPC or access its table.
create table if not exists public.system_heartbeat (
  id smallint primary key check (id = 1),
  last_ping timestamptz not null default now()
);
insert into public.system_heartbeat(id,last_ping) values (1,now())
on conflict (id) do nothing;

create or replace function public.keepalive_ping()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare pinged_at timestamptz;
begin
  update public.system_heartbeat
     set last_ping = pg_catalog.now()
   where id = 1
   returning last_ping into pinged_at;
  return pinged_at;
end;
$$;

revoke all on public.system_heartbeat from public, anon, authenticated;
revoke all on function public.keepalive_ping() from public, anon, authenticated;
grant execute on function public.keepalive_ping() to service_role;

-- Business tables are backend-only. Do not expose service-role credentials to clients.
do $$
declare t text;
begin
  foreach t in array array[
    'app_users','profiles','conversations','conversation_members','messages','contacts',
    'slide_sessions','slide_images','slide_uploads','slide_upload_chunks',
    'posts','post_reactions','post_comments','notifications'
  ] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on table public.%I from anon, authenticated',t);
    execute format('grant all on table public.%I to service_role',t);
  end loop;
end $$;

-- Realtime publication for event notifications. API remains the source of truth.
do $$
declare t text;
begin
  foreach t in array array['messages','posts','post_comments','post_reactions','notifications','slide_images'] loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I',t);
    end if;
  end loop;
exception when undefined_object then
  raise notice 'supabase_realtime publication unavailable; enable it in Supabase after applying schema';
end $$;
