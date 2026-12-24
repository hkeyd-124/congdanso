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

-- Create the profile and its five-digit discovery code in one database call.
-- A unique-index collision retries only the public ID; username conflicts bubble up.
create or replace function public.create_student_profile(
  p_user_id uuid,
  p_username text,
  p_display_name text
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  generated_id text;
  created_profile public.profiles;
  attempt integer := 0;
begin
  loop
    attempt := attempt + 1;
    if attempt > 30 then
      raise exception 'Could not allocate a public student ID';
    end if;

    generated_id := pg_catalog.lpad(
      (pg_catalog.floor(pg_catalog.random() * 100000)::integer)::text,
      5,
      '0'
    );

    begin
      insert into public.profiles(user_id, username, display_name, public_id)
      values (p_user_id, pg_catalog.lower(p_username), p_display_name, generated_id)
      returning * into created_profile;
      return created_profile;
    exception
      when unique_violation then
        if exists (
          select 1 from public.profiles
          where username = pg_catalog.lower(p_username)
        ) then
          raise;
        end if;
        -- Otherwise public_id collided; retry with a new five-digit value.
    end;
  end loop;
end;
$$;

revoke all on function public.create_student_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function public.create_student_profile(uuid,text,text) to service_role;
