-- Minimal Supabase stand-in for the PostgREST smoke test: just enough for
-- section 2 of the migration (the young people view) to install as written.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator login noinherit; end if;
end $$;
grant anon, authenticated, service_role to authenticator;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;

create table public.organisations (id uuid primary key, name text);
create table public.user_profiles (id uuid primary key, org_id uuid references organisations(id), role text);
create table public.module_access_grants (user_id uuid, module_key text, level text);
create function public.get_my_org_id() returns uuid language sql stable security definer as $$
  select org_id from public.user_profiles where id = auth.uid() $$;
create function public.module_access(p text) returns text language sql stable security definer as $$
  select case when (select role from user_profiles where id = auth.uid()) in ('owner','admin') then 'edit'
    else coalesce((select level from module_access_grants where user_id = auth.uid() and module_key = p), 'none') end $$;
create function public.is_portal_user() returns boolean language sql stable as $$ select false $$;
create table public.super_admins (id uuid);
create table public.platform_users (id uuid);

-- The young people table as it is on live (columns in live order).
create table public.children (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references organisations(id),
  first_name text not null, last_name text not null, date_of_birth date, group_name text, allergies text,
  medical_notes text, sen text, emergency_contact_name text, emergency_contact_phone text, photo_url text,
  active boolean default true, created_at timestamptz default now(), has_epipen boolean default false,
  has_asthma boolean default false, has_diabetes boolean default false, takes_medication boolean default false,
  medication_details text, has_behaviour_plan boolean default false, has_medication boolean default false,
  behaviour_plan_notes text, parent_name text, parent_phone text, travel_consent boolean default false,
  school text, notes text, is_walk_in boolean default false, profile_incomplete boolean default false,
  collection_contacts jsonb, collection_restricted boolean default false, collection_restriction_note text,
  parent_email text, sms_opt_out boolean default false, gender text, pronouns text, ethnicity text,
  first_language text, religion text, address text, postcode text, year_group text, disability text,
  free_school_meals text, young_carer text, looked_after text, family_id uuid);
alter table public.children enable row level security;
create policy "org children access" on public.children for all to authenticated
  using (org_id = public.get_my_org_id()) with check (org_id = public.get_my_org_id());
grant all on public.children to anon, authenticated, service_role;

create table public.attendance (id uuid primary key default gen_random_uuid(), org_id uuid, child_id uuid references public.children(id) on delete cascade, status text);
alter table public.attendance enable row level security;
create policy "org attendance" on public.attendance for all to authenticated using (org_id = public.get_my_org_id()) with check (org_id = public.get_my_org_id());
grant all on public.attendance to authenticated;
-- A second table with a hinted FK, like mentoring_matches.child_id
create table public.mentoring_matches (id uuid primary key default gen_random_uuid(), org_id uuid, child_id uuid constraint mentoring_matches_child_id_fkey references public.children(id));
alter table public.mentoring_matches enable row level security;
create policy "org mm" on public.mentoring_matches for all to authenticated using (org_id = public.get_my_org_id());
grant all on public.mentoring_matches to authenticated;
grant usage on schema public to anon, authenticated, service_role;

insert into organisations values ('11111111-1111-1111-1111-111111111111', 'Org');
insert into user_profiles values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'staff'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'staff');
insert into module_access_grants values ('aaaaaaaa-0000-0000-0000-000000000003', 'medical_alerts', 'view'), ('aaaaaaaa-0000-0000-0000-000000000003', 'personal_details', 'view');
insert into children (id, org_id, first_name, last_name, date_of_birth, allergies, has_epipen, parent_phone, postcode)
  values ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Ada', 'Lovelace', '2014-03-01', 'Peanuts', true, '07700 900001', 'W10 6AA');
insert into attendance (org_id, child_id, status) values ('11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000001', 'signed_in');
insert into mentoring_matches (org_id, child_id) values ('11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000001');
