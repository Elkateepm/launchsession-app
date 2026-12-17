-- Just the slice the custom timetable touches, shaped as live on 17 Dec 2026.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $f$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text, slug text unique, status text default 'active', website text,
  website_enabled boolean not null default false,
  public_timetable boolean not null default false
);
create table public.user_profiles (
  id uuid primary key, org_id uuid references public.organisations(id), role text, status text default 'active'
);
create table public.venues (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id), name text
);
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organisations(id) on delete cascade,
  title text, session_date date, end_date date, start_time text, end_time text,
  location text, venue_id uuid, session_type text default 'activity', age_range text,
  cancelled_at timestamptz, status text default 'scheduled', archived_at timestamptz,
  hide_from_website boolean not null default false
);
create table public.website_addon_requests (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id) on delete cascade,
  status text not null default 'pending', created_at timestamptz not null default now()
);

-- Stubs for the account checks can_manage_website() makes.
create function public.is_access_suspended(p uuid) returns boolean language sql stable as $f$ select false $f$;
create function public.member_access_ok() returns boolean language sql stable as $f$ select true $f$;
create function public.get_my_org_id() returns uuid language sql stable security definer set search_path = public as $f$
  select org_id from public.user_profiles where id = auth.uid() $f$;
create function public.is_org_admin() returns boolean language sql stable security definer set search_path = public as $f$
  select exists (select 1 from public.user_profiles where id = auth.uid() and role in ('owner', 'admin')) $f$;

-- The read-only lock's two helpers. The lock itself is copied from its
-- migration; these stand in for the plan and support-access checks. A test
-- locks an organisation by putting its id in t.locked_org.
create function public.org_write_lock_applies(p_direct boolean, p_org uuid) returns boolean language sql stable as $f$
  select p_direct and p_org::text = coalesce(current_setting('t.locked_org', true), '') $f$;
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
create function t.today() returns date language sql stable as $f$ select (now() at time zone 'Europe/London')::date $f$;
-- Act as a member (auth.uid() reads this setting); then `set role authenticated`.
create function t.as(uid text) returns void language sql as $f$ select set_config('request.jwt.claim.sub', uid, false) $f$;
-- The dates a title is listed on, in order.
create function t.dates(j jsonb, ttl text) returns date[] language sql immutable as $f$
  select coalesce(array_agg((x ->> 'date')::date order by x ->> 'date'), '{}')
  from jsonb_array_elements(j -> 'sessions') x where x ->> 'title' = ttl $f$;
-- A reply with its rows in a fixed order, so two replies compare as sets
-- (rows with the same date, time and title have no set order).
create function t.sorted(j jsonb) returns jsonb language sql immutable as $f$
  select case when j is null then null else (j - 'sessions') || jsonb_build_object('sessions',
    coalesce((select jsonb_agg(x order by x::text) from jsonb_array_elements(j -> 'sessions') x), '[]'::jsonb)) end $f$;
-- The same, less what this migration adds: source, and note and custom per row.
create function t.strip(j jsonb) returns jsonb language sql immutable as $f$
  select case when j is null then null else (j - 'sessions' - 'source') || jsonb_build_object('sessions',
    coalesce((select jsonb_agg(x - 'note' - 'custom' order by (x - 'note' - 'custom')::text)
              from jsonb_array_elements(j -> 'sessions') x), '[]'::jsonb)) end $f$;
grant execute on all functions in schema t to public;

-- A: add-on on, timetable on. B: the same, another organisation.
-- C: timetable on, add-on off. D: add-on on, timetable off.
insert into public.organisations (id, name, slug, website_enabled, public_timetable, website) values
  ('00000000-0000-0000-0000-00000000000a', 'Org A', 'org-a', true, true, 'a.example'),
  ('00000000-0000-0000-0000-00000000000b', 'Org B', 'org-b', true, true, null),
  ('00000000-0000-0000-0000-00000000000c', 'Org C', 'org-c', false, true, null),
  ('00000000-0000-0000-0000-00000000000d', 'Org D', 'org-d', true, false, null);
insert into public.user_profiles (id, org_id, role) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('a0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'manager'),
  ('a0000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000000a', 'staff'),
  ('b0000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'admin'),
  ('c0000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', 'admin');
insert into public.venues (id, org_id, name) values
  ('e0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Jack Kane Centre');

-- Planned sessions for A and C, dated from today in London.
insert into public.sessions (org_id, title, session_date, end_date, start_time, end_time, location, venue_id, session_type, age_range, cancelled_at, archived_at, hide_from_website)
select '00000000-0000-0000-0000-00000000000a'::uuid, x.title, t.today() + x.d, null::date, x.st, x.en, x.loc, x.venue::uuid, x.typ, x.ages, x.cancelled, x.archived, x.hidden
from (values
  ('Football', 1, '17:00:00', '19:00:00', null, 'e0000000-0000-0000-0000-00000000000a', 'activity', '11-16', null::timestamptz, null::timestamptz, false),
  ('Trip to the coast', 2, '09:00', '17:00', 'Portobello', null, 'trip', null, null, null, false),
  ('Kept off the site', 3, '18:00', '19:00', 'Hall', null, 'activity', null, null, null, true),
  ('Called-off club', 4, '18:00', '20:00', 'Hall', null, 'activity', null, now(), null, false),
  ('Twin', 5, '10:00', '11:00', 'Room 1', null, 'workshop', null, null, null, false),
  ('Twin', 5, '10:00', '11:00', 'Room 2', null, 'workshop', null, null, null, false),
  ('Archived one', 6, '10:00', '11:00', 'Hall', null, 'activity', null, null, now(), false),
  ('Too far ahead', 50, '10:00', '11:00', 'Hall', null, 'activity', null, null, null, false)
) as x(title, d, st, en, loc, venue, typ, ages, cancelled, archived, hidden);
insert into public.sessions (org_id, title, session_date, start_time, end_time, location, session_type)
values ('00000000-0000-0000-0000-00000000000c', 'C session', t.today() + 2, '12:00', '13:00', 'C hall', 'sports');
