-- When a trial (or a paid plan) ends, the organisation becomes truly read-only.
--
-- The lock from 20260922_trial_plan_entitlements.sql only ever stopped one
-- kind of write: a signed-in user writing straight to a table that carries the
-- trigger. Checked on 2 Dec 2026, with three organisations already past their
-- trial end, a locked organisation could still:
--
--   * do anything that goes through a SECURITY DEFINER function -- create
--     sessions (create_session_with_dependencies), duplicate projects,
--     generate project days, every HR and disciplinary action, send internal
--     mail, set the section passwords. Inside those functions current_user is
--     the owner, not 'authenticated', so the trigger waved them through;
--   * edit the organisation itself (name, branding, groups, DSL details) --
--     organisations has no org_id column, so it never got the trigger;
--   * add, edit and re-role team members (user_profiles was exempt whole),
--     send new invites, and make join links;
--   * write to org_payment_settings, team_join_links and team_join_requests,
--     which were created after the trigger was generated and never got it;
--   * upload, replace and delete files in every storage bucket.
--
-- After this migration a signed-in member of a locked organisation can still:
--   * read everything (nothing here touches reads);
--   * sign in, finish setting up their own account, change their own profile,
--     password, two-step and notification settings;
--   * choose a plan, including claiming the charity discount (Settings >
--     Billing), and finish first-time onboarding, so a founder whose trial
--     lapsed before they set up is never wedged out of the screen that pays;
--   * remove a team member, cancel an invite or remove the join link. Taking
--     access away is the one kind of change a read-only organisation must
--     still be able to make: it holds children's records.
--
-- Unchanged on purpose: service_role (the Stripe webhook's write is what lifts
-- the lock), pg_cron jobs, anon (public forms -- a parent registering a child
-- is not the organisation's write), and LaunchSession staff
-- (org_write_locked() already exempts super_admins).
--
-- Safe to run more than once.

-- ── Who is asking ────────────────────────────────────────────────────────
-- The role PostgREST put on the request: 'authenticated' for a signed-in app
-- user, 'anon', 'service_role', or '' for anything that did not come through
-- the API (pg_cron, migrations, the dashboard). Unlike current_user it does not
-- change inside a SECURITY DEFINER function.
create or replace function public.request_jwt_role()
returns text
language sql
stable
set search_path = pg_catalog
as $$
  -- Same sources, in the same order, as Supabase's auth.role().
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    '')
$$;

comment on function public.request_jwt_role() is
  'The PostgREST role of the current request, unaffected by SECURITY DEFINER. Empty outside the API.';

-- True when this write must be refused because p_org is read-only.
--
-- p_direct is the caller trigger's own `current_user = ''authenticated''`: a
-- signed-in user writing straight to a table, which was always locked.
-- Otherwise the write is happening inside a SECURITY DEFINER function. It is
-- locked when the request came from a signed-in user who belongs to p_org --
-- that is the organisation acting through an RPC. A signed-in person who does
-- not belong to it (a parent with their own account filling in a public form)
-- is treated like anon, as before.
--
-- A write that only happens because of another write -- a foreign-key cascade,
-- or a trigger's own insert -- is judged by the write that caused it, which
-- was checked one level up. Without this, removing a member (allowed) would
-- fail on the ON DELETE SET NULL it causes in a locked table.
create or replace function public.org_write_lock_applies(p_direct boolean, p_org uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_org is null then return false; end if;
  -- Claiming an invite is signing in, not editing: claim_invite_profile()
  -- writes the person's own profile and, since 20261202120000_invite_access,
  -- the access the inviter chose (module_access_grants). It marks itself with
  -- this transaction-local flag, which clients cannot set (the profile guard
  -- trusts it the same way).
  if current_setting('app.claiming_invite', true) = 'on' then return false; end if;
  if not coalesce(p_direct, false) then
    if public.request_jwt_role() <> 'authenticated' then return false; end if;
    if pg_trigger_depth() > 1 then return false; end if;
  end if;
  -- Nearly every write is to an organisation that is not locked: answer that
  -- with one lookup before looking at membership.
  if not public.org_write_locked(p_org) then return false; end if;
  if coalesce(p_direct, false) then return true; end if;
  return exists (select 1 from public.user_profiles up
                  where up.id = auth.uid() and up.org_id = p_org);
end;
$$;

revoke all on function public.org_write_lock_applies(boolean, uuid) from public, anon;
grant execute on function public.org_write_lock_applies(boolean, uuid) to authenticated, service_role;

comment on function public.org_write_lock_applies(boolean, uuid) is
  'Whether a write to p_org by the current request must be refused because the organisation is read-only.';

-- ── The table trigger ────────────────────────────────────────────────────
-- Same trigger, now also covering writes made inside SECURITY DEFINER
-- functions on a signed-in member's behalf. An optional argument narrows it:
--   'allow_delete' -- inserts and updates are refused, deletes pass;
--   'insert_only'  -- only inserts are refused.
create or replace function public.enforce_org_write_lock()
returns trigger
language plpgsql
-- Deliberately NOT security definer: current_user must be the role that is
-- actually running the statement.
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_org uuid;
  v_direct boolean := current_user = 'authenticated';
  v_mode text := coalesce(tg_argv[0], 'all');
  v_checked boolean;
begin
  if tg_op = 'DELETE' then v_org := old.org_id; else v_org := new.org_id; end if;

  v_checked := v_mode = 'all'
            or (v_mode = 'allow_delete' and tg_op <> 'DELETE')
            or (v_mode = 'insert_only' and tg_op = 'INSERT');

  if v_checked then
    if public.org_write_lock_applies(v_direct, v_org) then
      raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'
        using errcode = '42501';
    end if;
    -- Moving a row out of a read-only organisation changes that organisation.
    if tg_op = 'UPDATE' and old.org_id is distinct from new.org_id
       and public.org_write_lock_applies(v_direct, old.org_id) then
      raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'
        using errcode = '42501';
    end if;
  end if;

  -- LaunchSession support access: what they changed goes in the organisation's
  -- log. Direct writes only, exactly as before.
  if v_direct then
    perform public.support_note_write(tg_table_name, tg_op, v_org);
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

comment on function public.enforce_org_write_lock() is
  'Refuses writes by a signed-in member (directly or through an RPC) once org_write_locked() is true. Arg: allow_delete | insert_only.';

-- ── Put it on every org-scoped table that is missing it ──────────────────
-- Only adds triggers that are not there, so the 129 existing ones are not
-- dropped and recreated (each recreate takes a brief exclusive lock on a live
-- table). Rerun this block after adding an org-scoped table.
do $do$
declare
  r record;
  -- Left unlocked on purpose:
  --   user_profiles                       -- has its own rule below.
  --   notification / push tables          -- delivery plumbing, not org content.
  --   *_audit_log and friends             -- written as a consequence of a write
  --                                          that is already refused.
  --   ai_insights_cache, org_stats        -- server-maintained caches.
  --   webauthn_credentials                -- authentication material.
  --   support_access_grants/_log          -- an owner must be able to let
  --                                          LaunchSession support in to help.
  --   birthday_emails, trial_reminders_sent, payment_checkouts
  --                                       -- written only by the server.
  v_exempt text[] := array[
    'user_profiles',
    'notifications', 'notification_preferences', 'push_subscriptions', 'push_delivery_logs',
    'attendance_audit_log', 'case_audit_log', 'hr_audit_log', 'module_access_audit',
    'risk_assessment_audit', 'safeguarding_audit_log', 'deleted_register_audit',
    'ai_insights_cache', 'org_stats', 'webauthn_credentials',
    'support_access_grants', 'support_access_log',
    'birthday_emails', 'trial_reminders_sent', 'payment_checkouts'
  ];
  v_mode text;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not (c.relname = any (v_exempt))
      and exists (select 1 from pg_attribute a
                   where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped)
  loop
    v_mode := case r.relname
      -- Claiming an invite updates it; that is signing in, not editing. Only
      -- sending new invites is refused. Cancelling one stays possible.
      when 'admin_invites'   then 'insert_only'
      -- Removing the join link takes access away, so it stays possible.
      when 'team_join_links' then 'allow_delete'
      else null
    end;

    if v_mode is not null then
      -- These two had no trigger before; (re)create them with their mode.
      execute format('drop trigger if exists trg_org_write_lock on public.%I', r.relname);
      execute format(
        'create trigger trg_org_write_lock before insert or update or delete on public.%I '
        'for each row execute function public.enforce_org_write_lock(%L)', r.relname, v_mode);
    elsif not exists (select 1 from pg_trigger t
                       where t.tgrelid = format('public.%I', r.relname)::regclass
                         and t.tgname = 'trg_org_write_lock') then
      execute format(
        'create trigger trg_org_write_lock before insert or update or delete on public.%I '
        'for each row execute function public.enforce_org_write_lock()', r.relname);
    end if;
  end loop;
end
$do$;

-- ── Team members ─────────────────────────────────────────────────────────
-- Everyone keeps their own row (sign-in, claiming an invite, their name,
-- photo, two-step). Removing someone (Settings > Team deletes the row) stays
-- possible: an organisation that has stopped paying must still be able to cut
-- off a volunteer who has left. Nobody can add, change or re-role anyone else.
create or replace function public.enforce_profile_write_lock()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_direct boolean := current_user = 'authenticated';
  v_uid uuid := auth.uid();
begin
  if tg_op = 'DELETE' then return old; end if;

  if tg_op = 'INSERT' then
    if new.id is distinct from v_uid and public.org_write_lock_applies(v_direct, new.org_id) then
      raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if old.id is not distinct from v_uid then return new; end if;

  if public.org_write_lock_applies(v_direct, old.org_id)
     or (tg_op = 'UPDATE' and new.org_id is distinct from old.org_id
         and public.org_write_lock_applies(v_direct, new.org_id)) then
    raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_profile_write_lock on public.user_profiles;
create trigger trg_profile_write_lock before insert or update or delete on public.user_profiles
  for each row execute function public.enforce_profile_write_lock();

-- ── The organisation itself ──────────────────────────────────────────────
-- Settings > Billing writes the charity claim to this row, and first-time
-- onboarding writes its answers here; both must keep working or a lapsed
-- organisation could not get to the point of paying. Everything else is
-- refused.
create or replace function public.enforce_org_settings_lock()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_billing text[] := array['charity_number', 'charity_regulator', 'charity_status', 'charity_claimed_at'];
  v_onboarding text[] := array['type', 'city', 'country', 'size', 'focus', 'contact_name', 'contact_email',
                               'onboarding_data', 'onboarding_complete', 'custom_groups'];
begin
  if not public.org_write_lock_applies(current_user = 'authenticated', old.id) then
    return new;
  end if;

  if (to_jsonb(new) - v_billing) = (to_jsonb(old) - v_billing) then
    return new;
  end if;

  if old.onboarding_complete is not true and new.onboarding_complete is true
     and (to_jsonb(new) - v_billing - v_onboarding) = (to_jsonb(old) - v_billing - v_onboarding) then
    return new;
  end if;

  raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'
    using errcode = '42501';
end;
$function$;

drop trigger if exists trg_org_settings_lock on public.organisations;
create trigger trg_org_settings_lock before update on public.organisations
  for each row execute function public.enforce_org_settings_lock();

-- ── Files ────────────────────────────────────────────────────────────────
-- Every bucket a signed-in user can write to is scoped to their own
-- organisation, so the caller's organisation is the one being written to.
-- Restrictive, so these only ever take permission away.
drop policy if exists "read-only org: no uploads" on storage.objects;
create policy "read-only org: no uploads" on storage.objects
  as restrictive for insert to authenticated
  with check (not (select public.org_write_locked(public.get_my_org_id())));

drop policy if exists "read-only org: no file changes" on storage.objects;
create policy "read-only org: no file changes" on storage.objects
  as restrictive for update to authenticated
  using (not (select public.org_write_locked(public.get_my_org_id())))
  with check (not (select public.org_write_locked(public.get_my_org_id())));

drop policy if exists "read-only org: no file deletes" on storage.objects;
create policy "read-only org: no file deletes" on storage.objects
  as restrictive for delete to authenticated
  using (not (select public.org_write_locked(public.get_my_org_id())));
