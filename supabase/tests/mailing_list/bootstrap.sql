-- Just the slice the mailing list touches, shaped as live on 17 Dec 2026.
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
  name text, slug text unique, status text default 'active'
);
create table public.user_profiles (
  id uuid primary key, org_id uuid references public.organisations(id),
  email text, first_name text, role text, status text default 'active'
);
grant select on public.user_profiles to authenticated;
create table public.children (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id),
  parent_email text, parent_name text, active boolean default true, group_name text
);
create table public.sessions (id uuid primary key default gen_random_uuid(), project_id uuid);
create table public.attendance (child_id uuid, session_id uuid);
create table public.volunteers (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id),
  email text, first_name text, active boolean default true
);
create table public.newsletter_unsubscribes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  email text not null, source text not null default 'link',
  created_at timestamptz not null default now(), newsletter_id uuid
);
create unique index newsletter_unsubscribes_org_email_key on public.newsletter_unsubscribes (org_id, lower(email));

-- The gates every messaging table wears; the tests flip them with settings.
create function public.member_access_ok() returns boolean language sql stable as $f$
  select coalesce(nullif(current_setting('t.member_ok', true), ''), 'on')::boolean $f$;
create function public.module_can_view(p text) returns boolean language sql stable as $f$
  select coalesce(nullif(current_setting('t.module_ok', true), ''), 'on')::boolean $f$;
create function public.module_can_edit(p text) returns boolean language sql stable as $f$
  select coalesce(nullif(current_setting('t.module_ok', true), ''), 'on')::boolean $f$;
create function public.is_portal_user() returns boolean language sql stable as $f$
  select coalesce(nullif(current_setting('t.portal', true), ''), 'off')::boolean $f$;

-- Live definitions.
create table public.rate_limit_events (
  id bigserial primary key, bucket text not null, created_at timestamptz not null default now()
);
create function public.check_rate_limit(p_bucket text, p_max integer, p_window_secs integer)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare
  v_count integer;
begin
  if p_bucket is null or btrim(p_bucket) = '' then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('rate_limit:' || p_bucket));
  select count(*) into v_count
    from rate_limit_events
   where bucket = p_bucket
     and created_at >= now() - make_interval(secs => p_window_secs);
  if v_count >= p_max then
    return false;
  end if;
  insert into rate_limit_events (bucket) values (p_bucket);
  return true;
end;
$function$;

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

insert into public.organisations (id, name, slug, status) values
  ('00000000-0000-0000-0000-00000000000a', 'Org A', 'org-a', 'active'),
  ('00000000-0000-0000-0000-00000000000b', 'Org B', 'org-b', 'active'),
  ('00000000-0000-0000-0000-00000000000c', 'Closed Org', 'org-closed', 'closed');
insert into public.user_profiles (id, org_id, email, first_name, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'staff@a.org', 'Ana', 'staff'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'staff@b.org', 'Ben', 'staff');
insert into public.volunteers (org_id, email, first_name) values
  ('00000000-0000-0000-0000-00000000000a', 'both@example.org', 'Bo');

-- Stand-in for the read-only-organisation trigger function, which the
-- pop-up migration attaches to its settings table. These cases never make an
-- organisation read-only, so it only lets writes through.
create or replace function public.enforce_org_write_lock() returns trigger
language plpgsql as $$ begin return coalesce(new, old); end $$;
