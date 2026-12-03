-- Choose what an invited manager or staff member can open, when you invite
-- them.
--
-- An invite has no account behind it until the person sets a password, and
-- module_access_grants needs a user_id, so the choice is kept on the invite
-- and applied by claim_invite_profile() as the account is created. Before
-- this, a new staff member got the role's access and an admin had to find
-- them in Team access afterwards to change it.

alter table public.admin_invites
  add column if not exists access jsonb,
  add column if not exists access_preset text,
  add column if not exists invited_by uuid references auth.users(id) on delete set null;

alter table public.admin_invites
  drop constraint if exists admin_invites_access_shape,
  add constraint admin_invites_access_shape check (access is null or jsonb_typeof(access) = 'object'),
  drop constraint if exists admin_invites_access_preset_length,
  add constraint admin_invites_access_preset_length check (access_preset is null or length(access_preset) <= 60);

-- The grant rules trigger, unchanged except for the first check: while
-- claim_invite_profile() writes the access an admin chose for the invite, the
-- person signing in is the invitee, who may not grant anything themselves.
-- The flag is transaction-local and only that function sets it (clients
-- cannot call set_config), the same pattern as app.claiming_invite.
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

  -- The service key (invite flows, org provisioning, the admin client) has no
  -- auth.uid(). It is already trusted; these rules bound what a signed-in
  -- human can do to their colleagues.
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

  -- Administrators always resolve to 'edit', so a grant against one is a row
  -- that silently does nothing. Refusing it is better than storing a lie that
  -- reads as a restriction on the Access screen.
  if v_target_role in ('owner','admin') then
    raise exception 'Administrators have access to every module and cannot be restricted';
  end if;

  -- Same reasoning for the portal roles: module access does not govern them.
  if v_target_role in ('volunteer','parent') then
    raise exception 'Volunteers and parents use their own portal and are not governed by module access';
  end if;

  if v_actor_role = 'manager' then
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

-- claim_invite_profile, unchanged up to the profile insert; then, for a
-- manager or staff invite that carries a choice, that choice becomes the
-- person's own access settings, logged as the inviter's change.
create or replace function public.claim_invite_profile(p_token uuid)
 returns table(org_slug text, role text)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  inv         record;
  actor       uuid := auth.uid();
  actor_email text;
  inv_role    text;
  new_status  text;
begin
  if actor is null then
    raise exception 'You must be signed in to claim an invite';
  end if;

  select * into inv from public.admin_invites
  where token = p_token and status = 'pending';

  if inv is null then
    raise exception 'Invite not found or already used';
  end if;

  select email into actor_email from auth.users where id = actor;

  -- The token alone is not enough. Without this, anyone holding a leaked
  -- invite link could attach a different account to the organisation.
  if lower(coalesce(actor_email, '')) <> lower(inv.email) then
    raise exception 'This invite was issued to a different email address';
  end if;

  inv_role := coalesce(inv.role, 'staff');

  -- One claim per organisation at a time, so two admin invites into an empty
  -- organisation cannot both see "no approvers yet" and both skip approval.
  perform pg_advisory_xact_lock(hashtext('claim_invite_profile:' || inv.org_id::text));

  if inv_role in ('owner', 'admin') and not exists (
    select 1 from public.user_profiles p
    where p.org_id = inv.org_id
      and p.id <> actor
      and p.role in ('owner', 'admin', 'manager')
      and p.approval_status = 'approved'
  ) then
    new_status := 'approved';
  else
    new_status := 'pending';
  end if;

  -- Transaction-local, so the guard trigger lets this one write through
  -- without opening a hole for ordinary client updates.
  perform set_config('app.claiming_invite', 'on', true);

  insert into public.user_profiles (id, org_id, email, full_name, role, approval_status, approved_at)
  values (actor, inv.org_id, inv.email, inv.full_name, inv_role, new_status,
          case when new_status = 'approved' then now() end)
  on conflict (id) do update
    set org_id          = excluded.org_id,
        email           = excluded.email,
        full_name       = coalesce(excluded.full_name, public.user_profiles.full_name),
        role            = excluded.role,
        approval_status = excluded.approval_status,
        approved_by     = null,
        approved_at     = excluded.approved_at;

  -- What the admin chose to let them open. Only known areas and levels are
  -- written; anything else in the invite is ignored rather than stored.
  if inv.access is not null and inv_role in ('manager', 'staff') then
    perform set_config('app.applying_invite_access', 'on', true);

    insert into public.module_access_grants (org_id, user_id, module_key, level, granted_by, note)
    select inv.org_id, actor, a.key, a.value, inv.invited_by, 'Chosen when invited'
      from jsonb_each_text(inv.access) a
     where a.key = any (array['people','planner','registers','calendar','safeguarding','risk_assessments',
                              'medical_alerts','forms','volunteers','messaging','gallery','reports',
                              'impact_outcomes','payments','resource_booking','events_trips','mentoring',
                              'hr','hr_sensitive'])
       and a.value in ('none', 'view', 'edit')
    on conflict (org_id, user_id, module_key) do update
      set level = excluded.level, granted_by = excluded.granted_by, note = excluded.note;

    insert into public.module_access_audit (org_id, actor_id, target_user, module_key, old_level, new_level, action)
    select inv.org_id, inv.invited_by, actor, g.module_key, null, g.level, 'INVITE'
      from public.module_access_grants g
     where g.org_id = inv.org_id and g.user_id = actor and g.note = 'Chosen when invited';

    perform set_config('app.applying_invite_access', 'off', true);
  end if;

  update public.admin_invites
     set status = 'accepted', accepted_at = now()
   where id = inv.id;

  return query
    select o.slug, inv_role
    from public.organisations o where o.id = inv.org_id;
end $function$;
