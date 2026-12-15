-- "Mark all as done" for outstanding reflections.
--
-- Livity had 110 finished sessions waiting for a reflection on 10 Dec 2026,
-- most from before they used LaunchSession day to day, and the list on Home
-- and under Sessions > Follow-up never got shorter. An owner or admin can now
-- clear it in one go.
--
-- It must not change reports. Reports count sessions with
-- reflection_required and the reflections actually written
-- (session_reflections), so this touches neither: it stamps the session with
-- reflection_marked_done_at, which only the to-do lists read. A report still
-- shows these sessions as having no reflection, because they have none.
--
-- Only sessions already owed a reflection are marked: finished (register
-- closed, or the day has passed), not cancelled, reflection_required not
-- switched off, no reflection written. Sessions still to come keep needing
-- theirs. Writing a reflection later works as normal.
--
-- security invoker: the caller's own row security applies (two-step sign-in,
-- approval, suspension, the read-only lock after a plan ends), as for any
-- other change they make to sessions.

alter table public.sessions
  add column if not exists reflection_marked_done_at timestamptz,
  add column if not exists reflection_marked_done_by uuid references auth.users(id) on delete set null;

comment on column public.sessions.reflection_marked_done_at is
  'An owner or admin marked this session''s reflection as done without writing one. To-do lists only; reports ignore it.';

create or replace function public.mark_reflections_done(p_org uuid)
returns integer
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_actor uuid := auth.uid();
  v_today date := (now() at time zone 'Europe/London')::date;
  v_count integer;
begin
  if v_actor is null or p_org is distinct from public.get_my_org_id()
     or not exists (select 1 from public.user_profiles p
                     where p.id = v_actor and p.org_id = p_org and p.role in ('admin', 'owner')) then
    raise insufficient_privilege;
  end if;

  update public.sessions s
     set reflection_marked_done_at = now(),
         reflection_marked_done_by = v_actor
   where s.org_id = p_org
     and s.cancelled_at is null
     and s.reflection_marked_done_at is null
     and s.reflection_required is distinct from false
     and (s.closed_at is not null or s.session_date < v_today)
     and not exists (select 1 from public.session_reflections r where r.session_id = s.id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.mark_reflections_done(uuid) from public, anon;
grant execute on function public.mark_reflections_done(uuid) to authenticated;
