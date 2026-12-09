-- Headcounts at the door: how many came, split into new and returning,
-- without names.
--
-- Some sessions (Livity's Friday Night Lights) count people at the door
-- rather than signing each one in by name. Until now that count had nowhere
-- to go, so the register said 0 attended. One row per session holds two
-- numbers: people there for the first time and people who have been before,
-- as they say at the door. Anyone signed in by name is counted on the
-- register as usual and must not also be tapped here; the app says so.
--
-- Who may write is the same as for attendance: a member of the organisation
-- with edit access to registers (and a volunteer only on a session they are
-- on the team of), behind the two-step/approval gate and the read-only lock
-- when a plan ends. Writes go through two functions, both SECURITY INVOKER
-- so the table's own rules apply to the caller:
--   tally_session_headcount   a tap at the door: adds to the counts, so two
--                             phones tapping at once never overwrite each
--                             other. Refused once the register is closed.
--   correct_session_headcount set the counts outright after the session.
--                             Owners, admins and staff only, like
--                             save_paper_register on a closed register. It
--                             sends the counts it was shown, so a change made
--                             on another device meanwhile refuses it.

create table if not exists public.session_headcounts (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  new_count integer not null default 0 check (new_count between 0 and 100000),
  returning_count integer not null default 0 check (returning_count between 0 and 100000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.user_profiles(id) on delete set null,
  -- Set when the counts were changed after the session, by whom.
  corrected_at timestamptz,
  corrected_by uuid references public.user_profiles(id) on delete set null
);
create index if not exists session_headcounts_org_idx on public.session_headcounts (org_id);

alter table public.session_headcounts enable row level security;
revoke all on public.session_headcounts from public, anon;
grant select, insert, update on public.session_headcounts to authenticated;
grant all on public.session_headcounts to service_role;

drop policy if exists "headcounts: own organisation" on public.session_headcounts;
create policy "headcounts: own organisation" on public.session_headcounts for all to authenticated
  using (org_id = (select public.get_my_org_id())) with check (org_id = (select public.get_my_org_id()));

drop policy if exists member_access on public.session_headcounts;
create policy member_access on public.session_headcounts as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));

drop policy if exists "module gate: registers (read)" on public.session_headcounts;
create policy "module gate: registers (read)" on public.session_headcounts as restrictive for select to authenticated
  using ((select public.module_can_view('registers')));
drop policy if exists "module gate: registers (insert)" on public.session_headcounts;
create policy "module gate: registers (insert)" on public.session_headcounts as restrictive for insert to authenticated
  with check ((select public.module_can_edit('registers')));
drop policy if exists "module gate: registers (update)" on public.session_headcounts;
create policy "module gate: registers (update)" on public.session_headcounts as restrictive for update to authenticated
  using ((select public.module_can_edit('registers'))) with check ((select public.module_can_edit('registers')));

drop policy if exists "portal accounts: headcount own sessions" on public.session_headcounts;
create policy "portal accounts: headcount own sessions" on public.session_headcounts as restrictive for all to authenticated
  using ((not (select public.is_portal_user())) or session_id in (select public.my_team_session_ids()))
  with check ((not (select public.is_portal_user())) or session_id in (select public.my_team_session_ids()));

drop trigger if exists trg_org_write_lock on public.session_headcounts;
create trigger trg_org_write_lock before insert or update or delete on public.session_headcounts
  for each row execute function public.enforce_org_write_lock();

-- The row must belong to the session's own organisation, and who changed it
-- is recorded by the database, not the caller.
create or replace function public.session_headcount_stamp() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if not exists (select 1 from public.sessions s where s.id = new.session_id and s.org_id = new.org_id) then
    raise exception 'That session is not in this organisation.' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE' and (new.session_id is distinct from old.session_id or new.org_id is distinct from old.org_id) then
    raise exception 'A headcount cannot move to another session.' using errcode = 'insufficient_privilege';
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
revoke all on function public.session_headcount_stamp() from public, anon, authenticated;
drop trigger if exists trg_session_headcount_stamp on public.session_headcounts;
create trigger trg_session_headcount_stamp before insert or update on public.session_headcounts
  for each row execute function public.session_headcount_stamp();

-- A tap at the door: p_new / p_returning are +1 or -1 (or 0). Never below 0.
create or replace function public.tally_session_headcount(p_session uuid, p_new integer, p_returning integer)
returns public.session_headcounts
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  s public.sessions%rowtype;
  out_row public.session_headcounts%rowtype;
begin
  if auth.uid() is null or public.module_can_edit('registers') is not true then raise insufficient_privilege; end if;
  if p_new is null or p_returning is null or abs(p_new) > 1 or abs(p_returning) > 1 or (p_new = 0 and p_returning = 0) then
    raise exception 'A tap adds or takes away one person.' using errcode = '22023';
  end if;
  select * into s from public.sessions where id = p_session and org_id = public.get_my_org_id();
  if not found then raise insufficient_privilege; end if;
  if s.closed_at is not null then
    raise exception 'The register is closed. Correct the headcount from the session instead.' using errcode = '55000';
  end if;
  insert into public.session_headcounts as h (session_id, org_id, new_count, returning_count)
    values (p_session, s.org_id, greatest(p_new, 0), greatest(p_returning, 0))
  on conflict (session_id) do update
    set new_count = greatest(h.new_count + p_new, 0),
        returning_count = greatest(h.returning_count + p_returning, 0)
  returning * into out_row;
  return out_row;
end $$;
revoke all on function public.tally_session_headcount(uuid, integer, integer) from public, anon;
grant execute on function public.tally_session_headcount(uuid, integer, integer) to authenticated;

-- After the session: set the counts outright, as a correction.
create or replace function public.correct_session_headcount(
  p_session uuid, p_new integer, p_returning integer, p_was_new integer, p_was_returning integer
) returns public.session_headcounts
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  s public.sessions%rowtype;
  cur public.session_headcounts%rowtype;
  out_row public.session_headcounts%rowtype;
begin
  if auth.uid() is null or public.module_can_edit('registers') is not true
     or not exists (select 1 from public.user_profiles p where p.id = auth.uid()
       and p.org_id = public.get_my_org_id() and p.role in ('owner','admin','staff')) then
    raise insufficient_privilege;
  end if;
  if p_new is null or p_returning is null or p_new < 0 or p_returning < 0 or p_new > 100000 or p_returning > 100000 then
    raise exception 'Counts must be 0 or more.' using errcode = '22023';
  end if;
  select * into s from public.sessions where id = p_session and org_id = public.get_my_org_id();
  if not found then raise insufficient_privilege; end if;
  -- One correction at a time per session, even before the row exists.
  perform pg_advisory_xact_lock(hashtextextended('headcount:' || p_session::text, 0));
  select * into cur from public.session_headcounts where session_id = p_session for update;
  if coalesce(cur.new_count, 0) is distinct from coalesce(p_was_new, 0)
     or coalesce(cur.returning_count, 0) is distinct from coalesce(p_was_returning, 0) then
    raise exception 'Headcount changed' using errcode = '40001';
  end if;
  insert into public.session_headcounts as h (session_id, org_id, new_count, returning_count, corrected_at, corrected_by)
    values (p_session, s.org_id, p_new, p_returning, now(), auth.uid())
  on conflict (session_id) do update
    set new_count = excluded.new_count, returning_count = excluded.returning_count,
        corrected_at = excluded.corrected_at, corrected_by = excluded.corrected_by
  returning * into out_row;
  return out_row;
end $$;
revoke all on function public.correct_session_headcount(uuid, integer, integer, integer, integer) from public, anon;
grant execute on function public.correct_session_headcount(uuid, integer, integer, integer, integer) to authenticated;
