-- The slice of the schema the Website add-on and the read-only lock touch,
-- shaped as live on 17 Dec 2026. The lock functions themselves are copied
-- from their migration by run.sh; only the plan check and the support log are
-- stubbed here.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
alter role service_role bypassrls;  -- as on Supabase
grant usage on schema public to anon, authenticated, service_role;

create schema extensions;
create extension pgcrypto schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $f$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text, slug text unique, status text default 'active', website text,
  public_timetable boolean not null default false,
  plan text not null default 'starter'
);
create table public.user_profiles (
  id uuid primary key, org_id uuid references public.organisations(id) on delete cascade, role text, status text default 'active'
);
create table public.venues (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id), name text
);
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organisations(id) on delete cascade,
  title text, session_date date, end_date date, start_time text, end_time text,
  location text, venue_id uuid, session_type text default 'activity', age_range text,
  cancelled_at timestamptz, status text default 'scheduled', archived_at timestamptz
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id) on delete cascade,
  user_id uuid, category text, event_type text, title text, body text, target_url text, priority text
);
create table public.super_admins (id uuid primary key);
create table public.platform_users (id uuid primary key);
grant select on public.super_admins, public.platform_users to authenticated;

-- Account-check stubs.
create function public.is_access_suspended(p uuid) returns boolean language sql stable as $f$ select false $f$;
create function public.member_access_ok() returns boolean language sql stable as $f$ select true $f$;
create function public.get_my_org_id() returns uuid language sql stable security definer set search_path = public as $f$
  select org_id from public.user_profiles where id = auth.uid() $f$;
create function public.is_org_admin() returns boolean language sql stable security definer set search_path = public as $f$
  select exists (select 1 from public.user_profiles where id = auth.uid() and role in ('owner', 'admin')) $f$;
create function public.assert_platform_admin() returns void language plpgsql security definer set search_path = public as $f$
begin
  if not exists (select 1 from public.super_admins where id = auth.uid()) then
    raise exception 'Platform admins only' using errcode = '42501';
  end if;
end $f$;

-- The plan check: 'expired' is read-only. (Live also covers lapsed trials and
-- cancelled subscriptions; which organisations are locked is not what this
-- tests.) The support log is a no-op.
create function public.org_write_locked(p_org_id uuid) returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce((select plan = 'expired' from public.organisations where id = p_org_id), false) $f$;
create function public.support_note_write(p_table text, p_op text, p_org uuid) returns void language plpgsql as $f$ begin end $f$;

create schema t;
grant usage on schema t to public;
create function t.ok(cond boolean, label text) returns text language plpgsql as $f$
begin if not coalesce(cond, false) then raise exception 'FAIL: %', label; end if; return 'ok - ' || label; end $f$;
create function t.raises(q text, pat text, label text) returns text language plpgsql as $f$
begin
  begin
    execute q;
  exception when others then
    if sqlerrm ~* pat then return 'ok - ' || label; end if;
    raise exception 'FAIL: % (got: %)', label, sqlerrm;
  end;
  raise exception 'FAIL: % (no error)', label;
end $f$;
-- Act as someone: auth.uid() and the request's JWT role, as PostgREST sets
-- them; then `set role` to match.
create function t.as(uid text, jwt_role text default 'authenticated') returns void language sql as $f$
  select set_config('request.jwt.claim.sub', coalesce(uid, ''), false),
         set_config('request.jwt.claim.role', jwt_role, false) $f$;
grant execute on all functions in schema t to public;
