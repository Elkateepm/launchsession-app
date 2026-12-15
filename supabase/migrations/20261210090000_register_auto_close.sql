-- Registers close themselves at midnight.
--
-- A register left open after its session ends keeps saying young people are
-- "on site". On 9 Dec 2026 Livity's 16:00-18:00 Multi-sport read 30 of 31 on
-- site at 23:06. A forgotten register stays open for ever, and Past registers,
-- reports and the on-site counts all wait for it.
--
-- So once a session has ended, its register closes itself at the next
-- midnight (London), and never sooner than two hours after the end. It is a
-- safety net, not a tidy-up:
--   * no marks change: nobody is signed out, nobody is marked absent;
--   * the session says it closed automatically (auto_closed_at, closed_by
--     null) and keeps how many were still on site or unmarked at that moment;
--   * if anyone was, admins, owners and the lead get one "needs a look"
--     notification, and Home shows it until someone presses Mark as checked
--     (auto_close_reviewed_at);
--   * the usual close notifications (REGISTER_INCOMPLETE, REFLECTION_DUE
--     push) do not fire for it: the one above replaces them.
--
-- The 15-minute "register left open" push (api/send-form-email.js,
-- cron_reminders) still goes first; it now says when the register will close.
--
-- On by default. An organisation turns it off in Settings > Registers.
-- auto_close_registers_since is when it was last switched on: only sessions
-- ending after that close, so switching it on never sweeps up old registers
-- (168 past registers were open on 9 Dec). A trigger keeps it in step with
-- the switch; the app cannot move it.
--
-- Read-only organisations (trial or plan ended) are left alone.

-- ── Columns ────────────────────────────────────────────────────────────────
alter table public.organisations
  add column if not exists auto_close_registers boolean not null default true,
  add column if not exists auto_close_registers_since timestamptz;

update public.organisations
   set auto_close_registers_since = now()
 where auto_close_registers and auto_close_registers_since is null;

comment on column public.organisations.auto_close_registers is
  'Close a session''s register automatically at midnight after it ends. Marks are never changed.';
comment on column public.organisations.auto_close_registers_since is
  'When auto_close_registers was last switched on. Only sessions ending after this close automatically. Set by trigger.';

alter table public.sessions
  add column if not exists auto_closed_at timestamptz,
  add column if not exists auto_close_onsite integer,
  add column if not exists auto_close_unmarked integer,
  add column if not exists auto_close_reviewed_at timestamptz,
  add column if not exists auto_close_reviewed_by uuid references auth.users(id) on delete set null;

comment on column public.sessions.auto_closed_at is 'Set when the register was closed automatically (auto_close_registers), not by a person.';
comment on column public.sessions.auto_close_onsite is 'Still signed in when the register closed automatically.';
comment on column public.sessions.auto_close_unmarked is 'Not marked when the register closed automatically.';
comment on column public.sessions.auto_close_reviewed_at is 'When a staff member checked an automatically closed register.';

create index if not exists sessions_auto_close_review_idx
  on public.sessions (org_id, auto_closed_at)
  where auto_closed_at is not null and auto_close_reviewed_at is null;

-- ── The switch keeps its own "since" ───────────────────────────────────────
create or replace function public.organisations_auto_close_since()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    new.auto_close_registers_since := case when new.auto_close_registers then now() end;
  elsif new.auto_close_registers is distinct from old.auto_close_registers then
    new.auto_close_registers_since := case when new.auto_close_registers then now() end;
  elsif auth.uid() is not null then
    -- Only the switch moves it. Backdating it would close old registers.
    new.auto_close_registers_since := old.auto_close_registers_since;
  end if;
  return new;
end
$function$;

drop trigger if exists trg_organisations_auto_close_since on public.organisations;
create trigger trg_organisations_auto_close_since
  before insert or update on public.organisations
  for each row execute function public.organisations_auto_close_since();

-- ── When a session ends, and when its register closes itself ───────────────
-- end_time is text ('18:00' or '18:00:00'). No end time: the end of its day.
-- An end before the start with no end_date runs past midnight.
create or replace function public.session_ends_at(p_session_date date, p_end_date date, p_start_time text, p_end_time text)
returns timestamptz
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select case
    when p_session_date is null then null
    when p_end_time is null or p_end_time !~ '^\d{1,2}:\d{2}' then
      ((coalesce(p_end_date, p_session_date) + 1)::timestamp) at time zone 'Europe/London'
    else
      ((coalesce(p_end_date, p_session_date)
        + case when p_end_date is null and p_start_time ~ '^\d{1,2}:\d{2}'
                    and substring(p_end_time from '^\d{1,2}:\d{2}')::time < substring(p_start_time from '^\d{1,2}:\d{2}')::time
               then 1 else 0 end
       )::timestamp + substring(p_end_time from '^\d{1,2}:\d{2}')::time) at time zone 'Europe/London'
  end
$function$;

-- Midnight after the end, London time; at least two hours after the end.
create or replace function public.register_auto_close_due(p_ends_at timestamptz)
returns timestamptz
language sql
immutable
set search_path to 'pg_catalog'
as $function$
  select greatest(
    (((p_ends_at at time zone 'Europe/London')::date + 1)::timestamp) at time zone 'Europe/London',
    p_ends_at + interval '2 hours'
  )
$function$;

-- ── Closing lets the system through ────────────────────────────────────────
-- Only staff close a register. The sweep has no user: it marks itself with a
-- transaction-local setting, which a request through the API cannot set, and
-- runs with no JWT role at all.
create or replace function public.enforce_staff_only_register_close()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text;
begin
  if new.closed_at is not null and old.closed_at is null then
    if current_setting('ls.auto_close', true) = 'on'
       and auth.uid() is null
       and coalesce(public.request_jwt_role(), '') not in ('authenticated', 'anon') then
      return new;
    end if;
    select role into v_role from user_profiles where id = auth.uid();
    if v_role is null or v_role not in ('admin', 'owner', 'staff') then
      raise exception 'Only a staff member can close a register';
    end if;
  end if;
  return new;
end;
$function$;

-- The live definition as of 10 Dec 2026, with one change: an automatic close
-- sends its own notification (auto_close_registers), so it skips these.
create or replace function public.trg_notify_session_closed()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'extensions', 'vault'
as $function$
declare
  v_admin_ids uuid[];
  v_unresolved int;
  v_has_reflection boolean;
  v_secret text;
begin
  if NEW.closed_at is not null and OLD.closed_at is null then
    if NEW.auto_closed_at is not null and current_setting('ls.auto_close', true) = 'on' then
      return NEW;
    end if;

    select count(*) into v_unresolved from attendance where session_id = NEW.id and status = 'expected';
    if v_unresolved > 0 then
      select array_agg(id) into v_admin_ids from user_profiles where org_id = NEW.org_id and role in ('admin','owner');
      perform public.notify_users(NEW.org_id, v_admin_ids, 'registers', 'REGISTER_INCOMPLETE', 'Register needs attention',
        'The register for "'||coalesce(NEW.title,'Untitled session')||'" closed with '||v_unresolved||' child(ren) still unmarked.', '/?tab=registers', 'high');
    end if;

    if coalesce(NEW.reflection_required, false) and NEW.lead_staff_id is not null then
      select exists(select 1 from session_reflections where session_id = NEW.id) into v_has_reflection;
      if not v_has_reflection then
        perform public.notify_users(NEW.org_id, array[NEW.lead_staff_id], 'reflections', 'REFLECTION_DUE', 'Reflection due',
          'The session "'||coalesce(NEW.title,'Untitled session')||'" is ready for its reflection to be written up.', '/?tab=registers', 'low');

        select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
        if v_secret is not null then
          perform net.http_post(
            url := 'https://app.launchsession.co.uk/api/send-form-email',
            headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
            body := jsonb_build_object('type', 'db_event_push', 'event_type', 'REFLECTION_DUE', 'session_id', NEW.id)
          );
        end if;
      end if;
    end if;
  end if;
  return NEW;
end;
$function$;

-- ── The sweep ──────────────────────────────────────────────────────────────
create or replace function public.auto_close_registers(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  r record;
  v_today date := (p_now at time zone 'Europe/London')::date;
  v_onsite int;
  v_unmarked int;
  v_ids uuid[];
  v_when text;
  v_closed int := 0;
begin
  perform set_config('ls.auto_close', 'on', true);

  for r in
    select s.id, s.org_id, s.title, s.lead_staff_id, s.end_time
      from public.sessions s
      join public.organisations o on o.id = s.org_id
     where s.closed_at is null
       and s.cancelled_at is null
       and s.archived_at is null
       and coalesce(s.status, '') not in ('draft', 'cancelled', 'completed')
       and o.auto_close_registers
       and o.auto_close_registers_since is not null
       -- Recent sessions only: the index stays useful and nothing old moves.
       and coalesce(s.end_date, s.session_date) between v_today - 7 and v_today
       and public.session_ends_at(s.session_date, s.end_date, s.start_time, s.end_time) > o.auto_close_registers_since
       and public.register_auto_close_due(public.session_ends_at(s.session_date, s.end_date, s.start_time, s.end_time)) <= p_now
       and not public.org_write_locked(s.org_id)
     for update of s skip locked
  loop
    select count(*) filter (where a.status = 'signed_in'),
           count(*) filter (where a.status is null or a.status = 'expected')
      into v_onsite, v_unmarked
      from public.attendance a
     where a.session_id = r.id;

    update public.sessions
       set closed_at = p_now,
           closed_by = null,
           register_status = 'closed',
           auto_closed_at = p_now,
           auto_close_onsite = v_onsite,
           auto_close_unmarked = v_unmarked
     where id = r.id and closed_at is null;
    if not found then continue; end if;
    v_closed := v_closed + 1;

    if v_onsite + v_unmarked > 0 then
      select array_agg(distinct id) into v_ids
        from (select up.id from public.user_profiles up
               where up.org_id = r.org_id and up.role in ('admin', 'owner')
              union select r.lead_staff_id where r.lead_staff_id is not null) who;
      v_when := concat_ws(' and ',
        case when v_onsite > 0 then v_onsite || ' not signed out' end,
        case when v_unmarked > 0 then v_unmarked || ' not marked' end);
      perform public.notify_users(r.org_id, v_ids, 'registers', 'REGISTER_AUTO_CLOSED', 'Register closed automatically',
        'The register for "' || coalesce(r.title, 'Untitled session') || '" closed itself at midnight with ' || v_when
          || '. Nothing was changed: check it and correct any marks.',
        '/?tab=registers', 'high');
    end if;
  end loop;

  perform set_config('ls.auto_close', 'off', true);
  return v_closed;
end;
$function$;

revoke all on function public.auto_close_registers(timestamptz) from public, anon, authenticated;

-- Every 15 minutes, so a register closes within a quarter of an hour of
-- midnight (or of the two hours after a late finish).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'registers-auto-close') then
    perform cron.unschedule('registers-auto-close');
  end if;
end $$;
select cron.schedule('registers-auto-close', '*/15 * * * *', 'select public.auto_close_registers()');

-- ── organisations_safe gains the switch ────────────────────────────────────
-- Appended after the view's current last column, read from the live
-- definition so nothing else in it changes (create or replace view only
-- allows new columns at the end).
do $$
declare
  v_def text := pg_get_viewdef('public.organisations_safe'::regclass);
  v_new text;
begin
  if v_def like '%auto_close_registers%' then return; end if;
  v_new := regexp_replace(v_def, '(\s+org\.nation)(\s+FROM)', '\1,' || E'\n' || '    org.auto_close_registers,' || E'\n' || '    org.auto_close_registers_since\2');
  if v_new = v_def then
    raise exception 'organisations_safe: could not find org.nation as the last column';
  end if;
  execute 'create or replace view public.organisations_safe as ' || v_new;
end $$;
