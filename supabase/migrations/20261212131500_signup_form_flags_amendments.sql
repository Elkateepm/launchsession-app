-- Amendments to 20261212130000, on Moe's word:
--
-- 1. DBS/PVG certificate number and expiry keep being collected at
--    application stage (the deferral is cancelled). The dbs_status /
--    dbs_expiry_year columns from the first migration stay, unused by the
--    form, so nothing already applied has to be undone.
-- 2. "How did you find us?" is required on the volunteer form, stored in
--    referral_source / referral_detail (columns that already existed live
--    but were not in the repo migrations).
-- 3. Home address and postcode are required on all three forms, with a
--    light-touch UK postcode check.
--
-- The live database also had a second submit_volunteer_application
-- overload carrying home_town / occupation / referral / motivation that
-- was never in the repo. Two overloads made calls ambiguous, so this
-- replaces both with one function carrying every parameter; old and new
-- clients both resolve through the defaults.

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

  -- Home address and postcode, on every form. Checked here as well as in
  -- the form; the postcode check is light-touch UK format only.
  if coalesce(trim(p_children->0->>'address'), '') = ''
     or coalesce(trim(p_children->0->>'postcode'), '') = '' then
    raise exception 'Please add your home address and postcode.';
  end if;
  if upper(trim(p_children->0->>'postcode')) !~ '^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$'
     and upper(trim(p_children->0->>'postcode')) <> 'GIR 0AA' then
    raise exception 'That postcode does not look like a UK postcode. Please check it.';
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

drop function if exists public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,integer,boolean);
drop function if exists public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text);

create or replace function public.submit_volunteer_application(
  p_org_slug text, p_first_name text, p_last_name text default null, p_email text default null,
  p_phone text default null, p_dob date default null, p_emergency_contact_name text default null,
  p_emergency_contact_phone text default null, p_skills text[] default null, p_availability text[] default null,
  p_dbs_number text default null, p_dbs_expiry date default null, p_notes text default null,
  p_address text default null, p_postcode text default null,
  p_home_town text default null, p_occupation text default null,
  p_referral_source text default null, p_referral_detail text default null,
  p_volunteer_motivation text default null,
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

  -- Home address and postcode, as on the other sign-up forms.
  if coalesce(trim(p_address), '') = '' or coalesce(trim(p_postcode), '') = '' then
    raise exception 'Please add your home address and postcode.';
  end if;
  if upper(trim(p_postcode)) !~ '^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$'
     and upper(trim(p_postcode)) <> 'GIR 0AA' then
    raise exception 'That postcode does not look like a UK postcode. Please check it.';
  end if;

  -- How they found the organisation: it is how recruitment gets judged.
  if coalesce(trim(p_referral_source), '') = '' then
    raise exception 'Please tell us how you found us.';
  end if;

  if nullif(trim(coalesce(p_dbs_status, '')), '') is not null
     and trim(p_dbs_status) not in ('yes', 'no', 'in_progress') then
    raise exception 'One of the answers was not recognised.';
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
     or length(coalesce(p_home_town, '')) > 120
     or length(coalesce(p_occupation, '')) > 160
     or length(coalesce(p_referral_source, '')) > 100
     or length(coalesce(p_referral_detail, '')) > 200
     or length(coalesce(p_volunteer_motivation, '')) > 1000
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
    home_town, occupation, referral_source, referral_detail, volunteer_motivation,
    verification_token, email_verified,
    dbs_status, dbs_expiry_year, junior_volunteer, marketing_consent
  ) values (
    v_org_id,
    case when v_has_email then 'unverified' else 'pending' end,
    trim(p_first_name), p_last_name, p_email, p_phone, p_dob,
    p_emergency_contact_name, p_emergency_contact_phone, p_skills, p_availability,
    nullif(trim(coalesce(p_dbs_number, '')), ''), p_dbs_expiry, p_notes,
    nullif(trim(p_address), ''), nullif(upper(trim(p_postcode)), ''),
    nullif(trim(coalesce(p_home_town, '')), ''), nullif(trim(coalesce(p_occupation, '')), ''),
    trim(p_referral_source), nullif(trim(coalesce(p_referral_detail, '')), ''),
    nullif(trim(coalesce(p_volunteer_motivation, '')), ''),
    case when v_has_email then gen_random_uuid() else null end,
    false,
    nullif(trim(coalesce(p_dbs_status, '')), ''), p_dbs_expiry_year, v_junior,
    coalesce(p_marketing_consent, false)
  ) returning id into v_new_id;

  return v_new_id;
end;
$function$;

revoke all on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text,text,integer,boolean) from public;
grant execute on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text,text,integer,boolean) to anon, authenticated, service_role;
