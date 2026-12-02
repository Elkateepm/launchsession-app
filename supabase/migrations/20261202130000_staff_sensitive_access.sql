-- Sensitive information is closed to staff until an admin opens it.
--
-- Sensitive here means safeguarding records (concerns, cases, case notes,
-- safeguarding documents), medical alerts, payments, HR, and disciplinary
-- records. A staff member could open the first three by default before this.
-- Now they need an admin to open them: for that one person (a grant in Team
-- access) or for every staff member (the staff role setting, which only an
-- admin can change). Managers can no longer open these for anyone.
--
-- Reporting a worry is not the same as reading the safeguarding file, and it
-- must never depend on access. Anyone on the team can still raise a concern,
-- and can see the concerns they raised themselves, and nothing else there.
--
-- Applies after 20261202120000_invite_access.sql, which last redefined
-- enforce_module_grant_rules(); the invite flag is kept below.

create or replace function public.module_access_legacy_default(p_role text, p_module text)
 returns text
 language sql
 immutable
 set search_path to 'pg_catalog', 'public'
as $function$
  select case
    when p_role in ('owner','admin') then 'edit'
    -- Admin-only surfaces stay admin-only regardless; these already resolve
    -- through is_org_admin() in their own policies and in the nav.
    when p_module in ('hr','templates','settings','branding') then 'none'
    -- Sensitive information: staff only with an admin's say-so, which is a
    -- grant or a role default and so never reaches this fallback.
    when p_role = 'staff' and p_module in ('safeguarding','medical_alerts','payments','hr_sensitive') then 'none'
    when p_role in ('manager','staff','volunteer','parent') then 'edit'
    else 'none'
  end;
$function$;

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

  -- claim_invite_profile() writing the access an admin chose on the invite.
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
    -- Sensitive information is opened, or closed, by an admin only.
    if v_row.module_key in ('safeguarding','medical_alerts','payments','hr','hr_sensitive') then
      raise exception 'Only an administrator can change access to sensitive information';
    end if;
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

-- Raising a concern: anyone on the team, whatever their safeguarding access.
-- Without access they can file one and read back only what they filed. (The
-- permissive policies already keep both to the person's own organisation.)
drop policy if exists "module gate: safeguarding (insert)" on public.cause_for_concern;
create policy "module gate: safeguarding (insert)" on public.cause_for_concern
  as restrictive for insert to authenticated
  with check ((select public.module_can_edit('safeguarding')) or submitted_by = (select auth.uid()));

drop policy if exists "module gate: safeguarding (read)" on public.cause_for_concern;
create policy "module gate: safeguarding (read)" on public.cause_for_concern
  as restrictive for select to authenticated
  using ((select public.module_can_view('safeguarding')) or submitted_by = (select auth.uid()));
