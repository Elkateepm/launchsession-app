-- Ethnicity (added to the volunteer sign-up form on 12 Dec) follows an
-- accepted application onto the volunteer's private record, as the old
-- linkVolunteerRecord in api/invite-volunteer.js did. Only fills a blank:
-- an answer the volunteer already gave is kept. Staff-supplied invite
-- details never include ethnicity, so that path leaves it null.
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
    address, home_town, postcode, occupation, referral_source, referral_detail, volunteer_motivation, ethnicity, updated_by
  ) values (
    p_user_id, p_org_id, a.dob, a.emergency_contact_name, a.emergency_contact_phone,
    a.address, a.home_town, a.postcode, a.occupation, a.referral_source, a.referral_detail, a.volunteer_motivation, a.ethnicity, p_reviewer_id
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
    ethnicity = coalesce(nullif(d.ethnicity, ''), excluded.ethnicity),
    updated_by = p_reviewer_id
  where d.org_id = p_org_id;
  if not found then raise exception 'Private profile belongs to another organisation'; end if;
end;
$$;
revoke all on function public.attach_volunteer_details(uuid,uuid,uuid,text,text,text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.attach_volunteer_details(uuid,uuid,uuid,text,text,text,uuid,jsonb) to service_role;
