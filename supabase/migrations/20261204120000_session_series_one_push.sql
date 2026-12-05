-- "Repeat every week until ..." on the New session form plans a weekly club in
-- one go: one create_session_with_dependencies call per date, each in its own
-- transaction, so a failure on one date does not lose the others.
--
-- notify_session_created_or_edited pushes "New session created" to every
-- booked staff member on every insert into sessions, so a ten-week repeat
-- would have buzzed each of them ten times. Sessions planned together now
-- share a series_id, and only the first of a series to be created tells the
-- team. Everything else the trigger does is unchanged.
--
-- Additive: one nullable column, one new function, and the trigger function
-- replaced with the same behaviour plus the series check.
-- create_session_with_dependencies itself is not touched.

alter table public.sessions add column if not exists series_id uuid;
comment on column public.sessions.series_id is
  'Shared by the sessions of one weekly repeat, planned together. Null for a one-off.';
create index if not exists sessions_series_id_idx on public.sessions (series_id) where series_id is not null;

-- One date of a weekly repeat: the same arguments as
-- create_session_with_dependencies, plus the series the session belongs to.
-- A separate name rather than an overload, so PostgREST can never find two
-- candidates for the calls the app already makes.
create or replace function public.create_session_in_series(
  p_series_id uuid,
  p_title text, p_session_date date, p_end_date date, p_start_time text, p_end_time text,
  p_location text, p_session_type text, p_description text, p_max_capacity integer,
  p_status text default 'scheduled', p_bubbles text[] default null, p_child_ids uuid[] default null,
  p_allow_walk_ins boolean default false, p_packed_lunch boolean default false, p_meeting_point text default null,
  p_consent_required boolean default false, p_rotation_slots jsonb default null, p_age_range text default null,
  p_internal_notes text default null, p_colour text default null, p_lead_staff_id uuid default null,
  p_supporting_staff_ids uuid[] default null, p_min_staff integer default null, p_staff_ratio text default null,
  p_volunteer_slots jsonb default null, p_risk_assessment_required boolean default false,
  p_medical_check_required boolean default false, p_collection_permissions_required boolean default false,
  p_sign_out_required boolean default true, p_safeguarding_lead_required boolean default false,
  p_transport_required boolean default false, p_equipment_required boolean default false,
  p_medication_support_required boolean default false, p_venue_confirmation_required boolean default false,
  p_emergency_contact_sheet_required boolean default false, p_reflection_required boolean default true,
  p_form_ids uuid[] default null, p_outcome_areas text[] default null,
  p_pending_risk_assessment_id uuid default null, p_venue_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_result jsonb;
begin
  if p_series_id is null then
    raise exception 'A weekly repeat needs a series id.';
  end if;

  -- The id is made on the device. It must never tie together sessions of two
  -- organisations.
  if exists (
    select 1 from sessions s
     where s.series_id = p_series_id
       and s.org_id is distinct from (select p.org_id from user_profiles p where p.id = auth.uid())
  ) then
    raise exception 'That series belongs to another organisation.' using errcode = 'insufficient_privilege';
  end if;

  -- Two dates of one series saved at once would both look first. The app
  -- saves them one after another; this makes sure of it.
  perform pg_advisory_xact_lock(hashtextextended('session_series:' || p_series_id::text, 0));

  -- Read by notify_session_created_or_edited while the session is inserted,
  -- and cleared straight after so nothing later in the transaction sees it.
  perform set_config('launchsession.series_id', p_series_id::text, true);
  v_result := create_session_with_dependencies(
    p_title => p_title, p_session_date => p_session_date, p_end_date => p_end_date,
    p_start_time => p_start_time, p_end_time => p_end_time, p_location => p_location,
    p_session_type => p_session_type, p_description => p_description, p_max_capacity => p_max_capacity,
    p_status => p_status, p_bubbles => p_bubbles, p_child_ids => p_child_ids,
    p_allow_walk_ins => p_allow_walk_ins, p_packed_lunch => p_packed_lunch, p_meeting_point => p_meeting_point,
    p_consent_required => p_consent_required, p_rotation_slots => p_rotation_slots, p_age_range => p_age_range,
    p_internal_notes => p_internal_notes, p_colour => p_colour, p_lead_staff_id => p_lead_staff_id,
    p_supporting_staff_ids => p_supporting_staff_ids, p_min_staff => p_min_staff, p_staff_ratio => p_staff_ratio,
    p_volunteer_slots => p_volunteer_slots, p_risk_assessment_required => p_risk_assessment_required,
    p_medical_check_required => p_medical_check_required,
    p_collection_permissions_required => p_collection_permissions_required,
    p_sign_out_required => p_sign_out_required, p_safeguarding_lead_required => p_safeguarding_lead_required,
    p_transport_required => p_transport_required, p_equipment_required => p_equipment_required,
    p_medication_support_required => p_medication_support_required,
    p_venue_confirmation_required => p_venue_confirmation_required,
    p_emergency_contact_sheet_required => p_emergency_contact_sheet_required,
    p_reflection_required => p_reflection_required, p_form_ids => p_form_ids, p_outcome_areas => p_outcome_areas,
    p_pending_risk_assessment_id => p_pending_risk_assessment_id, p_venue_id => p_venue_id
  );
  perform set_config('launchsession.series_id', '', true);

  -- series_id is not one of the columns the trigger counts as an edit, so
  -- this tells nobody anything.
  update sessions set series_id = p_series_id where id = (v_result->'session'->>'id')::uuid;
  return jsonb_set(v_result, '{session,series_id}', to_jsonb(p_series_id));
end;
$function$;

comment on function public.create_session_in_series is
  'create_session_with_dependencies for one date of a weekly repeat. Stamps series_id; only the first session of a series pushes SESSION_CREATED.';
revoke all on function public.create_session_in_series from public, anon;
grant execute on function public.create_session_in_series to authenticated, service_role;

-- As live on 4 Dec 2026, plus the series check on INSERT.
create or replace function public.notify_session_created_or_edited()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'vault'
as $function$
declare
  v_secret text;
  v_event_type text;
  v_actor uuid;
  v_series uuid;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
  if v_secret is null then
    return coalesce(new, old);
  end if;

  v_actor := auth.uid();

  if tg_op = 'INSERT' then
    -- A weekly repeat is created one session per call
    -- (create_session_in_series). The first of the series tells the team;
    -- the rest would only say the same thing again.
    v_series := coalesce(new.series_id, nullif(current_setting('launchsession.series_id', true), '')::uuid);
    if v_series is not null and exists (
      select 1 from public.sessions s
       where s.series_id = v_series and s.org_id = new.org_id and s.id <> new.id
    ) then
      return new;
    end if;
    v_event_type := 'SESSION_CREATED';
  elsif tg_op = 'UPDATE' then
    -- SESSION_CANCELLED already covers cancellation separately -- don't
    -- double-notify when this update is the cancelling one.
    if new.cancelled_at is not null and old.cancelled_at is null then
      return new;
    end if;
    -- Only "planning detail" columns count as an edit worth notifying
    -- about -- operational/audit columns (closed_at, register_status,
    -- the reminder-flag columns the app itself writes, etc.) are excluded
    -- so this doesn't fire on every register open/close or cron sweep tick.
    -- A lead cleared because their login was deleted is not an edit either.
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
