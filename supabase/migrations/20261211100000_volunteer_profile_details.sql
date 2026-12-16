-- Both tables already enforce personal_details access. Never put these
-- answers on the team-wide user_profiles row or in invitation metadata.
alter table public.volunteer_applications
  add column if not exists home_town text check (length(home_town) <= 120),
  add column if not exists occupation text check (length(occupation) <= 160),
  add column if not exists referral_source text check (length(referral_source) <= 100),
  add column if not exists referral_detail text check (length(referral_detail) <= 200),
  add column if not exists volunteer_motivation text check (length(volunteer_motivation) <= 1000);

alter table public.member_private_details
  add column if not exists home_town text check (length(home_town) <= 120),
  add column if not exists occupation text check (length(occupation) <= 160),
  add column if not exists referral_source text check (length(referral_source) <= 100),
  add column if not exists referral_detail text check (length(referral_detail) <= 200),
  add column if not exists volunteer_motivation text check (length(volunteer_motivation) <= 1000);

-- Preserve the town on older volunteer profiles. New writes stay private.
insert into public.member_private_details as d (user_id, org_id, home_town)
select id, org_id, trim(city) from public.user_profiles
where role = 'volunteer' and length(trim(city)) between 1 and 120
on conflict (user_id) do update set home_town = excluded.home_town
where d.home_town is null and d.org_id = excluded.org_id;

-- Keep one submission signature. Trailing defaults support existing forms
-- and preserve the same verification and rate limits.
drop function if exists public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text);

create or replace function public.submit_volunteer_application(
  p_org_slug text, p_first_name text, p_last_name text default null, p_email text default null,
  p_phone text default null, p_dob date default null, p_emergency_contact_name text default null,
  p_emergency_contact_phone text default null, p_skills text[] default null, p_availability text[] default null,
  p_dbs_number text default null, p_dbs_expiry date default null, p_notes text default null,
  p_address text default null, p_postcode text default null,
  p_home_town text default null, p_occupation text default null, p_referral_source text default null,
  p_referral_detail text default null, p_volunteer_motivation text default null)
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
     or length(p_home_town) > 120
     or length(p_occupation) > 160
     or length(p_referral_source) > 100
     or length(p_referral_detail) > 200
     or length(p_volunteer_motivation) > 1000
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
    verification_token, email_verified
  ) values (
    v_org_id,
    case when v_has_email then 'unverified' else 'pending' end,
    trim(p_first_name), p_last_name, p_email, p_phone, p_dob,
    p_emergency_contact_name, p_emergency_contact_phone, p_skills, p_availability,
    p_dbs_number, p_dbs_expiry, p_notes,
    nullif(trim(p_address), ''), nullif(upper(trim(p_postcode)), ''),
    nullif(trim(p_home_town), ''), nullif(trim(p_occupation), ''),
    nullif(trim(p_referral_source), ''), nullif(trim(p_referral_detail), ''),
    nullif(trim(p_volunteer_motivation), ''),
    case when v_has_email then gen_random_uuid() else null end,
    false
  ) returning id into v_new_id;

  return v_new_id;
end;
$function$;

revoke all on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text) from public;
grant execute on function public.submit_volunteer_application(text,text,text,text,text,date,text,text,text[],text[],text,date,text,text,text,text,text,text,text,text) to anon, authenticated, service_role;

-- The invite API checks the caller's permissions first. Lock the destination
-- and source together so a failed copy never marks an application accepted.
-- No email-only matching: families can share an inbox.
create or replace function public.attach_volunteer_details(
  p_org_id uuid, p_user_id uuid, p_reviewer_id uuid, p_email text, p_name text, p_status text,
  p_application_id uuid default null, p_details jsonb default '{}'::jsonb
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  a public.volunteer_applications%rowtype;
begin
  if coalesce(v_email, '') = '' or p_status is null or p_status not in ('active', 'pending_invite') then
    raise exception 'Invalid invite';
  end if;
  insert into public.user_profiles as p (id, email, full_name, org_id, role, status)
  values (p_user_id, v_email, p_name, p_org_id, 'volunteer', p_status)
  on conflict (id) do update set
    email = excluded.email, full_name = coalesce(nullif(p.full_name, ''), excluded.full_name),
    org_id = excluded.org_id, role = excluded.role, status = excluded.status,
    invite_email_status = case when p_status = 'pending_invite' then null else p.invite_email_status end
  where p.org_id is null or (p.org_id = p_org_id and p.role = 'volunteer');
  if not found then raise exception 'Account already belongs to another role or organisation'; end if;

  if p_application_id is not null then
    select * into a from public.volunteer_applications
      where id = p_application_id and org_id = p_org_id for update;
    if not found or (nullif(trim(a.email), '') is not null and lower(trim(a.email)) <> v_email) then
      raise exception 'Application does not match this invitation';
    end if;
    if a.status = 'accepted' and a.resulting_volunteer_id = p_user_id then return; end if;
    if a.status not in ('approved', 'pending') or a.resulting_volunteer_id is not null then
      raise exception 'Application is no longer waiting';
    end if;

    update public.user_profiles set
      phone = coalesce(nullif(phone, ''), a.phone),
      skills = case when coalesce(cardinality(skills), 0) = 0 then coalesce(a.skills, skills) else skills end
    where id = p_user_id and org_id = p_org_id;

    update public.volunteer_applications set status = 'accepted',
      resulting_volunteer_id = p_user_id, reviewed_by = p_reviewer_id, reviewed_at = now()
      where id = a.id and org_id = p_org_id;
  else
    a.address := nullif(trim(p_details->>'address'), '');
    a.home_town := nullif(trim(p_details->>'home_town'), '');
    a.postcode := nullif(upper(trim(p_details->>'postcode')), '');
    a.occupation := nullif(trim(p_details->>'occupation'), '');
    a.referral_source := nullif(trim(p_details->>'referral_source'), '');
    a.referral_detail := nullif(trim(p_details->>'referral_detail'), '');
    a.volunteer_motivation := nullif(trim(p_details->>'volunteer_motivation'), '');
  end if;

  -- Never copy application notes (which can include internal notes) into
  -- self-service fields. Do not combine two different street addresses.
  insert into public.member_private_details as d (
    user_id, org_id, date_of_birth, emergency_contact_name, emergency_contact_phone,
    address, home_town, postcode, occupation, referral_source, referral_detail, volunteer_motivation, updated_by
  ) values (
    p_user_id, p_org_id, a.dob, a.emergency_contact_name, a.emergency_contact_phone,
    a.address, a.home_town, a.postcode, a.occupation, a.referral_source, a.referral_detail, a.volunteer_motivation, p_reviewer_id
  ) on conflict (user_id) do update set
    date_of_birth = coalesce(d.date_of_birth, excluded.date_of_birth),
    emergency_contact_name = coalesce(nullif(d.emergency_contact_name, ''), excluded.emergency_contact_name),
    emergency_contact_phone = coalesce(nullif(d.emergency_contact_phone, ''), excluded.emergency_contact_phone),
    address = coalesce(nullif(d.address, ''), excluded.address),
    home_town = case when nullif(d.address, '') is not null and d.address is distinct from excluded.address
      then d.home_town else coalesce(nullif(d.home_town, ''), excluded.home_town) end,
    postcode = case when nullif(d.address, '') is not null and d.address is distinct from excluded.address
      then d.postcode else coalesce(nullif(d.postcode, ''), excluded.postcode) end,
    occupation = coalesce(nullif(d.occupation, ''), excluded.occupation),
    referral_source = coalesce(nullif(d.referral_source, ''), excluded.referral_source),
    referral_detail = case when d.referral_source is not null and d.referral_source is distinct from excluded.referral_source
      then d.referral_detail else coalesce(nullif(d.referral_detail, ''), excluded.referral_detail) end,
    volunteer_motivation = coalesce(nullif(d.volunteer_motivation, ''), excluded.volunteer_motivation),
    updated_by = p_reviewer_id
  where d.org_id = p_org_id;
  if not found then raise exception 'Private profile belongs to another organisation'; end if;
end;
$$;
revoke all on function public.attach_volunteer_details(uuid,uuid,uuid,text,text,text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.attach_volunteer_details(uuid,uuid,uuid,text,text,text,uuid,jsonb) to service_role;
