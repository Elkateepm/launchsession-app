\set sam '00000000-0000-0000-0000-00000000005a'

-- The app's call, every argument it sends named (sessionColumns plus the
-- extras in SessionWizard's create). Lee leads, Priya supports, Juniors come.
create function t.one_off(p_date date, p_title text default 'Friday club') returns jsonb language plpgsql as $$
begin
  return public.create_session_with_dependencies(
    p_title => p_title, p_session_date => p_date, p_end_date => p_date, p_start_time => '17:30', p_end_time => '19:30',
    p_location => 'Main hall', p_venue_id => null, p_meeting_point => null, p_session_type => 'activity',
    p_description => null, p_internal_notes => null, p_max_capacity => null, p_age_range => null, p_colour => '#1B9AAA',
    p_bubbles => array['Juniors'], p_lead_staff_id => '00000000-0000-0000-0000-00000000006a', p_min_staff => null,
    p_staff_ratio => null, p_risk_assessment_required => false, p_sign_out_required => true, p_consent_required => false,
    p_medical_check_required => false, p_collection_permissions_required => false, p_safeguarding_lead_required => false,
    p_emergency_contact_sheet_required => false, p_medication_support_required => false, p_transport_required => false,
    p_equipment_required => false, p_packed_lunch => false, p_venue_confirmation_required => false,
    p_reflection_required => true, p_allow_walk_ins => false, p_status => 'ready', p_rotation_slots => null,
    p_child_ids => null, p_supporting_staff_ids => array['00000000-0000-0000-0000-00000000008a'::uuid],
    p_volunteer_slots => null, p_form_ids => null, p_outcome_areas => null, p_pending_risk_assessment_id => null);
end $$;
grant execute on function t.one_off to authenticated;

-- Baseline: a weekly club planned as three sessions, one call per date,
-- tells the team three times.
begin; select t.as_user(:'sam'); set local role authenticated; select t.one_off('2027-01-08') is not null; commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.one_off('2027-01-15') is not null; commit;
begin; select t.as_user(:'sam'); set local role authenticated; select t.one_off('2027-01-22') is not null; commit;
select t.check(t.pushes('SESSION_CREATED') = 3, 'before: three dates of one club, three pushes to the team');

delete from public.sessions;
truncate net.calls;
