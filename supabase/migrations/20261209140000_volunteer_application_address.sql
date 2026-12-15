-- Volunteer sign-up form collects a home address, like the young people form
-- (children.address + children.postcode). Both optional.
alter table public.volunteer_applications
  add column if not exists address text,
  add column if not exists postcode text;

-- Same function with two new optional parameters at the end. The old
-- signature goes so calls without an address still resolve (to this one,
-- through the defaults) and there is only one function to keep secure.
drop function if exists public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text);

create or replace function public.submit_volunteer_application(
  p_org_slug text, p_first_name text, p_last_name text default null, p_email text default null,
  p_phone text default null, p_dob date default null, p_emergency_contact_name text default null,
  p_emergency_contact_phone text default null, p_skills text[] default null, p_availability text[] default null,
  p_dbs_number text default null, p_dbs_expiry date default null, p_notes text default null,
  p_address text default null, p_postcode text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_org_id uuid;
  v_new_id uuid;
  v_has_email boolean;
begin
  if p_first_name is null or length(trim(p_first_name)) = 0 then
    raise exception 'First name is required';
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
    verification_token, email_verified
  ) values (
    v_org_id,
    case when v_has_email then 'unverified' else 'pending' end,
    trim(p_first_name), p_last_name, p_email, p_phone, p_dob,
    p_emergency_contact_name, p_emergency_contact_phone, p_skills, p_availability,
    p_dbs_number, p_dbs_expiry, p_notes,
    nullif(trim(p_address), ''), nullif(upper(trim(p_postcode)), ''),
    case when v_has_email then gen_random_uuid() else null end,
    false
  ) returning id into v_new_id;

  return v_new_id;
end;
$function$;

revoke all on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text) from public;
grant execute on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text) to anon, authenticated, service_role;
