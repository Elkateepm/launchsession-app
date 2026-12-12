-- Sign-up form flags: make the public forms safe and honest to fill in.
--
-- 1. Emergency contact is required on all three forms (young person, adult
--    participant, volunteer), enforced here as well as in the form.
-- 2. Volunteers must give a date of birth and be 16 or over; 16-17 year
--    olds are flagged junior_volunteer so staff apply supervision/DBS rules.
-- 3. The registering parent/carer says their relationship to the child.
-- 4. Authorised collectors are captured per child.
-- 5. Organisations can set their own privacy page; the forms link to it,
--    falling back to the LaunchSession privacy page.
-- 6. The DBS/PVG certificate number is no longer collected at application
--    stage -- only whether they have a check, and its expiry year. Numbers
--    already stored are left untouched; a number sent by an old client is
--    ignored rather than stored.
-- 7. Staff are notified when a volunteer application becomes visible
--    (pending), mirroring child registrations.
-- 8. Photo consent splits into internal use and public use. The old single
--    consent maps to internal; public defaults off.
-- 9. Marketing consent is captured distinctly. It is stored only -- nothing
--    sends on it yet.
--
-- All columns are additive. Existing rows keep working: relationship and
-- collectors are nullable, marketing defaults off, photo_internal is
-- backfilled from the old consent_photo.

alter table public.child_registration_requests
  add column if not exists parent_relationship text,
  add column if not exists authorised_collectors text,
  add column if not exists consent_photo_internal boolean not null default false,
  add column if not exists consent_photo_public boolean not null default false,
  add column if not exists marketing_consent boolean not null default false;

-- children is a masked view over private.children_records (see
-- 20261210235500): the columns live underneath, the view blanks them
-- without the matching permission, and children_masked_columns() carries
-- them so the write trigger refuses edits from callers who cannot see them.
-- Relationship and authorised collectors sit with collection (like
-- parent_name); marketing consent sits with personal details.
alter table private.children_records
  add column if not exists parent_relationship text,
  add column if not exists authorised_collectors text,
  add column if not exists marketing_consent boolean not null default false;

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
      'parent_phone','school','notes','parent_email','young_person_phone','young_person_email','gender','pronouns',
      'ethnicity','first_language','religion','address','postcode','free_school_meals','young_carer','looked_after',
      'marketing_consent']
    when 'collection' then array['parent_name','travel_consent','collection_contacts','collection_restriction_note',
      'parent_relationship','authorised_collectors']
    else array[]::text[]
  end;
$function$;

alter table public.volunteer_applications
  add column if not exists dbs_status text,
  add column if not exists dbs_expiry_year integer,
  add column if not exists junior_volunteer boolean not null default false,
  add column if not exists marketing_consent boolean not null default false;

alter table public.organisations
  add column if not exists privacy_url text;

-- Old single photo consent was "photos for the organisation's use": that is
-- internal use. Public use was never asked, so it stays off.
update public.child_registration_requests
   set consent_photo_internal = consent_photo
 where consent_photo_internal is distinct from consent_photo;

alter table public.child_consents
  drop constraint if exists child_consents_consent_type_check;
alter table public.child_consents
  add constraint child_consents_consent_type_check
  check (consent_type = any (array['photo','photo_internal','photo_public','trip','medical','data_sharing']));

insert into public.child_consents (org_id, child_id, consent_type, status, granted_by, granted_at, updated_at, notes)
select org_id, child_id, 'photo_internal', status, granted_by, granted_at, now(),
       'Carried over from the old single photo consent'
  from public.child_consents
 where consent_type = 'photo'
on conflict (child_id, consent_type) do nothing;

create or replace view public.children with (security_invoker = true) as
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
  case when v.collection then c.parent_name end as parent_name,
  case when v.details then c.parent_phone end as parent_phone,
  case when v.collection then c.travel_consent end as travel_consent,
  case when v.details then c.school end as school,
  case when v.details then c.notes end as notes,
  c.is_walk_in, c.profile_incomplete,
  case when v.collection then c.collection_contacts end as collection_contacts,
  c.collection_restricted,
  case when v.collection then c.collection_restriction_note end as collection_restriction_note,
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
       then extract(year from age(current_date, c.date_of_birth))::int end as age_years,
  not v.collection as collection_hidden,
  case when v.details then c.young_person_phone end as young_person_phone,
  case when v.details then c.young_person_email end as young_person_email,
  case when v.collection then c.parent_relationship end as parent_relationship,
  case when v.collection then c.authorised_collectors end as authorised_collectors,
  case when v.details then c.marketing_consent end as marketing_consent
from private.children_records c
cross join (select public.child_field_visible('medical_alerts') as medical,
                   public.child_field_visible('personal_details') as details,
                   public.child_field_visible('personal_details')
                     or public.child_field_visible('registers') as collection
             offset 0) v;  -- offset 0: worked out once per query, not once per row

-- The public forms read the organisation through this view. Recreated with
-- privacy_url; everything else identical.
create or replace view public.organisations_public as
  select id, name, slug, logo_url, primary_color, secondary_color, nation, city, privacy_url
    from public.organisations
   where status = any (array['active'::text, 'trial'::text]);


-- Young person / adult participant submissions. Same signature as
-- 20261210190000; the new answers ride in p_children, as self_registered
-- and the home address already do, so old and new clients both resolve.
create or replace function public.submit_child_registrations(
  p_org_slug text, p_parent_name text, p_parent_phone text, p_parent_email text,
  p_emergency_contact_name text, p_emergency_contact_phone text, p_children jsonb,
  p_session_id uuid default null)
returns integer
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_org_id uuid;
  v_child jsonb;
  v_count int;
  v_dob date;
  v_family_id uuid;
  v_postcode text;
  v_answer text;
  v_session_id uuid;
  v_self boolean;
begin
  if p_children is null or jsonb_typeof(p_children) <> 'array' then
    raise exception 'No children were submitted';
  end if;

  v_count := jsonb_array_length(p_children);
  if v_count = 0 then
    raise exception 'No children were submitted';
  end if;
  -- An upper bound so one call cannot be used to bulk-insert past the rate
  -- limit, which counts calls rather than rows.
  if v_count > 10 then
    raise exception 'You can register up to 10 young people on one form. Please submit the rest separately.';
  end if;

  if length(coalesce(p_parent_name, '')) > 200
     or length(coalesce(p_parent_phone, '')) > 40
     or length(coalesce(p_parent_email, '')) > 254
     or length(coalesce(p_emergency_contact_name, '')) > 200
     or length(coalesce(p_emergency_contact_phone, '')) > 40
  then
    raise exception 'One or more fields are longer than we can accept. Please shorten them and try again.';
  end if;

  -- Someone we can reach in an emergency, on every form. A registration
  -- without one leaves staff with nobody to call.
  if coalesce(trim(p_emergency_contact_name), '') = ''
     or coalesce(trim(p_emergency_contact_phone), '') = '' then
    raise exception 'Please add an emergency contact: someone we can reach in an emergency, with their phone number.';
  end if;

  if p_parent_email is not null and length(trim(p_parent_email)) > 0
     and p_parent_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That email address does not look valid.';
  end if;

  select id into v_org_id from public.organisations
   where slug = p_org_slug and status in ('active', 'trial');
  if v_org_id is null then
    raise exception 'Organisation not found or not accepting registrations';
  end if;

  -- Same limits as the single-child path. Counted per call, which is why the
  -- number of children per call is capped above.
  if not check_rate_limit('child-reg:org:' || v_org_id::text, 60, 3600)
     or not check_rate_limit('child-reg:global', 400, 3600) then
    raise exception 'Too many registrations have been submitted recently. Please try again shortly.';
  end if;

  -- Sent from a register's Invite: keep the session, so approving the
  -- request puts them on that register. Only a session of this organisation
  -- whose register is still open; anything else is dropped, not refused, so
  -- a parent with an old link can still register.
  if p_session_id is not null then
    select s.id into v_session_id from public.sessions s
     where s.id = p_session_id and s.org_id = v_org_id and s.closed_at is null;
  end if;

  -- 18 or over and signing up themselves (the invite's "18 or over" link):
  -- one person, their own date of birth, and it must say 18 or over. Their
  -- own phone and email arrive in the parent fields, which the app labels
  -- "Contact" for anyone 18 or over.
  v_self := coalesce((p_children->0->>'self_registered')::boolean, false);
  if v_self then
    if v_count <> 1 then
      raise exception 'Signing up yourself is for one person at a time.';
    end if;
    v_dob := nullif(p_children->0->>'date_of_birth', '')::date;
    if v_dob is null then
      raise exception 'Please add your date of birth.';
    end if;
    if v_dob > (current_date - interval '18 years')::date then
      raise exception 'You need to be 18 or over to sign yourself up. If you are under 18, please ask a parent or carer to fill in the form.';
    end if;
  end if;

  -- Who is registering this young person, and how are they related? Staff
  -- approving the request need to know. Someone signing themselves up (18+)
  -- has no parent/carer relationship to give.
  if not v_self then
    if coalesce(trim(p_children->0->>'parent_relationship'), '') = '' then
      raise exception 'Please tell us your relationship to the young person.';
    end if;
    if length(p_children->0->>'parent_relationship') > 120 then
      raise exception 'One or more fields are longer than we can accept. Please shorten them and try again.';
    end if;
  end if;

  -- Brothers and sisters on one form share a family id, as on the staff form.
  if v_count > 1 then
    v_family_id := gen_random_uuid();
  end if;

  for v_child in select * from jsonb_array_elements(p_children)
  loop
    if coalesce(trim(v_child->>'first_name'), '') = '' then
      raise exception 'Every young person needs a first name.';
    end if;

    -- The same limits the children table enforces, checked here so a parent
    -- gets a readable message now rather than staff hitting it on approval.
    if length(v_child->>'first_name') > 120
       or length(coalesce(v_child->>'last_name', '')) > 120
       or length(coalesce(v_child->>'school', '')) > 200
       or length(coalesce(v_child->>'allergies', '')) > 2000
       or length(coalesce(v_child->>'medical_notes', '')) > 4000
       or length(coalesce(v_child->>'medication_details', '')) > 2000
       or length(coalesce(v_child->>'behaviour_plan_notes', '')) > 4000
       or length(coalesce(v_child->>'notes', '')) > 4000
       or length(coalesce(v_child->>'address', '')) > 300
       or length(coalesce(v_child->>'postcode', '')) > 10
       or length(coalesce(v_child->>'year_group', '')) > 40
       or length(coalesce(v_child->>'gender', '')) > 60
       or length(coalesce(v_child->>'pronouns', '')) > 40
       or length(coalesce(v_child->>'ethnicity', '')) > 120
       or length(coalesce(v_child->>'first_language', '')) > 60
       or length(coalesce(v_child->>'religion', '')) > 60
       or length(coalesce(v_child->>'sen', '')) > 2000
       or length(coalesce(v_child->>'authorised_collectors', '')) > 1000
    then
      raise exception 'One or more fields are longer than we can accept. Please shorten them and try again.';
    end if;

    foreach v_answer in array array[
      v_child->>'disability', v_child->>'free_school_meals', v_child->>'young_carer', v_child->>'looked_after']
    loop
      if nullif(v_answer, '') is not null and v_answer not in ('yes', 'no', 'not_sure') then
        raise exception 'One of the answers was not recognised. Please choose Yes, No or Not sure.';
      end if;
    end loop;

    v_dob := nullif(v_child->>'date_of_birth', '')::date;
    if v_dob is not null
       -- Young people are under 30; an adult signing up themselves may be any age.
       and (v_dob > current_date or v_dob < current_date - (case when v_self then interval '120 years' else interval '30 years' end)) then
      raise exception 'A date of birth does not look valid.';
    end if;

    v_postcode := nullif(upper(trim(coalesce(v_child->>'postcode', ''))), '');

    insert into public.child_registration_requests (
      org_id, status, first_name, last_name, date_of_birth, school, year_group,
      parent_name, parent_phone, parent_email, emergency_contact_name, emergency_contact_phone,
      address, postcode,
      gender, pronouns, ethnicity, first_language, religion,
      disability, free_school_meals, young_carer, looked_after,
      allergies, medical_notes, has_asthma, has_diabetes, takes_medication, medication_details,
      has_epipen, sen, has_behaviour_plan, behaviour_plan_notes,
      travel_consent, consent_photo, consent_trip, consent_medical, consent_data_sharing, notes,
      family_id, session_id, self_registered,
      parent_relationship, authorised_collectors,
      consent_photo_internal, consent_photo_public, marketing_consent
    ) values (
      v_org_id, 'pending',
      trim(v_child->>'first_name'),
      nullif(trim(coalesce(v_child->>'last_name', '')), ''),
      v_dob,
      nullif(trim(coalesce(v_child->>'school', '')), ''),
      nullif(trim(coalesce(v_child->>'year_group', '')), ''),
      p_parent_name, p_parent_phone, p_parent_email,
      p_emergency_contact_name, p_emergency_contact_phone,
      nullif(trim(coalesce(v_child->>'address', '')), ''),
      v_postcode,
      nullif(trim(coalesce(v_child->>'gender', '')), ''),
      nullif(trim(coalesce(v_child->>'pronouns', '')), ''),
      nullif(trim(coalesce(v_child->>'ethnicity', '')), ''),
      nullif(trim(coalesce(v_child->>'first_language', '')), ''),
      nullif(trim(coalesce(v_child->>'religion', '')), ''),
      nullif(v_child->>'disability', ''),
      nullif(v_child->>'free_school_meals', ''),
      nullif(v_child->>'young_carer', ''),
      nullif(v_child->>'looked_after', ''),
      nullif(v_child->>'allergies', ''),
      nullif(v_child->>'medical_notes', ''),
      coalesce((v_child->>'has_asthma')::boolean, false),
      coalesce((v_child->>'has_diabetes')::boolean, false),
      coalesce((v_child->>'takes_medication')::boolean, false),
      nullif(v_child->>'medication_details', ''),
      coalesce((v_child->>'has_epipen')::boolean, false),
      nullif(trim(coalesce(v_child->>'sen', '')), ''),
      coalesce((v_child->>'has_behaviour_plan')::boolean, false),
      nullif(v_child->>'behaviour_plan_notes', ''),
      coalesce((v_child->>'travel_consent')::boolean, false),
      -- consent_photo is the old single consent, kept in step with internal
      -- use so anything still reading it sees the narrower permission.
      coalesce((v_child->>'consent_photo_internal')::boolean, (v_child->>'consent_photo')::boolean, false),
      coalesce((v_child->>'consent_trip')::boolean, false),
      coalesce((v_child->>'consent_medical')::boolean, false),
      coalesce((v_child->>'consent_data_sharing')::boolean, false),
      nullif(v_child->>'notes', ''),
      v_family_id, v_session_id, v_self,
      case when v_self then null else nullif(trim(coalesce(v_child->>'parent_relationship', '')), '') end,
      nullif(trim(coalesce(v_child->>'authorised_collectors', '')), ''),
      coalesce((v_child->>'consent_photo_internal')::boolean, (v_child->>'consent_photo')::boolean, false),
      coalesce((v_child->>'consent_photo_public')::boolean, false),
      coalesce((v_child->>'marketing_consent')::boolean, false)
    );
  end loop;

  return v_count;
end;
$function$;

-- Volunteer applications. Three parameters added at the end with defaults;
-- the old signature is dropped so there is only one function to keep secure,
-- and calls from an older client still resolve through the defaults.
drop function if exists public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text);

create or replace function public.submit_volunteer_application(
  p_org_slug text, p_first_name text, p_last_name text default null, p_email text default null,
  p_phone text default null, p_dob date default null, p_emergency_contact_name text default null,
  p_emergency_contact_phone text default null, p_skills text[] default null, p_availability text[] default null,
  p_dbs_number text default null, p_dbs_expiry date default null, p_notes text default null,
  p_address text default null, p_postcode text default null,
  p_dbs_status text default null, p_dbs_expiry_year integer default null,
  p_marketing_consent boolean default false)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_org_id uuid;
  v_new_id uuid;
  v_has_email boolean;
  v_today date := (now() at time zone 'Europe/London')::date;
  v_junior boolean := false;
begin
  if p_first_name is null or length(trim(p_first_name)) = 0 then
    raise exception 'First name is required';
  end if;

  -- Someone we can reach in an emergency, as on the other sign-up forms.
  if coalesce(trim(p_emergency_contact_name), '') = ''
     or coalesce(trim(p_emergency_contact_phone), '') = '' then
    raise exception 'Please add an emergency contact: someone we can reach in an emergency, with their phone number.';
  end if;

  -- Volunteers must be 16 or over. The date of birth decides DBS eligibility
  -- and supervision, so it is required rather than optional.
  if p_dob is null then
    raise exception 'Please add your date of birth. Volunteers need to be 16 or over.';
  end if;
  if p_dob > v_today then
    raise exception 'That date of birth is in the future. Please check it.';
  end if;
  if p_dob > (v_today - interval '16 years')::date then
    raise exception 'You need to be 16 or over to volunteer. Please check your date of birth.';
  end if;
  if p_dob < (v_today - interval '120 years')::date then
    raise exception 'That date of birth does not look valid.';
  end if;
  -- 16 and 17 year olds are welcome, but staff must see it at a glance.
  v_junior := p_dob > (v_today - interval '18 years')::date;

  -- Whether they have a check, not the certificate number: the number is
  -- captured by staff once the person actually volunteers.
  if nullif(trim(coalesce(p_dbs_status, '')), '') is not null
     and trim(p_dbs_status) not in ('yes', 'no', 'in_progress') then
    raise exception 'One of the answers was not recognised.';
  end if;
  if p_dbs_expiry_year is not null
     and (p_dbs_expiry_year < extract(year from v_today)::int - 10
          or p_dbs_expiry_year > extract(year from v_today)::int + 10) then
    raise exception 'That expiry year does not look valid.';
  end if;

  if length(p_first_name) > 120
     or length(coalesce(p_last_name, '')) > 120
     or length(coalesce(p_email, '')) > 254
     or length(coalesce(p_phone, '')) > 40
     or length(coalesce(p_emergency_contact_name, '')) > 200
     or length(coalesce(p_emergency_contact_phone, '')) > 40
     or length(coalesce(p_dbs_number, '')) > 64
     or length(coalesce(p_notes, '')) > 4000
     or length(coalesce(p_address, '')) > 500
     or length(coalesce(p_postcode, '')) > 16
     or coalesce(cardinality(p_skills), 0) > 50
     or coalesce(cardinality(p_availability), 0) > 50
     or length(coalesce(array_to_string(p_skills, ','), '')) > 2000
     or length(coalesce(array_to_string(p_availability, ','), '')) > 2000
  then
    raise exception 'One or more fields are longer than we can accept. Please shorten them and try again.';
  end if;

  v_has_email := p_email is not null and length(trim(p_email)) > 0;

  if v_has_email and p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That email address does not look valid.';
  end if;

  select id into v_org_id from public.organisations
   where slug = p_org_slug and status in ('active', 'trial');
  if v_org_id is null then
    raise exception 'Organisation not found or not accepting applications';
  end if;

  if not check_rate_limit('vol-app:org:' || v_org_id::text, 30, 3600)
     or not check_rate_limit('vol-app:global', 200, 3600) then
    raise exception 'Too many applications have been submitted recently. Please try again shortly.';
  end if;

  insert into public.volunteer_applications (
    org_id, status, first_name, last_name, email, phone, dob,
    emergency_contact_name, emergency_contact_phone, skills, availability,
    dbs_number, dbs_expiry, notes, address, postcode,
    verification_token, email_verified,
    dbs_status, dbs_expiry_year, junior_volunteer, marketing_consent
  ) values (
    v_org_id,
    case when v_has_email then 'unverified' else 'pending' end,
    trim(p_first_name), p_last_name, p_email, p_phone, p_dob,
    p_emergency_contact_name, p_emergency_contact_phone, p_skills, p_availability,
    -- p_dbs_number / p_dbs_expiry stay in the signature so an older client
    -- still resolves, but the values are deliberately not stored.
    null, null, p_notes,
    nullif(trim(p_address), ''), nullif(upper(trim(p_postcode)), ''),
    case when v_has_email then gen_random_uuid() else null end,
    false,
    nullif(trim(coalesce(p_dbs_status, '')), ''), p_dbs_expiry_year, v_junior,
    coalesce(p_marketing_consent, false)
  ) returning id into v_new_id;

  return v_new_id;
end;
$function$;

revoke all on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,integer,boolean) from public;
grant execute on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,integer,boolean) to anon, authenticated, service_role;

-- Staff notification when a volunteer application becomes visible.
--
-- Until now nothing told staff an application had arrived; it sat in the
-- Volunteers page until someone happened to look. This mirrors
-- trg_notify_child_registration: bell rows written here (so it works even
-- without push configured), then a real push via pg_net to db_event_push.
-- bell_already_written stops the push endpoint writing the bell rows a
-- second time.
--
-- Fires only on becoming 'pending': straight away for phone-only
-- applications, and on email verification for the rest. An 'unverified'
-- application is invisible to the org and must not notify anyone.
create or replace function public.trg_notify_volunteer_application()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'extensions', 'vault'
as $function$
declare
  v_admin_ids uuid[];
  v_secret text;
  v_body text;
begin
  select array_agg(id) into v_admin_ids from user_profiles where org_id = NEW.org_id and role in ('admin','owner');
  if v_admin_ids is null or array_length(v_admin_ids, 1) is null then
    return NEW;
  end if;

  v_body := trim(coalesce(NEW.first_name, '') || ' ' || coalesce(NEW.last_name, ''))
            || ' has applied to volunteer'
            || case when NEW.junior_volunteer then ' (under 18 — junior volunteer)' else '' end
            || ' and is awaiting review.';

  perform public.notify_users(NEW.org_id, v_admin_ids, 'volunteers', 'VOLUNTEER_APPLICATION_SUBMITTED',
    'New volunteer application', v_body, '/?tab=volunteers', 'high');

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
  if v_secret is not null then
    perform net.http_post(
      url := 'https://app.launchsession.co.uk/api/send-form-email',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
      body := jsonb_build_object(
        'type', 'db_event_push', 'event_type', 'VOLUNTEER_APPLICATION_SUBMITTED',
        'org_id', NEW.org_id, 'recipient_ids', to_jsonb(v_admin_ids),
        'body_override', v_body, 'bell_already_written', true
      )
    );
  end if;

  return NEW;
end;
$function$;

drop trigger if exists volunteer_application_notify_insert on public.volunteer_applications;
create trigger volunteer_application_notify_insert
  after insert on public.volunteer_applications
  for each row when (new.status = 'pending')
  execute function public.trg_notify_volunteer_application();

drop trigger if exists volunteer_application_notify_verified on public.volunteer_applications;
create trigger volunteer_application_notify_verified
  after update of status on public.volunteer_applications
  for each row when (old.status = 'unverified' and new.status = 'pending')
  execute function public.trg_notify_volunteer_application();

-- The child-registration trigger, brought into the repo and taught the same
-- bell_already_written flag so its bell rows are not written twice either.
-- Behaviour otherwise identical to the live function.
create or replace function public.trg_notify_child_registration()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'extensions', 'vault'
as $function$
declare
  v_admin_ids uuid[];
  v_secret text;
  v_body text;
begin
  select array_agg(id) into v_admin_ids from user_profiles where org_id = NEW.org_id and role in ('admin','owner');
  if v_admin_ids is null or array_length(v_admin_ids, 1) is null then
    return NEW;
  end if;

  v_body := coalesce(NEW.parent_name, 'A parent') || ' has submitted a registration for ' ||
            coalesce(NEW.first_name || ' ' || NEW.last_name, 'a young person') || ' awaiting approval.';

  perform public.notify_users(NEW.org_id, v_admin_ids, 'children', 'CHILD_REGISTRATION_SUBMITTED', 'New registration to authorise',
    v_body, '/?tab=children&sub=requests', 'high');

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
  if v_secret is not null then
    perform net.http_post(
      url := 'https://app.launchsession.co.uk/api/send-form-email',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
      body := jsonb_build_object(
        'type', 'db_event_push', 'event_type', 'CHILD_REGISTRATION_SUBMITTED',
        'org_id', NEW.org_id, 'recipient_ids', to_jsonb(v_admin_ids),
        'body_override', v_body, 'bell_already_written', true
      )
    );
  end if;

  return NEW;
end;
$function$;

-- Details checks learn the split photo consents. Identical to
-- 20261211090000 apart from the consent list.
create or replace function public.submit_details_check(p_token text, p_person jsonb, p_consents jsonb default '{}'::jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_req     public.details_check_requests;
  v_child   private.children_records;
  v_row     jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_old     jsonb;
  v_new     jsonb;
  v_text    text;
  v_dob     date;
  v_granted boolean;
  f         record;
  k         text;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,128}$' then
    raise exception 'This link is not valid.';
  end if;
  if p_person is null or jsonb_typeof(p_person) <> 'object' then
    raise exception 'Nothing was sent.';
  end if;
  if p_consents is not null and jsonb_typeof(p_consents) <> 'object' then
    raise exception 'Nothing was sent.';
  end if;
  if not public.check_rate_limit('details-check:submit:global', 600, 3600) then
    raise exception 'Too many requests just now. Please try again in a few minutes.';
  end if;

  select * into v_req from public.details_check_requests
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;
  if v_req.id is null then
    raise exception 'This link is not valid.';
  end if;
  if v_req.status <> 'sent' then
    raise exception 'These details have already been sent back. Thank you.';
  end if;
  if v_req.expires_at <= now() then
    raise exception 'This link has expired. Please ask the organisation for a new one.';
  end if;

  select * into v_child from private.children_records where id = v_req.child_id;
  if v_child.id is null or not coalesce(v_child.active, false) then
    raise exception 'This link has expired. Please ask the organisation for a new one.';
  end if;
  v_row := to_jsonb(v_child);

  for f in select * from public.details_check_field_kinds() loop
    continue when not (p_person ? f.field);
    v_text := nullif(btrim(coalesce(p_person ->> f.field, '')), '');

    -- The same limits the sign-up form has.
    if v_text is not null and length(v_text) > (case
         when f.field in ('medical_notes', 'behaviour_plan_notes') then 4000
         when f.field in ('allergies', 'medication_details', 'sen') then 2000
         when f.field = 'address' then 300
         when f.field = 'parent_email' then 254
         when f.field in ('parent_phone', 'emergency_contact_phone', 'year_group', 'pronouns') then 40
         when f.field = 'postcode' then 10
         else 200 end) then
      raise exception 'One or more answers are longer than we can accept. Please shorten them and try again.';
    end if;

    if f.kind = 'bool' then
      v_new := to_jsonb(coalesce((p_person ->> f.field)::boolean, false));
      v_old := to_jsonb(coalesce((v_row ->> f.field)::boolean, false));
    elsif f.kind = 'date' then
      v_dob := v_text::date;
      if v_dob is not null and (v_dob > (now() at time zone 'Europe/London')::date
                                or v_dob < (now() at time zone 'Europe/London')::date - interval '120 years') then
        raise exception 'The date of birth does not look right.';
      end if;
      v_new := coalesce(to_jsonb(v_dob), 'null'::jsonb);
      v_old := coalesce(v_row -> f.field, 'null'::jsonb);
    else
      if f.kind = 'postcode' then v_text := upper(v_text); end if;
      if f.kind = 'email' then
        v_text := lower(v_text);
        if v_text is not null and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
          raise exception 'That email address does not look right.';
        end if;
      end if;
      if f.kind = 'answer' and v_text is not null and v_text not in ('yes', 'no', 'not_sure') then
        raise exception 'One of the answers was not recognised.';
      end if;
      -- First names cannot be blanked: the record needs one.
      if f.field = 'first_name' and v_text is null then
        raise exception 'A first name is needed.';
      end if;
      v_new := coalesce(to_jsonb(v_text), 'null'::jsonb);
      v_old := coalesce(v_row -> f.field, 'null'::jsonb);
      -- Spacing and case alone are not a change worth a member of staff's time.
      if f.kind in ('email', 'postcode') and lower(coalesce(v_old #>> '{}', '')) = lower(coalesce(v_text, '')) then
        continue;
      end if;
      if f.kind = 'text' and btrim(coalesce(v_old #>> '{}', '')) = coalesce(v_text, '') then
        continue;
      end if;
    end if;

    if v_new is distinct from v_old then
      v_changes := v_changes || jsonb_build_object(f.field, jsonb_build_object('from', v_old, 'to', v_new));
    end if;
  end loop;

  foreach k in array array['photo', 'photo_internal', 'photo_public', 'trip', 'medical', 'data_sharing'] loop
    continue when p_consents is null or not (p_consents ? k);
    select cc.status = 'granted' into v_granted from public.child_consents cc
     where cc.child_id = v_child.id and cc.consent_type = k;
    if coalesce((p_consents ->> k)::boolean, false) is distinct from coalesce(v_granted, false) then
      v_changes := v_changes || jsonb_build_object('consent:' || k, jsonb_build_object(
        'from', to_jsonb(coalesce(v_granted, false)), 'to', to_jsonb(coalesce((p_consents ->> k)::boolean, false))));
    end if;
  end loop;

  if v_changes = '{}'::jsonb then
    update public.details_check_requests
       set status = 'confirmed', submitted_at = now(), changed_count = 0
     where id = v_req.id;
    return 'confirmed';
  end if;

  insert into public.details_check_answers (request_id, org_id, child_id, changes)
  values (v_req.id, v_req.org_id, v_req.child_id, v_changes);
  update public.details_check_requests
     set status = 'submitted', submitted_at = now(),
         changed_count = (select count(*) from jsonb_object_keys(v_changes))
   where id = v_req.id;
  return 'submitted';
end;
$$;
revoke all on function public.submit_details_check(text, jsonb, jsonb) from public;
grant execute on function public.submit_details_check(text, jsonb, jsonb) to anon, authenticated;
