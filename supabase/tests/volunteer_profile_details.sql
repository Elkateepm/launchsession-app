-- Integration check for a database with two organisations and a volunteer.
-- All changes roll back. No email delivery or external invite API calls.
begin;
set local lock_timeout = '2s';
do $$
declare
  v record;
  other_admin uuid;
begin
  select p.id, p.org_id, o.slug, a.id as admin_id into strict v
  from public.user_profiles p join public.organisations o on o.id = p.org_id
  join public.user_profiles a on a.org_id = o.id and a.role in ('admin','owner') and a.status = 'active'
  where p.role = 'volunteer' and p.status in ('active','pending_invite')
    and o.status in ('active','trial') and not public.org_write_locked(o.id)
  limit 1;
  select id into strict other_admin from public.user_profiles
  where org_id <> v.org_id and role in ('admin','owner') and status = 'active' limit 1;
  perform set_config('test.vol', v.id::text, true);
  perform set_config('test.org', v.org_id::text, true);
  perform set_config('test.slug', v.slug, true);
  perform set_config('test.admin', v.admin_id::text, true);
  perform set_config('test.other', other_admin::text, true);
  if exists (
    select 1 from pg_proc where oid = 'public.attach_volunteer_details'::regproc
      and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))
  ) then raise exception 'Only the service may attach details'; end if;
end $$;

set local role anon;
do $$
declare app uuid;
begin
  app := public.submit_volunteer_application(current_setting('test.slug'), 'Example',
    p_address => 'Example Street', p_postcode => 'eh1', p_home_town => 'Edinburgh',
    p_occupation => 'Example occupation', p_referral_source => 'Social media',
    p_referral_detail => 'Example campaign', p_volunteer_motivation => 'Example motivation',
    p_notes => 'Internal example');
  perform set_config('test.app', app::text, true);
  if has_table_privilege(current_user, 'public.member_private_details', 'select') then
    raise exception 'Unexpected anonymous private read';
  end if;
  perform public.submit_volunteer_application(current_setting('test.slug'), 'Old form');
end $$;
reset role;

set local role service_role;
do $$
declare
  v public.user_profiles%rowtype;
  app uuid := current_setting('test.app')::uuid;
  reviewer uuid := current_setting('test.admin')::uuid;
begin
  select * into strict v from public.user_profiles where id = current_setting('test.vol')::uuid;
  update public.member_private_details set address = null, home_town = null, postcode = null,
    occupation = 'Keep this', referral_source = null, referral_detail = null, volunteer_motivation = null
  where user_id = v.id;
  if not found then
    insert into public.member_private_details(user_id, org_id, occupation) values (v.id, v.org_id, 'Keep this');
  end if;
  update public.volunteer_applications set email = 'different@example.invalid' where id = app;
  begin
    perform public.attach_volunteer_details(v.org_id, v.id, reviewer, v.email, v.full_name, v.status, app);
    raise exception 'Mismatched email unexpectedly accepted';
  exception when raise_exception then
    if sqlerrm <> 'Application does not match this invitation' then raise; end if;
  end;
  update public.volunteer_applications set email = v.email where id = app;
  perform public.attach_volunteer_details(v.org_id, v.id, reviewer, v.email, v.full_name, v.status, app);
  if not exists (select 1 from public.volunteer_applications where id = app and status = 'accepted'
    and resulting_volunteer_id = v.id) then raise exception 'Application link failed'; end if;
end $$;
reset role;

set local role authenticated;
do $$
declare v uuid := current_setting('test.vol')::uuid;
begin
  perform set_config('request.jwt.claim.sub', v::text, true);
  if not exists (select 1 from public.member_private_details where user_id = v
    and address = 'Example Street' and home_town = 'Edinburgh' and postcode = 'EH1'
    and occupation = 'Keep this' and referral_detail = 'Example campaign'
    and volunteer_motivation = 'Example motivation' and application_notes is distinct from 'Internal example')
  then raise exception 'Own details or preservation failed'; end if;
  insert into public.member_private_details(user_id, occupation) values (v, 'Edited')
    on conflict (user_id) do update set occupation = excluded.occupation;
  perform set_config('request.jwt.claim.sub', current_setting('test.admin'), true);
  if not exists (select 1 from public.member_private_details where user_id = v and occupation = 'Edited')
    then raise exception 'Same organisation admin read failed'; end if;
  perform set_config('request.jwt.claim.sub', current_setting('test.other'), true);
  if exists (select 1 from public.member_private_details where user_id = v)
    or exists (select 1 from public.volunteer_applications where id = current_setting('test.app')::uuid)
    then raise exception 'Cross-organisation read allowed'; end if;
  update public.member_private_details set occupation = 'Forbidden' where user_id = v;
  if found then raise exception 'Cross-organisation write allowed'; end if;
end $$;
reset role;
select 'Volunteer profile checks passed' as result;
rollback;
