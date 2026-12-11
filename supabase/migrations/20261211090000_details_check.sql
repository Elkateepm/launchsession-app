-- Details checks: "Request updated details" and the yearly information check.
--
-- Staff (or the yearly sweep) email the contact on file a link to a form
-- that is filled in with what the record holds now. The family checks it and
-- sends it back. Nothing they send touches the record by itself:
--
--   * no changes  -> the request is 'confirmed' and the record counts as
--                    checked today. Nothing on the record moves.
--   * any change  -> the request is 'submitted' and the changes wait, old and
--                    new side by side, for a member of staff to accept
--                    (some or all) or dismiss.
--
-- Why staff approve rather than the changes applying directly: the link
-- works for whoever holds it, so a forwarded email, a shared family inbox or
-- a separated parent could otherwise change who may collect a child, their
-- emergency contact or their medical needs with nobody at the organisation
-- noticing. Staff already approve new sign-ups the same way.
--
-- The token: 32 random bytes made by the server, sent only in the email, and
-- stored here as its sha256. A database read never yields a usable link. The
-- link carries nothing about the person. It works until it is used, replaced
-- by a newer request, or 30 days pass.
--
-- Rows hold no email address and no personal details: the address is read
-- from the record when the email is sent, and the family's answers live in
-- details_check_answers, which only staff who may see both personal and
-- medical details can read.

-- ── Requests ────────────────────────────────────────────────────────────────
create table if not exists public.details_check_requests (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organisations(id) on delete cascade,
  child_id         uuid not null references private.children_records(id) on delete cascade,
  token_hash       text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  reason           text not null check (reason in ('staff', 'bulk', 'yearly')),
  status           text not null default 'sending'
                     check (status in ('sending', 'sent', 'failed', 'replaced', 'confirmed', 'submitted', 'applied', 'dismissed')),
  sent_by          uuid,
  sent_by_name     text,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  expires_at       timestamptz not null default (now() + interval '30 days'),
  opened_at        timestamptz,
  submitted_at     timestamptz,
  changed_count    integer not null default 0,
  reviewed_by      uuid,
  reviewed_by_name text,
  reviewed_at      timestamptz
);

-- One live link per person: a new request replaces the old one first, so two
-- staff pressing Send at once get a clean refusal rather than two emails.
create unique index if not exists details_check_one_open
  on public.details_check_requests (child_id) where status in ('sending', 'sent');
create index if not exists details_check_child_recent
  on public.details_check_requests (child_id, created_at desc);
create index if not exists details_check_org_status
  on public.details_check_requests (org_id, status);

alter table public.details_check_requests enable row level security;
revoke all on public.details_check_requests from anon, authenticated;
grant select on public.details_check_requests to authenticated;
grant all on public.details_check_requests to service_role;

-- Read: the organisation's approved staff, so every record can say when it
-- was last checked and whether a request is out. No personal data here.
drop policy if exists details_check_requests_staff_read on public.details_check_requests;
create policy details_check_requests_staff_read on public.details_check_requests
  for select to authenticated
  using (
    org_id = (select public.get_my_org_id())
    and (select public.is_org_staff((select public.get_my_org_id())))
  );
-- No write policies: the server (service role) and the functions below write.

-- ── Answers (the changes a family sent back) ────────────────────────────────
create table if not exists public.details_check_answers (
  request_id  uuid primary key references public.details_check_requests(id) on delete cascade,
  org_id      uuid not null references public.organisations(id) on delete cascade,
  child_id    uuid not null references private.children_records(id) on delete cascade,
  -- { field: { "from": <as on the record>, "to": <what they sent> } }, and
  -- consents as "consent:photo" etc. Only fields that differ.
  changes     jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists details_check_answers_org on public.details_check_answers (org_id);

alter table public.details_check_answers enable row level security;
revoke all on public.details_check_answers from anon, authenticated;
grant select on public.details_check_answers to authenticated;
grant all on public.details_check_answers to service_role;

-- The changes can be medical or personal, so reading them takes both, the
-- same as reading the whole record unmasked.
drop policy if exists details_check_answers_staff_read on public.details_check_answers;
create policy details_check_answers_staff_read on public.details_check_answers
  for select to authenticated
  using (
    org_id = (select public.get_my_org_id())
    and (select public.is_org_staff((select public.get_my_org_id())))
    and (select public.child_field_visible('personal_details'))
    and (select public.child_field_visible('medical_alerts'))
  );

-- ── Yearly switch, per organisation (on unless an admin turns it off) ──────
alter table public.organisations
  add column if not exists details_check_yearly boolean not null default true;

create or replace function public.details_check_yearly_on()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce((select o.details_check_yearly from public.organisations o
                    where o.id = public.get_my_org_id()), false);
$$;
revoke all on function public.details_check_yearly_on() from public, anon;
grant execute on function public.details_check_yearly_on() to authenticated;

create or replace function public.set_details_check_yearly(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_org uuid := public.get_my_org_id();
begin
  if v_org is null or not public.is_org_admin() then
    raise exception 'Only an owner or admin can change this.' using errcode = '42501';
  end if;
  if public.org_write_locked(v_org) then
    raise exception 'This organisation is read-only because its plan has ended.' using errcode = '42501';
  end if;
  update public.organisations set details_check_yearly = coalesce(p_on, true) where id = v_org;
  return coalesce(p_on, true);
end;
$$;
revoke all on function public.set_details_check_yearly(boolean) from public, anon;
grant execute on function public.set_details_check_yearly(boolean) to authenticated;

-- ── The fields a family may check, and how each is compared ────────────────
-- Name and kind. Anything not listed here can never be changed by a family:
-- group, notes, collection lists and restrictions stay with staff.
create or replace function public.details_check_field_kinds()
returns table (field text, kind text)
language sql
immutable
set search_path = pg_catalog
as $$
  values
    ('first_name', 'text'), ('last_name', 'text'), ('date_of_birth', 'date'),
    ('school', 'text'), ('year_group', 'text'),
    ('gender', 'text'), ('pronouns', 'text'), ('ethnicity', 'text'),
    ('first_language', 'text'), ('religion', 'text'),
    ('address', 'text'), ('postcode', 'postcode'),
    ('disability', 'answer'), ('free_school_meals', 'answer'), ('young_carer', 'answer'), ('looked_after', 'answer'),
    ('parent_name', 'text'), ('parent_phone', 'text'), ('parent_email', 'email'),
    ('emergency_contact_name', 'text'), ('emergency_contact_phone', 'text'),
    ('allergies', 'text'), ('medical_notes', 'text'),
    ('has_asthma', 'bool'), ('has_diabetes', 'bool'), ('has_epipen', 'bool'),
    ('takes_medication', 'bool'), ('medication_details', 'text'),
    ('sen', 'text'), ('has_behaviour_plan', 'bool'), ('behaviour_plan_notes', 'text'),
    ('travel_consent', 'bool')
$$;

-- ── Open a link (anyone holding it) ─────────────────────────────────────────
create or replace function public.get_details_check(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_req      public.details_check_requests;
  v_child    private.children_records;
  v_org      jsonb;
  v_person   jsonb := '{}'::jsonb;
  v_row      jsonb;
  v_consents jsonb;
  f          record;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,128}$' then
    return jsonb_build_object('state', 'invalid');
  end if;
  if not public.check_rate_limit('details-check:read:global', 3000, 3600) then
    raise exception 'Too many requests just now. Please try again in a few minutes.';
  end if;

  select * into v_req from public.details_check_requests
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if v_req.id is null then
    return jsonb_build_object('state', 'invalid');
  end if;

  select jsonb_build_object('name', o.name, 'logo_url', coalesce(o.logo_url, o.email_logo_url),
                            'primary_color', o.primary_color, 'secondary_color', o.secondary_color)
    into v_org from public.organisations o where o.id = v_req.org_id;

  if v_req.status in ('confirmed', 'submitted', 'applied', 'dismissed') then
    return jsonb_build_object('state', 'done', 'org', v_org);
  end if;
  if v_req.status <> 'sent' or v_req.expires_at <= now() then
    return jsonb_build_object('state', 'expired', 'org', v_org);
  end if;

  select * into v_child from private.children_records where id = v_req.child_id;
  if v_child.id is null or not coalesce(v_child.active, false) then
    return jsonb_build_object('state', 'expired', 'org', v_org);
  end if;

  update public.details_check_requests set opened_at = coalesce(opened_at, now()) where id = v_req.id;

  v_row := to_jsonb(v_child);
  for f in select * from public.details_check_field_kinds() loop
    v_person := v_person || jsonb_build_object(f.field, v_row -> f.field);
  end loop;

  select coalesce(jsonb_object_agg(cc.consent_type, cc.status = 'granted'), '{}'::jsonb)
    into v_consents from public.child_consents cc where cc.child_id = v_child.id;

  return jsonb_build_object(
    'state', 'open',
    'org', v_org,
    'expires_at', v_req.expires_at,
    'adult', v_child.date_of_birth is not null
             and v_child.date_of_birth <= ((now() at time zone 'Europe/London')::date - interval '18 years')::date,
    'person', v_person,
    'consents', v_consents
  );
end;
$$;
revoke all on function public.get_details_check(text) from public;
grant execute on function public.get_details_check(text) to anon, authenticated;

-- ── Send it back (anyone holding the link) ──────────────────────────────────
-- Returns 'confirmed' when nothing changed, 'submitted' when changes wait for
-- staff. Fields missing from p_person are left out, never blanked.
create or replace function public.submit_details_check(p_token text, p_person jsonb, p_consents jsonb default '{}'::jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_req     public.details_check_requests;
  v_child   private.children_records;
  v_row     jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_old     jsonb;
  v_new     jsonb;
  v_text    text;
  v_dob     date;
  v_granted boolean;
  f         record;
  k         text;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,128}$' then
    raise exception 'This link is not valid.';
  end if;
  if p_person is null or jsonb_typeof(p_person) <> 'object' then
    raise exception 'Nothing was sent.';
  end if;
  if p_consents is not null and jsonb_typeof(p_consents) <> 'object' then
    raise exception 'Nothing was sent.';
  end if;
  if not public.check_rate_limit('details-check:submit:global', 600, 3600) then
    raise exception 'Too many requests just now. Please try again in a few minutes.';
  end if;

  select * into v_req from public.details_check_requests
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;
  if v_req.id is null then
    raise exception 'This link is not valid.';
  end if;
  if v_req.status <> 'sent' then
    raise exception 'These details have already been sent back. Thank you.';
  end if;
  if v_req.expires_at <= now() then
    raise exception 'This link has expired. Please ask the organisation for a new one.';
  end if;

  select * into v_child from private.children_records where id = v_req.child_id;
  if v_child.id is null or not coalesce(v_child.active, false) then
    raise exception 'This link has expired. Please ask the organisation for a new one.';
  end if;
  v_row := to_jsonb(v_child);

  for f in select * from public.details_check_field_kinds() loop
    continue when not (p_person ? f.field);
    v_text := nullif(btrim(coalesce(p_person ->> f.field, '')), '');

    -- The same limits the sign-up form has.
    if v_text is not null and length(v_text) > (case
         when f.field in ('medical_notes', 'behaviour_plan_notes') then 4000
         when f.field in ('allergies', 'medication_details', 'sen') then 2000
         when f.field = 'address' then 300
         when f.field = 'parent_email' then 254
         when f.field in ('parent_phone', 'emergency_contact_phone', 'year_group', 'pronouns') then 40
         when f.field = 'postcode' then 10
         else 200 end) then
      raise exception 'One or more answers are longer than we can accept. Please shorten them and try again.';
    end if;

    if f.kind = 'bool' then
      v_new := to_jsonb(coalesce((p_person ->> f.field)::boolean, false));
      v_old := to_jsonb(coalesce((v_row ->> f.field)::boolean, false));
    elsif f.kind = 'date' then
      v_dob := v_text::date;
      if v_dob is not null and (v_dob > (now() at time zone 'Europe/London')::date
                                or v_dob < (now() at time zone 'Europe/London')::date - interval '120 years') then
        raise exception 'The date of birth does not look right.';
      end if;
      v_new := coalesce(to_jsonb(v_dob), 'null'::jsonb);
      v_old := coalesce(v_row -> f.field, 'null'::jsonb);
    else
      if f.kind = 'postcode' then v_text := upper(v_text); end if;
      if f.kind = 'email' then
        v_text := lower(v_text);
        if v_text is not null and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
          raise exception 'That email address does not look right.';
        end if;
      end if;
      if f.kind = 'answer' and v_text is not null and v_text not in ('yes', 'no', 'not_sure') then
        raise exception 'One of the answers was not recognised.';
      end if;
      -- First names cannot be blanked: the record needs one.
      if f.field = 'first_name' and v_text is null then
        raise exception 'A first name is needed.';
      end if;
      v_new := coalesce(to_jsonb(v_text), 'null'::jsonb);
      v_old := coalesce(v_row -> f.field, 'null'::jsonb);
      -- Spacing and case alone are not a change worth a member of staff's time.
      if f.kind in ('email', 'postcode') and lower(coalesce(v_old #>> '{}', '')) = lower(coalesce(v_text, '')) then
        continue;
      end if;
      if f.kind = 'text' and btrim(coalesce(v_old #>> '{}', '')) = coalesce(v_text, '') then
        continue;
      end if;
    end if;

    if v_new is distinct from v_old then
      v_changes := v_changes || jsonb_build_object(f.field, jsonb_build_object('from', v_old, 'to', v_new));
    end if;
  end loop;

  foreach k in array array['photo', 'trip', 'medical', 'data_sharing'] loop
    continue when p_consents is null or not (p_consents ? k);
    select cc.status = 'granted' into v_granted from public.child_consents cc
     where cc.child_id = v_child.id and cc.consent_type = k;
    if coalesce((p_consents ->> k)::boolean, false) is distinct from coalesce(v_granted, false) then
      v_changes := v_changes || jsonb_build_object('consent:' || k, jsonb_build_object(
        'from', to_jsonb(coalesce(v_granted, false)), 'to', to_jsonb(coalesce((p_consents ->> k)::boolean, false))));
    end if;
  end loop;

  if v_changes = '{}'::jsonb then
    update public.details_check_requests
       set status = 'confirmed', submitted_at = now(), changed_count = 0
     where id = v_req.id;
    return 'confirmed';
  end if;

  insert into public.details_check_answers (request_id, org_id, child_id, changes)
  values (v_req.id, v_req.org_id, v_req.child_id, v_changes);
  update public.details_check_requests
     set status = 'submitted', submitted_at = now(),
         changed_count = (select count(*) from jsonb_object_keys(v_changes))
   where id = v_req.id;
  return 'submitted';
end;
$$;
revoke all on function public.submit_details_check(text, jsonb, jsonb) from public;
grant execute on function public.submit_details_check(text, jsonb, jsonb) to anon, authenticated;

-- ── Staff accept some or all of the changes, or dismiss them ───────────────
-- p_accept: the change keys to apply (as in details_check_answers.changes).
-- An empty list dismisses. Takes the same access as editing the record in
-- full: People and Personal details at edit level, and sight of medical.
create or replace function public.apply_details_check(p_request uuid, p_accept text[])
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_req     public.details_check_requests;
  v_changes jsonb;
  v_patch   jsonb := '{}'::jsonb;
  v_set     text;
  v_applied integer := 0;
  v_me      uuid := auth.uid();
  v_name    text;
  k         text;
begin
  select * into v_req from public.details_check_requests where id = p_request for update;
  if v_req.id is null or v_req.org_id is distinct from public.get_my_org_id() then
    raise exception 'Not found.' using errcode = '42501';
  end if;
  if not public.is_org_staff(v_req.org_id)
     or not public.module_can_edit('people')
     or not public.module_can_edit('personal_details')
     or not public.child_field_visible('medical_alerts') then
    raise exception 'You need access to edit personal and medical details to review these changes. Ask an admin.' using errcode = '42501';
  end if;
  if public.org_write_locked(v_req.org_id) then
    raise exception 'This organisation is read-only because its plan has ended.' using errcode = '42501';
  end if;
  if v_req.status <> 'submitted' then
    raise exception 'These changes have already been reviewed.';
  end if;

  select a.changes into v_changes from public.details_check_answers a where a.request_id = v_req.id;
  v_changes := coalesce(v_changes, '{}'::jsonb);

  foreach k in array coalesce(p_accept, array[]::text[]) loop
    continue when not (v_changes ? k);
    if k like 'consent:%' then
      insert into public.child_consents (org_id, child_id, consent_type, status, granted_by, granted_at, updated_at, notes)
      values (v_req.org_id, v_req.child_id, substr(k, 9),
              case when (v_changes -> k ->> 'to')::boolean then 'granted' else 'not_granted' end,
              case when (v_changes -> k ->> 'to')::boolean then v_me end,
              case when (v_changes -> k ->> 'to')::boolean then now() end,
              now(), 'From a details check sent back by the family')
      on conflict (child_id, consent_type) do update
        set status = excluded.status, granted_by = excluded.granted_by, granted_at = excluded.granted_at,
            updated_at = excluded.updated_at, notes = excluded.notes;
    elsif exists (select 1 from public.details_check_field_kinds() fk where fk.field = k) then
      v_patch := v_patch || jsonb_build_object(k, v_changes -> k -> 'to');
      -- The record keeps both medication flags in step, as the staff form does.
      if k = 'takes_medication' then
        v_patch := v_patch || jsonb_build_object('has_medication', v_changes -> k -> 'to');
      end if;
    else
      continue;
    end if;
    v_applied := v_applied + 1;
  end loop;

  if v_patch <> '{}'::jsonb then
    select string_agg(format('%I = r.%I', key, key), ', ') into v_set from jsonb_object_keys(v_patch) key;
    execute format('update private.children_records c set %s from jsonb_populate_record(null::private.children_records, $1) r where c.id = $2', v_set)
      using v_patch, v_req.child_id;
  end if;

  select up.full_name into v_name from public.user_profiles up where up.id = v_me;
  update public.details_check_requests
     set status = case when v_applied > 0 then 'applied' else 'dismissed' end,
         reviewed_by = v_me, reviewed_by_name = v_name, reviewed_at = now()
   where id = v_req.id;
  return v_applied;
end;
$$;
revoke all on function public.apply_details_check(uuid, text[]) from public, anon;
grant execute on function public.apply_details_check(uuid, text[]) to authenticated;

-- ── Yearly sweep ─────────────────────────────────────────────────────────────
-- Who is due: active, an email on file, the organisation's switch on and not
-- read-only, and no request (sent, answered or waiting) in the last year.
-- The clock starts at whichever is later, the record's creation or the day
-- this shipped, so turning it on does not email every family at once.
create or replace function public.children_due_details_check(p_limit integer default 200)
returns table (child_id uuid, org_id uuid)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select c.id, c.org_id
    from private.children_records c
    join public.organisations o on o.id = c.org_id
   where coalesce(c.active, false)
     and o.details_check_yearly
     and o.status = 'active'
     and not public.org_write_locked(o.id)
     and btrim(coalesce(c.parent_email, '')) ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     and greatest(c.created_at, timestamptz '2026-12-11 00:00:00+00') <= now() - interval '1 year'
     and not exists (
       select 1 from public.details_check_requests r
        where r.child_id = c.id
          and r.status not in ('failed', 'replaced')
          and r.created_at > now() - interval '1 year')
   order by c.created_at
   limit greatest(1, least(coalesce(p_limit, 200), 500));
$$;
revoke all on function public.children_due_details_check(integer) from public, anon, authenticated;
grant execute on function public.children_due_details_check(integer) to service_role;

create or replace function public.trigger_yearly_details_checks()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
begin
  if not exists (select 1 from public.children_due_details_check(1)) then
    return;
  end if;
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
  if v_secret is null then
    raise warning 'trigger_yearly_details_checks: db_event_secret missing, nothing sent';
    return;
  end if;
  perform net.http_post(
    url := 'https://app.launchsession.co.uk/api/send-form-email',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
    body := jsonb_build_object('type', 'details_check_yearly'),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.trigger_yearly_details_checks() from public, anon, authenticated;

-- Once a day, 09:15 UTC (09:15 or 10:15 in the UK): never at night.
select cron.unschedule('details-check-yearly')
 where exists (select 1 from cron.job where jobname = 'details-check-yearly');
select cron.schedule('details-check-yearly', '15 9 * * *', 'select public.trigger_yearly_details_checks()');
