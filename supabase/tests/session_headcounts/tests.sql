\set staff '00000000-0000-0000-0000-00000000005a'
\set vol '00000000-0000-0000-0000-00000000007a'
\set mgr '00000000-0000-0000-0000-00000000006a'
\set staffb '00000000-0000-0000-0000-00000000005b'
\set c1 '00000000-0000-0000-0000-0000000000c1'
\set c2 '00000000-0000-0000-0000-0000000000c2'
\set c3 '00000000-0000-0000-0000-0000000000c3'
\set c9 '00000000-0000-0000-0000-0000000000c9'
\set orga '00000000-0000-0000-0000-0000000000a1'
\set ON_ERROR_STOP 1
create or replace function public.t_check(ok boolean, label text) returns text language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', label; end if; return 'ok  ' || label; end $$;
-- Runs sql as the caller and passes only if it fails with the given SQLSTATE.
create or replace function public.t_raises(sql text, code text, label text) returns text language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlstate = code then return 'ok  ' || label; end if;
    raise exception 'FAIL: % (got % %)', label, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % (no error)', label;
end $$;
grant execute on function public.t_check(boolean, text), public.t_raises(text, text, text) to authenticated, anon;
create or replace function public.t_row(s uuid) returns public.session_headcounts language sql security definer as $$ select * from public.session_headcounts where session_id = s $$;

-- 1. Taps at the door add up, split new and returning, and never go below 0.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select (public.tally_session_headcount(:'c1', 1, 0)).new_count;
select public.tally_session_headcount(:'c1', 1, 0);
select public.tally_session_headcount(:'c1', 0, 1);
select public.tally_session_headcount(:'c1', 0, -1);
select public.tally_session_headcount(:'c1', 0, -1);
reset role;
select public.t_check((select new_count = 2 and returning_count = 0 and updated_by = :'staff'::uuid and corrected_at is null from public.t_row(:'c1')),
  'taps add up per kind, -1 stops at 0, updated_by is the tapper');
rollback;

-- 2. A tap is one person: anything else is refused.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 2, 0)$$, '22023', 'a tap of 2 is refused');
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 0, 0)$$, '22023', 'an empty tap is refused');
rollback;

-- 3. A closed register takes no more taps.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c2', 1, 0)$$, '55000', 'tapping a closed register is refused');
rollback;

-- 4. Another organisation's session cannot be counted or seen.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c9', 1, 0)$$, '42501', 'tapping another organisation''s session is refused');
select public.t_raises($$insert into public.session_headcounts (session_id, org_id) values ('00000000-0000-0000-0000-0000000000c9', '00000000-0000-0000-0000-0000000000a1')$$, '42501', 'a row pointing at another organisation''s session is refused');
reset role;
select set_config('request.jwt.claim.sub', :'staffb', true);
set local role authenticated;
select public.tally_session_headcount(:'c9', 1, 0);
reset role;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_check((select count(*) = 0 from public.session_headcounts), 'org B''s headcount is invisible to org A');
rollback;

-- 5. Volunteers: only on a session they are on the team of.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 1, 0)$$, '42501', 'a volunteer not on the team cannot tap');
select public.t_check((public.tally_session_headcount(:'c3', 0, 1)).returning_count = 1, 'a volunteer on the team can tap');
rollback;

-- 6. Module access, the two-step gate and the plan-ended lock all apply.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
select set_config('test.registers', 'view', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 1, 0)$$, '42501', 'view-only registers access cannot tap');
rollback;
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
select set_config('test.member_ok', 'off', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 1, 0)$$, '42501', 'the two-step / approval gate refuses a tap');
rollback;
begin;
update public.organisations set status = 'locked' where id = :'orga';
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 1, 0)$$, '42501', 'a read-only (plan ended) organisation cannot tap');
select public.t_raises($$select public.correct_session_headcount('00000000-0000-0000-0000-0000000000c2', 3, 4, 0, 0)$$, '42501', 'nor correct');
rollback;

-- 7. Corrections after the session: staff set the counts, stamped as a correction.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.correct_session_headcount(:'c2', 15, 27, 0, 0);
reset role;
select public.t_check((select new_count = 15 and returning_count = 27 and corrected_by = :'staff'::uuid and corrected_at is not null from public.t_row(:'c2')),
  'a correction sets both counts and records who corrected it');
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_raises($$select public.correct_session_headcount('00000000-0000-0000-0000-0000000000c2', 16, 27, 0, 0)$$, '40001', 'a correction from stale counts is refused');
select public.t_check((public.correct_session_headcount(:'c2', 16, 27, 15, 27)).new_count = 16, 'a correction from the current counts saves');
select public.t_raises($$select public.correct_session_headcount('00000000-0000-0000-0000-0000000000c2', -1, 0, 16, 27)$$, '22023', 'a negative count is refused');
rollback;

-- 8. Only owners, admins and staff correct.
begin;
select set_config('request.jwt.claim.sub', :'mgr', true);
set local role authenticated;
select public.t_raises($$select public.correct_session_headcount('00000000-0000-0000-0000-0000000000c2', 3, 4, 0, 0)$$, '42501', 'a manager cannot correct');
reset role;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
select public.t_raises($$select public.correct_session_headcount('00000000-0000-0000-0000-0000000000c3', 3, 4, 0, 0)$$, '42501', 'a volunteer cannot correct');
rollback;

-- 9. No deletes, no moving a row, and nothing for anon.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.tally_session_headcount(:'c1', 1, 0);
select public.t_raises($$delete from public.session_headcounts$$, '42501', 'authenticated cannot delete a headcount');
select public.t_raises($$update public.session_headcounts set session_id = '00000000-0000-0000-0000-0000000000c3'$$, '42501', 'a headcount cannot move to another session');
reset role;
set local role anon;
select public.t_raises($$select public.tally_session_headcount('00000000-0000-0000-0000-0000000000c1', 1, 0)$$, '42501', 'anon cannot tap');
rollback;
