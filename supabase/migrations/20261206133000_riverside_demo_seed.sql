-- Riverside Youth Club demo seed.
-- The organisation was created by the trial signup on 5 Dec 2026 but had no
-- members, so nobody could sign in. This gives Mohammed Elkateep
-- (mohammed@solidaritysports.org, an existing login whose Livity staff
-- profile was removed on 5 Dec) an admin profile in Riverside, and seeds a
-- small made-up demo: a youth worker and a volunteer, six young people
-- (one with a medical flag), two closed sessions with register activity
-- (one reflected, one awaiting its reflection) and one upcoming session.
-- Everything is scoped to the Riverside organisation only.
do $$
declare
  v_org uuid := 'e2a7e9e8-4389-46cb-82ea-668277d1c7d0';
  v_moe uuid := 'ef8a6a8c-9236-4989-87c4-d9fd886926a2';
  v_priya uuid := 'b1c2d3e4-0001-4000-8000-000000000001';
  v_tom uuid := 'b1c2d3e4-0002-4000-8000-000000000002';
  v_amara uuid := 'c1c2d3e4-0001-4000-8000-000000000001';
  v_jayden uuid := 'c1c2d3e4-0002-4000-8000-000000000002';
  v_sofia uuid := 'c1c2d3e4-0003-4000-8000-000000000003';
  v_leo uuid := 'c1c2d3e4-0004-4000-8000-000000000004';
  v_maya uuid := 'c1c2d3e4-0005-4000-8000-000000000005';
  v_finn uuid := 'c1c2d3e4-0006-4000-8000-000000000006';
  v_s1 uuid := 'd1c2d3e4-0001-4000-8000-000000000001';
  v_s2 uuid := 'd1c2d3e4-0002-4000-8000-000000000002';
  v_s3 uuid := 'd1c2d3e4-0003-4000-8000-000000000003';
begin
  -- Admin profile for the existing login.
  insert into user_profiles (id, email, org_id, full_name, first_name, last_name, role, status, onboarding_complete, profile_setup_complete, approval_status, job_title)
  values (v_moe, 'mohammed@solidaritysports.org', v_org, 'Mohammed Elkateep', 'Mohammed', 'Elkateep', 'admin', 'active', true, true, 'approved', 'Youth Club Manager')
  on conflict (id) do nothing;

  -- Demo team (volunteer records, no extra logins).
  insert into volunteers (id, org_id, first_name, last_name, email, skills, active)
  values
    (v_priya, v_org, 'Priya', 'Shah', 'priya@riverside-demo.example', array['Youth work', 'Sports coaching'], true),
    (v_tom, v_org, 'Tom', 'Baker', 'tom@riverside-demo.example', array['Music', 'Mentoring'], true)
  on conflict (id) do nothing;

  -- Six made-up young people; Amara carries the medical flag.
  insert into children (id, org_id, first_name, last_name, date_of_birth, group_name, allergies, medical_notes, parent_name, emergency_contact_name, is_walk_in)
  values
    (v_amara, v_org, 'Amara', 'Osei', '2013-05-14', 'Seniors', 'None known', 'Asthma — inhaler in her bag; staff to be aware during sports.', 'Mrs Osei', 'Mrs Osei', false),
    (v_jayden, v_org, 'Jayden', 'Cole', '2014-02-03', 'Seniors', null, null, 'Mr Cole', 'Mr Cole', false),
    (v_sofia, v_org, 'Sofia', 'Marino', '2013-09-21', 'Seniors', null, null, 'Mrs Marino', 'Mrs Marino', false),
    (v_leo, v_org, 'Leo', 'Thompson', '2015-06-30', 'Juniors', null, null, 'Ms Thompson', 'Ms Thompson', false),
    (v_maya, v_org, 'Maya', 'Patel', '2014-11-08', 'Seniors', null, null, 'Mr Patel', 'Mr Patel', false),
    (v_finn, v_org, 'Finn', 'Doyle', '2015-01-19', 'Juniors', null, null, 'Mrs Doyle', 'Mrs Doyle', false)
  on conflict (id) do nothing;

  -- Sessions: two closed, one upcoming.
  insert into sessions (id, org_id, title, session_date, end_date, start_time, end_time, location, session_type, status, register_status, closed_at, closed_by, max_capacity, allow_walk_ins, created_at)
  values
    (v_s1, v_org, 'Tuesday Youth Club', '2026-12-01', '2026-12-01', '18:00', '20:00', 'Riverside Community Hall', 'activity', 'scheduled', 'closed', '2026-12-01 20:05:00+00', v_moe, 30, false, '2026-11-30 10:00:00+00'),
    (v_s2, v_org, 'Thursday Youth Club', '2026-12-03', '2026-12-03', '18:00', '20:00', 'Riverside Community Hall', 'activity', 'scheduled', 'closed', '2026-12-03 20:10:00+00', v_moe, 30, false, '2026-11-30 10:00:00+00'),
    (v_s3, v_org, 'Tuesday Youth Club', '2026-12-08', '2026-12-08', '18:00', '20:00', 'Riverside Community Hall', 'activity', 'scheduled', 'upcoming', null, null, 30, false, '2026-11-30 10:00:00+00')
  on conflict (id) do nothing;

  -- Staff on each session: Priya leads, Tom volunteers.
  insert into session_staff (org_id, session_id, volunteer_id, role)
  values
    (v_org, v_s1, v_priya, 'lead'), (v_org, v_s1, v_tom, 'volunteer'),
    (v_org, v_s2, v_priya, 'lead'), (v_org, v_s2, v_tom, 'volunteer'),
    (v_org, v_s3, v_priya, 'lead'), (v_org, v_s3, v_tom, 'volunteer');

  -- Register activity for the two closed sessions; expected list for the next.
  insert into attendance (org_id, session_id, child_id, status, signed_in_at, signed_out_at, absence_reason, identity_checked)
  values
    (v_org, v_s1, v_amara, 'signed_out', '2026-12-01 18:02:00+00', '2026-12-01 20:00:00+00', null, false),
    (v_org, v_s1, v_jayden, 'signed_out', '2026-12-01 18:05:00+00', '2026-12-01 20:00:00+00', null, false),
    (v_org, v_s1, v_sofia, 'signed_out', '2026-12-01 18:01:00+00', '2026-12-01 19:58:00+00', null, false),
    (v_org, v_s1, v_leo, 'signed_out', '2026-12-01 18:10:00+00', '2026-12-01 20:00:00+00', null, false),
    (v_org, v_s1, v_finn, 'signed_out', '2026-12-01 18:07:00+00', '2026-12-01 20:00:00+00', null, false),
    (v_org, v_s1, v_maya, 'absent', null, null, 'Unwell', false),
    (v_org, v_s2, v_amara, 'signed_out', '2026-12-03 18:03:00+00', '2026-12-03 20:00:00+00', null, false),
    (v_org, v_s2, v_jayden, 'signed_out', '2026-12-03 18:06:00+00', '2026-12-03 20:00:00+00', null, false),
    (v_org, v_s2, v_maya, 'signed_out', '2026-12-03 18:02:00+00', '2026-12-03 20:00:00+00', null, false),
    (v_org, v_s2, v_finn, 'signed_out', '2026-12-03 18:09:00+00', '2026-12-03 19:55:00+00', null, false),
    (v_org, v_s2, v_leo, 'signed_out', '2026-12-03 18:04:00+00', '2026-12-03 20:00:00+00', null, false),
    (v_org, v_s2, v_sofia, 'absent', null, null, 'Family commitment', false),
    (v_org, v_s3, v_amara, 'expected', null, null, null, false),
    (v_org, v_s3, v_jayden, 'expected', null, null, null, false),
    (v_org, v_s3, v_sofia, 'expected', null, null, null, false),
    (v_org, v_s3, v_leo, 'expected', null, null, null, false),
    (v_org, v_s3, v_maya, 'expected', null, null, null, false),
    (v_org, v_s3, v_finn, 'expected', null, null, null, false);

  -- A reflection for the first session, so the review card shows one done
  -- and one (Thursday) still due.
  insert into session_reflections (org_id, session_id, reflection, what_went_well, what_could_improve, overall_rating, would_repeat, created_by, outcomes_observed, learning_tags, created_at)
  values (v_org, v_s1,
    'A settled session to start the month. The group planned the winter social together and the new table-tennis table was a hit.',
    'Good energy from the start; Amara helped Leo settle in during the first half hour.',
    'Start the group activity earlier so the last fifteen minutes are less rushed.',
    4, true, v_moe, '{}', '{}', '2026-12-01 20:30:00+00');
end $$;
