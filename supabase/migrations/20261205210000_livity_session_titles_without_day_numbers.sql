-- Livity Youth Edinburgh only: recurring sessions are titled with just the
-- project name, no " — Day N". Other organisations keep the Day number, and
-- residential / multi-day trips keep it everywhere (Day 2 of a residential
-- means something). The day number is still stored in project_day_number,
-- so progress counts are unaffected. The app already hides the suffix on
-- screen; this stops it being stored for Livity in the first place.
create or replace function public.generate_project_days(p_project_id uuid, p_dates date[])
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_project projects%rowtype;
  v_org_id uuid;
  v_org_slug text;
  v_role text;
  v_date date;
  v_session_id uuid;
  v_next_day int;
  v_created int := 0;
  v_title text;
begin
  if auth.uid() is null then
    raise exception 'Not authorised to build project schedules';
  end if;

  select org_id, role into v_org_id, v_role from user_profiles where id = auth.uid();
  if v_org_id is null or v_role is null or v_role not in ('admin','owner','staff') then
    raise exception 'Not authorised to build project schedules';
  end if;

  select * into v_project from projects where id = p_project_id;
  if not found or v_project.org_id is distinct from v_org_id then
    raise exception 'Project not found';
  end if;

  select slug into v_org_slug from organisations where id = v_org_id;

  select coalesce(max(project_day_number), 0) + 1 into v_next_day
  from sessions where project_id = p_project_id;

  foreach v_date in array p_dates loop
    if exists (select 1 from sessions where project_id = p_project_id and session_date = v_date) then
      continue;
    end if;

    v_title := case
      when v_project.project_type in ('residential', 'multi_day_trip')
        then v_project.name || ' — Day ' || v_next_day
      when v_org_slug = 'livity-youth-edinburgh'
        then v_project.name
      else v_project.name || ' — Day ' || v_next_day
    end;

    insert into sessions (
      org_id, project_id, project_day_number, title, session_date, end_date,
      start_time, end_time, location, venue_id, meeting_point, session_type,
      max_capacity, consent_required, sign_out_required, risk_assessment_required,
      status, created_at
    ) values (
      v_org_id, p_project_id, v_next_day,
      v_title,
      v_date, v_date,
      v_project.default_start_time, v_project.default_end_time,
      v_project.default_location, v_project.default_venue_id, v_project.default_meeting_point,
      coalesce(v_project.default_session_type, 'activity'),
      v_project.default_capacity,
      v_project.default_consent_required, v_project.default_sign_out_required,
      v_project.default_risk_assessment_required,
      'scheduled', now()
    ) returning id into v_session_id;

    insert into attendance (org_id, session_id, child_id, status)
    select v_org_id, v_session_id, pp.child_id, 'expected'
    from project_participants pp
    where pp.project_id = p_project_id and pp.status = 'active';

    insert into session_staff (org_id, session_id, user_id, volunteer_id, role)
    select v_org_id, v_session_id, ps.user_id, ps.volunteer_id, ps.role
    from project_staff ps
    where ps.project_id = p_project_id;

    v_next_day := v_next_day + 1;
    v_created := v_created + 1;
  end loop;

  return v_created;
end;
$function$;
