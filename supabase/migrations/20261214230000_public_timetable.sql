-- Public timetable: lets an organisation's own website show its upcoming
-- sessions straight from LaunchSession, so editing a session here updates
-- the site with no second copy to keep in step.
--
-- Opt-in per organisation (organisations.public_timetable, off by default).
-- For an organisation that has not opted in, public_timetable() returns
-- null, the same as for a slug that does not exist, so nothing can be
-- learned about other organisations.
--
-- Only what a public timetable needs is returned: title, date, times,
-- place, type, age range and whether it is cancelled. Never ids, people,
-- capacity, descriptions, notes, meeting points or anything from registers.
--
-- Only sessions of the open, drop-in kinds are listed: activity, sports,
-- workshop, celebration and community. Trips (consent, limited places),
-- mentoring (one-to-one) and custom (often admin tasks, not sessions) are
-- left out. Archived sessions are left out. Cancelled ones are kept with
-- cancelled = true so a site can say "Cancelled" rather than go quiet.

alter table public.organisations
  add column if not exists public_timetable boolean not null default false;

comment on column public.organisations.public_timetable is
  'When true, public_timetable(slug) lists this organisation''s upcoming open sessions for its website.';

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
        and s.session_date >= today.d
        and s.session_date < today.d + least(greatest(coalesce(p_days, 42), 1), 62)
        and s.session_type in ('activity', 'sports', 'workshop', 'celebration', 'community')
        and s.start_time ~ '^\d{1,2}:\d{2}'
    ), '[]'::jsonb)
  ) end
$function$;

revoke all on function public.public_timetable(text, integer) from public;
grant execute on function public.public_timetable(text, integer) to anon, authenticated;
