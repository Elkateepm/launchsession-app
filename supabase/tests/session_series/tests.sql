\set sam  '00000000-0000-0000-0000-00000000005a'
\set vic  '00000000-0000-0000-0000-00000000007a'
\set bo   '00000000-0000-0000-0000-00000000005b'
\set orga '00000000-0000-0000-0000-0000000000a1'
\set s1 '11111111-1111-4111-8111-111111111111'
\set s2 '22222222-2222-4222-8222-222222222222'
\set s3 '33333333-3333-4333-8333-333333333333'
\set s4 '44444444-4444-4444-8444-444444444444'

-- One date of a weekly repeat, with exactly the app's arguments plus the series.
create function t.series(p_series uuid, p_date date, p_status text default 'ready', p_title text default 'Friday club') returns jsonb language plpgsql as $$
begin
  return public.create_session_in_series(p_series_id => p_series,
    p_title => p_title, p_session_date => p_date, p_end_date => p_date, p_start_time => '17:30', p_end_time => '19:30',
    p_location => 'Main hall', p_venue_id => null, p_meeting_point => null, p_session_type => 'activity',
    p_description => null, p_internal_notes => null, p_max_capacity => null, p_age_range => null, p_colour => '#1B9AAA',
    p_bubbles => array['Juniors'], p_lead_staff_id => '00000000-0000-0000-0000-00000000006a', p_min_staff => null,
    p_staff_ratio => null, p_risk_assessment_required => false, p_sign_out_required => true, p_consent_required => false,
    p_medical_check_required => false, p_collection_permissions_required => false, p_safeguarding_lead_required => false,
    p_emergency_contact_sheet_required => false, p_medication_support_required => false, p_transport_required => false,
    p_equipment_required => false, p_packed_lunch => false, p_venue_confirmation_required => false,
    p_reflection_required => true, p_allow_walk_ins => false, p_status => p_status, p_rotation_slots => null,
    p_child_ids => null, p_supporting_staff_ids => array['00000000-0000-0000-0000-00000000008a'::uuid],
    p_volunteer_slots => null, p_form_ids => null, p_outcome_areas => null, p_pending_risk_assessment_id => null);
end $$;
grant execute on function t.series to authenticated, anon;

-- 1. Three dates of one series, each saved in its own transaction as the app does.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s1', '2027-01-08') is not null; commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s1', '2027-01-15') is not null; commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s1', '2027-01-22') is not null; commit;
select t.check(t.pushes('SESSION_CREATED') = 1, 'three dates of one series, saved one by one: one push');
select t.check((select (body->>'session_id')::uuid from net.calls) = (select id from public.sessions where series_id = :'s1' order by session_date limit 1),
  'the push is for the first date');
select t.check((select body->>'actor_user_id' from net.calls) = :'sam', 'the actor is the planner, so the API leaves them out');
select t.check(t.pushes('SESSION_EDITED') = 0, 'stamping the series id is not counted as an edit');
select t.check((select count(*) = 3 and bool_and(org_id = :'orga') from public.sessions where series_id = :'s1'),
  'all three carry the series id, in the planner''s organisation');
select t.check((select count(*) from public.session_staff ss join public.sessions s on s.id = ss.session_id where s.series_id = :'s1') = 6,
  'each date has its lead and support booked');
select t.check((select count(*) from public.attendance a join public.sessions s on s.id = a.session_id where s.series_id = :'s1') = 6,
  'each date has the group expected');

-- 2. What the app gets back.
begin; select t.as_user(:'sam'); set local role authenticated;
select t.check((select r->'session'->>'series_id' = :'s1' and not r ? 'overload' and (r->'session'->>'session_date') = '2027-01-29'
  from (select t.series(:'s1', '2027-01-29') r) x), 'the result carries the series id, from the overload with p_venue_id');
rollback;

-- 3. One-offs are untouched.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated;
select t.one_off('2027-02-05', 'Saturday trip') is not null; select t.one_off('2027-02-06', 'Sunday walk') is not null;
commit;
select t.check(t.pushes('SESSION_CREATED') = 2, 'one-offs still push once each');
select t.check((select count(*) from public.sessions where title in ('Saturday trip', 'Sunday walk') and series_id is null) = 2, 'one-offs carry no series id');

-- 4. Another series gets its own single push.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s2', '2027-03-01', 'ready', 'Monday club') is not null; commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s2', '2027-03-08', 'ready', 'Monday club') is not null; commit;
select t.check(t.pushes('SESSION_CREATED') = 1, 'a second series gets its own single push');

-- 5. The series id does not outlive the call.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated;
select t.series(:'s3', '2027-04-01', 'ready', 'Thursday club') is not null;
select t.series(:'s3', '2027-04-08', 'ready', 'Thursday club') is not null;
select t.check(coalesce(current_setting('launchsession.series_id', true), '') = '', 'the series id is cleared when the call returns');
select t.one_off('2027-04-02', 'Friday one-off') is not null;
commit;
select t.check(t.pushes('SESSION_CREATED') = 2, 'in one transaction: one push for the series, then one for a one-off');

-- 6. A first date that fails does not swallow the push.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated;
do $$ begin
  perform t.series('44444444-4444-4444-8444-444444444444', '2027-05-03', 'bogus');
  raise exception 'FAIL: a bad status was saved';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
end $$;
commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s4', '2027-05-10') is not null; commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.series(:'s4', '2027-05-17') is not null; commit;
select t.check(t.pushes('SESSION_CREATED') = 1 and (select count(*) from public.sessions where series_id = :'s4') = 2,
  'the first date failed: the first one saved tells the team, once');

-- 7. Changing one date of a series still tells the team.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated;
update public.sessions set start_time = '18:00' where series_id = :'s1' and session_date = '2027-01-15';
commit;
select t.check(t.pushes('SESSION_EDITED') = 1 and t.pushes('SESSION_CREATED') = 0, 'moving one date of a series still tells the team');

-- 8. A session added to an existing series some other way does not push again.
truncate net.calls;
begin; select t.as_user(:'sam'); set local role authenticated;
insert into public.sessions (org_id, title, session_date, series_id) values (:'orga', 'Friday club', '2027-01-29', :'s1');
commit;
select t.check(t.pushes('SESSION_CREATED') = 0, 'a row inserted straight into a series does not push again');

-- 9. Another organisation cannot join a series.
begin; select t.as_user(:'bo'); set local role authenticated;
do $$ begin
  perform t.series('11111111-1111-4111-8111-111111111111', '2027-06-04', 'ready', 'Not yours');
  raise exception 'FAIL: joined another organisation''s series';
exception when insufficient_privilege then null;
end $$;
rollback;
select t.check((select count(*) from public.sessions where series_id = :'s1') = 4 and not exists (select 1 from public.sessions where title = 'Not yours'),
  'another organisation cannot add to a series');

-- 10. The planner check still applies.
begin; select t.as_user(:'vic'); set local role authenticated;
do $$ begin
  perform t.series('55555555-5555-4555-8555-555555555555', '2027-06-04');
  raise exception 'FAIL: a volunteer planned a session';
exception when insufficient_privilege then null;
end $$;
rollback;
select t.check(not exists (select 1 from public.sessions where series_id = '55555555-5555-4555-8555-555555555555'), 'a volunteer cannot plan a series');

-- 11. Who may call it.
select t.check(not has_function_privilege('anon', 'public.create_session_in_series'::regproc, 'execute'), 'a signed-out visitor cannot call it');
select t.check(has_function_privilege('authenticated', 'public.create_session_in_series'::regproc, 'execute'), 'a signed-in member can');
select t.check(not has_function_privilege('authenticated', 'public.notify_session_created_or_edited'::regproc, 'execute'), 'the trigger function stays uncallable');
select t.check(t.pushes('SESSION_CREATED') = 0, 'none of the refused calls sent anything');

-- 12. A series id that is not a series: nothing is made.
begin; select t.as_user(:'sam'); set local role authenticated;
do $$ begin
  perform t.series(null, '2027-06-04');
  raise exception 'FAIL: saved without a series id';
exception when others then
  if sqlerrm like 'FAIL%' then raise; end if;
end $$;
rollback;
select t.check(not exists (select 1 from public.sessions where session_date = '2027-06-04'), 'a missing series id is refused');
