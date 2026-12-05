-- Keep a sheet and its correction history in one transaction. The caller's
-- existing table permissions, portal restrictions and org write locks apply.
create or replace function public.save_paper_register(
  p_org uuid, p_session uuid, p_date date, p_closed boolean, p_entries jsonb
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  staff boolean;
  s public.sessions%rowtype;
  prior public.attendance%rowtype;
  saved public.attendance%rowtype;
  person public.children%rowtype;
  e record;
  first_arrival timestamptz;
  saved_rows jsonb := '[]';
  added jsonb := '[]';
  reason constant text := 'Typed up from the paper register';
begin
  if actor is null or p_org is distinct from public.get_my_org_id()
     or public.module_can_edit('registers') is not true then
    raise insufficient_privilege;
  end if;
  select exists (select 1 from public.user_profiles p where p.id = actor and p.org_id = p_org
    and p.role in ('admin','owner','staff')) into staff;
  if p_closed and not staff then raise insufficient_privilege; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'Empty paper register';
  end if;

  -- Serialise paper sheets even when the register starts empty and there is
  -- no attendance row to lock. Volunteers need no UPDATE right on sessions.
  perform pg_advisory_xact_lock(hashtextextended(p_session::text, 0));
  select * into s from public.sessions where id = p_session and org_id = p_org;
  if not found or s.session_date is distinct from p_date or (s.closed_at is not null) is distinct from p_closed then
    raise exception 'Register changed' using errcode = '40001';
  end if;

  for e in select * from jsonb_to_recordset(p_entries) as x(
    child_id uuid, first_name text, last_name text, attendance_id uuid, previous_status text,
    previous_in timestamptz, previous_out timestamptz, status text, arrived timestamptz, departed timestamptz
  ) order by child_id loop
    if e.status is null or e.status not in ('signed_in','signed_out','absent')
       or (e.arrived is null) <> (e.status = 'absent')
       or (e.departed is not null) <> (e.status = 'signed_out')
       or e.departed < e.arrived
       or (e.arrived at time zone 'Europe/London')::date not between p_date and greatest(p_date, s.end_date, p_date + 1)
       or (e.departed at time zone 'Europe/London')::date not between p_date and greatest(p_date, s.end_date, p_date + 1) then
      raise exception 'Invalid paper entry';
    end if;
    if e.child_id is null then
      if nullif(btrim(e.first_name),'') is null or e.attendance_id is not null then raise exception 'Missing name'; end if;
      -- A retry after a lost response must not create a second walk-in.
      if exists (select 1 from public.children c join public.attendance a on a.child_id = c.id
        where c.org_id = p_org and a.org_id = p_org and a.session_id = p_session
          and lower(c.first_name) = lower(btrim(e.first_name))
          and lower(coalesce(c.last_name,'')) = lower(coalesce(btrim(e.last_name),''))) then
        raise exception 'Attendance changed' using errcode = '40001';
      end if;
      insert into public.children(org_id, first_name, last_name, is_walk_in, profile_incomplete, active)
        values (p_org, btrim(e.first_name), coalesce(btrim(e.last_name),''), true, true, true)
        returning * into person;
      e.child_id := person.id;
      added := added || jsonb_build_array(to_jsonb(person));
    elsif not exists (select 1 from public.children where org_id = p_org and id = e.child_id) then
      raise insufficient_privilege;
    end if;

    select * into prior from public.attendance
      where org_id = p_org and session_id = p_session and child_id = e.child_id
        and (e.attendance_id is null or id = e.attendance_id) for update;
    if prior.id is distinct from e.attendance_id or prior.status is distinct from e.previous_status
       or prior.signed_in_at is distinct from e.previous_in or prior.signed_out_at is distinct from e.previous_out then
      raise exception 'Attendance changed' using errcode = '40001';
    end if;
    if prior.id is null then
      insert into public.attendance(org_id,session_id,child_id,status,signed_in_at,signed_out_at,
        signed_in_by,signed_out_by,absence_reason,collection_note)
      values (p_org,p_session,e.child_id,e.status,e.arrived,e.departed,
        case when e.arrived is not null then actor end,case when e.departed is not null then actor end,
        case when e.status = 'absent' then 'Absent (paper register)' end,
        case when e.departed is not null then 'From the paper register' end)
      returning * into strict saved;
    else
      update public.attendance set status = e.status, signed_in_at = e.arrived, signed_out_at = e.departed,
        signed_in_by = case when e.arrived is not null then coalesce(prior.signed_in_by, actor) end,
        signed_out_by = case when e.departed is not null then coalesce(prior.signed_out_by, actor) end,
        absence_reason = case when e.status = 'absent' then 'Absent (paper register)' end,
        collection_note = case when e.departed is not null then coalesce(prior.collection_note,'From the paper register') else prior.collection_note end
      where org_id = p_org and session_id = p_session and id = prior.id returning * into strict saved;
    end if;
    if p_closed then
      insert into public.attendance_corrections(org_id, session_id, attendance_id, child_id,
        previous_status, new_status, reason, corrected_by)
      values (p_org,p_session,saved.id,e.child_id,prior.status,saved.status,reason,actor);
      insert into public.attendance_audit_log(org_id, session_id, attendance_id, child_id,
        previous_status, new_status, previous_signed_in_at, new_signed_in_at,
        previous_signed_out_at, new_signed_out_at, correction_reason, changed_by)
      values (p_org,p_session,saved.id,e.child_id,prior.status,saved.status,
        prior.signed_in_at,saved.signed_in_at,prior.signed_out_at,saved.signed_out_at,reason,actor);
    end if;
    first_arrival := least(first_arrival, saved.signed_in_at);
    saved_rows := saved_rows || jsonb_build_array(to_jsonb(saved));
  end loop;

  if staff and not p_closed and s.opened_at is null and first_arrival is not null then
    update public.sessions set opened_at = first_arrival, opened_by = coalesce(opened_by, actor)
      where org_id = p_org and id = p_session and closed_at is null
        and (opened_at is null or opened_at > first_arrival);
  end if;
  select * into s from public.sessions where id = p_session and org_id = p_org;
  if not found or s.session_date is distinct from p_date or (s.closed_at is not null) is distinct from p_closed then
    raise exception 'Register changed' using errcode = '40001';
  end if;
  return jsonb_build_object('rows',saved_rows,'people',added,'session',to_jsonb(s));
end
$$;
revoke all on function public.save_paper_register(uuid,uuid,date,boolean,jsonb) from public, anon;
grant execute on function public.save_paper_register(uuid,uuid,date,boolean,jsonb) to authenticated;
