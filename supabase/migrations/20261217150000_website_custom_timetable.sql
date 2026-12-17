-- Custom timetable: an organisation writes the timetable its website shows.
--
-- Until now the Website page's Timetable listed the sessions planned in
-- LaunchSession, with a switch to hide any of them. Many organisations
-- describe their week differently to the public ("Mondays, 5 to 7pm, Youth
-- Club at the community centre, ages 11 to 18, just turn up"), or haven't
-- planned their sessions in LaunchSession yet. The Custom timetable tab lets
-- owners, admins and managers write those entries themselves, and owners and
-- admins choose what the website shows:
--
--   organisations.public_timetable_source
--     'sessions'  the sessions planned in LaunchSession (as before; default)
--     'custom'    the custom timetable only
--     'both'      both; an entry on the same date, at the same start time and
--                 with the same title as a planned session is shown once
--
--   website_timetable_entries      the entries: every week on a weekday
--                                  (optionally from and until a date), or on
--                                  one date; paused entries stay off the site
--   set_public_timetable_source()  owners and admins, Website page on
--   my_website_state()             also returns public_timetable_source
--   public_timetable()             the same sessions as before, plus the
--                                  entries turned into dates; each row gains
--                                  'note' and 'custom', the reply gains
--                                  'source'; and only the upcoming 7 days
--
-- The website shows only the upcoming 7 days: today and the six days after
-- it, planned sessions and custom entries alike. public_timetable() used to
-- look 42 days ahead by default and up to 62 when asked; it now looks 7 days
-- ahead by default and never further, whatever a website asks for.
--
-- The custom timetable belongs to the Website add-on: while the add-on is
-- off, public_timetable() lists the sessions, whatever the choice says.
--
-- One column with a safe default, one table (with the same read-only lock as
-- the organisation's other records), one new function, two redefined with the
-- same arguments and return types. The one change to what websites already
-- get is the 7-day window.

-- ── the choice ──────────────────────────────────────────────────────────
alter table public.organisations
  add column if not exists public_timetable_source text not null default 'sessions'
    check (public_timetable_source in ('sessions', 'custom', 'both'));

comment on column public.organisations.public_timetable_source is
  'What public_timetable() lists while the Website add-on is on: sessions, custom (website_timetable_entries) or both.';

-- ── the entries ─────────────────────────────────────────────────────────
create table if not exists public.website_timetable_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  -- ISO weekday, 1 = Monday ... 7 = Sunday, for an entry that runs every week.
  weekday smallint check (weekday between 1 and 7),
  -- The date of a one-off entry.
  on_date date,
  -- Optional first and last date of a weekly entry, e.g. a term.
  starts_on date,
  ends_on date,
  start_time time not null,
  end_time time,
  location text check (location is null or char_length(location) <= 160),
  age_range text check (age_range is null or char_length(age_range) <= 40),
  session_type text not null default 'activity'
    check (session_type in ('activity', 'sports', 'workshop', 'celebration', 'community')),
  note text check (note is null or char_length(note) <= 200),
  -- Paused: kept here, left off the website.
  hidden boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint website_timetable_entries_when_check
    check ((weekday is not null) <> (on_date is not null)),
  constraint website_timetable_entries_range_check
    check (weekday is not null or (starts_on is null and ends_on is null)),
  constraint website_timetable_entries_dates_check
    check (ends_on is null or starts_on is null or ends_on >= starts_on),
  constraint website_timetable_entries_times_check
    check (end_time is null or end_time > start_time)
);

create index if not exists website_timetable_entries_org_idx
  on public.website_timetable_entries (org_id);

-- The same people as the site notice: owners, admins and managers of an
-- organisation with the Website page on.
alter table public.website_timetable_entries enable row level security;

drop policy if exists website_timetable_entries_manage on public.website_timetable_entries;
create policy website_timetable_entries_manage on public.website_timetable_entries
  for all to authenticated
  using ((select public.can_manage_website(org_id)))
  with check ((select public.can_manage_website(org_id)));

revoke all on public.website_timetable_entries from anon;
grant select, insert, update, delete on public.website_timetable_entries to authenticated;

create or replace function public.website_timetable_entry_touch()
 returns trigger
 language plpgsql
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  new.updated_at := now();
  return new;
end $function$;

drop trigger if exists trg_website_timetable_entry_touch on public.website_timetable_entries;
create trigger trg_website_timetable_entry_touch
  before update on public.website_timetable_entries
  for each row execute function public.website_timetable_entry_touch();

-- Same write lock as the rest of the organisation's records: a plan that has
-- ended reads but does not write.
drop trigger if exists trg_org_write_lock on public.website_timetable_entries;
create trigger trg_org_write_lock
  before insert or update or delete on public.website_timetable_entries
  for each row execute function public.enforce_org_write_lock();

-- ── choosing what the website shows ─────────────────────────────────────
create or replace function public.set_public_timetable_source(p_source text)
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
  if p_source is null or p_source not in ('sessions', 'custom', 'both') then
    raise exception 'Choose sessions, custom or both' using errcode = '22023';
  end if;
  update public.organisations set public_timetable_source = p_source
   where id = v_org and public_timetable_source is distinct from p_source;
end $function$;

revoke all on function public.set_public_timetable_source(text) from public;
revoke execute on function public.set_public_timetable_source(text) from anon;
grant execute on function public.set_public_timetable_source(text) to authenticated;

-- As before, plus the choice.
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
    'public_timetable_source', o.public_timetable_source,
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

-- ── the public timetable ────────────────────────────────────────────────
-- The planned sessions are chosen as before, over the next 7 days at most.
-- The entries become one row per date in the same window, in the same shape,
-- with custom = true.
create or replace function public.public_timetable(p_slug text, p_days integer default 7)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
  with o as (
    select id, name,
           case when website_enabled then public_timetable_source else 'sessions' end as src
    from public.organisations
    where slug = p_slug
      and public_timetable
  ),
  win as (
    select d as first_day,
           d + least(greatest(coalesce(p_days, 7), 1), 7) as end_day
    from (select (now() at time zone 'Europe/London')::date as d) t
  ),
  planned as (
    select btrim(s.title) as title,
           s.session_date as day,
           case when s.end_date > s.session_date then s.end_date end as end_date,
           lpad(substring(s.start_time from '^(\d{1,2}:\d{2})'), 5, '0') as start_at,
           lpad(substring(s.end_time from '^(\d{1,2}:\d{2})'), 5, '0') as end_at,
           coalesce(nullif(btrim(s.location), ''), v.name) as location,
           s.session_type as type,
           nullif(btrim(s.age_range), '') as age_range,
           (s.cancelled_at is not null or s.status = 'cancelled') as cancelled,
           null::text as note,
           false as custom
    from public.sessions s
    join o on o.id = s.org_id
    left join public.venues v on v.id = s.venue_id and v.org_id = s.org_id
    cross join win
    where o.src in ('sessions', 'both')
      and s.archived_at is null
      and not s.hide_from_website
      and s.session_date >= win.first_day
      and s.session_date < win.end_day
      and s.session_type in ('activity', 'sports', 'workshop', 'celebration', 'community')
      and s.start_time ~ '^\d{1,2}:\d{2}'
  ),
  written as (
    select btrim(e.title) as title,
           d.day,
           null::date as end_date,
           to_char(e.start_time, 'HH24:MI') as start_at,
           to_char(e.end_time, 'HH24:MI') as end_at,
           nullif(btrim(e.location), '') as location,
           e.session_type as type,
           nullif(btrim(e.age_range), '') as age_range,
           false as cancelled,
           nullif(btrim(e.note), '') as note,
           true as custom
    from public.website_timetable_entries e
    join o on o.id = e.org_id
    cross join win
    cross join lateral (
      select win.first_day + i as day
      from generate_series(0, win.end_day - win.first_day - 1) i
      where e.weekday is not null
        and extract(isodow from win.first_day + i) = e.weekday
        and (e.starts_on is null or win.first_day + i >= e.starts_on)
        and (e.ends_on is null or win.first_day + i <= e.ends_on)
      union all
      select e.on_date
      where e.on_date >= win.first_day and e.on_date < win.end_day
    ) d
    where o.src in ('custom', 'both')
      and not e.hidden
  ),
  listed as (
    select * from planned
    union all
    -- With both, a planned session wins over an entry for the same slot.
    select w.* from written w
    where not exists (
      select 1 from planned p
      where p.day = w.day and p.start_at = w.start_at and lower(p.title) = lower(w.title)
    )
  )
  select case when not exists (select 1 from o) then null else jsonb_build_object(
    'organisation', (select name from o),
    'today', (select first_day from win),
    'source', (select src from o),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
          'title', l.title,
          'date', l.day,
          'end_date', l.end_date,
          'start', l.start_at,
          'end', l.end_at,
          'location', l.location,
          'type', l.type,
          'age_range', l.age_range,
          'cancelled', l.cancelled,
          'note', l.note,
          'custom', l.custom
        ) order by l.day, l.start_at, l.title)
      from listed l
    ), '[]'::jsonb)
  ) end
$function$;

revoke all on function public.public_timetable(text, integer) from public;
grant execute on function public.public_timetable(text, integer) to anon, authenticated;
