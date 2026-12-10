-- Invite to a session from the live register.
--
-- The register's new Invite button sends the public young-person sign-up form
-- (/register-child/<org>?s=<session>) by QR code, text, WhatsApp or email. The
-- link carries only the session's id, never a person's details.
--
-- 1. child_registration_requests.session_id: the session the invite was for.
--    Approving the request (Young People > Registration requests, or the
--    register's own "Signed up from your invite" list) adds them to that
--    register as Expected.
-- 2. submit_child_registrations gains p_session_id (default null), so the form
--    live today, which does not send it, keeps working. The old 7-argument
--    function is dropped first: leaving it beside the new one would make a
--    call without p_session_id ambiguous for PostgREST.
-- 3. public_session_for_signup: the form shows which session it is for. Title,
--    day, times and place of one session of the named organisation, and only
--    while its register is open. Nothing about who is on it.

alter table public.child_registration_requests
  add column if not exists session_id uuid references public.sessions(id) on delete set null;

create index if not exists child_registration_requests_session_idx
  on public.child_registration_requests (session_id) where session_id is not null;

drop function if exists public.submit_child_registrations(text, text, text, text, text, text, jsonb);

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
       and (v_dob > current_date or v_dob < current_date - interval '30 years') then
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
      family_id, session_id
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
      coalesce((v_child->>'consent_photo')::boolean, false),
      coalesce((v_child->>'consent_trip')::boolean, false),
      coalesce((v_child->>'consent_medical')::boolean, false),
      coalesce((v_child->>'consent_data_sharing')::boolean, false),
      nullif(v_child->>'notes', ''),
      v_family_id, v_session_id
    );
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.submit_child_registrations(text, text, text, text, text, text, jsonb, uuid) from public;
grant execute on function public.submit_child_registrations(text, text, text, text, text, text, jsonb, uuid) to anon, authenticated, service_role;

create or replace function public.public_session_for_signup(p_org_slug text, p_session_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select jsonb_build_object(
    'id', s.id, 'title', s.title, 'session_date', s.session_date,
    'start_time', s.start_time, 'end_time', s.end_time, 'location', s.location)
    from public.sessions s
    join public.organisations o on o.id = s.org_id
   where o.slug = p_org_slug and o.status in ('active', 'trial')
     and s.id = p_session_id and s.closed_at is null
$function$;

revoke all on function public.public_session_for_signup(text, uuid) from public;
grant execute on function public.public_session_for_signup(text, uuid) to anon, authenticated, service_role;
