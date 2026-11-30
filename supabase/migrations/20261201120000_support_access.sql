-- LaunchSession support access, 1 Dec 2026.
--
-- A LaunchSession super admin can get into an organisation's account only
-- when one of that organisation's owners or admins says yes:
--
--   1. The super admin asks from the Command Centre (support_request), with a
--      reason. The organisation's owners and admins get a notification.
--   2. An owner or admin approves or declines it in the app (support_decide).
--      Approval lasts 24 hours from that moment.
--   3. The super admin opens the account (support_enter). From then until
--      they leave, the grant ends or it expires, their own profile row says
--      "admin of <that organisation>", so every existing rule (RLS policies,
--      get_my_org_id, is_org_admin, the module gates, the write lock, the
--      register-close trigger, the SECURITY DEFINER functions that read
--      user_profiles) treats them as one of its admins, and as nothing else.
--      Their home organisation and role are kept on the grant and put back
--      when they leave (support_leave), when the organisation ends it
--      (support_end) or when it expires (support_access_sweep, every minute).
--   4. Every step, every page they open and every record they change is in
--      support_access_log, which the organisation's owners and admins can read.
--
-- Why the profile row and not a parallel "effective org" in the helpers:
-- 31 places in the app, 28 policies and 30-odd SECURITY DEFINER functions
-- read user_profiles.org_id / role for "me" directly. Overriding only the
-- helpers would leave the app showing the home organisation and those
-- functions writing into it. Switching the row makes all of them agree.
--
-- Expiry is enforced by the database twice over:
--   * support_ok() is part of member_access_ok(), which sits in every helper
--     and in the RESTRICTIVE member_access policy on every table and on
--     storage.objects. The moment a grant passes expires_at (or is ended), a
--     support user who is still switched in reads and writes nothing but
--     their own profile row, before anything has been tidied up.
--   * support_access_sweep() (pg_cron, every minute, and at the start of
--     every support RPC) moves them back home and records it.
--
-- Also closed here, because this feature depends on it: an organisation
-- admin could move their own profile (or a member's) into any other
-- organisation by updating user_profiles.org_id. guard_profile_privilege_columns
-- let owners/admins change org_id freely, and the "update profiles" policy
-- allows updates to your own row. Now only the server (no auth.uid()), invite
-- claiming and the support switch below can change org_id.

-- ── Tables ────────────────────────────────────────────────────────────────
create table if not exists public.support_access_grants (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organisations(id) on delete cascade,
  requested_by       uuid not null references auth.users(id) on delete cascade,
  requested_by_name  text,
  reason             text not null check (char_length(btrim(reason)) between 3 and 500),
  status             text not null default 'pending'
                       check (status in ('pending', 'approved', 'declined', 'cancelled', 'ended', 'expired')),
  requested_at       timestamptz not null default now(),
  decided_by         uuid references auth.users(id) on delete set null,
  decided_by_name    text,
  decided_at         timestamptz,
  decision_note      text,
  expires_at         timestamptz,
  ended_by           uuid references auth.users(id) on delete set null,
  ended_by_name      text,
  ended_at           timestamptz,
  -- Set while the requester is switched into this organisation.
  inside_since       timestamptz,
  home_org_id        uuid,
  home_role          text,
  check (status <> 'approved' or expires_at is not null),
  check (inside_since is null or (home_role is not null))
);

-- One open request or grant per organisation; one organisation at a time per person.
create unique index if not exists support_access_grants_one_open
  on public.support_access_grants (org_id) where status in ('pending', 'approved');
create unique index if not exists support_access_grants_one_inside
  on public.support_access_grants (requested_by) where inside_since is not null;
create index if not exists support_access_grants_org on public.support_access_grants (org_id, requested_at desc);

create table if not exists public.support_access_log (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organisations(id) on delete cascade,
  grant_id    uuid references public.support_access_grants(id) on delete cascade,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_name  text,
  actor_kind  text not null check (actor_kind in ('support', 'organisation', 'system')),
  event       text not null check (event in ('requested', 'cancelled', 'approved', 'declined', 'ended',
                                             'expired', 'entered', 'left', 'viewed', 'changed')),
  detail      text
);
create index if not exists support_access_log_org on public.support_access_log (org_id, at desc);
create index if not exists support_access_log_grant on public.support_access_log (grant_id, at desc);

alter table public.support_access_grants enable row level security;
alter table public.support_access_log enable row level security;
revoke all on public.support_access_grants from public, anon, authenticated;
revoke all on public.support_access_log from public, anon, authenticated;
grant select on public.support_access_grants to authenticated;
grant select on public.support_access_log to authenticated;
grant all on public.support_access_grants to service_role;
grant all on public.support_access_log to service_role;
-- No insert/update/delete policies: every change goes through the functions below.

-- ── Who is switched in ───────────────────────────────────────────────────
-- False only for a support user still switched into an organisation whose
-- grant has ended or passed expires_at. Everyone else: true.
create or replace function public.support_ok()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select not exists (
    select 1 from public.support_access_grants g
     where g.requested_by = auth.uid()
       and g.inside_since is not null
       and (g.status <> 'approved' or g.expires_at <= now())
  )
$$;
revoke all on function public.support_ok() from public, anon;
grant execute on function public.support_ok() to authenticated, service_role;

-- The grant the caller is switched in on, if it is still valid.
create or replace function public.support_current_grant()
returns public.support_access_grants
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select g.* from public.support_access_grants g
   where g.requested_by = auth.uid()
     and g.inside_since is not null
     and g.status = 'approved'
     and g.expires_at > now()
   limit 1
$$;
revoke all on function public.support_current_grant() from public, anon;
grant execute on function public.support_current_grant() to authenticated, service_role;

-- member_access_ok() is inside get_my_org_id / get_user_org_id / is_org_admin
-- and in the RESTRICTIVE member_access policy on every table, so adding
-- support_ok() here makes expiry immediate everywhere RLS reaches.
create or replace function public.member_access_ok()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.two_step_ok()
     and coalesce((select coalesce(p.approval_status, 'approved') = 'approved'
                      from public.user_profiles p where p.id = auth.uid()), true)
     and public.support_ok()
$$;

-- is_org_staff checks two-step but not member_access_ok (it predates it).
create or replace function public.is_org_staff(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.user_profiles p
    where p.id = auth.uid() and p.org_id = p_org
      and p.role in ('owner', 'admin', 'manager', 'staff')
      and coalesce(p.approval_status, 'approved') = 'approved'
  ) and public.two_step_ok() and public.support_ok()
$$;

-- ── Organisation can only change on the server ───────────────────────────
-- Was: owners/admins could change any row's org_id, including their own.
create or replace function public.guard_profile_privilege_columns()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  actor_role text;
begin
  if auth.uid() is null then
    return new;                                   -- service_role
  end if;

  if old.org_id is null then
    return new;                                   -- first-time provisioning
  end if;

  if new.org_id is distinct from old.org_id then
    -- Invite claiming and the support switch set these inside their own
    -- SECURITY DEFINER functions; PostgREST cannot set them for a request.
    if current_setting('app.claiming_invite', true) = 'on'
       or current_setting('app.support_switch', true) = 'on' then
      return new;
    end if;
    raise exception 'An account cannot be moved to another organisation'
      using errcode = '42501';
  end if;

  if new.role is not distinct from old.role then
    return new;                                   -- nothing privileged changed
  end if;

  if current_setting('app.support_switch', true) = 'on' then
    return new;
  end if;

  select p.role into actor_role
  from public.user_profiles p
  where p.id = auth.uid();

  if actor_role in ('admin', 'owner') then
    return new;
  end if;

  raise exception
    'Only an administrator can change a role or organisation'
    using errcode = '42501';
end;
$function$;

-- A support user's row belongs to LaunchSession while they are switched in:
-- the organisation cannot remove, re-role or suspend it (End access instead),
-- and the support user cannot edit it either.
create or replace function public.guard_support_profile()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  if current_setting('app.support_switch', true) = 'on' or auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if exists (select 1 from public.support_access_grants g
              where g.requested_by = old.id and g.inside_since is not null) then
    if tg_op = 'DELETE' then
      raise exception 'This is LaunchSession support. End their access instead of removing them.'
        using errcode = '42501';
    end if;
    if new.org_id is distinct from old.org_id or new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.approval_status is distinct from old.approval_status then
      raise exception 'This is LaunchSession support. End their access instead of changing them.'
        using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
revoke all on function public.guard_support_profile() from public, anon, authenticated;

drop trigger if exists trg_guard_support_profile on public.user_profiles;
create trigger trg_guard_support_profile
  before update or delete on public.user_profiles
  for each row execute function public.guard_support_profile();

-- ── Small helpers ─────────────────────────────────────────────────────────
create or replace function public.support_display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select coalesce(
    (select nullif(btrim(p.full_name), '') from public.user_profiles p where p.id = p_user),
    (select u.email from auth.users u where u.id = p_user),
    'LaunchSession support')
$$;
revoke all on function public.support_display_name(uuid) from public, anon, authenticated;

-- The organisation's own owners and admins: never a support user who is
-- switched in, and never someone suspended or waiting for approval.
create or replace function public.support_org_deciders(p_org uuid)
returns uuid[]
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(array_agg(p.id), '{}')
    from public.user_profiles p
   where p.org_id = p_org
     and p.role in ('owner', 'admin')
     and coalesce(p.approval_status, 'approved') = 'approved'
     and coalesce(p.status, 'active') <> 'suspended'
     and not exists (select 1 from public.support_access_grants g
                      where g.requested_by = p.id and g.inside_since is not null)
$$;
revoke all on function public.support_org_deciders(uuid) from public, anon, authenticated;

-- True when the caller is a real owner/admin of p_org (not support switched in).
create or replace function public.support_is_org_decider(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
     and public.get_my_org_id() = p_org
     and coalesce(public.is_org_admin(), false)
     and auth.uid() = any (public.support_org_deciders(p_org))
$$;
revoke all on function public.support_is_org_decider(uuid) from public, anon;
grant execute on function public.support_is_org_decider(uuid) to authenticated;

create or replace function public.support_log(p_grant public.support_access_grants, p_kind text, p_event text, p_detail text default null)
returns void
language sql
volatile
security definer
set search_path = pg_catalog, public
as $$
  insert into public.support_access_log (org_id, grant_id, actor_id, actor_name, actor_kind, event, detail)
  values (p_grant.org_id, p_grant.id, auth.uid(),
          case when auth.uid() is null then null else public.support_display_name(auth.uid()) end,
          p_kind, p_event, left(p_detail, 300))
$$;
revoke all on function public.support_log(public.support_access_grants, text, text, text) from public, anon, authenticated;

-- Put a support user back in their home organisation. Callable only from
-- the functions in this file.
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

  update public.support_access_grants
     set inside_since = null, home_org_id = null, home_role = null
   where id = g.id;
end
$$;
revoke all on function public.support_switch_home(uuid) from public, anon, authenticated;

-- ── Expiry ────────────────────────────────────────────────────────────────
create or replace function public.support_access_sweep()
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.support_access_grants;
  n integer := 0;
begin
  for g in
    select * from public.support_access_grants
     where (status = 'approved' and expires_at <= now())
        or (status = 'pending' and requested_at <= now() - interval '7 days')
       for update skip locked
  loop
    perform public.support_switch_home(g.id);
    update public.support_access_grants
       set status = 'expired', ended_at = coalesce(g.expires_at, now())
     where id = g.id;
    insert into public.support_access_log (org_id, grant_id, actor_kind, event, detail)
    values (g.org_id, g.id, 'system', 'expired',
            case when g.status = 'approved' then 'Access ended automatically after 24 hours'
                 else 'The request was never answered and lapsed after 7 days' end);
    n := n + 1;
  end loop;

  -- Someone switched in on a grant that was ended some other way.
  for g in
    select * from public.support_access_grants
     where inside_since is not null and status <> 'approved'
  loop
    perform public.support_switch_home(g.id);
  end loop;
  return n;
end
$$;
revoke all on function public.support_access_sweep() from public, anon;
grant execute on function public.support_access_sweep() to authenticated, service_role;

-- ── Command Centre: ask, withdraw ─────────────────────────────────────────
create or replace function public.support_request(p_org_id uuid, p_reason text)
returns public.support_access_grants
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid  uuid := auth.uid();
  v_home uuid;
  v_name text;
  g public.support_access_grants;
begin
  if v_uid is null or not exists (select 1 from public.super_admins s where s.id = v_uid) then
    raise exception 'Only LaunchSession can ask for support access.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why you need access.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org_id) then
    raise exception 'That organisation does not exist.' using errcode = '22023';
  end if;

  perform public.support_access_sweep();

  v_home := coalesce((select g2.home_org_id from public.support_access_grants g2
                       where g2.requested_by = v_uid and g2.inside_since is not null),
                     (select p.org_id from public.user_profiles p where p.id = v_uid));
  if v_home = p_org_id then
    raise exception 'You are already a member of this organisation.' using errcode = '22023';
  end if;
  if exists (select 1 from public.support_access_grants g2
              where g2.org_id = p_org_id and g2.status in ('pending', 'approved')) then
    raise exception 'There is already an open request for this organisation.' using errcode = '23505';
  end if;

  v_name := public.support_display_name(v_uid);
  insert into public.support_access_grants (org_id, requested_by, requested_by_name, reason)
  values (p_org_id, v_uid, v_name, btrim(p_reason))
  returning * into g;

  perform public.support_log(g, 'support', 'requested', g.reason);
  perform public.notify_users(p_org_id, public.support_org_deciders(p_org_id), 'security',
    'support_access_requested', 'LaunchSession support is asking for access',
    v_name || ' from LaunchSession asks to open your account for 24 hours: ' || g.reason
      || '. Approve or decline it in Settings.',
    '/?tab=settings&section=support', 'high');
  return g;
end
$$;
revoke all on function public.support_request(uuid, text) from public, anon;
grant execute on function public.support_request(uuid, text) to authenticated;

-- ── The organisation: approve, decline ────────────────────────────────────
create or replace function public.support_decide(p_grant_id uuid, p_approve boolean, p_note text default null)
returns public.support_access_grants
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  g public.support_access_grants;
begin
  perform public.support_access_sweep();
  select * into g from public.support_access_grants where id = p_grant_id for update;
  if g.id is null or not public.support_is_org_decider(g.org_id) then
    raise exception 'Only an owner or admin of this organisation can answer this.' using errcode = '42501';
  end if;
  if g.requested_by = v_uid then
    raise exception 'You cannot answer your own request.' using errcode = '42501';
  end if;
  if g.status <> 'pending' then
    raise exception 'This request has already been answered.' using errcode = '22023';
  end if;

  update public.support_access_grants
     set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = v_uid,
         decided_by_name = public.support_display_name(v_uid),
         decided_at = now(),
         decision_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
         expires_at = case when p_approve then now() + interval '24 hours' else null end
   where id = g.id
   returning * into g;

  perform public.support_log(g, 'organisation', case when p_approve then 'approved' else 'declined' end,
    case when p_approve then 'Access until ' || to_char(g.expires_at at time zone 'Europe/London', 'DD Mon HH24:MI')
         else g.decision_note end);
  return g;
end
$$;
revoke all on function public.support_decide(uuid, boolean, text) from public, anon;
grant execute on function public.support_decide(uuid, boolean, text) to authenticated;

-- ── Either side: end it (or withdraw a request) ───────────────────────────
create or replace function public.support_end(p_grant_id uuid)
returns public.support_access_grants
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_side boolean;
  g public.support_access_grants;
begin
  perform public.support_access_sweep();
  select * into g from public.support_access_grants where id = p_grant_id for update;
  if g.id is null then
    raise exception 'Not found.' using errcode = '42501';
  end if;
  v_org_side := public.support_is_org_decider(g.org_id);
  if not v_org_side and g.requested_by is distinct from v_uid then
    raise exception 'Only an owner or admin of this organisation can end this.' using errcode = '42501';
  end if;
  if g.status not in ('pending', 'approved') then
    return g;                                     -- already over
  end if;

  perform public.support_switch_home(g.id);
  update public.support_access_grants
     set status = case when g.status = 'pending' and not v_org_side then 'cancelled'
                       when g.status = 'pending' then 'declined'
                       else 'ended' end,
         ended_by = v_uid,
         ended_by_name = public.support_display_name(v_uid),
         ended_at = now()
   where id = g.id
   returning * into g;

  perform public.support_log(g, case when v_org_side then 'organisation' else 'support' end,
    case g.status when 'cancelled' then 'cancelled' when 'declined' then 'declined' else 'ended' end,
    case when v_org_side then 'Ended by the organisation' else 'Ended by LaunchSession' end);
  return g;
end
$$;
revoke all on function public.support_end(uuid) from public, anon;
grant execute on function public.support_end(uuid) to authenticated;

-- ── Support: go in, come out ──────────────────────────────────────────────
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
revoke all on function public.support_enter(uuid) from public, anon;
grant execute on function public.support_enter(uuid) to authenticated;

create or replace function public.support_leave()
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.support_access_grants;
begin
  select * into g from public.support_access_grants
   where requested_by = auth.uid() and inside_since is not null;
  if g.id is null then return; end if;
  perform public.support_switch_home(g.id);
  perform public.support_log(g, 'support', 'left', null);
end
$$;
revoke all on function public.support_leave() from public, anon;
grant execute on function public.support_leave() to authenticated;

-- ── What support does while inside ────────────────────────────────────────
-- Pages, from the app. Same page within two minutes is one entry.
create or replace function public.support_log_view(p_page text)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.support_access_grants := public.support_current_grant();
  v_page text := left(btrim(coalesce(p_page, '')), 120);
begin
  if g.id is null or v_page = '' then return; end if;
  if exists (select 1 from public.support_access_log l
              where l.grant_id = g.id and l.event = 'viewed' and l.detail = v_page
                and l.at > now() - interval '2 minutes') then
    return;
  end if;
  perform public.support_log(g, 'support', 'viewed', v_page);
end
$$;
revoke all on function public.support_log_view(text) from public, anon;
grant execute on function public.support_log_view(text) to authenticated;

-- Records, from the write-lock trigger that already sits on every org table.
-- Same table and action within a minute is one entry, so an import is one line.
create or replace function public.support_note_write(p_table text, p_op text, p_org uuid)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  g public.support_access_grants;
  v_detail text;
begin
  if auth.uid() is null then return; end if;
  -- Cheap exit for everyone who is not switched in (nearly every write).
  if not exists (select 1 from public.support_access_grants s
                  where s.requested_by = auth.uid() and s.inside_since is not null) then
    return;
  end if;
  g := public.support_current_grant();
  if g.id is null or p_org is distinct from g.org_id then return; end if;
  v_detail := case upper(p_op) when 'INSERT' then 'Added to ' when 'UPDATE' then 'Changed ' else 'Deleted from ' end
              || replace(p_table, '_', ' ');
  if exists (select 1 from public.support_access_log l
              where l.grant_id = g.id and l.event = 'changed' and l.detail = v_detail
                and l.at > now() - interval '1 minute') then
    return;
  end if;
  perform public.support_log(g, 'support', 'changed', v_detail);
end
$$;
revoke all on function public.support_note_write(text, text, uuid) from public, anon;
grant execute on function public.support_note_write(text, text, uuid) to authenticated;

-- Live definition plus the support note (identical otherwise).
create or replace function public.enforce_org_write_lock()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_org uuid;
begin
  -- Only requests arriving as a signed-in app user are locked.
  --
  -- service_role is exempt because the Stripe webhook's own write is what
  -- lifts the lock. postgres/supabase_admin are exempt so the SECURITY DEFINER
  -- functions this schema is built on keep working. anon is exempt on purpose:
  -- anon writes are confined by RLS to public forms -- a parent halfway
  -- through registering a child should not be stopped because the
  -- organisation's card expired.
  if current_user is distinct from 'authenticated' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then v_org := old.org_id; else v_org := new.org_id; end if;

  if v_org is not null and public.org_write_locked(v_org) then
    raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'
      using errcode = '42501';
  end if;

  -- LaunchSession support access: what they changed goes in the organisation's log.
  perform public.support_note_write(tg_table_name, tg_op, v_org);

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

-- ── What the screens ask ──────────────────────────────────────────────────
-- The app: is this account LaunchSession support switched in, and (for an
-- organisation's owners/admins) is there a request or a grant to show.
create or replace function public.my_support_access()
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  g public.support_access_grants;
  v_org uuid;
  v_inside jsonb;
  v_open jsonb;
begin
  if v_uid is null then return null; end if;
  perform public.support_access_sweep();

  select * into g from public.support_access_grants
   where requested_by = v_uid and inside_since is not null;
  if g.id is not null then
    v_inside := jsonb_build_object(
      'grant_id', g.id, 'org_id', g.org_id, 'expires_at', g.expires_at,
      'org_name', (select o.name from public.organisations o where o.id = g.org_id),
      'home_org_slug', (select o.slug from public.organisations o where o.id = g.home_org_id));
  end if;

  v_org := public.get_my_org_id();
  if v_org is not null and public.support_is_org_decider(v_org) then
    select jsonb_build_object(
             'id', o.id, 'status', o.status, 'reason', o.reason,
             'requested_by_name', o.requested_by_name, 'requested_at', o.requested_at,
             'decided_by_name', o.decided_by_name, 'decided_at', o.decided_at,
             'expires_at', o.expires_at, 'inside', o.inside_since is not null)
      into v_open
      from public.support_access_grants o
     where o.org_id = v_org and o.status in ('pending', 'approved')
     limit 1;
  end if;

  return jsonb_build_object('inside', v_inside, 'open', v_open,
                            'can_decide', v_org is not null and public.support_is_org_decider(v_org));
end
$$;
revoke all on function public.my_support_access() from public, anon;
grant execute on function public.my_support_access() to authenticated;

-- The Command Centre: requests and log for one organisation.
create or replace function public.admin_support_access(p_org_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.super_admins s where s.id = auth.uid()) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  perform public.support_access_sweep();
  return jsonb_build_object(
    'grants', coalesce((select jsonb_agg(to_jsonb(x) - 'home_org_id' - 'home_role' order by x.requested_at desc)
                          from (select * from public.support_access_grants g
                                 where g.org_id = p_org_id order by g.requested_at desc limit 10) x), '[]'),
    'log', coalesce((select jsonb_agg(to_jsonb(l) order by l.at desc)
                       from (select * from public.support_access_log l
                              where l.org_id = p_org_id order by l.at desc limit 60) l), '[]'),
    'me', auth.uid());
end
$$;
revoke all on function public.admin_support_access(uuid) from public, anon;
grant execute on function public.admin_support_access(uuid) to authenticated;

-- ── Read access ───────────────────────────────────────────────────────────
-- authenticated cannot read super_admins, so policies ask through this.
create or replace function public.support_is_launchsession()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (select 1 from public.super_admins s where s.id = auth.uid())
$$;
revoke all on function public.support_is_launchsession() from public, anon;
grant execute on function public.support_is_launchsession() to authenticated;

-- The organisation's owners and admins read their own; LaunchSession reads all.
drop policy if exists "support grants: org admins and LaunchSession" on public.support_access_grants;
create policy "support grants: org admins and LaunchSession" on public.support_access_grants
  for select to authenticated
  using ((org_id = public.get_my_org_id() and coalesce(public.is_org_admin(), false))
         or (select public.support_is_launchsession()));

drop policy if exists "support log: org admins and LaunchSession" on public.support_access_log;
create policy "support log: org admins and LaunchSession" on public.support_access_log
  for select to authenticated
  using ((org_id = public.get_my_org_id() and coalesce(public.is_org_admin(), false))
         or (select public.support_is_launchsession()));

drop policy if exists member_access on public.support_access_grants;
create policy member_access on public.support_access_grants as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));
drop policy if exists member_access on public.support_access_log;
create policy member_access on public.support_access_log as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));

-- ── Every minute ──────────────────────────────────────────────────────────
select cron.schedule('support-access-sweep', '* * * * *', 'select public.support_access_sweep()');
