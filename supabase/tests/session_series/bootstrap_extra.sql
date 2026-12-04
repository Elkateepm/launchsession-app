-- What the session-series migration touches, on top of
-- ../profile_updates/bootstrap.sql (the live user_profiles slice). Copied from
-- the live project on 4 Dec 2026 with pg_get_functiondef / pg_get_triggerdef /
-- information_schema: the sessions columns, both live overloads of
-- create_session_with_dependencies (with and without p_venue_id), the tables
-- they write to, and the session triggers that run on an insert or on the
-- series_id stamp (planner check, reminder reset, and the push trigger as it
-- was before this migration).
--
-- pg_net and Vault are stood in for: net.http_post records each call in
-- net.calls instead of sending it, so a test counts the pushes that would
-- have gone out. Left out because they never decide anything here:
-- trg_org_write_lock (no lapsed organisation in these fixtures),
-- trg_session_lead_valid / trg_session_staff_valid (hr_staff and compliance;
-- every fixture person is active) and the cancel / close notifications.

create schema if not exists extensions;
create schema vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
create schema net;
create table net.calls (id bigserial primary key, url text, headers jsonb, body jsonb);
create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds integer default 5000)
returns bigint language sql as $$ insert into net.calls (url, headers, body) values (url, headers, body) returning id $$;

create function public.user_account_removed(p_old uuid, p_new uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select p_old is not null and p_new is null and not exists (select 1 from auth.users u where u.id = p_old);
$$;

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organisations(id),
  title text not null, session_date date not null, start_time text, end_time text, location text,
  created_at timestamptz default now(), session_type text default 'activity', description text,
  max_capacity integer, bubbles text[], packed_lunch boolean default false, meeting_point text,
  consent_required boolean default false, rotation_slots jsonb, end_date date, volunteer_limit integer,
  status text not null default 'scheduled', lead_staff_id uuid, min_staff integer, staff_ratio text,
  allow_walk_ins boolean default false, age_range text, internal_notes text, colour text,
  risk_assessment_required boolean default false, medical_check_required boolean default false,
  collection_permissions_required boolean default false, sign_out_required boolean default true,
  safeguarding_lead_required boolean default false, transport_required boolean default false,
  equipment_required boolean default false, medication_support_required boolean default false,
  venue_confirmation_required boolean default false, emergency_contact_sheet_required boolean default false,
  reflection_required boolean default true, cancelled_at timestamptz, cancellation_reason text, cancelled_by uuid,
  transport_provider text, accommodation text, cost_per_person numeric, venue_id uuid,
  register_status text not null default 'upcoming', closed_at timestamptz, closed_by uuid, opened_at timestamptz,
  opened_by uuid, register_opened_at timestamptz, reopened_at timestamptz, reopened_by uuid, reopen_reason text,
  starting_soon_notified_at timestamptz, register_open_reminder_sent_at timestamptz,
  volunteer_cover_reminder_sent_at timestamptz, archived_at timestamptz, project_id uuid, project_day_number integer, plan jsonb
);
alter table public.sessions enable row level security;
create policy "org sessions access" on public.sessions for all to authenticated
  using (org_id = (select public.get_my_org_id())) with check (org_id = (select public.get_my_org_id()));
grant select, insert, update, delete on public.sessions to authenticated;

create table public.children (id uuid primary key default gen_random_uuid(), org_id uuid, first_name text, group_name text, active boolean default true);
create table public.attendance (id uuid primary key default gen_random_uuid(), session_id uuid references public.sessions(id) on delete cascade,
  child_id uuid, org_id uuid, status text, unique (session_id, child_id));
create table public.session_staff (id uuid primary key default gen_random_uuid(), org_id uuid, session_id uuid references public.sessions(id) on delete cascade, user_id uuid, role text);
create table public.session_volunteer_slots (id uuid primary key default gen_random_uuid(), org_id uuid, session_id uuid references public.sessions(id) on delete cascade, role text, spaces_required int);
create table public.session_forms (id uuid primary key default gen_random_uuid(), org_id uuid, session_id uuid references public.sessions(id) on delete cascade, form_id uuid);
create table public.session_outcomes (id uuid primary key default gen_random_uuid(), org_id uuid, session_id uuid references public.sessions(id) on delete cascade, area text);
create table public.session_tasks (id uuid primary key default gen_random_uuid(), org_id uuid, session_id uuid references public.sessions(id) on delete cascade, task_type text, status text);
create table public.risk_assessment_sessions (assessment_id uuid, session_id uuid references public.sessions(id) on delete cascade, org_id uuid);
create table public.risk_assessment_audit (id bigserial primary key, assessment_id uuid, org_id uuid, action text, detail text, actor_id uuid);
create table public.message_threads (id uuid primary key default gen_random_uuid(), org_id uuid, subject text, audience text, created_by uuid, session_id uuid references public.sessions(id) on delete cascade);

-- ---- session triggers (live definitions) ---------------------------------
create function public.assert_session_planner() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare v_role text;
begin
  if auth.uid() is null then return NEW; end if;

  -- A deleted login's references being cleared (ON DELETE SET NULL) is not
  -- someone changing the session: let it through when that is the only change.
  if TG_OP = 'UPDATE'
     and (to_jsonb(NEW) - array['lead_staff_id','cancelled_by','closed_by','opened_by','reopened_by'])
       = (to_jsonb(OLD) - array['lead_staff_id','cancelled_by','closed_by','opened_by','reopened_by'])
     and (NEW.lead_staff_id is not distinct from OLD.lead_staff_id or public.user_account_removed(OLD.lead_staff_id, NEW.lead_staff_id))
     and (NEW.cancelled_by  is not distinct from OLD.cancelled_by  or public.user_account_removed(OLD.cancelled_by,  NEW.cancelled_by))
     and (NEW.closed_by     is not distinct from OLD.closed_by     or public.user_account_removed(OLD.closed_by,     NEW.closed_by))
     and (NEW.opened_by     is not distinct from OLD.opened_by     or public.user_account_removed(OLD.opened_by,     NEW.opened_by))
     and (NEW.reopened_by   is not distinct from OLD.reopened_by   or public.user_account_removed(OLD.reopened_by,   NEW.reopened_by))
  then
    return NEW;
  end if;

  -- The first sign-in opening the register (open_register_on_first_sign_in).
  if TG_OP = 'UPDATE'
     and pg_trigger_depth() > 1
     and OLD.opened_at is null and NEW.opened_at is not null
     and OLD.closed_at is null and NEW.closed_at is null
     and (to_jsonb(NEW) - array['opened_at','opened_by','register_opened_at'])
       = (to_jsonb(OLD) - array['opened_at','opened_by','register_opened_at'])
  then
    return NEW;
  end if;

  select p.role into v_role from user_profiles p where p.id = auth.uid();

  -- Positive allowlist. A NULL role must fail: 'not in' against NULL yields
  -- NULL, which would not raise, so the null case is stated explicitly.
  if v_role is null or v_role not in ('admin', 'owner', 'staff') then
    raise exception 'You do not have permission to create or change sessions.'
      using errcode = 'insufficient_privilege';
  end if;

  return NEW;
end
$function$;
create trigger trg_session_planner before insert or update on public.sessions
  for each row execute function public.assert_session_planner();

create function public.reset_session_reminder_flags() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.session_date is distinct from old.session_date
     or new.start_time is distinct from old.start_time then
    new.starting_soon_notified_at := null;
  end if;

  if new.end_time is distinct from old.end_time
     or new.session_date is distinct from old.session_date
     or (old.closed_at is not null and new.closed_at is null) then
    new.register_open_reminder_sent_at := null;
  end if;

  return new;
end;
$function$;
create trigger trg_reset_session_reminder_flags before update on public.sessions
  for each row execute function public.reset_session_reminder_flags();

-- The push trigger as it was before this migration.
create function public.notify_session_created_or_edited() returns trigger
language plpgsql security definer set search_path to 'public', 'extensions', 'vault' as $function$
declare
  v_secret text;
  v_event_type text;
  v_actor uuid;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
  if v_secret is null then
    return coalesce(new, old);
  end if;

  v_actor := auth.uid();

  if tg_op = 'INSERT' then
    v_event_type := 'SESSION_CREATED';
  elsif tg_op = 'UPDATE' then
    if new.cancelled_at is not null and old.cancelled_at is null then
      return new;
    end if;
    if not (
      new.title is distinct from old.title or
      new.session_date is distinct from old.session_date or
      new.start_time is distinct from old.start_time or
      new.end_time is distinct from old.end_time or
      new.end_date is distinct from old.end_date or
      new.location is distinct from old.location or
      new.session_type is distinct from old.session_type or
      new.description is distinct from old.description or
      new.max_capacity is distinct from old.max_capacity or
      new.meeting_point is distinct from old.meeting_point or
      new.min_staff is distinct from old.min_staff or
      new.staff_ratio is distinct from old.staff_ratio or
      new.age_range is distinct from old.age_range or
      new.colour is distinct from old.colour or
      new.transport_required is distinct from old.transport_required or
      new.equipment_required is distinct from old.equipment_required or
      new.packed_lunch is distinct from old.packed_lunch or
      new.consent_required is distinct from old.consent_required or
      new.allow_walk_ins is distinct from old.allow_walk_ins or
      new.volunteer_limit is distinct from old.volunteer_limit or
      (new.lead_staff_id is distinct from old.lead_staff_id
        and not public.user_account_removed(old.lead_staff_id, new.lead_staff_id)) or
      new.bubbles is distinct from old.bubbles or
      new.rotation_slots is distinct from old.rotation_slots or
      new.cost_per_person is distinct from old.cost_per_person or
      new.transport_provider is distinct from old.transport_provider or
      new.accommodation is distinct from old.accommodation or
      new.venue_id is distinct from old.venue_id or
      new.internal_notes is distinct from old.internal_notes or
      new.medical_check_required is distinct from old.medical_check_required or
      new.collection_permissions_required is distinct from old.collection_permissions_required or
      new.sign_out_required is distinct from old.sign_out_required or
      new.safeguarding_lead_required is distinct from old.safeguarding_lead_required or
      new.medication_support_required is distinct from old.medication_support_required or
      new.venue_confirmation_required is distinct from old.venue_confirmation_required or
      new.emergency_contact_sheet_required is distinct from old.emergency_contact_sheet_required or
      new.reflection_required is distinct from old.reflection_required or
      new.risk_assessment_required is distinct from old.risk_assessment_required
    ) then
      return new;
    end if;
    v_event_type := 'SESSION_EDITED';
  else
    return coalesce(new, old);
  end if;

  perform net.http_post(
    url := 'https://app.launchsession.co.uk/api/send-form-email',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
    body := jsonb_build_object('type', 'db_event_push', 'event_type', v_event_type, 'session_id', new.id, 'actor_user_id', v_actor)
  );

  return new;
end;
$function$;
revoke all on function public.notify_session_created_or_edited() from public;
create trigger trg_notify_session_created_or_edited after insert or update on public.sessions
  for each row execute function public.notify_session_created_or_edited();

-- ---- create_session_with_dependencies, both live overloads ---------------
-- The older one, without p_venue_id. Kept so a call that names its arguments
-- must pick between two candidates, as it does live. Its body is a stand-in
-- that says which overload ran.
create function public.create_session_with_dependencies(p_title text, p_session_date date, p_end_date date, p_start_time text, p_end_time text, p_location text, p_session_type text, p_description text, p_max_capacity integer, p_status text DEFAULT 'scheduled'::text, p_bubbles text[] DEFAULT NULL::text[], p_child_ids uuid[] DEFAULT NULL::uuid[], p_allow_walk_ins boolean DEFAULT false, p_packed_lunch boolean DEFAULT false, p_meeting_point text DEFAULT NULL::text, p_consent_required boolean DEFAULT false, p_rotation_slots jsonb DEFAULT NULL::jsonb, p_age_range text DEFAULT NULL::text, p_internal_notes text DEFAULT NULL::text, p_colour text DEFAULT NULL::text, p_lead_staff_id uuid DEFAULT NULL::uuid, p_supporting_staff_ids uuid[] DEFAULT NULL::uuid[], p_min_staff integer DEFAULT NULL::integer, p_staff_ratio text DEFAULT NULL::text, p_volunteer_slots jsonb DEFAULT NULL::jsonb, p_risk_assessment_required boolean DEFAULT false, p_medical_check_required boolean DEFAULT false, p_collection_permissions_required boolean DEFAULT false, p_sign_out_required boolean DEFAULT true, p_safeguarding_lead_required boolean DEFAULT false, p_transport_required boolean DEFAULT false, p_equipment_required boolean DEFAULT false, p_medication_support_required boolean DEFAULT false, p_venue_confirmation_required boolean DEFAULT false, p_emergency_contact_sheet_required boolean DEFAULT false, p_reflection_required boolean DEFAULT true, p_form_ids uuid[] DEFAULT NULL::uuid[], p_outcome_areas text[] DEFAULT NULL::text[], p_pending_risk_assessment_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_org_id uuid;
  v_new_session sessions;
begin
  select org_id into v_org_id from user_profiles where id = auth.uid();
  if v_org_id is null then
    raise exception 'No organisation found for user';
  end if;
  insert into sessions (org_id, title, session_date, end_date, start_time, end_time, status)
  values (v_org_id, p_title, p_session_date, coalesce(p_end_date, p_session_date), p_start_time, p_end_time, p_status)
  returning * into v_new_session;
  return jsonb_build_object('session', to_jsonb(v_new_session), 'children_added', 0, 'overload', 'without venue');
end;
$function$;

-- The one the app calls (it always sends p_venue_id). Verbatim from live.
create function public.create_session_with_dependencies(p_title text, p_session_date date, p_end_date date, p_start_time text, p_end_time text, p_location text, p_session_type text, p_description text, p_max_capacity integer, p_status text DEFAULT 'scheduled'::text, p_bubbles text[] DEFAULT NULL::text[], p_child_ids uuid[] DEFAULT NULL::uuid[], p_allow_walk_ins boolean DEFAULT false, p_packed_lunch boolean DEFAULT false, p_meeting_point text DEFAULT NULL::text, p_consent_required boolean DEFAULT false, p_rotation_slots jsonb DEFAULT NULL::jsonb, p_age_range text DEFAULT NULL::text, p_internal_notes text DEFAULT NULL::text, p_colour text DEFAULT NULL::text, p_lead_staff_id uuid DEFAULT NULL::uuid, p_supporting_staff_ids uuid[] DEFAULT NULL::uuid[], p_min_staff integer DEFAULT NULL::integer, p_staff_ratio text DEFAULT NULL::text, p_volunteer_slots jsonb DEFAULT NULL::jsonb, p_risk_assessment_required boolean DEFAULT false, p_medical_check_required boolean DEFAULT false, p_collection_permissions_required boolean DEFAULT false, p_sign_out_required boolean DEFAULT true, p_safeguarding_lead_required boolean DEFAULT false, p_transport_required boolean DEFAULT false, p_equipment_required boolean DEFAULT false, p_medication_support_required boolean DEFAULT false, p_venue_confirmation_required boolean DEFAULT false, p_emergency_contact_sheet_required boolean DEFAULT false, p_reflection_required boolean DEFAULT true, p_form_ids uuid[] DEFAULT NULL::uuid[], p_outcome_areas text[] DEFAULT NULL::text[], p_pending_risk_assessment_id uuid DEFAULT NULL::uuid, p_venue_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_org_id uuid;
  v_new_session sessions;
  v_child_count int := 0;
  v_slot jsonb;
  v_task_types text[] := '{}';
  v_has_staff boolean := false;
begin
  select org_id into v_org_id from user_profiles where id = auth.uid();
  if v_org_id is null then
    raise exception 'No organisation found for user';
  end if;

  if p_status not in ('draft','scheduled','ready') then
    raise exception 'Invalid initial status: %', p_status;
  end if;

  insert into sessions (
    org_id, title, session_date, end_date, start_time, end_time,
    location, session_type, description, max_capacity,
    bubbles, packed_lunch, meeting_point, consent_required, rotation_slots,
    status, lead_staff_id, min_staff, staff_ratio, allow_walk_ins,
    age_range, internal_notes, colour,
    risk_assessment_required, medical_check_required, collection_permissions_required,
    sign_out_required, safeguarding_lead_required, transport_required, equipment_required,
    medication_support_required, venue_confirmation_required, emergency_contact_sheet_required,
    reflection_required, venue_id
  ) values (
    v_org_id, p_title, p_session_date, coalesce(p_end_date, p_session_date),
    p_start_time, p_end_time, p_location, p_session_type, p_description, p_max_capacity,
    p_bubbles, p_packed_lunch, p_meeting_point, p_consent_required, p_rotation_slots,
    p_status, p_lead_staff_id, p_min_staff, p_staff_ratio, p_allow_walk_ins,
    p_age_range, p_internal_notes, p_colour,
    p_risk_assessment_required, p_medical_check_required, p_collection_permissions_required,
    p_sign_out_required, p_safeguarding_lead_required, p_transport_required, p_equipment_required,
    p_medication_support_required, p_venue_confirmation_required, p_emergency_contact_sheet_required,
    p_reflection_required, p_venue_id
  )
  returning * into v_new_session;

  if (p_bubbles is not null and array_length(p_bubbles, 1) > 0)
     or (p_child_ids is not null and array_length(p_child_ids, 1) > 0) then
    insert into attendance (session_id, child_id, org_id, status)
    select v_new_session.id, c.id, v_org_id, 'expected'
    from children c
    where c.org_id = v_org_id and c.active = true
      and (
        (p_bubbles is not null and c.group_name = any(p_bubbles))
        or (p_child_ids is not null and c.id = any(p_child_ids))
      )
    on conflict do nothing;

    get diagnostics v_child_count = row_count;
  end if;

  if p_lead_staff_id is not null then
    insert into session_staff (org_id, session_id, user_id, role)
    values (v_org_id, v_new_session.id, p_lead_staff_id, 'lead');
    v_has_staff := true;
  end if;

  if p_supporting_staff_ids is not null and array_length(p_supporting_staff_ids, 1) > 0 then
    insert into session_staff (org_id, session_id, user_id, role)
    select v_org_id, v_new_session.id, s, 'support'
    from unnest(p_supporting_staff_ids) as s;
    v_has_staff := true;
  end if;

  if p_volunteer_slots is not null then
    for v_slot in select * from jsonb_array_elements(p_volunteer_slots) loop
      insert into session_volunteer_slots (org_id, session_id, role, spaces_required)
      values (
        v_org_id, v_new_session.id,
        v_slot->>'role',
        coalesce((v_slot->>'spaces_required')::int, 1)
      );
    end loop;
  end if;

  if p_form_ids is not null and array_length(p_form_ids, 1) > 0 then
    insert into session_forms (org_id, session_id, form_id)
    select v_org_id, v_new_session.id, f
    from unnest(p_form_ids) as f;
  end if;

  if p_outcome_areas is not null and array_length(p_outcome_areas, 1) > 0 then
    insert into session_outcomes (org_id, session_id, area)
    select v_org_id, v_new_session.id, a
    from unnest(p_outcome_areas) as a;
  end if;

  if p_risk_assessment_required then v_task_types := array_append(v_task_types, 'risk_assessment'); end if;
  if p_safeguarding_lead_required then v_task_types := array_append(v_task_types, 'safeguarding_lead_assignment'); end if;
  if p_transport_required then v_task_types := array_append(v_task_types, 'transport_arrangement'); end if;
  if p_equipment_required then v_task_types := array_append(v_task_types, 'equipment_prep'); end if;
  if p_venue_confirmation_required then v_task_types := array_append(v_task_types, 'venue_confirmation'); end if;
  if p_emergency_contact_sheet_required then v_task_types := array_append(v_task_types, 'emergency_contact_sheet'); end if;
  if p_medication_support_required then v_task_types := array_append(v_task_types, 'medication_support_plan'); end if;
  if p_reflection_required then v_task_types := array_append(v_task_types, 'reflection'); end if;

  if array_length(v_task_types, 1) > 0 then
    insert into session_tasks (org_id, session_id, task_type, status)
    select v_org_id, v_new_session.id, t, 'pending'
    from unnest(v_task_types) as t;
  end if;

  if p_pending_risk_assessment_id is not null then
    insert into risk_assessment_sessions (assessment_id, session_id, org_id)
    values (p_pending_risk_assessment_id, v_new_session.id, v_org_id);

    insert into risk_assessment_audit (assessment_id, org_id, action, detail, actor_id)
    values (p_pending_risk_assessment_id, v_org_id, 'attached',
            format('Attached to session "%s"', p_title), auth.uid());
  end if;

  if v_has_staff then
    insert into message_threads (org_id, subject, audience, created_by, session_id)
    values (v_org_id, format('%s — Staff', p_title), 'event_staff', auth.uid(), v_new_session.id);
  end if;

  if p_volunteer_slots is not null and jsonb_array_length(p_volunteer_slots) > 0 then
    insert into message_threads (org_id, subject, audience, created_by, session_id)
    values (v_org_id, format('%s — Volunteers', p_title), 'event_volunteers', auth.uid(), v_new_session.id);
  end if;

  return jsonb_build_object(
    'session', to_jsonb(v_new_session),
    'children_added', v_child_count
  );
end;
$function$;
revoke all on function public.create_session_with_dependencies(text,date,date,text,text,text,text,text,integer,text,text[],uuid[],boolean,boolean,text,boolean,jsonb,text,text,text,uuid,uuid[],integer,text,jsonb,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,uuid[],text[],uuid) from public;
revoke all on function public.create_session_with_dependencies(text,date,date,text,text,text,text,text,integer,text,text[],uuid[],boolean,boolean,text,boolean,jsonb,text,text,text,uuid,uuid[],integer,text,jsonb,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,uuid[],text[],uuid,uuid) from public;
grant execute on function public.create_session_with_dependencies(text,date,date,text,text,text,text,text,integer,text,text[],uuid[],boolean,boolean,text,boolean,jsonb,text,text,text,uuid,uuid[],integer,text,jsonb,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,uuid[],text[],uuid) to authenticated, service_role;
grant execute on function public.create_session_with_dependencies(text,date,date,text,text,text,text,text,integer,text,text[],uuid[],boolean,boolean,text,boolean,jsonb,text,text,text,uuid,uuid[],integer,text,jsonb,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,uuid[],text[],uuid,uuid) to authenticated, service_role;

-- What Supabase does for every new function in public: anon and
-- authenticated may call it unless a migration says otherwise.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
