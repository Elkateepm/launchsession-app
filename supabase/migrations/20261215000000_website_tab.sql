-- Website tab: an organisation manages its own website from LaunchSession.
--
-- On request only. organisations.website_enabled is switched on by
-- LaunchSession (set_organisation_website, platform admins), never by the
-- organisation itself (guard_organisation_website). With it on, the
-- organisation's owners, admins and managers get a Website page with:
--
--   1. Timetable: the public_timetable switch (already admin-editable) and a
--      per-session sessions.hide_from_website, honoured by public_timetable().
--   2. Site notice: website_notices, a dated banner the website reads through
--      public_site_notice(slug).
--   3. Enquiries: website_enquiries, filled by the organisation's website
--      server through submit_website_enquiry(slug, key, ...). The key is a
--      random secret LaunchSession issues once (connect_website); only its
--      SHA-256 is stored, in website_connections, which nobody can read.
--
--   4. Requesting it: an organisation without the page sees a Website entry
--      offering the add-on (GBP 20 a month on top of the plan). Owners and
--      admins request it with request_website_addon(); the request is kept
--      in website_addon_requests for LaunchSession to approve, which
--      set_organisation_website() marks approved. Billing is added to the
--      subscription by LaunchSession when it is switched on.
--
-- Additive: two columns with safe defaults, three new tables, new functions,
-- and public_timetable() redefined with one extra condition.

-- ── switches ────────────────────────────────────────────────────────────
alter table public.organisations
  add column if not exists website_enabled boolean not null default false;

comment on column public.organisations.website_enabled is
  'On request: shows the Website page (timetable, site notice, enquiries). Set by LaunchSession via set_organisation_website().';

alter table public.sessions
  add column if not exists hide_from_website boolean not null default false;

comment on column public.sessions.hide_from_website is
  'Leaves this session out of public_timetable() even when its type would be listed.';

-- Only LaunchSession turns the Website page on or off.
create or replace function public.guard_organisation_website()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  if new.website_enabled is distinct from old.website_enabled
     and auth.uid() is not null
     and not exists (select 1 from public.super_admins where id = auth.uid())
     and not exists (select 1 from public.platform_users where id = auth.uid())
  then
    raise exception 'The Website page is switched on by LaunchSession'
      using errcode = '42501';
  end if;
  return new;
end $function$;

drop trigger if exists trg_guard_organisation_website on public.organisations;
create trigger trg_guard_organisation_website
  before update of website_enabled on public.organisations
  for each row execute function public.guard_organisation_website();

-- Owners, admins and managers of an organisation with the Website page on.
create or replace function public.can_manage_website(p_org uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
  select exists (
    select 1
    from public.user_profiles p
    join public.organisations o on o.id = p.org_id
    where p.id = auth.uid()
      and p.org_id = p_org
      and p.role in ('owner', 'admin', 'manager')
      and o.website_enabled
      and not public.is_access_suspended(p.id)
      and public.member_access_ok()
  )
$function$;

revoke all on function public.can_manage_website(uuid) from public;
grant execute on function public.can_manage_website(uuid) to authenticated;

-- ── site notices ────────────────────────────────────────────────────────
create table if not exists public.website_notices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 240),
  link_url text check (link_url is null or link_url ~ '^(https?://|/)[^\s<>"]*$' and char_length(link_url) <= 500),
  link_label text check (link_label is null or char_length(link_label) <= 40),
  starts_on date not null default ((now() at time zone 'Europe/London')::date),
  ends_on date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

create index if not exists website_notices_org_idx on public.website_notices (org_id, starts_on desc);

alter table public.website_notices enable row level security;

drop policy if exists website_notices_manage on public.website_notices;
create policy website_notices_manage on public.website_notices
  for all to authenticated
  using ((select public.can_manage_website(org_id)))
  with check ((select public.can_manage_website(org_id)));

grant select, insert, update, delete on public.website_notices to authenticated;

-- The notice showing today, if any: the latest to start among those live.
create or replace function public.public_site_notice(p_slug text)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
  select jsonb_build_object(
    'id', n.id,
    'message', btrim(n.message),
    'link_url', n.link_url,
    'link_label', nullif(btrim(n.link_label), ''),
    'ends_on', n.ends_on
  )
  from public.website_notices n
  join public.organisations o on o.id = n.org_id
  where o.slug = p_slug
    and o.website_enabled
    and n.starts_on <= (now() at time zone 'Europe/London')::date
    and (n.ends_on is null or n.ends_on >= (now() at time zone 'Europe/London')::date)
  order by n.starts_on desc, n.created_at desc
  limit 1
$function$;

revoke all on function public.public_site_notice(text) from public;
grant execute on function public.public_site_notice(text) to anon, authenticated;

-- ── enquiries ───────────────────────────────────────────────────────────
create table if not exists public.website_connections (
  org_id uuid primary key references public.organisations(id) on delete cascade,
  key_hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- Nobody reads this table directly: only the functions below use it.
alter table public.website_connections enable row level security;
revoke all on public.website_connections from anon, authenticated;

create table if not exists public.website_enquiries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  source text not null default 'contact' check (source in ('contact', 'partner')),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 200),
  topic text check (topic is null or char_length(topic) <= 80),
  organisation text check (organisation is null or char_length(organisation) <= 160),
  partner_kind text check (partner_kind is null or char_length(partner_kind) <= 60),
  message text check (message is null or char_length(message) <= 4000),
  page text check (page is null or char_length(page) <= 200),
  status text not null default 'new' check (status in ('new', 'in_progress', 'done')),
  assigned_to uuid references public.user_profiles(id) on delete set null,
  note text check (note is null or char_length(note) <= 2000),
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists website_enquiries_org_idx on public.website_enquiries (org_id, created_at desc);

alter table public.website_enquiries enable row level security;

drop policy if exists website_enquiries_read on public.website_enquiries;
create policy website_enquiries_read on public.website_enquiries
  for select to authenticated
  using ((select public.can_manage_website(org_id)));

drop policy if exists website_enquiries_update on public.website_enquiries;
create policy website_enquiries_update on public.website_enquiries
  for update to authenticated
  using ((select public.can_manage_website(org_id)))
  with check ((select public.can_manage_website(org_id)));

drop policy if exists website_enquiries_delete on public.website_enquiries;
create policy website_enquiries_delete on public.website_enquiries
  for delete to authenticated
  using ((select public.can_manage_website(org_id)));

-- Inserts come only through submit_website_enquiry().
grant select, update, delete on public.website_enquiries to authenticated;

-- What the visitor sent stays as they sent it; staff change only the
-- handling fields. Done stamps who and when.
create or replace function public.website_enquiry_before_update()
 returns trigger
 language plpgsql
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  if new.org_id is distinct from old.org_id
  or new.source is distinct from old.source
  or new.name is distinct from old.name
  or new.email is distinct from old.email
  or new.topic is distinct from old.topic
  or new.organisation is distinct from old.organisation
  or new.partner_kind is distinct from old.partner_kind
  or new.message is distinct from old.message
  or new.page is distinct from old.page
  or new.created_at is distinct from old.created_at
  then
    raise exception 'An enquiry''s message can''t be changed' using errcode = '42501';
  end if;
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
     and not exists (select 1 from public.user_profiles where id = new.assigned_to and org_id = new.org_id) then
    raise exception 'Assign enquiries to someone in your organisation' using errcode = '42501';
  end if;
  if new.status = 'done' and old.status is distinct from 'done' then
    new.handled_by := auth.uid();
    new.handled_at := now();
  elsif new.status <> 'done' then
    new.handled_by := null;
    new.handled_at := null;
  end if;
  new.updated_at := now();
  return new;
end $function$;

drop trigger if exists trg_website_enquiry_before_update on public.website_enquiries;
create trigger trg_website_enquiry_before_update
  before update on public.website_enquiries
  for each row execute function public.website_enquiry_before_update();

create or replace function public.website_notice_touch()
 returns trigger
 language plpgsql
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  new.updated_at := now();
  return new;
end $function$;

drop trigger if exists trg_website_notice_touch on public.website_notices;
create trigger trg_website_notice_touch
  before update on public.website_notices
  for each row execute function public.website_notice_touch();

-- Called by the organisation's website server with its secret key.
create or replace function public.submit_website_enquiry(
  p_slug text,
  p_key text,
  p_name text,
  p_email text,
  p_message text default null,
  p_topic text default null,
  p_organisation text default null,
  p_partner_kind text default null,
  p_page text default null
)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_org public.organisations%rowtype;
  v_id uuid;
  v_name text := left(btrim(coalesce(p_name, '')), 120);
  v_email text := left(btrim(coalesce(p_email, '')), 200);
  v_kind text := nullif(left(btrim(coalesce(p_partner_kind, '')), 60), '');
  v_org_name text := nullif(left(btrim(coalesce(p_organisation, '')), 160), '');
begin
  select o.* into v_org from public.organisations o where o.slug = p_slug and o.website_enabled;
  if v_org.id is null or p_key is null or not exists (
    select 1 from public.website_connections c
    where c.org_id = v_org.id
      and c.key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  ) then
    raise exception 'Not connected' using errcode = '42501';
  end if;

  if v_name = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'A name and a valid email are needed' using errcode = '22023';
  end if;

  -- A website that has been taken over can't flood the inbox.
  if (select count(*) from public.website_enquiries
       where org_id = v_org.id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many enquiries just now' using errcode = '54000';
  end if;

  insert into public.website_enquiries (org_id, source, name, email, topic, organisation, partner_kind, message, page)
  values (
    v_org.id,
    case when v_kind is not null or v_org_name is not null then 'partner' else 'contact' end,
    v_name, v_email,
    nullif(left(btrim(coalesce(p_topic, '')), 80), ''),
    v_org_name, v_kind,
    nullif(left(btrim(coalesce(p_message, '')), 4000), ''),
    nullif(left(btrim(coalesce(p_page, '')), 200), '')
  )
  returning id into v_id;

  update public.website_connections set last_used_at = now() where org_id = v_org.id;

  -- Tell the people who can act on it.
  insert into public.notifications (org_id, user_id, category, event_type, title, body, target_url, priority)
  select v_org.id, p.id, 'forms', 'WEBSITE_ENQUIRY_RECEIVED',
         'New website enquiry from ' || v_name,
         coalesce(nullif(left(btrim(coalesce(p_topic, '')), 80), ''), 'Website message')
           || coalesce(' · ' || v_org_name, ''),
         '/?tab=website&view=enquiries', 'normal'
  from public.user_profiles p
  where p.org_id = v_org.id
    and p.role in ('owner', 'admin', 'manager')
    and not public.is_access_suspended(p.id);

  return v_id;
end $function$;

revoke all on function public.submit_website_enquiry(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.submit_website_enquiry(text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- ── LaunchSession staff ─────────────────────────────────────────────────
-- ── asking for it ────────────────────────────────────────────────────
create table if not exists public.website_addon_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  requested_by uuid default auth.uid(),
  website_url text check (website_url is null or char_length(website_url) <= 300),
  message text check (message is null or char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create unique index if not exists website_addon_requests_one_pending
  on public.website_addon_requests (org_id) where status = 'pending';

alter table public.website_addon_requests enable row level security;

-- The organisation's owners and admins see their own requests; LaunchSession
-- staff see all of them. Writes go through the functions below.
drop policy if exists website_addon_requests_read on public.website_addon_requests;
create policy website_addon_requests_read on public.website_addon_requests
  for select to authenticated
  using (
    (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()))
    or exists (select 1 from public.super_admins where id = (select auth.uid()))
    or exists (select 1 from public.platform_users where id = (select auth.uid()))
  );

grant select on public.website_addon_requests to authenticated;

create or replace function public.request_website_addon(p_website_url text default null, p_message text default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_org uuid := public.get_my_org_id();
  v_id uuid;
begin
  if v_org is null or not public.is_org_admin() then
    raise exception 'Only owners and admins can request the Website add-on' using errcode = '42501';
  end if;
  if exists (select 1 from public.organisations where id = v_org and website_enabled) then
    raise exception 'The Website add-on is already on' using errcode = '22023';
  end if;
  select id into v_id from public.website_addon_requests where org_id = v_org and status = 'pending';
  if v_id is not null then
    return v_id;
  end if;
  insert into public.website_addon_requests (org_id, website_url, message)
  values (v_org,
          nullif(left(btrim(coalesce(p_website_url, '')), 300), ''),
          nullif(left(btrim(coalesce(p_message, '')), 1000), ''))
  returning id into v_id;
  return v_id;
end $function$;

create or replace function public.withdraw_website_addon_request()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
begin
  if not public.is_org_admin() then
    raise exception 'Only owners and admins can do this' using errcode = '42501';
  end if;
  update public.website_addon_requests set status = 'withdrawn', decided_at = now()
   where org_id = public.get_my_org_id() and status = 'pending';
end $function$;

revoke all on function public.request_website_addon(text, text) from public;
revoke all on function public.withdraw_website_addon_request() from public;
grant execute on function public.request_website_addon(text, text) to authenticated;
grant execute on function public.withdraw_website_addon_request() to authenticated;

-- Switch the Website page on or off for an organisation. Switching it on
-- approves a pending request.
create or replace function public.set_organisation_website(p_org uuid, p_enabled boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
begin
  if auth.uid() is not null then
    perform public.assert_platform_admin();
  end if;
  update public.organisations set website_enabled = coalesce(p_enabled, false) where id = p_org;
  if coalesce(p_enabled, false) then
    update public.website_addon_requests set status = 'approved', decided_at = now()
     where org_id = p_org and status = 'pending';
  end if;
end $function$;

-- Issue a new website key (replacing any old one). Returns it once: only its
-- hash is kept. Put it in the website's server settings, never in a page.
create or replace function public.connect_website(p_org uuid)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_key text := 'lsw_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  if auth.uid() is not null then
    perform public.assert_platform_admin();
  end if;
  insert into public.website_connections (org_id, key_hash)
  values (p_org, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  on conflict (org_id) do update set key_hash = excluded.key_hash, created_at = now(), last_used_at = null;
  return v_key;
end $function$;

revoke all on function public.set_organisation_website(uuid, boolean) from public;
revoke all on function public.connect_website(uuid) from public;
grant execute on function public.set_organisation_website(uuid, boolean) to authenticated;
grant execute on function public.connect_website(uuid) to authenticated;

-- Whether the website has a key and when it last sent an enquiry, for the
-- Website page. Never the key.
create or replace function public.website_connection_status(p_org uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
  select case when public.can_manage_website(p_org) then
    coalesce((select jsonb_build_object('connected', true, 'since', c.created_at, 'last_used_at', c.last_used_at)
              from public.website_connections c where c.org_id = p_org),
             jsonb_build_object('connected', false))
  end
$function$;

revoke all on function public.website_connection_status(uuid) from public;
grant execute on function public.website_connection_status(uuid) to authenticated;

-- ── public timetable honours hide_from_website ──────────────────────────
create or replace function public.public_timetable(p_slug text, p_days integer default 42)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
  with o as (
    select id, name
    from public.organisations
    where slug = p_slug
      and public_timetable
  ),
  today as (
    select (now() at time zone 'Europe/London')::date as d
  )
  select case when not exists (select 1 from o) then null else jsonb_build_object(
    'organisation', (select name from o),
    'today', (select d from today),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
          'title', btrim(s.title),
          'date', s.session_date,
          'end_date', case when s.end_date > s.session_date then s.end_date end,
          'start', lpad(substring(s.start_time from '^(\d{1,2}:\d{2})'), 5, '0'),
          'end', lpad(substring(s.end_time from '^(\d{1,2}:\d{2})'), 5, '0'),
          'location', coalesce(nullif(btrim(s.location), ''), v.name),
          'type', s.session_type,
          'age_range', nullif(btrim(s.age_range), ''),
          'cancelled', (s.cancelled_at is not null or s.status = 'cancelled')
        ) order by s.session_date, lpad(substring(s.start_time from '^(\d{1,2}:\d{2})'), 5, '0'), s.title)
      from public.sessions s
      join o on o.id = s.org_id
      left join public.venues v on v.id = s.venue_id and v.org_id = s.org_id
      cross join today
      where s.archived_at is null
        and not s.hide_from_website
        and s.session_date >= today.d
        and s.session_date < today.d + least(greatest(coalesce(p_days, 42), 1), 62)
        and s.session_type in ('activity', 'sports', 'workshop', 'celebration', 'community')
        and s.start_time ~ '^\d{1,2}:\d{2}'
    ), '[]'::jsonb)
  ) end
$function$;

-- Show or hide one session on the website. Through a function so the Website
-- page works for managers whose Sessions access is view-only, and so nothing
-- but this one column can change from here.
create or replace function public.set_session_on_website(p_session uuid, p_show boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_org uuid;
begin
  select org_id into v_org from public.sessions where id = p_session;
  if v_org is null or not public.can_manage_website(v_org) then
    raise exception 'You can''t change this session''s website setting' using errcode = '42501';
  end if;
  update public.sessions set hide_from_website = not coalesce(p_show, true)
   where id = p_session and hide_from_website is distinct from not coalesce(p_show, true);
end $function$;

revoke all on function public.set_session_on_website(uuid, boolean) from public;
grant execute on function public.set_session_on_website(uuid, boolean) to authenticated;

-- What the signed-in member's app needs to draw the Website entry: whether the
-- add-on is on, whether they may use it or ask for it, any pending request,
-- and the timetable switch. organisations_safe is left alone on purpose.
create or replace function public.my_website_state()
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
  select jsonb_build_object(
    'enabled', o.website_enabled,
    'can_manage', public.can_manage_website(o.id),
    'can_request', (not o.website_enabled) and public.is_org_admin(),
    'public_timetable', o.public_timetable,
    'slug', o.slug,
    'website', o.website,
    'request', (select jsonb_build_object('status', r.status, 'created_at', r.created_at)
                  from public.website_addon_requests r
                 where r.org_id = o.id
                 order by r.created_at desc limit 1)
  )
  from public.organisations o
  where o.id = public.get_my_org_id()
$function$;

revoke all on function public.my_website_state() from public;
grant execute on function public.my_website_state() to authenticated;

-- The timetable switch from the Website page, for owners and admins.
create or replace function public.set_public_timetable(p_on boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_org uuid := public.get_my_org_id();
begin
  if v_org is null or not public.is_org_admin() or not public.can_manage_website(v_org) then
    raise exception 'Only owners and admins can change this' using errcode = '42501';
  end if;
  update public.organisations set public_timetable = coalesce(p_on, false) where id = v_org;
end $function$;

revoke all on function public.set_public_timetable(boolean) from public;
grant execute on function public.set_public_timetable(boolean) to authenticated;
