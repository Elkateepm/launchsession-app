-- Custom timetable: the entries, who can write them, what the website lists,
-- and what public_timetable() returns. Every case prints one "ok - ..." line
-- or stops the run.
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'
\set owner 'a0000000-0000-0000-0000-0000000000a1'
\set manager 'a0000000-0000-0000-0000-0000000000a2'
\set staff 'a0000000-0000-0000-0000-0000000000a3'
\set adminB 'b0000000-0000-0000-0000-0000000000b1'
\set adminC 'c0000000-0000-0000-0000-0000000000c1'

-- Before anyone chooses, the website sees what it saw before ---------------
select t.ok((select bool_and(public_timetable_source = 'sessions') from public.organisations),
  'every organisation starts on planned sessions');
select t.ok((select bool_and(t.strip(public.public_timetable(s, d)) is not distinct from t.sorted(public.old_public_timetable(s, least(coalesce(d, 7), 7))))
             from unnest(array['org-a', 'org-b', 'org-c', 'org-d', 'nope']) s,
                  unnest(array[null, 0, 1, 3, 7, 42, 100]::int[]) d),
  'on planned sessions the reply is the old one over the next 7 days, for every organisation and window asked for');
select t.ok(public.public_timetable('org-a') = public.public_timetable('org-a', 7)
            and not exists (select 1 from jsonb_array_elements(public.public_timetable('org-a', 100) -> 'sessions') x
                            where (x ->> 'date')::date >= t.today() + 7)
            and exists (select 1 from jsonb_array_elements(public.old_public_timetable('org-a', 100) -> 'sessions') x
                        where x ->> 'title' = 'Too far ahead'),
  'the website gets the upcoming 7 days by default and never more (it could ask for up to 62)');
select t.ok(public.public_timetable('org-a') ->> 'source' = 'sessions'
            and (select bool_and(x -> 'note' = 'null'::jsonb and x -> 'custom' = 'false'::jsonb)
                 from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x),
  'it names its source, and planned sessions say custom false with no note');

-- Writing the timetable ------------------------------------------------------
select extract(isodow from t.today())::int as wd0, extract(isodow from t.today() + 1)::int as wd1,
       extract(isodow from t.today() + 2)::int as wd2, extract(isodow from t.today() + 3)::int as wd3,
       extract(isodow from t.today() + 4)::int as wd4 \gset

select t.as(:'owner');
set role authenticated;
insert into public.website_timetable_entries (org_id, title, weekday, start_time, end_time, location, age_range, note)
values (:'A', ' Youth Club ', :wd1, '17:00', '19:00', ' Jack Kane Centre ', '11–18', 'Free, just turn up');
insert into public.website_timetable_entries (org_id, title, weekday, starts_on, ends_on, start_time, end_time, session_type)
values (:'A', 'Term football', :wd2, t.today() + 2, t.today() + 2, '10:00', '11:30', 'sports'),
       (:'A', 'Next term', :wd3, t.today() + 4, null, '10:00', '11:30', 'sports'),
       (:'A', 'Last term', :wd4, null, t.today() + 3, '10:00', '11:30', 'sports');
insert into public.website_timetable_entries (org_id, title, on_date, start_time, session_type)
values (:'A', 'Christmas party', t.today() + 3, '18:30', 'celebration'),
       (:'A', 'Last week''s fair', t.today() - 1, '12:00', 'community'),
       (:'A', 'Day six', t.today() + 6, '12:00', 'community'),
       (:'A', 'Day seven', t.today() + 7, '12:00', 'community'),
       (:'A', 'football', t.today() + 1, '17:00', 'activity');
insert into public.website_timetable_entries (org_id, title, weekday, start_time, hidden)
values (:'A', 'Paused club', :wd1, '15:00', true);
insert into public.website_timetable_entries (org_id, title, weekday, start_time)
values (:'A', 'Drop-in', :wd0, '09:00');
select t.ok((select count(*) from public.website_timetable_entries) = 11
            and (select bool_and(created_by = :'owner') from public.website_timetable_entries),
  'an owner adds entries, sees them, and is recorded as adding them');
reset role;

select t.as(:'manager');
set role authenticated;
insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (:'A', 'Homework help', :wd4, '16:00');
select t.ok((select count(*) from public.website_timetable_entries) = 12, 'a manager adds entries too, and sees the whole timetable');
select t.raises($$select public.set_public_timetable_source('custom')$$, 'Only owners and admins',
  'but a manager can''t choose what the website lists');
reset role;

select t.as(:'staff');
set role authenticated;
select t.ok((select count(*) from public.website_timetable_entries) = 0, 'staff don''t see the entries');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, 'Nope', 1, '10:00')$$, :'A'),
  'row-level security', 'staff can''t add to the timetable');
select t.raises($$select public.set_public_timetable_source('custom')$$, 'Only owners and admins', 'nor choose what the website lists');
reset role;

select t.as(:'adminB');
set role authenticated;
select t.ok((select count(*) from public.website_timetable_entries) = 0, 'another organisation''s admin sees none of them');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, 'Sneaky', 1, '10:00')$$, :'A'),
  'row-level security', 'nor adds to them');
with u as (update public.website_timetable_entries set title = 'Changed' where org_id = :'A' returning 1)
select t.ok((select count(*) from u) = 0, 'nor changes them');
with d as (delete from public.website_timetable_entries where org_id = :'A' returning 1)
select t.ok((select count(*) from d) = 0, 'nor deletes them');
insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (:'B', 'B club', :wd1, '10:00');
reset role;

select t.as(:'adminC');
set role authenticated;
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, 'C club', 1, '10:00')$$, :'C'),
  'row-level security', 'without the Website add-on, even an admin can''t write one');
select t.raises($$select public.set_public_timetable_source('custom')$$, 'Only owners and admins', 'nor choose it');
reset role;

set role anon;
select t.raises($$select count(*) from public.website_timetable_entries$$, 'permission denied', 'visitors can''t read the entries directly');
select t.raises($$select public.set_public_timetable_source('custom')$$, 'permission denied', 'nor call the choice');
select t.ok(public.public_timetable('org-a') is not null, 'but can still read the public timetable');
reset role;

-- What an entry can be ---------------------------------------------------------
select t.as(:'owner');
set role authenticated;
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, on_date, start_time) values (%L, 'x', 1, current_date, '10:00')$$, :'A'),
  'when_check', 'an entry is weekly or on one date, not both');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, start_time) values (%L, 'x', '10:00')$$, :'A'),
  'when_check', 'and not neither');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, on_date, starts_on, start_time) values (%L, 'x', current_date, current_date, '10:00')$$, :'A'),
  'range_check', 'a one-off has no first or last date');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, starts_on, ends_on, start_time) values (%L, 'x', 1, current_date, current_date - 1, '10:00')$$, :'A'),
  'dates_check', 'a weekly entry''s last date isn''t before its first');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time, end_time) values (%L, 'x', 1, '10:00', '10:00')$$, :'A'),
  'times_check', 'it ends after it starts');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, '   ', 1, '10:00')$$, :'A'),
  'title_check', 'it has a name');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, repeat('x', 121), 1, '10:00')$$, :'A'),
  'title_check', 'of 120 characters at most');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, 'x', 8, '10:00')$$, :'A'),
  'weekday_check', 'weekdays run from Monday (1) to Sunday (7)');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time, session_type) values (%L, 'x', 1, '10:00', 'trip')$$, :'A'),
  'session_type_check', 'only the kinds the website lists');
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time, note) values (%L, 'x', 1, '10:00', repeat('x', 201))$$, :'A'),
  'note_check', 'notes are 200 characters at most');
select t.raises(format($$update public.website_timetable_entries set org_id = %L where title = 'Drop-in'$$, :'B'),
  'row-level security', 'an entry can''t be moved to another organisation');
reset role;

-- Changing one stamps it ------------------------------------------------------
alter table public.website_timetable_entries disable trigger trg_website_timetable_entry_touch;
update public.website_timetable_entries set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour' where title = 'Drop-in';
alter table public.website_timetable_entries enable trigger trg_website_timetable_entry_touch;
select t.as(:'manager');
set role authenticated;
update public.website_timetable_entries set location = 'Hall 2' where title = 'Drop-in';
reset role;
select t.ok((select updated_at > now() - interval '1 minute' and created_at < now() - interval '59 minutes'
             from public.website_timetable_entries where title = 'Drop-in'),
  'changing an entry stamps updated_at and keeps created_at');

-- Read-only when the plan has ended ---------------------------------------------
select set_config('t.locked_org', :'A', false) is not null as locked \gset
select t.as(:'owner');
set role authenticated;
select t.raises(format($$insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (%L, 'Locked', 1, '10:00')$$, :'A'),
  'ORG_BILLING_LOCKED', 'when the plan has ended, nothing can be added');
select t.raises($$update public.website_timetable_entries set hidden = true where title = 'Drop-in'$$,
  'ORG_BILLING_LOCKED', 'or paused');
select t.raises($$delete from public.website_timetable_entries where title = 'Drop-in'$$,
  'ORG_BILLING_LOCKED', 'or deleted');
reset role;
select set_config('t.locked_org', '', false) is not null as unlocked \gset

-- What the website lists --------------------------------------------------------
select t.ok(not exists (select 1 from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x where (x ->> 'custom')::boolean),
  'entries stay off the website until an owner or admin chooses them');

select t.as(:'owner');
set role authenticated;
select public.set_public_timetable_source('custom') is null as chose_custom \gset
select t.ok(public.my_website_state() ->> 'public_timetable_source' = 'custom'
            and (public.my_website_state() - 'public_timetable_source') = public.old_my_website_state(),
  'an owner chooses the custom timetable, and the Website page sees the choice (and nothing else changed)');
select t.raises($$select public.set_public_timetable_source('everything')$$, 'Choose sessions, custom or both', 'there are three choices');
select t.raises($$select public.set_public_timetable_source(null)$$, 'Choose sessions, custom or both', 'and none isn''t one');
reset role;

select t.ok(public.public_timetable('org-a') ->> 'source' = 'custom'
            and not exists (select 1 from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x where not (x ->> 'custom')::boolean),
  'on custom, the website lists the entries and no planned sessions');
select t.ok(t.dates(public.public_timetable('org-a'), 'Youth Club') = array[t.today() + 1]
            and t.dates(public.public_timetable('org-a'), 'Homework help') = array[t.today() + 4],
  'a weekly entry is listed once, on its day in the next 7 days');
select t.ok(t.dates(public.public_timetable('org-a'), 'Drop-in') = array[t.today()],
  'today included, when today is its day');
select t.ok(t.dates(public.public_timetable('org-a'), 'Term football') = array[t.today() + 2]
            and t.dates(public.public_timetable('org-a'), 'Next term') = '{}'
            and t.dates(public.public_timetable('org-a'), 'Last term') = '{}',
  'and only from its first date to its last, both days included');
select t.ok(t.dates(public.public_timetable('org-a'), 'Christmas party') = array[t.today() + 3]
            and t.dates(public.public_timetable('org-a'), 'Day six') = array[t.today() + 6]
            and t.dates(public.public_timetable('org-a'), 'Day seven') = '{}'
            and t.dates(public.public_timetable('org-a', 100), 'Day seven') = '{}'
            and t.dates(public.public_timetable('org-a'), 'Last week''s fair') = '{}',
  'a one-off is listed in the 7 days up to it, and not before, whatever the window asked for');
select t.ok(t.dates(public.public_timetable('org-a'), 'Paused club') = '{}', 'a paused entry stays off the website');
select t.ok(t.dates(public.public_timetable('org-a', 3), 'Youth Club') = array[t.today() + 1]
            and t.dates(public.public_timetable('org-a', 3), 'Christmas party') = '{}',
  'a website can still ask for fewer days');
select t.ok((select x from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x where x ->> 'title' = 'Youth Club' limit 1)
            = jsonb_build_object('title', 'Youth Club', 'date', t.today() + 1, 'end_date', null, 'start', '17:00', 'end', '19:00',
                'location', 'Jack Kane Centre', 'type', 'activity', 'age_range', '11–18', 'cancelled', false,
                'note', 'Free, just turn up', 'custom', true),
  'each date carries the entry''s details, tidied, in the same shape as a session');
select t.ok((select x -> 'end' = 'null'::jsonb and x -> 'location' = 'null'::jsonb and x -> 'note' = 'null'::jsonb
                    and x ->> 'type' = 'celebration' and x ->> 'start' = '18:30'
             from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x where x ->> 'title' = 'Christmas party'),
  'with no end time, place or note, those are left empty');
select t.ok((select array_agg((x ->> 'date') || ' ' || (x ->> 'start') || ' ' || (x ->> 'title') order by n)
                  = array_agg((x ->> 'date') || ' ' || (x ->> 'start') || ' ' || (x ->> 'title') order by x ->> 'date', x ->> 'start', x ->> 'title')
             from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') with ordinality e(x, n)),
  'everything comes in date and time order');
select t.ok(t.dates(public.public_timetable('org-a'), 'B club') = '{}', 'an organisation''s website lists only its own entries');

update public.website_timetable_entries set hidden = false where title = 'Paused club';
select t.ok(t.dates(public.public_timetable('org-a'), 'Paused club') = array[t.today() + 1], 'resuming a paused entry puts it back');

select t.as(:'owner');
set role authenticated;
select public.set_public_timetable_source('both') is null as chose_both \gset
reset role;
select t.ok((select count(*) from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x
             where lower(x ->> 'title') = 'football' and (x ->> 'date')::date = t.today() + 1) = 1
            and (select bool_and(not (x ->> 'custom')::boolean) from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x
                 where lower(x ->> 'title') = 'football' and (x ->> 'date')::date = t.today() + 1),
  'on both, an entry with the same day, time and name as a planned session is listed once, as the session');
select t.ok((select count(*) from jsonb_array_elements(public.public_timetable('org-a') -> 'sessions') x where not (x ->> 'custom')::boolean)
              = jsonb_array_length(public.old_public_timetable('org-a', 7) -> 'sessions')
            and t.dates(public.public_timetable('org-a'), 'Youth Club') = array[t.today() + 1]
            and t.dates(public.public_timetable('org-a'), 'Christmas party') = array[t.today() + 3],
  'and every planned session is listed alongside the other entries');

select t.as(:'adminB');
set role authenticated;
select public.set_public_timetable_source('custom') is null as b_custom \gset
reset role;
select t.ok(public.public_timetable('org-b') ->> 'source' = 'custom'
            and t.dates(public.public_timetable('org-b'), 'B club') = array[t.today() + 1]
            and jsonb_array_length(public.public_timetable('org-b') -> 'sessions') = 1
            and (select public_timetable_source from public.organisations where id = :'A') = 'both',
  'each organisation chooses for itself');

update public.organisations set public_timetable_source = 'custom' where id in (:'C', :'D');
insert into public.website_timetable_entries (org_id, title, weekday, start_time) values (:'C', 'C entry', :wd1, '10:00'), (:'D', 'D entry', :wd1, '10:00');
select t.ok(public.public_timetable('org-c') ->> 'source' = 'sessions'
            and t.strip(public.public_timetable('org-c')) = t.sorted(public.old_public_timetable('org-c', 7)),
  'without the Website add-on, the website lists planned sessions whatever the choice says');
select t.ok(public.public_timetable('org-d') is null, 'with the timetable switched off, nothing is listed');

delete from public.organisations where id = :'D';
select t.ok(not exists (select 1 from public.website_timetable_entries where org_id = :'D'), 'entries go with their organisation');

select t.as(:'owner');
set role authenticated;
select public.set_public_timetable_source('sessions') is null as back \gset
reset role;
select t.ok(t.strip(public.public_timetable('org-a')) = t.sorted(public.old_public_timetable('org-a', 7))
            and public.public_timetable('org-a') ->> 'source' = 'sessions',
  'choosing planned sessions again puts the website back exactly as it was');

-- How it is built -----------------------------------------------------------------
select t.ok((select relrowsecurity from pg_class where oid = 'public.website_timetable_entries'::regclass)
            and exists (select 1 from pg_trigger where tgrelid = 'public.website_timetable_entries'::regclass and tgname = 'trg_org_write_lock'),
  'the table has row-level security and the read-only lock');
select t.ok(not has_table_privilege('anon', 'public.website_timetable_entries', 'select')
            and not has_function_privilege('anon', 'public.set_public_timetable_source(text)', 'execute')
            and has_function_privilege('anon', 'public.public_timetable(text, integer)', 'execute')
            and has_function_privilege('authenticated', 'public.set_public_timetable_source(text)', 'execute'),
  'visitors get the public timetable and nothing else');
select t.ok((select prosecdef and proconfig is not null from pg_proc where oid = 'public.set_public_timetable_source(text)'::regprocedure)
            and (select proconfig is not null from pg_proc where oid = 'public.website_timetable_entry_touch()'::regprocedure),
  'the functions pin their search path');
select t.ok(pg_get_function_arguments('public.public_timetable(text, integer)'::regprocedure) = 'p_slug text, p_days integer DEFAULT 7',
  'public_timetable() now defaults to 7 days');
