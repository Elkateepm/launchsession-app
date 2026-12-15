-- Staff see no sensitive information unless an admin has opened it.
--
-- 20261202130000_staff_sensitive_access closed safeguarding, medical alerts,
-- payments, fundraising and HR to staff. What it left open, found by reading
-- every table as a real staff login (rolled back on live, 9 Dec 2026):
--
--   * every young person's record, whole: allergies, medication, EpiPen,
--     SEND, behaviour plans, date of birth, address, parent and emergency
--     contacts, ethnicity, religion, school, free school meals, looked after
--     status, collection contacts, notes;
--   * consents (child_consents) and pending registrations
--     (child_registration_requests), which are the same details again;
--   * volunteer applications: date of birth, address, postcode, DBS number,
--     emergency contacts;
--   * colleagues' and volunteers' private details on user_profiles: date of
--     birth, address, medical conditions, dietary needs, emergency contacts,
--     DBS number, application notes;
--   * the legacy volunteers table's date of birth, DBS and emergency contacts;
--   * the hashes of the Young People and Safeguarding section passwords, on
--     the organisations row every member can read.
--
-- The rule now, enforced here and mirrored in src/lib/accessModel.js:
--
--   medical_alerts   (existing)  -- allergies, medication, EpiPen, asthma,
--                                   diabetes, SEND, disability, behaviour plans
--   personal_details (new)       -- dates of birth, addresses, family and
--                                   emergency contacts, demographics, school,
--                                   consents, registrations, volunteer
--                                   applications, colleagues' private details
--
-- Owners and admins always have both. Managers keep them by default (as they
-- keep the other sensitive areas' defaults today). Staff have neither until an
-- admin opens one, for one person or for every staff member; a manager cannot
-- open either for anyone. Volunteers and parents are unchanged: their own
-- policies already narrow them to the young people on their own sessions.
--
-- How a young person's record is masked. Registers, sessions and the
-- directory all need a staff member to see names, so the row stays readable.
-- The table moves to the `private` schema (not exposed by the API) as
-- private.children_records, and public.children becomes a view over it that
-- blanks each sensitive column the caller has not been given, plus three
-- columns the app reads: medical_hidden, details_hidden (so a blank reads as
-- "ask an admin", never as "no allergies") and age_years (so registers can
-- still split under/over 18 without a date of birth). The view runs as the
-- caller (security_invoker), so every existing policy on the table still
-- applies. Writes go through INSTEAD OF triggers. Foreign keys, policies,
-- triggers and indexes follow the table, which keeps its OID.
--
-- From now on, ALTER TABLE on the young people table means
-- private.children_records; a new column is invisible to the app until it is
-- added to the view below (and, if sensitive, to the masked lists).

-- ---------------------------------------------------------------------------
-- 1. The permission
-- ---------------------------------------------------------------------------

create or replace function public.module_access_legacy_default(p_role text, p_module text)
 returns text
 language sql
 immutable
 set search_path to 'pg_catalog', 'public'
as $function$
  select case
    when p_role in ('owner','admin') then 'edit'
    when p_module in ('hr','templates','settings','branding') then 'none'
    when p_module = 'fundraising' and p_role = 'manager' then 'view'
    when p_role = 'staff' and p_module in ('safeguarding','medical_alerts','payments','hr_sensitive','fundraising','personal_details') then 'none'
    when p_role in ('manager','staff','volunteer','parent') then 'edit'
    else 'none'
  end;
$function$;

create or replace function public.enforce_module_grant_rules()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_actor_role  text;
  v_actor_org   uuid;
  v_target_role text;
  v_target_org  uuid;
  v_row         public.module_access_grants;
  v_old_level   text;
begin
  v_row := coalesce(new, old);
  if current_setting('app.applying_invite_access', true) = 'on' then
    return v_row;
  end if;
  if auth.uid() is null then
    return v_row;
  end if;
  select role, org_id into v_actor_role, v_actor_org
    from public.user_profiles where id = auth.uid();
  if v_actor_role is null or v_actor_role not in ('owner','admin','manager') then
    raise exception 'Only administrators and managers can change module access';
  end if;
  if v_row.org_id is distinct from v_actor_org then
    raise exception 'Cannot change module access outside your organisation';
  end if;
  select role, org_id into v_target_role, v_target_org
    from public.user_profiles where id = v_row.user_id;
  if v_target_org is distinct from v_actor_org then
    raise exception 'That person is not a member of your organisation';
  end if;
  if v_target_role in ('owner','admin') then
    raise exception 'Administrators have access to every module and cannot be restricted';
  end if;
  if v_target_role in ('volunteer','parent') then
    raise exception 'Volunteers and parents use their own portal and are not governed by module access';
  end if;
  if v_actor_role = 'manager' then
    if v_row.module_key in ('safeguarding','medical_alerts','payments','hr','hr_sensitive','fundraising','personal_details') then
      raise exception 'Only an administrator can change access to sensitive information';
    end if;
    if v_row.user_id = auth.uid() then
      raise exception 'You cannot change your own module access';
    end if;
    if v_target_role = 'manager' then
      raise exception 'Only administrators can change a manager''s module access';
    end if;
    if tg_op <> 'DELETE'
       and public.module_level_rank(new.level)
           > public.module_level_rank(public.module_access(new.module_key)) then
      raise exception 'You cannot grant a higher level of access than you have yourself';
    end if;
  end if;
  if tg_op = 'UPDATE' then v_old_level := old.level; end if;
  insert into public.module_access_audit (org_id, actor_id, target_user, module_key, old_level, new_level, action)
  values (v_row.org_id, auth.uid(), v_row.user_id, v_row.module_key,
          v_old_level, case when tg_op = 'DELETE' then null else new.level end, tg_op);
  return v_row;
end;
$function$;

-- Role defaults are written by admins only already (a trigger on
-- module_access_defaults), so a staff-wide "Personal details" switch is an
-- admin decision like every other sensitive one.

-- Whether the signed-in caller may see a young person's sensitive fields of
-- this kind. No signed-in user means the service key, a cron job or a public
-- form's own definer function: trusted, and never shown to a member. Platform
-- staff (Command Centre) are trusted as they are for two-step sign-in.
-- Volunteers and parents keep what they had: their policies already narrow
-- them to the young people on their own sessions, and module access does not
-- govern them, so nothing could ever open it again.
create or replace function public.child_field_visible(p_key text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
  select case
    when auth.uid() is null then true
    when exists (select 1 from public.super_admins s where s.id = auth.uid())
      or exists (select 1 from public.platform_users u where u.id = auth.uid()) then true
    when public.is_portal_user() then true
    else public.module_access(p_key) <> 'none'
  end;
$function$;

-- The app reads every level in one call; it needs the new one to say "ask an
-- admin" instead of showing an empty list.
create or replace function public.my_module_access()
 returns jsonb
 language sql
 stable
 set search_path to 'pg_catalog', 'public'
as $function$
  select coalesce(jsonb_object_agg(k, public.module_access(k)), '{}'::jsonb)
  from unnest(array[
    'calendar','planner','people','registers','volunteers','messaging','gallery',
    'safeguarding','forms','case_management','risk_assessments','medical_alerts',
    'reports','impact_outcomes','fundraising','hr','payments','resource_booking',
    'events_trips','parent_portal','mentoring','templates','personal_details'
  ]) as k;
$function$;

revoke execute on function public.child_field_visible(text) from public;
grant execute on function public.child_field_visible(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Young people: the table moves out of the API, a masking view takes its name
-- ---------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public;
-- The invoker view reads the table as the caller, so the caller needs these.
-- The API does not expose this schema, so nothing can reach it directly.
grant usage on schema private to anon, authenticated, service_role;

alter table public.children set schema private;
alter table private.children rename to children_records;

-- Realtime checks row policies only, not columns: it would hand every changed
-- row out whole. Nothing in the app subscribes to it.
do $$
begin
  if exists (select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'private' and tablename = 'children_records') then
    execute 'alter publication supabase_realtime drop table private.children_records';
  end if;
end $$;

create view public.children with (security_invoker = true) as
select
  c.id, c.org_id, c.first_name, c.last_name,
  case when v.details then c.date_of_birth end as date_of_birth,
  c.group_name,
  case when v.medical then c.allergies end as allergies,
  case when v.medical then c.medical_notes end as medical_notes,
  case when v.medical then c.sen end as sen,
  case when v.details then c.emergency_contact_name end as emergency_contact_name,
  case when v.details then c.emergency_contact_phone end as emergency_contact_phone,
  c.photo_url, c.active, c.created_at,
  case when v.medical then c.has_epipen end as has_epipen,
  case when v.medical then c.has_asthma end as has_asthma,
  case when v.medical then c.has_diabetes end as has_diabetes,
  case when v.medical then c.takes_medication end as takes_medication,
  case when v.medical then c.medication_details end as medication_details,
  case when v.medical then c.has_behaviour_plan end as has_behaviour_plan,
  case when v.medical then c.has_medication end as has_medication,
  case when v.medical then c.behaviour_plan_notes end as behaviour_plan_notes,
  case when v.details then c.parent_name end as parent_name,
  case when v.details then c.parent_phone end as parent_phone,
  case when v.details then c.travel_consent end as travel_consent,
  case when v.details then c.school end as school,
  case when v.details then c.notes end as notes,
  c.is_walk_in, c.profile_incomplete,
  case when v.details then c.collection_contacts end as collection_contacts,
  -- Whether collection is restricted stays visible: the person at the door
  -- must know to stop and ask. Who, and why, is a personal detail.
  c.collection_restricted,
  case when v.details then c.collection_restriction_note end as collection_restriction_note,
  case when v.details then c.parent_email end as parent_email,
  c.sms_opt_out,
  case when v.details then c.gender end as gender,
  case when v.details then c.pronouns end as pronouns,
  case when v.details then c.ethnicity end as ethnicity,
  case when v.details then c.first_language end as first_language,
  case when v.details then c.religion end as religion,
  case when v.details then c.address end as address,
  case when v.details then c.postcode end as postcode,
  c.year_group,
  case when v.medical then c.disability end as disability,
  case when v.details then c.free_school_meals end as free_school_meals,
  case when v.details then c.young_carer end as young_carer,
  case when v.details then c.looked_after end as looked_after,
  c.family_id,
  not v.medical as medical_hidden,
  not v.details as details_hidden,
  case when c.date_of_birth is not null
       then extract(year from age(current_date, c.date_of_birth))::int end as age_years
from private.children_records c
cross join (select public.child_field_visible('medical_alerts') as medical,
                   public.child_field_visible('personal_details') as details
             offset 0) v;  -- offset 0: worked out once per query, not once per row

comment on view public.children is
  'Young people, with medical and personal fields blanked unless the caller may see them (child_field_visible). The table is private.children_records.';

-- An INSERT through the view gets the table's defaults (id, created_at, ...).
do $$
declare r record;
begin
  for r in
    select a.attname, pg_get_expr(d.adbin, d.adrelid) as def
      from pg_attrdef d
      join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
     where d.adrelid = 'private.children_records'::regclass
       and exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = 'children' and c.column_name = a.attname)
  loop
    execute format('alter view public.children alter column %I set default %s', r.attname, r.def);
  end loop;
end $$;

-- Which view columns are masked by which permission. One list, used by the
-- write trigger below and by the tests.
create or replace function public.children_masked_columns(p_key text)
 returns text[]
 language sql
 immutable
 set search_path to 'pg_catalog'
as $function$
  select case p_key
    when 'medical_alerts' then array['allergies','medical_notes','sen','has_epipen','has_asthma',
      'has_diabetes','takes_medication','medication_details','has_behaviour_plan','has_medication',
      'behaviour_plan_notes','disability']
    when 'personal_details' then array['date_of_birth','emergency_contact_name','emergency_contact_phone',
      'parent_name','parent_phone','travel_consent','school','notes','collection_contacts',
      'collection_restriction_note','parent_email','gender','pronouns','ethnicity','first_language',
      'religion','address','postcode','free_school_meals','young_carer','looked_after']
    else array[]::text[]
  end;
$function$;

-- Writes through the view. Runs as the caller, so the table's own policies
-- decide what may be written, exactly as before.
--
-- Adding a young person: everything sent is stored, hidden fields included.
-- Someone without access can still pass on what a parent told them; they
-- just cannot read it back.
--
-- Changing one: a hidden field arrives blank (the caller was shown a blank),
-- and stays as stored. Sending real content for a field the caller cannot see
-- is refused rather than overwriting what an authorised colleague recorded.
create or replace function public.children_view_write()
 returns trigger
 language plpgsql
 security invoker
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_med     boolean := public.child_field_visible('medical_alerts');
  v_det     boolean := public.child_field_visible('personal_details');
  v_hidden  text[]  := '{}';
  v_new     jsonb;
  v_old     jsonb;
  v_cols    text;
  v_set     text;
  v_row     private.children_records;
  v_out     jsonb;
  k         text;
begin
  if not v_med then v_hidden := v_hidden || public.children_masked_columns('medical_alerts'); end if;
  if not v_det then v_hidden := v_hidden || public.children_masked_columns('personal_details'); end if;

  if tg_op = 'DELETE' then
    delete from private.children_records where id = old.id returning * into v_row;
    if v_row.id is null then return null; end if;
    return old;
  end if;

  v_new := to_jsonb(new) - 'medical_hidden' - 'details_hidden' - 'age_years';

  if tg_op = 'INSERT' then
    select string_agg(format('%I', key), ', ') into v_cols from jsonb_object_keys(v_new) key;
    execute format('insert into private.children_records (%s) select %s from jsonb_populate_record(null::private.children_records, $1) returning *',
                   v_cols, v_cols)
       using v_new into v_row;
  else
    v_old := to_jsonb(old) - 'medical_hidden' - 'details_hidden' - 'age_years';
    foreach k in array v_hidden loop
      if (v_new -> k) is distinct from (v_old -> k)
         and coalesce(v_new ->> k, '') not in ('', 'false', '[]', '{}') then
        raise exception 'You don''t have access to change % on a young person''s record. Ask an admin for access.',
          replace(k, '_', ' ') using errcode = '42501';
      end if;
      v_new := v_new - k;
    end loop;
    select string_agg(format('%I = r.%I', e.key, e.key), ', ') into v_set
      from jsonb_each(v_new) e
     where e.value is distinct from (v_old -> e.key);
    if v_set is null then
      select * into v_row from private.children_records where id = old.id;
    else
      execute format('update private.children_records c set %s from jsonb_populate_record(null::private.children_records, $1) r where c.id = $2 returning c.*',
                     v_set)
         using v_new, old.id into v_row;
    end if;
    if v_row.id is null then return null; end if;
  end if;

  -- Hand back the row as the caller may see it.
  v_out := to_jsonb(v_row);
  foreach k in array v_hidden loop
    v_out := jsonb_set(v_out, array[k], 'null'::jsonb);
  end loop;
  v_out := v_out || jsonb_build_object(
    'medical_hidden', not v_med,
    'details_hidden', not v_det,
    'age_years', case when v_row.date_of_birth is not null
                      then extract(year from age(current_date, v_row.date_of_birth))::int end);
  new := jsonb_populate_record(new, v_out);
  return new;
end;
$function$;

create trigger children_view_insert instead of insert on public.children
  for each row execute function public.children_view_write();
create trigger children_view_update instead of update on public.children
  for each row execute function public.children_view_write();
create trigger children_view_delete instead of delete on public.children
  for each row execute function public.children_view_write();

grant select, insert, update, delete on public.children to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Consents, registrations and volunteer applications: whole tables
-- ---------------------------------------------------------------------------
-- Every column of these is a personal detail, so the row is the unit. Public
-- forms write through their own definer functions and are not affected.

do $$
declare t text;
begin
  foreach t in array array['child_consents','child_registration_requests','volunteer_applications'] loop
    execute format('drop policy if exists %I on public.%I', 'personal details (read)', t);
    execute format('drop policy if exists %I on public.%I', 'personal details (insert)', t);
    execute format('drop policy if exists %I on public.%I', 'personal details (update)', t);
    execute format('drop policy if exists %I on public.%I', 'personal details (delete)', t);
    execute format('create policy %I on public.%I as restrictive for select to authenticated using ((select public.module_can_view(''personal_details'')))',
                   'personal details (read)', t);
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check ((select public.module_can_edit(''personal_details'')))',
                   'personal details (insert)', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using ((select public.module_can_edit(''personal_details''))) with check ((select public.module_can_edit(''personal_details'')))',
                   'personal details (update)', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using ((select public.module_can_edit(''personal_details'')))',
                   'personal details (delete)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Colleagues' and volunteers' private details leave user_profiles
-- ---------------------------------------------------------------------------
-- user_profiles is read by everyone in the organisation (names, roles,
-- photos). The private columns move to their own table with their own rule:
-- your own row, or anyone in your organisation if you may see personal
-- details. Every existing writer keeps working: a trigger on user_profiles
-- takes these columns off the row and files them in the new table, so the
-- columns on user_profiles are always empty (a check constraint says so).

create table if not exists public.member_private_details (
  user_id                        uuid primary key
                                   references public.user_profiles(id) on delete cascade
                                   deferrable initially deferred,
  org_id                         uuid references public.organisations(id) on delete cascade,
  date_of_birth                  date,
  address                        text,
  postcode                       text,
  medical_conditions             text,
  dietary_requirements           text,
  emergency_contact_name         text,
  emergency_contact_phone        text,
  emergency_contact_relationship text,
  dbs_number                     text,
  application_notes              text,
  updated_at                     timestamptz not null default now(),
  updated_by                     uuid default auth.uid()
);

create index if not exists member_private_details_org_idx on public.member_private_details (org_id);

alter table public.member_private_details enable row level security;

drop policy if exists "member_access" on public.member_private_details;
create policy "member_access" on public.member_private_details as restrictive for all to authenticated
  using ((select public.member_access_ok()) or user_id = (select auth.uid()))
  with check ((select public.member_access_ok()) or user_id = (select auth.uid()));

drop policy if exists "own or allowed: read" on public.member_private_details;
create policy "own or allowed: read" on public.member_private_details for select to authenticated
  using (user_id = (select auth.uid())
         or (org_id = (select public.get_my_org_id()) and (select public.module_can_view('personal_details'))));

drop policy if exists "own or allowed: insert" on public.member_private_details;
create policy "own or allowed: insert" on public.member_private_details for insert to authenticated
  with check (user_id = (select auth.uid())
              or (org_id = (select public.get_my_org_id()) and (select public.module_can_edit('personal_details'))));

drop policy if exists "own or allowed: update" on public.member_private_details;
create policy "own or allowed: update" on public.member_private_details for update to authenticated
  using (user_id = (select auth.uid())
         or (org_id = (select public.get_my_org_id()) and (select public.module_can_edit('personal_details'))))
  with check (user_id = (select auth.uid())
              or (org_id = (select public.get_my_org_id()) and (select public.module_can_edit('personal_details'))));

drop policy if exists "own or allowed: delete" on public.member_private_details;
create policy "own or allowed: delete" on public.member_private_details for delete to authenticated
  using (user_id = (select auth.uid())
         or (org_id = (select public.get_my_org_id()) and (select public.module_can_edit('personal_details'))));

grant select, insert, update, delete on public.member_private_details to authenticated, service_role;
revoke all on public.member_private_details from anon;

-- A row's organisation is always its person's, whatever a client sends.
create or replace function public.member_private_details_org()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  new.org_id := coalesce((select p.org_id from public.user_profiles p where p.id = new.user_id), new.org_id);
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$function$;

drop trigger if exists member_private_details_org on public.member_private_details;
create trigger member_private_details_org before insert or update on public.member_private_details
  for each row execute function public.member_private_details_org();

-- Read-only once a trial has ended, like every other organisation table.
drop trigger if exists trg_org_write_lock on public.member_private_details;
create trigger trg_org_write_lock before insert or update or delete on public.member_private_details
  for each row execute function public.enforce_org_write_lock();

-- Files the private columns written to user_profiles, and clears them there.
-- Definer: the row's own write was already allowed by user_profiles' policies
-- (yourself, or a manager/admin for a colleague), and this only moves it.
-- A blank sent through user_profiles leaves the filed value alone; clearing a
-- field is done on member_private_details itself.
create or replace function public.file_member_private_details()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  if tg_op = 'UPDATE' and new.org_id is distinct from old.org_id then
    update public.member_private_details set org_id = new.org_id where user_id = new.id;
  end if;

  if num_nonnulls(new.date_of_birth, new.address, new.postcode, new.medical_conditions,
                  new.dietary_requirements, new.emergency_contact_name, new.emergency_contact_phone,
                  new.emergency_contact_relationship, new.dbs_number, new.application_notes) = 0 then
    return new;
  end if;

  insert into public.member_private_details as m
    (user_id, org_id, date_of_birth, address, postcode, medical_conditions, dietary_requirements,
     emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, dbs_number,
     application_notes)
  values
    (new.id, new.org_id, new.date_of_birth, nullif(new.address, ''), nullif(new.postcode, ''),
     nullif(new.medical_conditions, ''), nullif(new.dietary_requirements, ''),
     nullif(new.emergency_contact_name, ''), nullif(new.emergency_contact_phone, ''),
     nullif(new.emergency_contact_relationship, ''), nullif(new.dbs_number, ''),
     nullif(new.application_notes, ''))
  on conflict (user_id) do update set
    org_id                         = excluded.org_id,
    date_of_birth                  = coalesce(excluded.date_of_birth, m.date_of_birth),
    address                        = coalesce(excluded.address, m.address),
    postcode                       = coalesce(excluded.postcode, m.postcode),
    medical_conditions             = coalesce(excluded.medical_conditions, m.medical_conditions),
    dietary_requirements           = coalesce(excluded.dietary_requirements, m.dietary_requirements),
    emergency_contact_name         = coalesce(excluded.emergency_contact_name, m.emergency_contact_name),
    emergency_contact_phone        = coalesce(excluded.emergency_contact_phone, m.emergency_contact_phone),
    emergency_contact_relationship = coalesce(excluded.emergency_contact_relationship, m.emergency_contact_relationship),
    dbs_number                     = coalesce(excluded.dbs_number, m.dbs_number),
    application_notes              = coalesce(excluded.application_notes, m.application_notes);

  new.date_of_birth := null; new.address := null; new.postcode := null;
  new.medical_conditions := null; new.dietary_requirements := null;
  new.emergency_contact_name := null; new.emergency_contact_phone := null;
  new.emergency_contact_relationship := null; new.dbs_number := null;
  new.application_notes := null;
  return new;
end;
$function$;

-- Named to run before the other BEFORE triggers on user_profiles (they fire
-- in name order), so none of them ever sees the private values.
drop trigger if exists a00_file_member_private_details on public.user_profiles;
create trigger a00_file_member_private_details before insert or update on public.user_profiles
  for each row execute function public.file_member_private_details();

-- Move what is already there. The trigger above does the filing.
update public.user_profiles
   set date_of_birth = date_of_birth
 where num_nonnulls(date_of_birth, address, postcode, medical_conditions, dietary_requirements,
                    emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
                    dbs_number, application_notes) > 0;

alter table public.user_profiles drop constraint if exists user_profiles_private_details_filed;
alter table public.user_profiles add constraint user_profiles_private_details_filed check (
  num_nonnulls(date_of_birth, address, postcode, medical_conditions, dietary_requirements,
               emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
               dbs_number, application_notes) = 0);

-- ---------------------------------------------------------------------------
-- 5. The legacy volunteers table
-- ---------------------------------------------------------------------------
-- Nothing in the app reads these five columns, and SECURITY DEFINER reports
-- (report_workforce_metrics) read them as the owner. Members keep every other
-- column. A column added later must be granted here too, or select=* on
-- volunteers fails.
revoke select on public.volunteers from anon, authenticated;
do $$
declare v_cols text;
begin
  select string_agg(format('%I', column_name), ', ') into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'volunteers'
     and column_name not in ('dob','dbs_number','dbs_expiry','emergency_contact_name','emergency_contact_phone');
  execute format('grant select (%s) on public.volunteers to authenticated', v_cols);
end $$;

-- ---------------------------------------------------------------------------
-- 6. Section password hashes off the organisations row
-- ---------------------------------------------------------------------------
-- Every member can read their organisation's row, so a bcrypt hash of the
-- Young People or Safeguarding password sat where any login could copy it and
-- guess offline. None is set on live today; this keeps it that way.

create table if not exists private.org_section_passwords (
  org_id     uuid not null references public.organisations(id) on delete cascade,
  section    text not null check (section in ('children','safeguarding','fundraising')),
  hash       text not null,
  updated_at timestamptz not null default now(),
  primary key (org_id, section)
);
revoke all on private.org_section_passwords from public, anon, authenticated;

insert into private.org_section_passwords (org_id, section, hash)
select id, 'children', children_password_hash from public.organisations where children_password_hash is not null
union all
select id, 'safeguarding', safeguarding_password_hash from public.organisations where safeguarding_password_hash is not null
union all
select id, 'fundraising', fundraising_password_hash from public.organisations where fundraising_password_hash is not null
on conflict do nothing;

update public.organisations
   set children_password_hash = null, safeguarding_password_hash = null, fundraising_password_hash = null
 where num_nonnulls(children_password_hash, safeguarding_password_hash, fundraising_password_hash) > 0;

alter table public.organisations drop constraint if exists organisations_section_passwords_private;
alter table public.organisations add constraint organisations_section_passwords_private check (
  num_nonnulls(children_password_hash, safeguarding_password_hash, fundraising_password_hash) = 0);

create or replace function public.children_password_status()
 returns boolean
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  return exists (select 1 from private.org_section_passwords
                  where org_id = public.get_my_org_id() and section = 'children');
end;
$function$;

create or replace function public.safeguarding_password_status()
 returns boolean
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  return exists (select 1 from private.org_section_passwords
                  where org_id = public.get_my_org_id() and section = 'safeguarding');
end;
$function$;

create or replace function public.set_children_password(new_password text)
 returns void
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare v_org_id uuid; v_role text;
begin
  select org_id, role into v_org_id, v_role from public.user_profiles where id = auth.uid();
  if v_org_id is null then raise exception 'No organisation found for user'; end if;
  if v_role not in ('admin','owner') then raise exception 'Only admins can set the children password'; end if;
  if new_password is null or length(new_password) < 4 then raise exception 'Password must be at least 4 characters'; end if;
  insert into private.org_section_passwords (org_id, section, hash)
  values (v_org_id, 'children', crypt(new_password, gen_salt('bf')))
  on conflict (org_id, section) do update set hash = excluded.hash, updated_at = now();
end;
$function$;

create or replace function public.set_safeguarding_password(new_password text)
 returns void
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare v_org_id uuid; v_role text;
begin
  select org_id, role into v_org_id, v_role from public.user_profiles where id = auth.uid();
  if v_org_id is null then raise exception 'No organisation found for user'; end if;
  if v_role not in ('admin','owner') then raise exception 'Only admins can set the safeguarding password'; end if;
  if new_password is null or length(new_password) < 4 then raise exception 'Password must be at least 4 characters'; end if;
  insert into private.org_section_passwords (org_id, section, hash)
  values (v_org_id, 'safeguarding', crypt(new_password, gen_salt('bf')))
  on conflict (org_id, section) do update set hash = excluded.hash, updated_at = now();
end;
$function$;

create or replace function public.clear_children_password()
 returns void
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare v_org_id uuid; v_role text;
begin
  select org_id, role into v_org_id, v_role from public.user_profiles where id = auth.uid();
  if v_role is null or v_role not in ('admin','owner') then raise exception 'Only admins can remove the children password'; end if;
  delete from private.org_section_passwords where org_id = v_org_id and section = 'children';
end;
$function$;

create or replace function public.clear_safeguarding_password()
 returns void
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare v_org_id uuid; v_role text;
begin
  select org_id, role into v_org_id, v_role from public.user_profiles where id = auth.uid();
  if v_role is null or v_role not in ('admin','owner') then raise exception 'Only admins can remove the safeguarding password'; end if;
  delete from private.org_section_passwords where org_id = v_org_id and section = 'safeguarding';
end;
$function$;

create or replace function public.verify_children_password(input_password text)
 returns boolean
 language plpgsql
 stable
 security definer
 set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare v_org_id uuid; v_hash text;
begin
  select org_id into v_org_id from public.user_profiles where id = auth.uid();
  if v_org_id is null then return false; end if;
  select hash into v_hash from private.org_section_passwords where org_id = v_org_id and section = 'children';
  if v_hash is null then return true; end if;
  return v_hash = crypt(input_password, v_hash);
end;
$function$;

create or replace function public.verify_safeguarding_password(input_password text)
 returns boolean
 language plpgsql
 stable
 security definer
 set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare v_org_id uuid; v_hash text;
begin
  select org_id into v_org_id from public.user_profiles where id = auth.uid();
  if v_org_id is null then return false; end if;
  select hash into v_hash from private.org_section_passwords where org_id = v_org_id and section = 'safeguarding';
  if v_hash is null then return true; end if;
  return v_hash = crypt(input_password, v_hash);
end;
$function$;

