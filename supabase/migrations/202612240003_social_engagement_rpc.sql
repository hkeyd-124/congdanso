-- Aggregate engagement in one server-side query for feed pages.
-- Callable only with the service-role key; never expose this RPC to clients.
create or replace function public.get_post_engagement(
  p_post_ids uuid[],
  p_viewer_id uuid
)
returns table (
  post_id uuid,
  reaction_kind text,
  reaction_count bigint,
  my_reaction text,
  comment_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    requested.post_id,
    reaction_counts.kind,
    coalesce(reaction_counts.total, 0)::bigint,
    mine.kind,
    coalesce(comment_counts.total, 0)::bigint
  from unnest(coalesce(p_post_ids, array[]::uuid[])) as requested(post_id)
  left join lateral (
    select r.kind, count(*)::bigint as total
      from public.post_reactions r
     where r.post_id = requested.post_id
     group by r.kind
  ) reaction_counts on true
  left join lateral (
    select r.kind
      from public.post_reactions r
     where r.post_id = requested.post_id
       and r.user_id = p_viewer_id
     limit 1
  ) mine on true
  left join lateral (
    select count(*)::bigint as total
      from public.post_comments c
     where c.post_id = requested.post_id
  ) comment_counts on true
$$;

revoke all on function public.get_post_engagement(uuid[], uuid) from public, anon, authenticated;
grant execute on function public.get_post_engagement(uuid[], uuid) to service_role;
