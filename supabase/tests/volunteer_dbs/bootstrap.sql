-- Just the slice the volunteer DBS photo touches, shaped as live on 18 Dec 2026.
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

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, created_at timestamptz default now());
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;

create table public.organisations (id uuid primary key, slug text);
create table public.user_profiles (id uuid primary key, org_id uuid, role text, portal boolean default false, can_volunteers boolean default true, can_personal boolean default true);
create table public.volunteer_applications (
  id uuid primary key default gen_random_uuid(), org_id uuid references public.organisations(id),
  status text default 'pending', first_name text, dbs_number text, dbs_status text,
  submitted_at timestamptz default now());
grant select, insert, update on public.volunteer_applications to anon, authenticated, service_role;

create function public.get_my_org_id() returns uuid language sql stable security definer set search_path = public as $f$
  select org_id from public.user_profiles where id = auth.uid() $f$;
create function public.is_portal_user() returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce((select portal from public.user_profiles where id = auth.uid()), false) $f$;
create function public.member_access_ok() returns boolean language sql stable as $f$ select auth.uid() is not null $f$;
create function public.module_can_view(p text) returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce((select case p when 'volunteers' then can_volunteers when 'personal_details' then can_personal else true end
                   from public.user_profiles where id = auth.uid()), false) $f$;

create schema t;
grant usage on schema t to anon, authenticated;
create function t.ok(b boolean, label text) returns text language plpgsql as $f$
begin if b is not true then raise exception 'FAIL: %', label; end if; return 'ok - ' || label; end $f$;
create function t.as(p uuid) returns void language sql as $f$ select set_config('request.jwt.claim.sub', coalesce(p::text, ''), false) $f$;
grant execute on all functions in schema t to anon, authenticated;
