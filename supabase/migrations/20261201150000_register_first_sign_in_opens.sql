-- The first sign-in opens the register.
--
-- A register is open by default before its start time, and the first young
-- person signed in starts the session (sessions.opened_at), whoever signs
-- them in. Volunteers take registers but may not change sessions
-- (assert_session_planner), so the app cannot do this for them: the database
-- does it from the attendance write itself. That also covers every screen
-- that signs people in (Home's register, the full register, kiosk mode, the
-- volunteer portal) without each remembering to.
--
-- Cost: one primary-key update the first time a session gets a sign-in; after
-- that the "opened_at is null" test matches no row. Status changes that are
-- not a new sign-in return before touching sessions.
--
-- Re-runnable.

create or replace function public.open_register_on_first_sign_in()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  if new.status is distinct from 'signed_in' then return new; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from 'signed_in' then return new; end if;

  update public.sessions s
     set opened_at          = now(),
         opened_by          = coalesce(s.opened_by, (select p.id from public.user_profiles p where p.id = auth.uid())),
         register_opened_at = coalesce(s.register_opened_at, now())
   where s.id = new.session_id
     and s.org_id = new.org_id
     and s.opened_at is null
     and s.closed_at is null;

  return new;
end
$$;

revoke all on function public.open_register_on_first_sign_in() from public, anon, authenticated;

drop trigger if exists trg_open_register_on_first_sign_in on public.attendance;
create trigger trg_open_register_on_first_sign_in
  after insert or update of status on public.attendance
  for each row execute function public.open_register_on_first_sign_in();

-- assert_session_planner lets only admin/owner/staff change a session. It
-- now also lets through the one change the trigger above makes: opening a
-- register that was not open, and nothing else. pg_trigger_depth() > 1 means
-- the update came from another trigger, not straight from a client, so a
-- volunteer still cannot update sessions (or start one) from the app.
create or replace function public.assert_session_planner()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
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
$$;
