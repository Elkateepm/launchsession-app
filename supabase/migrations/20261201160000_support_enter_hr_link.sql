-- Support access: "Open their account" failed for a super admin with an HR
-- record in their home organisation.
--
-- 1 Dec 2026, live: support_enter raised
--   update or delete on table "user_profiles" violates foreign key constraint
--   "hr_staff_user_org_fk" on table "hr_staff"
-- hr_staff (user_id, org_id) references user_profiles (id, org_id), so a
-- login with an HR record cannot change organisation. support_enter now
-- unlinks the super admin's home HR records for the visit (the records stay,
-- with user_id null) and remembers them on the grant; support_switch_home
-- (Leave, End, expiry sweep, switching to another org) links them back.
--
-- Re-runnable.

alter table public.support_access_grants add column if not exists home_hr_staff_ids uuid[];

create or replace function public.support_enter(p_grant_id uuid)
returns public.support_access_grants
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
  v_role text;
  v_other uuid;
  g public.support_access_grants;
begin
  if v_uid is null or not exists (select 1 from public.super_admins s where s.id = v_uid) then
    raise exception 'Only LaunchSession can use support access.' using errcode = '42501';
  end if;
  perform public.support_access_sweep();

  select * into g from public.support_access_grants where id = p_grant_id for update;
  if g.id is null or g.requested_by <> v_uid then
    raise exception 'This is not your request.' using errcode = '42501';
  end if;
  if g.status <> 'approved' or g.expires_at <= now() then
    raise exception 'This organisation has not given access, or it has ended.' using errcode = '42501';
  end if;
  if g.inside_since is not null then
    return g;                                     -- already in
  end if;

  -- One organisation at a time.
  select id into v_other from public.support_access_grants
   where requested_by = v_uid and inside_since is not null;
  if v_other is not null then
    perform public.support_switch_home(v_other);
    perform public.support_log(o, 'support', 'left', 'Switched to another organisation')
       from public.support_access_grants o where o.id = v_other;
  end if;

  select p.org_id, p.role into v_org, v_role from public.user_profiles p where p.id = v_uid for update;
  if not found or v_role is null then
    raise exception 'This LaunchSession account has no app profile to switch.' using errcode = '22023';
  end if;
  if v_org = g.org_id then
    raise exception 'You are already a member of this organisation.' using errcode = '22023';
  end if;

  update public.support_access_grants
     set inside_since = now(), home_org_id = v_org, home_role = v_role
   where id = g.id
   returning * into g;

  -- The super admin's HR record in their home organisation points at their
  -- login *and* that organisation (hr_staff_user_org_fk), so moving the login
  -- was refused. Unlink it for the visit; support_switch_home links it back.
  with unlinked as (
    update public.hr_staff h set user_id = null
     where h.user_id = v_uid and h.org_id = v_org
    returning h.id
  )
  update public.support_access_grants
     set home_hr_staff_ids = (select coalesce(array_agg(id), '{}') from unlinked)
   where id = g.id
   returning * into g;

  perform set_config('app.support_switch', 'on', true);
  perform set_config('app.claiming_invite', 'on', true);
  update public.user_profiles set org_id = g.org_id, role = 'admin' where id = v_uid;
  perform set_config('app.claiming_invite', '', true);
  perform set_config('app.support_switch', '', true);

  perform public.support_log(g, 'support', 'entered', null);
  perform public.notify_users(g.org_id, public.support_org_deciders(g.org_id), 'security',
    'support_access_entered', 'LaunchSession support opened your account',
    coalesce(g.requested_by_name, 'LaunchSession support')
      || ' is in your account now. Everything they open or change is in Settings, LaunchSession support. You can end it at any time.',
    '/?tab=settings&section=support', 'normal');
  return g;
end
$$;

create or replace function public.support_switch_home(p_grant_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.support_access_grants;
begin
  select * into g from public.support_access_grants where id = p_grant_id for update;
  if g.id is null or g.inside_since is null then return; end if;

  perform set_config('app.support_switch', 'on', true);
  perform set_config('app.claiming_invite', 'on', true);
  update public.user_profiles
     set org_id = (select o.id from public.organisations o where o.id = g.home_org_id),
         role   = g.home_role
   where id = g.requested_by and org_id is not distinct from g.org_id;
  perform set_config('app.claiming_invite', '', true);
  perform set_config('app.support_switch', '', true);

  -- Link their home HR record back, only if the login really is home again
  -- and nobody has linked that record to someone else meanwhile.
  update public.hr_staff h set user_id = g.requested_by
   where h.id = any(coalesce(g.home_hr_staff_ids, '{}'))
     and h.user_id is null
     and h.org_id = g.home_org_id
     and exists (select 1 from public.user_profiles p where p.id = g.requested_by and p.org_id = g.home_org_id);

  update public.support_access_grants
     set inside_since = null, home_org_id = null, home_role = null, home_hr_staff_ids = null
   where id = g.id;
end
$$;
