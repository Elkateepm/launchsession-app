-- Sessions and the helpers the headcount migration leans on, on top of
-- ../profile_updates/bootstrap.sql. The helpers are stand-ins with the live
-- signatures; their switches are settings so each case can flip them:
--   test.registers   'edit' (default) | 'view' | 'none'   module access
--   test.member_ok   'on' (default) | 'off'               two-step / approval gate
--   organisations.status = 'locked'                       plan ended, read-only
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id),
  title text, session_date date, closed_at timestamptz
);
alter table public.sessions enable row level security;
create policy "org sessions access" on public.sessions for all to authenticated
  using (org_id = (select public.get_my_org_id())) with check (org_id = (select public.get_my_org_id()));
grant select on public.sessions to authenticated;

create table public.team (user_id uuid, session_id uuid);
create function public.my_team_session_ids() returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select session_id from public.team where user_id = auth.uid() $$;
create function public.member_access_ok() returns boolean
language sql stable security definer as $$ select coalesce(nullif(current_setting('test.member_ok', true), ''), 'on') = 'on' $$;
create function public.module_can_edit(p_module text) returns boolean
language sql stable as $$ select coalesce(nullif(current_setting('test.registers', true), ''), 'edit') = 'edit' $$;
create function public.module_can_view(p_module text) returns boolean
language sql stable as $$ select coalesce(nullif(current_setting('test.registers', true), ''), 'edit') <> 'none' $$;
create function public.enforce_org_write_lock() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if pg_trigger_depth() <= 1 and exists (select 1 from public.organisations o
     where o.id = coalesce(new.org_id, old.org_id) and o.status = 'locked') then
    raise exception 'read only' using errcode = 'insufficient_privilege';
  end if;
  return coalesce(new, old);
end $$;
grant execute on function public.my_team_session_ids(), public.member_access_ok(), public.module_can_edit(text), public.module_can_view(text) to authenticated;
