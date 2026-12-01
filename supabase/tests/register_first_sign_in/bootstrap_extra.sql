-- Sessions and attendance as they are live (the columns and triggers this
-- migration touches), on top of ../profile_updates/bootstrap.sql.
create function public.user_account_removed(old_id uuid, new_id uuid) returns boolean
language sql immutable as $$ select old_id is not null and new_id is null $$;

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id),
  title text, session_date date, start_time time, end_time time,
  lead_staff_id uuid, cancelled_by uuid, closed_by uuid, reopened_by uuid,
  opened_at timestamptz, opened_by uuid references public.user_profiles(id) on delete set null,
  register_opened_at timestamptz, closed_at timestamptz, register_status text
);
alter table public.sessions enable row level security;
create policy "org sessions access" on public.sessions for all to authenticated
  using (org_id = (select public.get_my_org_id())) with check (org_id = (select public.get_my_org_id()));
grant select, insert, update, delete on public.sessions to authenticated;

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id),
  session_id uuid not null references public.sessions(id) on delete cascade,
  child_id uuid not null default gen_random_uuid(),
  status text not null default 'expected',
  signed_in_at timestamptz, signed_out_at timestamptz, absence_reason text
);
alter table public.attendance enable row level security;
create policy "org attendance access" on public.attendance for all to authenticated
  using (org_id = (select public.get_my_org_id())) with check (org_id = (select public.get_my_org_id()));
grant select, insert, update, delete on public.attendance to authenticated;

-- The live session triggers as they were before this migration.
create function public.assert_session_planner() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_role text;
begin
  if auth.uid() is null then return NEW; end if;
  if TG_OP = 'UPDATE'
     and (to_jsonb(NEW) - array['lead_staff_id','cancelled_by','closed_by','opened_by','reopened_by'])
       = (to_jsonb(OLD) - array['lead_staff_id','cancelled_by','closed_by','opened_by','reopened_by'])
     and (NEW.lead_staff_id is not distinct from OLD.lead_staff_id or public.user_account_removed(OLD.lead_staff_id, NEW.lead_staff_id))
     and (NEW.cancelled_by  is not distinct from OLD.cancelled_by  or public.user_account_removed(OLD.cancelled_by,  NEW.cancelled_by))
     and (NEW.closed_by     is not distinct from OLD.closed_by     or public.user_account_removed(OLD.closed_by,     NEW.closed_by))
     and (NEW.opened_by     is not distinct from OLD.opened_by     or public.user_account_removed(OLD.opened_by,     NEW.opened_by))
     and (NEW.reopened_by   is not distinct from OLD.reopened_by   or public.user_account_removed(OLD.reopened_by,   NEW.reopened_by))
  then return NEW; end if;
  select p.role into v_role from user_profiles p where p.id = auth.uid();
  if v_role is null or v_role not in ('admin', 'owner', 'staff') then
    raise exception 'You do not have permission to create or change sessions.' using errcode = 'insufficient_privilege';
  end if;
  return NEW;
end $$;
create trigger trg_session_planner before insert or update on public.sessions
  for each row execute function public.assert_session_planner();

create function public.enforce_staff_only_register_close() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_role text;
begin
  if new.closed_at is not null and old.closed_at is null then
    select role into v_role from user_profiles where id = auth.uid();
    if v_role is null or v_role not in ('admin', 'owner', 'staff') then
      raise exception 'Only a staff member can close a register';
    end if;
  end if;
  return new;
end $$;
create trigger trg_enforce_staff_only_register_close before update on public.sessions
  for each row execute function public.enforce_staff_only_register_close();
