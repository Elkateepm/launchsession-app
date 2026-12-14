-- Ethnicity on the volunteer form, matching the young-person and adult
-- forms: same ONS census categories, optional, "Prefer not to say".
-- Stored on the application and carried into member_private_details (the
-- staff-only private table) when the volunteer is approved and invited.
-- It is not shown on the application card; like participant ethnicity it
-- belongs in totals, not on a person's listing.

alter table public.volunteer_applications
  add column if not exists ethnicity text;
alter table public.member_private_details
  add column if not exists ethnicity text;

drop function if exists public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text,text,integer,boolean,text);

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
  p_marketing_consent boolean default false,
  p_ethnicity text default null)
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
     or length(coalesce(p_ethnicity, '')) > 100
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
    dbs_status, dbs_expiry_year, junior_volunteer, marketing_consent, ethnicity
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
    coalesce(p_marketing_consent, false), nullif(trim(coalesce(p_ethnicity, '')), '')
  ) returning id into v_new_id;

  return v_new_id;
end;
$function$;

revoke all on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text,text,integer,boolean,text) from public;
grant execute on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text,text,integer,boolean,text) to anon, authenticated, service_role;
