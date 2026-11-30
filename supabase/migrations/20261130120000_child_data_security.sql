-- Child data security, 30 Nov 2026.
--
-- Three rules the database now keeps itself, rather than trusting the app:
--
--  1. Two-step sign-in. Anyone who has turned it on (an authenticator-app
--     code, Supabase Auth MFA) sees nothing but their own profile until this
--     sign-in has had the code (the session's level goes from aal1 to aal2).
--     A stolen password alone no longer opens children's records.
--  2. Organisation owners and admins must turn it on, from
--     security_settings.two_step_required_from (Monday 14 December 2026,
--     London). Until then the app asks, with "Not now". After it, an owner or
--     admin without it sees only their own profile, which is all the app needs
--     to show the setup screen.
--  3. Approval. A member whose approval_status is pending or declined sees
--     only their own profile. Approval used to exist only on screen:
--     get_my_org_id() ignored it, so an invitee waiting for a decision could
--     read the whole organisation through the API.
--
-- The rule is public.member_access_ok(). It is applied twice:
--  * inside get_my_org_id / get_user_org_id / is_org_admin / is_org_staff,
--    because SECURITY DEFINER functions call those and RLS cannot reach them;
--  * as a RESTRICTIVE policy on every table in public and on storage.objects,
--    because some policies read user_profiles directly. A restrictive policy
--    is ANDed with the permissive ones, so it can only take access away.
--    Tables created after this migration need their own (see the note at the
--    end).
--
-- Nobody signed out (anon), the service role and cron are unaffected. LaunchSession
-- staff (super_admins, platform_users) are exempt from the two-step rule for
-- now, because the Command Centre has no code screen yet.
--
-- Signing in again with a code is the only way to reach aal2: the JWT's aal
-- claim is set by Supabase Auth and cannot be forged by the client.

-- ── The deadline ──────────────────────────────────────────────────────────
create table if not exists public.security_settings (
  id boolean primary key default true check (id),
  two_step_required_from timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.security_settings enable row level security;
revoke all on public.security_settings from anon, authenticated;
-- No policies: read through my_two_step(), changed with SQL.

insert into public.security_settings (id, two_step_required_from)
values (true, timestamptz '2026-12-14 00:00:00 Europe/London')
on conflict (id) do nothing;

-- ── The rules ─────────────────────────────────────────────────────────────
create or replace function public.two_step_ok()
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or coalesce(auth.jwt() ->> 'aal', '') = 'aal2' then
    return true;
  end if;

  if exists (select 1 from public.super_admins s where s.id = v_uid)
     or exists (select 1 from public.platform_users u where u.id = v_uid) then
    return true;
  end if;

  -- Turned on, but this sign-in has not had the code yet.
  if exists (select 1 from auth.mfa_factors f
             where f.user_id = v_uid and f.status = 'verified') then
    return false;
  end if;

  -- Owner or admin without it, once the deadline has passed.
  if coalesce((select s.two_step_required_from <= now()
                 from public.security_settings s where s.id), false)
     and exists (select 1 from public.user_profiles p
                 where p.id = v_uid and p.role in ('owner', 'admin')) then
    return false;
  end if;

  return true;
end
$$;

revoke all on function public.two_step_ok() from public, anon;
grant execute on function public.two_step_ok() to authenticated, service_role;

create or replace function public.member_access_ok()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.two_step_ok()
     and coalesce((select coalesce(p.approval_status, 'approved') = 'approved'
                      from public.user_profiles p where p.id = auth.uid()), true)
$$;

revoke all on function public.member_access_ok() from public, anon;
grant execute on function public.member_access_ok() to authenticated, service_role;

-- ── The helpers keep the rules too ────────────────────────────────────────
-- Same bodies as before plus member_access_ok(). create or replace keeps grants.
create or replace function public.get_my_org_id()
returns uuid
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $$
  select org_id from user_profiles
   where id = auth.uid()
     and not public.is_access_suspended(id)
     and public.member_access_ok()
   limit 1;
$$;

create or replace function public.get_user_org_id()
returns uuid
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $$
  select org_id from user_profiles
   where id = auth.uid()
     and not public.is_access_suspended(id)
     and public.member_access_ok()
   limit 1;
$$;

create or replace function public.is_org_admin()
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $$
  select role in ('admin', 'owner') from public.user_profiles
   where id = auth.uid()
     and not public.is_access_suspended(id)
     and public.member_access_ok();
$$;

create or replace function public.is_org_staff(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.user_profiles p
    where p.id = auth.uid() and p.org_id = p_org
      and p.role in ('owner', 'admin', 'manager', 'staff')
      and coalesce(p.approval_status, 'approved') = 'approved'
  ) and public.two_step_ok()
$$;

-- ── Every table ───────────────────────────────────────────────────────────
do $$
declare
  t record;
begin
  for t in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'user_profiles'
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    execute format('drop policy if exists member_access on public.%I', t.relname);
    execute format(
      'create policy member_access on public.%I as restrictive for all to authenticated '
      'using ((select public.member_access_ok())) with check ((select public.member_access_ok()))',
      t.relname);
  end loop;
end
$$;

-- Your own profile stays readable: the app needs it to know who you are and
-- to show the waiting, code or setup screen. Role and approval changes are
-- still refused by the profile guards.
drop policy if exists member_access on public.user_profiles;
create policy member_access on public.user_profiles
  as restrictive for all to authenticated
  using ((select public.member_access_ok()) or id = (select auth.uid()))
  with check ((select public.member_access_ok()) or id = (select auth.uid()));

drop policy if exists member_access on storage.objects;
create policy member_access on storage.objects
  as restrictive for all to authenticated
  using ((select public.member_access_ok()))
  with check ((select public.member_access_ok()));

-- ── What the app asks ─────────────────────────────────────────────────────
create or replace function public.my_two_step()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select jsonb_build_object(
    'required', coalesce((select p.role in ('owner', 'admin')
                            from public.user_profiles p where p.id = auth.uid()), false)
                and not exists (select 1 from public.super_admins s where s.id = auth.uid())
                and not exists (select 1 from public.platform_users u where u.id = auth.uid()),
    'required_from', (select s.two_step_required_from from public.security_settings s where s.id),
    'enforced', coalesce((select s.two_step_required_from <= now()
                            from public.security_settings s where s.id), false),
    'has_factor', exists (select 1 from auth.mfa_factors f
                          where f.user_id = auth.uid() and f.status = 'verified')
  )
$$;

revoke all on function public.my_two_step() from public, anon;
grant execute on function public.my_two_step() to authenticated;

-- Who in my organisation has it on. Owners and admins only.
create or replace function public.team_two_step()
returns table (user_id uuid, turned_on_at timestamptz)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_org uuid := public.get_my_org_id();
begin
  if v_org is null or not public.is_org_admin() then
    raise exception 'Only an administrator can see this.' using errcode = '42501';
  end if;
  return query
    select f.user_id, min(f.created_at)
      from auth.mfa_factors f
      join public.user_profiles p on p.id = f.user_id and p.org_id = v_org
     where f.status = 'verified'
     group by f.user_id;
end
$$;

revoke all on function public.team_two_step() from public, anon;
grant execute on function public.team_two_step() to authenticated;

-- A lost or replaced phone: another admin of the same organisation removes
-- the person's authenticator so they can sign in with their password once and
-- set it up again. Never your own (an attacker holding one admin's password
-- could otherwise strip it). Recorded in the HR audit log; the person is told.
create or replace function public.reset_two_step(p_user_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_removed integer;
  v_name text;
  v_by text;
begin
  if v_org is null or not public.is_org_admin() then
    raise exception 'Only an administrator can reset two-step sign-in.' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'You cannot reset your own two-step sign-in. Ask another administrator.'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_profiles p where p.id = p_user_id and p.org_id = v_org) then
    raise exception 'That person is not in your organisation.' using errcode = '42501';
  end if;

  delete from auth.mfa_factors where user_id = p_user_id;
  get diagnostics v_removed = row_count;

  if v_removed > 0 then
    select full_name into v_name from public.user_profiles where id = p_user_id;
    select full_name into v_by from public.user_profiles where id = auth.uid();

    insert into public.hr_audit_log (org_id, actor_user_id, entity_type, entity_id, staff_id, action, summary)
    values (v_org, auth.uid(), 'user_profile', p_user_id, p_user_id, 'two_step_reset',
            'Two-step sign-in reset for ' || coalesce(nullif(btrim(v_name), ''), 'a team member'));

    insert into public.notifications (org_id, user_id, category, event_type, title, body, target_url, priority)
    values (v_org, p_user_id, 'security', 'two_step_reset', 'Two-step sign-in was reset',
            coalesce(nullif(btrim(v_by), ''), 'An admin')
              || ' reset your two-step sign-in. Set it up again from your profile. If you did not ask for this, tell an admin straight away.',
            'profile', 'high');
  end if;

  return v_removed;
end
$$;

revoke all on function public.reset_two_step(uuid) from public, anon;
grant execute on function public.reset_two_step(uuid) to authenticated;

-- ── HR reference numbers ──────────────────────────────────────────────────
-- Anyone could call this for any organisation and learn how many HR and
-- disciplinary cases it had this year. Now only that organisation's staff
-- (or the server).
create or replace function public.hr_next_reference(p_org_id uuid, p_prefix text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  yr text := to_char((now() at time zone 'Europe/London'), 'YYYY');
  n  integer;
begin
  if auth.uid() is not null and not public.is_org_staff(p_org_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_org_id::text || p_prefix || yr));
  if p_prefix = 'HR' then
    select count(*) + 1 into n from public.hr_cases
     where org_id = p_org_id and reference like 'HR-' || yr || '-%';
  else
    select count(*) + 1 into n from public.disciplinary_cases
     where org_id = p_org_id and reference like 'DISC-' || yr || '-%';
  end if;
  return p_prefix || '-' || yr || '-' || lpad(n::text, 4, '0');
end $function$;

revoke all on function public.hr_next_reference(uuid, text) from public, anon;
grant execute on function public.hr_next_reference(uuid, text) to authenticated, service_role;

-- ── New tables ────────────────────────────────────────────────────────────
-- Any table created after this needs:
--   create policy member_access on public.<t> as restrictive for all to authenticated
--     using ((select public.member_access_ok())) with check ((select public.member_access_ok()));
