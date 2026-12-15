-- Closed organisations are archived after 5 days and deleted after 30.
--
-- "Closed" means access ended and was not renewed (org_closed_at below):
--   * a free trial whose end date has passed (plan still 'trial' or 'expired');
--   * a cancelled subscription (plan 'expired'), from its last paid day.
-- A paying organisation, or a trial still running, is never closed.
--
-- Each day at 07:30 UTC run_org_retention():
--   1. un-archives any organisation that is no longer closed (paid, or its
--      trial was extended), and forgets the archive emails so a later closure
--      starts a fresh cycle;
--   2. archives organisations closed for 5+ days. Archive only hides them in
--      Command Centre: their people can still sign in, read-only, to pay;
--   3. deletes organisations closed for 30+ days, but only when
--        - Keep (deletion_hold) is off, set per organisation in Command Centre;
--        - it is archived;
--        - the 7-day warning email was claimed at least 6 days ago.
--        - it is on or after 15 Jan 2027 (retention_deletion_starts()).
--      The Terms promised 60 days read-only (10.3) and 30 days' notice of a
--      change (14.1). The new Terms (version 2026-12-16) take effect on
--      15 Jan 2027, so nothing is deleted, and no deletion warning is sent,
--      before then. The week's-notice rule also covers organisations that
--      closed long before this existed: they are warned on 8 Jan at the
--      earliest and deleted on 15 Jan at the earliest.
--
-- Emails go out at 08:00 with the trial reminders (orgs_due_trial_reminder
-- gains 'archived' and 'deletion_warning'), through the same sender.
--
-- Every archive, restore and deletion is written to admin_audit_log.

alter table public.organisations
  add column if not exists archived_at timestamptz,
  add column if not exists deletion_hold boolean not null default false;

comment on column public.organisations.archived_at is
  'Set by run_org_retention() 5 days after the organisation closed; cleared when it pays or its trial is extended.';
comment on column public.organisations.deletion_hold is
  'Keep: when true, run_org_retention() never deletes this organisation. Set in Command Centre.';

-- Only LaunchSession (a super admin, the service role or the daily job) may
-- change these. An organisation's own admins can update their organisation
-- row, so without this they could clear their archive date or set Keep.
create or replace function public.guard_organisation_retention()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  if (new.archived_at is distinct from old.archived_at
      or new.deletion_hold is distinct from old.deletion_hold)
     and auth.uid() is not null
     and not exists (select 1 from public.super_admins where id = auth.uid())
  then
    raise exception 'Archiving is managed by LaunchSession' using errcode = '42501';
  end if;
  return new;
end $function$;

drop trigger if exists trg_guard_organisation_retention on public.organisations;
create trigger trg_guard_organisation_retention
  before update of archived_at, deletion_hold on public.organisations
  for each row execute function public.guard_organisation_retention();

-- When an organisation's access ended without being renewed; null while it
-- is paying or still in its trial, or when there is no date to go by (then it
-- is never archived or deleted).
create or replace function public.org_closed_at(o public.organisations)
 returns timestamptz
 language sql
 stable
 set search_path to 'pg_catalog', 'public'
as $function$
  select case
    when o.plan = 'trial' and o.trial_expires_at is not null and o.trial_expires_at <= now()
      then o.trial_expires_at
    when o.plan = 'expired'
      then coalesce(o.current_period_end, o.trial_expires_at)
    else null
  end
$function$;

revoke all on function public.org_closed_at(public.organisations) from public, anon;
grant execute on function public.org_closed_at(public.organisations) to authenticated, service_role;

-- The first day anything may be deleted: 30 days after the Terms change was
-- announced. Kept in one place so the warning and the deletion agree.
create or replace function public.retention_deletion_starts()
 returns timestamptz
 language sql
 immutable
as $function$ select timestamptz '2027-01-15 00:00:00+00' $function$;

-- When this organisation will be deleted if nothing changes: 30 days after it
-- closed, not before retention_deletion_starts(); null if it is not closed or
-- Keep is on. (It can still slip a few days if the warning went late.)
create or replace function public.org_deletes_on(o public.organisations)
 returns timestamptz
 language sql
 stable
 set search_path to 'pg_catalog', 'public'
as $function$
  select case when o.deletion_hold or public.org_closed_at(o) is null then null
              else greatest(public.org_closed_at(o) + interval '30 days', public.retention_deletion_starts()) end
$function$;

revoke all on function public.org_deletes_on(public.organisations) from public, anon;
grant execute on function public.org_deletes_on(public.organisations) to authenticated, service_role;

-- The archive emails share trial_reminders_sent (one row per org and kind).
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.trial_reminders_sent'::regclass and contype = 'c'
  loop
    execute format('alter table public.trial_reminders_sent drop constraint %I', c);
  end loop;
end $$;
alter table public.trial_reminders_sent
  add constraint trial_reminders_sent_kind_check
  check (kind in ('ending_soon', 'ended', 'archived', 'deletion_warning'));

-- The deletion itself, shared by Command Centre's Delete and the daily job.
-- No permission check of its own: nobody but those two can call it.
create or replace function public.delete_organisation_everything(p_org_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path = public
as $function$
declare
  v_name    text;
  v_slug    text;
  v_logins  uuid[];
  v_kept    int;
  v_deleted int;
begin
  select name, slug into v_name, v_slug from organisations where id = p_org_id;
  if not found then
    raise exception 'Organisation not found' using errcode = 'P0002';
  end if;

  -- Members whose login goes with the organisation. Platform staff keep theirs.
  select coalesce(array_agg(p.id), '{}')
    into v_logins
    from user_profiles p
   where p.org_id = p_org_id
     and not exists (select 1 from super_admins   s where s.id = p.id)
     and not exists (select 1 from platform_users u where u.id = p.id);

  select count(*)
    into v_kept
    from user_profiles p
   where p.org_id = p_org_id
     and (exists (select 1 from super_admins   s where s.id = p.id)
       or exists (select 1 from platform_users u where u.id = p.id));

  -- child_injuries -> children is ON DELETE RESTRICT, which is checked as the
  -- cascade reaches children, before it reaches child_injuries.
  delete from child_injuries where org_id = p_org_id;

  -- Every other table cascades from organisations.
  delete from organisations where id = p_org_id;

  -- Signup records are matched by slug, not by org_id.
  if v_slug is not null then
    delete from trial_requests where generated_slug = v_slug;
  end if;

  delete from auth.users where id = any (v_logins);
  get diagnostics v_deleted = row_count;

  return jsonb_build_object(
    'organisation',   v_name,
    'logins_deleted', v_deleted,
    'logins_kept',    v_kept
  );
end
$function$;

revoke all on function public.delete_organisation_everything(uuid) from public, anon, authenticated;

create or replace function public.admin_delete_organisation(p_org_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
begin
  if not exists (select 1 from super_admins where id = auth.uid()) then
    raise exception 'FORBIDDEN: platform administrator access required'
      using errcode = '42501';
  end if;
  return public.delete_organisation_everything(p_org_id);
end
$function$;

revoke all on function public.admin_delete_organisation(uuid) from public, anon;
grant execute on function public.admin_delete_organisation(uuid) to authenticated;

-- The daily job. Returns what it did, for the log and for testing.
create or replace function public.run_org_retention()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  r record;
  v_restored int := 0;
  v_archived int := 0;
  v_deleted  jsonb := '[]'::jsonb;
  v_result   jsonb;
begin
  -- 1. No longer closed: restore.
  for r in select o.id, o.name from public.organisations o
            where o.archived_at is not null and public.org_closed_at(o) is null
  loop
    update public.organisations set archived_at = null where id = r.id;
    delete from public.trial_reminders_sent where org_id = r.id and kind in ('archived', 'deletion_warning');
    insert into public.admin_audit_log (actor_email, action, target_type, target_id, target_label, detail)
    values ('Automatic (retention)', 'org_unarchived', 'organisation', r.id::text, r.name, jsonb_build_object('reason', 'paying or trial extended'));
    v_restored := v_restored + 1;
  end loop;

  -- 2. Closed 5+ days: archive.
  for r in select o.id, o.name, public.org_closed_at(o) as closed_at from public.organisations o
            where o.archived_at is null
              and public.org_closed_at(o) <= now() - interval '5 days'
  loop
    update public.organisations set archived_at = now() where id = r.id;
    insert into public.admin_audit_log (actor_email, action, target_type, target_id, target_label, detail)
    values ('Automatic (retention)', 'org_archived', 'organisation', r.id::text, r.name,
            jsonb_build_object('closed', r.closed_at::date, 'deletes_from', (select public.org_deletes_on(x)::date from public.organisations x where x.id = r.id)));
    v_archived := v_archived + 1;
  end loop;

  -- 3. Closed 30+ days, warned a week ago, not kept: delete.
  for r in select o.id, o.name, public.org_closed_at(o) as closed_at from public.organisations o
            where o.archived_at is not null
              and not o.deletion_hold
              and public.org_closed_at(o) <= now() - interval '30 days'
              and now() >= public.retention_deletion_starts()
              and exists (select 1 from public.trial_reminders_sent s
                           where s.org_id = o.id and s.kind = 'deletion_warning'
                             and s.sent_at <= now() - interval '6 days')
  loop
    v_result := public.delete_organisation_everything(r.id);
    insert into public.admin_audit_log (actor_email, action, target_type, target_id, target_label, detail)
    values ('Automatic (retention)', 'org_deleted', 'organisation', r.id::text, r.name,
            v_result || jsonb_build_object('closed', r.closed_at::date));
    v_deleted := v_deleted || to_jsonb(r.name);
  end loop;

  return jsonb_build_object('restored', v_restored, 'archived', v_archived, 'deleted', v_deleted);
end $function$;

revoke all on function public.run_org_retention() from public, anon, authenticated;

-- Which organisations are due an email of this kind. The two new kinds:
--   archived          archived, not yet told;
--   deletion_warning  archived, not kept, deletion due within 7 days.
create or replace function public.orgs_due_trial_reminder(p_kind text)
returns table (org_id uuid, name text, trial_expires_at timestamptz)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select o.id, o.name, o.trial_expires_at
  from public.organisations o
  where o.status = 'active'
    and (
      (p_kind = 'ending_soon'
        and o.trial_expires_at is not null
        and o.plan = 'trial'
        and o.trial_expires_at > now()
        and o.trial_expires_at <= now() + interval '3 days')
      or
      (p_kind = 'ended'
        and o.trial_expires_at is not null
        and o.plan in ('trial', 'expired')
        and o.trial_expires_at <= now()
        and o.trial_expires_at > now() - interval '2 days')
      or
      (p_kind = 'archived'
        and o.archived_at is not null)
      or
      (p_kind = 'deletion_warning'
        and o.archived_at is not null
        and not o.deletion_hold
        and public.org_deletes_on(o) <= now() + interval '7 days')
    )
    and not exists (
      select 1 from public.trial_reminders_sent r
      where r.org_id = o.id and r.kind = p_kind
    );
$function$;

revoke execute on function public.orgs_due_trial_reminder(text) from anon, authenticated, public;
grant execute on function public.orgs_due_trial_reminder(text) to service_role;

-- 07:30 UTC, half an hour before the emails.
select cron.unschedule('org-retention-daily')
where exists (select 1 from cron.job where jobname = 'org-retention-daily');

select cron.schedule('org-retention-daily', '30 7 * * *', $cron$select public.run_org_retention()$cron$);

-- What the signed-in member's app shows on the read-only banner: when the
-- workspace closed and when it will be deleted (null with Keep on).
create or replace function public.my_org_retention()
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
  select jsonb_build_object(
    'closed_at', public.org_closed_at(o),
    'deletes_on', public.org_deletes_on(o)
  )
  from public.organisations o
  where o.id = public.get_my_org_id()
$function$;

revoke all on function public.my_org_retention() from public, anon;
grant execute on function public.my_org_retention() to authenticated;
