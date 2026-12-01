\set vol '00000000-0000-0000-0000-00000000007a'
\set staff '00000000-0000-0000-0000-00000000005a'
create or replace function public.t_opened(s uuid) returns timestamptz language sql security definer as $$ select opened_at from public.sessions where id = s $$;

\set ON_ERROR_STOP 1
create or replace function public.t_check(ok boolean, label text) returns text language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', label; end if; return 'ok  ' || label; end $$;

-- 1. A volunteer's first sign-in (a new row) starts the session.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'signed_in');
reset role;
select public.t_check((select opened_at is not null and register_opened_at is not null and opened_by = :'vol'::uuid from public.sessions where id = '00000000-0000-0000-0000-0000000000c1'),
  'volunteer first sign-in (insert) opens the register, opened_by = volunteer');
rollback;

-- 2. expected -> signed_in on an existing row starts the session.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
update public.attendance set status = 'signed_in', signed_in_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
reset role;
select public.t_check(public.t_opened('00000000-0000-0000-0000-0000000000c2') is not null, 'expected -> signed_in opens the register');
rollback;

-- 3. A second sign-in does not move opened_at.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'signed_in');
reset role;
update public.sessions set opened_at = '2026-01-01T10:00:00Z' where id = '00000000-0000-0000-0000-0000000000c1';
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'signed_in');
reset role;
select public.t_check(public.t_opened('00000000-0000-0000-0000-0000000000c1') = '2026-01-01T10:00:00Z', 'a later sign-in leaves opened_at alone');
rollback;

-- 4. Absent / expected writes do not open it.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
update public.attendance set status = 'absent', absence_reason = 'Ill' where id = '00000000-0000-0000-0000-0000000000d2';
insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c3', 'expected');
reset role;
select public.t_check(public.t_opened('00000000-0000-0000-0000-0000000000c3') is null, 'absent and expected rows do not open the register');
rollback;

-- 5. A closed register is not reopened by a correction to signed_in.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
update public.attendance set status = 'signed_in' where id = '00000000-0000-0000-0000-0000000000d4';
reset role;
select public.t_check((select opened_at is null and closed_at is not null from public.sessions where id = '00000000-0000-0000-0000-0000000000c4'), 'a closed register stays closed and unopened');
rollback;

-- 6. An early-opened register keeps its register_opened_at.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c5', 'signed_in');
reset role;
select public.t_check((select opened_at is not null and register_opened_at = '2026-01-01T09:00:00Z' from public.sessions where id = '00000000-0000-0000-0000-0000000000c5'), 'register_opened_at set earlier is kept');
rollback;

-- 7-9. Volunteers still cannot change sessions directly, even just opened_at.
create or replace function public.t_refused(sql text, who uuid) returns boolean language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  execute 'set local role authenticated';
  begin execute sql; exception when insufficient_privilege then execute 'reset role'; return true; end;
  execute 'reset role';
  return false;
end $$;
begin;
select public.t_check(public.t_refused($$update public.sessions set opened_at = now(), opened_by = '00000000-0000-0000-0000-00000000007a', register_opened_at = now() where id = '00000000-0000-0000-0000-0000000000c1'$$, :'vol'),
  'volunteer cannot start a session by updating it directly');
rollback;
begin;
select public.t_check(public.t_refused($$update public.sessions set title = 'x' where id = '00000000-0000-0000-0000-0000000000c1'$$, :'vol'),
  'volunteer cannot rename a session');
rollback;
begin;
select public.t_check(public.t_refused($$update public.sessions set opened_at = now(), title = 'x' where id = '00000000-0000-0000-0000-0000000000c1'$$, :'vol'),
  'volunteer cannot smuggle another change in with opened_at');
rollback;

-- 10. Staff can still start a session by hand.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
update public.sessions set opened_at = now(), opened_by = :'staff'::uuid where id = '00000000-0000-0000-0000-0000000000c1';
reset role;
select public.t_check(public.t_opened('00000000-0000-0000-0000-0000000000c1') is not null, 'staff can still start a session by hand');
rollback;

-- 11. Another organisation's session is untouched (RLS stops the write; the
-- trigger also matches org_id).
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
do $$ begin
  insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c9', 'signed_in');
exception when insufficient_privilege then null; end $$;
reset role;
select public.t_check(public.t_opened('00000000-0000-0000-0000-0000000000c9') is null, 'another org''s session is not opened');
rollback;

-- 12. Clients cannot call the trigger function.
select public.t_check(not has_function_privilege('authenticated', 'public.open_register_on_first_sign_in()', 'execute'), 'authenticated cannot execute the trigger function');
