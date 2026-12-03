-- Everything else the support-access migration touches, on top of
-- ../profile_updates/bootstrap.sql (the live user_profiles slice). Copied from
-- the live project on 30 Nov 2026 with pg_get_functiondef / pg_policies:
-- notify_users, org_write_locked, enforce_org_write_lock (before this
-- migration), enforce_staff_only_register_close, module_access and its gates,
-- and the "org sessions access" policy (which reads user_profiles directly).
-- children / sessions / safeguarding_notes stand in for the 130 org tables.

alter table public.organisations add column if not exists name text,
  add column if not exists plan text default 'trial',
  add column if not exists trial_expires_at timestamptz,
  add column if not exists subscription_status text;

-- Supabase pieces child_data_security needs.
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text, created_at timestamptz default now());
create schema if not exists storage;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.job values (p_name, p_schedule, p_command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning 1::bigint $$;

create table public.hr_audit_log (id bigserial primary key, org_id uuid, actor_user_id uuid, entity_type text, entity_id uuid, staff_id uuid, action text, summary text);
create table public.hr_cases (id uuid primary key default gen_random_uuid(), org_id uuid, reference text);
create table public.disciplinary_cases (id uuid primary key default gen_random_uuid(), org_id uuid, reference text);

create table public.notifications (
  id uuid primary key default gen_random_uuid(), org_id uuid not null, user_id uuid not null,
  category text not null, event_type text not null, title text not null, body text, target_url text,
  priority text not null default 'normal', read_at timestamptz, created_at timestamptz not null default now());
create function public.notify_users(p_org_id uuid, p_user_ids uuid[], p_category text, p_event_type text, p_title text, p_body text, p_target_url text, p_priority text DEFAULT 'normal'::text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if p_user_ids is null or array_length(p_user_ids, 1) is null then return; end if;
  insert into notifications (org_id, user_id, category, event_type, title, body, target_url, priority)
  select p_org_id, uid, p_category, p_event_type, p_title, p_body, p_target_url, p_priority
  from unnest(p_user_ids) as uid;
end;
$function$;
create policy "own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
grant select on public.notifications to authenticated;

-- ---- write lock (live, before this migration) ----------------------------
create function public.org_write_locked(p_org_id uuid) returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public' as $function$
  select coalesce((
    select (o.plan = 'trial' and o.trial_expires_at is not null and o.trial_expires_at <= now())
      or o.plan = 'expired' or o.subscription_status in ('canceled', 'unpaid')
    from public.organisations o where o.id = p_org_id
  ), false)
  and not exists (select 1 from public.super_admins sa where sa.id = auth.uid());
$function$;
create function public.enforce_org_write_lock() returns trigger
language plpgsql set search_path to 'pg_catalog', 'public' as $function$
declare v_org uuid;
begin
  if current_user is distinct from 'authenticated' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' then v_org := old.org_id; else v_org := new.org_id; end if;
  if v_org is not null and public.org_write_locked(v_org) then
    raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

create function public.enforce_staff_only_register_close() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare v_role text;
begin
  if new.closed_at is not null and old.closed_at is null then
    select role into v_role from user_profiles where id = auth.uid();
    if v_role is null or v_role not in ('admin', 'owner', 'staff') then
      raise exception 'Only a staff member can close a register';
    end if;
  end if;
  return new;
end;
$function$;

-- ---- module gates (live) -------------------------------------------------
create table public.module_access_grants (user_id uuid, org_id uuid, module_key text, level text);
create table public.module_access_defaults (org_id uuid, role text, module_key text, level text);
create function public.module_access_legacy_default(p_role text, p_module text) returns text
language sql immutable set search_path to 'pg_catalog', 'public' as $function$
  select case when p_role in ('owner','admin') then 'edit'
    when p_module in ('hr','templates','settings','branding') then 'none'
    when p_role in ('manager','staff','volunteer','parent') then 'edit' else 'none' end;
$function$;
create function public.module_access(p_module text) returns text
language sql stable security definer set search_path to 'pg_catalog', 'public' as $function$
  with me as (select id, org_id, role from public.user_profiles where id = auth.uid())
  select case
    when (select role from me) is null then 'none'
    when (select role from me) in ('owner','admin') then 'edit'
    when (select role from me) in ('volunteer','parent') then
      case when p_module in ('planner', 'registers', 'messaging', 'safeguarding', 'volunteers') then 'edit' else 'none' end
    else coalesce(
      (select g.level from public.module_access_grants g, me where g.user_id = me.id and g.org_id = me.org_id and g.module_key = p_module),
      (select d.level from public.module_access_defaults d, me where d.org_id = me.org_id and d.role = me.role and d.module_key = p_module),
      public.module_access_legacy_default((select role from me), p_module))
  end;
$function$;
create function public.module_can_edit(p_module text) returns boolean language sql stable
  set search_path to 'pg_catalog', 'public' as $function$ select public.module_access(p_module) = 'edit' $function$;
create function public.module_can_view(p_module text) returns boolean language sql stable
  set search_path to 'pg_catalog', 'public' as $function$ select public.module_access(p_module) <> 'none' $function$;

-- ---- stand-in org tables -------------------------------------------------
create table public.children (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organisations(id), name text);
create policy "children read" on public.children for select using (org_id = get_my_org_id());
create policy "children write" on public.children for all using (org_id = get_my_org_id() and is_org_admin())
  with check (org_id = get_my_org_id() and is_org_admin());
create trigger trg_org_write_lock before insert or update or delete on public.children
  for each row execute function public.enforce_org_write_lock();

create table public.sessions (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organisations(id), title text, closed_at timestamptz);
create policy "org sessions access" on public.sessions for all
  using ((org_id = get_user_org_id()) or (org_id = get_my_org_id())
         or (org_id in (select user_profiles.org_id from user_profiles where user_profiles.id = (select auth.uid()))))
  with check ((org_id = get_user_org_id()) or (org_id = get_my_org_id()));
create trigger trg_org_write_lock before insert or update or delete on public.sessions
  for each row execute function public.enforce_org_write_lock();
create trigger trg_staff_only_register_close before update on public.sessions
  for each row execute function public.enforce_staff_only_register_close();

create table public.safeguarding_notes (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organisations(id), body text);
create policy "sg notes" on public.safeguarding_notes for all
  using (org_id = get_my_org_id() and module_can_view('safeguarding'))
  with check (org_id = get_my_org_id() and module_can_edit('safeguarding'));
create trigger trg_org_write_lock before insert or update or delete on public.safeguarding_notes
  for each row execute function public.enforce_org_write_lock();

grant select, insert, update, delete on public.children, public.sessions, public.safeguarding_notes to anon, authenticated, service_role;
grant select on public.organisations to anon, authenticated;
