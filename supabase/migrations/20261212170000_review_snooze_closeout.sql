-- Time-aware post-session review: per-person snooze and stale close-out.
--
-- Additive and backward-compatible: the live frontend reads neither the
-- new table nor the new column, and nothing here makes the server require
-- anything the current forms do not send. Safe to apply before the
-- matching frontend merges.
--
-- Snooze is per person: the lead snoozing a review must not hide it from
-- co-leads. One row per (session, user); snoozed_until in the past simply
-- means the review is waiting again.
--
-- Close-out reuses reflection_marked_done_at (to-do lists only; reports
-- still show no reflection, because there is none) and adds the reason,
-- so the record still means something in All reviews.

create table if not exists public.session_review_snoozes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  snoozed_until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create index if not exists session_review_snoozes_user_idx
  on public.session_review_snoozes (user_id, snoozed_until);

alter table public.session_review_snoozes enable row level security;

-- Own snoozes only, inside own org. A snooze is a personal reminder
-- setting, not org data anyone else should read or change.
drop policy if exists "own review snoozes" on public.session_review_snoozes;
create policy "own review snoozes" on public.session_review_snoozes
  for all to authenticated
  using (user_id = (select auth.uid()) and org_id = (select public.get_my_org_id()))
  with check (user_id = (select auth.uid()) and org_id = (select public.get_my_org_id()));

drop policy if exists "member_access" on public.session_review_snoozes;
create policy "member_access" on public.session_review_snoozes
  as restrictive for all to authenticated
  using ((select public.member_access_ok()))
  with check ((select public.member_access_ok()));

drop policy if exists "portal accounts: none" on public.session_review_snoozes;
create policy "portal accounts: none" on public.session_review_snoozes
  as restrictive for all to authenticated
  using (not (select public.is_portal_user()))
  with check (not (select public.is_portal_user()));

alter table public.sessions
  add column if not exists reflection_closed_reason text;

comment on column public.sessions.reflection_closed_reason is
  'Why a stale session was closed out without a reflection (Home review card). Null unless closed out.';

-- Close one stale session out. Staff roles only (owner/admin/manager/
-- staff); volunteers reflect through the lead. Only a finished session
-- still owed a reflection can close, and the reason is required so the
-- history means something. security invoker: the caller's own row
-- security applies, as for mark_reflections_done.
create or replace function public.close_session_review(p_session uuid, p_reason text)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_actor uuid := auth.uid();
  v_org uuid := public.get_my_org_id();
  v_today date := (now() at time zone 'Europe/London')::date;
  v_count integer;
begin
  if v_actor is null or v_org is null or coalesce(trim(p_reason), '') = ''
     or not exists (select 1 from public.user_profiles p
                     where p.id = v_actor and p.org_id = v_org
                       and p.role in ('owner', 'admin', 'manager', 'staff')) then
    raise insufficient_privilege;
  end if;

  update public.sessions s
     set reflection_marked_done_at = now(),
         reflection_marked_done_by = v_actor,
         reflection_closed_reason = trim(p_reason)
   where s.id = p_session
     and s.org_id = v_org
     and s.cancelled_at is null
     and s.reflection_marked_done_at is null
     and s.reflection_required is distinct from false
     and (s.closed_at is not null or s.session_date < v_today)
     and not exists (select 1 from public.session_reflections r where r.session_id = s.id);
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$function$;

revoke all on function public.close_session_review(uuid, text) from public, anon;
grant execute on function public.close_session_review(uuid, text) to authenticated;
