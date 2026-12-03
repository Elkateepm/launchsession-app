\set ON_ERROR_STOP 1
\set staff '00000000-0000-0000-0000-00000000005a'
\set vol '00000000-0000-0000-0000-00000000007a'
\set pending '00000000-0000-0000-0000-00000000006a'
\set staffb '00000000-0000-0000-0000-00000000005b'
create or replace function public.t_check(ok boolean, label text) returns text language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', label; end if; return 'ok  ' || label; end $$;

-- The server (service role) claims a send.
insert into public.birthday_emails (org_id, child_id, birthday_year, birthday_date, status, sent_by)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 2026, '2026-12-02', 'sent', :'staff');
insert into public.birthday_emails (org_id, child_id, birthday_year, birthday_date, status)
values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000e9', 2026, '2026-12-03', 'sent');
select 'ok  service role can claim a send';

-- 1. A second claim for the same child and year is refused.
do $$ begin
  insert into public.birthday_emails (org_id, child_id, birthday_year, birthday_date)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 2026, '2026-12-02');
  raise exception 'FAIL: duplicate claim went in';
exception when unique_violation then null; end $$;
select 'ok  one send per child per birthday year (duplicate refused)';

-- 2. Next year is a new birthday.
begin;
insert into public.birthday_emails (org_id, child_id, birthday_year, birthday_date)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 2027, '2027-12-02');
select 'ok  next year''s birthday can be claimed';
rollback;

-- 3. Staff read their own org's rows only.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
select public.t_check((select count(*) from public.birthday_emails) = 1
  and (select org_id from public.birthday_emails) = '00000000-0000-0000-0000-0000000000a1', 'staff see their own org''s sends, not org B''s');
rollback;

-- 4. A volunteer in the same org sees nothing.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
select public.t_check((select count(*) from public.birthday_emails) = 0, 'volunteer sees no sends');
rollback;

-- 5. Staff awaiting approval see nothing.
begin;
select set_config('request.jwt.claim.sub', :'pending', true);
set local role authenticated;
select public.t_check((select count(*) from public.birthday_emails) = 0, 'unapproved staff see no sends');
rollback;

-- 6. Anonymous callers are refused outright.
begin;
set local role anon;
do $$ begin
  perform 1 from public.birthday_emails;
  raise exception 'FAIL: anon could read';
exception when insufficient_privilege then null; end $$;
rollback;
select 'ok  anon cannot read';

-- 7. Staff cannot write: not insert, update or delete.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
do $$ begin
  insert into public.birthday_emails (org_id, child_id, birthday_year, birthday_date)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 2030, '2030-12-02');
  raise exception 'FAIL: staff could insert';
exception when insufficient_privilege then null; end $$;
do $$ begin
  delete from public.birthday_emails;
  raise exception 'FAIL: staff could delete';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.birthday_emails set status = 'sending';
  raise exception 'FAIL: staff could update';
exception when insufficient_privilege then null; end $$;
rollback;
select 'ok  staff cannot insert, update or delete (server-only writes)';

-- 8. Org B staff cannot see org A's send.
begin;
select set_config('request.jwt.claim.sub', :'staffb', true);
set local role authenticated;
select public.t_check(not exists (select 1 from public.birthday_emails where org_id = '00000000-0000-0000-0000-0000000000a1'), 'other org cannot see the send');
rollback;

-- 9. The helpers in the policy are wrapped (an InitPlan), not called per row.
begin;
select set_config('request.jwt.claim.sub', :'staff', true);
set local role authenticated;
create temp table t_plan(line text) on commit drop;
do $$ declare r record; begin
  for r in execute 'explain select * from public.birthday_emails' loop insert into t_plan values (r."QUERY PLAN"); end loop;
end $$;
select public.t_check((select count(*) from t_plan where line ilike '%InitPlan%') >= 1, 'policy helpers run once per query (InitPlan)');
rollback;

-- 10. Deleting a child takes its send rows with it.
begin;
delete from public.children where id = '00000000-0000-0000-0000-0000000000e9';
select public.t_check(not exists (select 1 from public.birthday_emails where child_id = '00000000-0000-0000-0000-0000000000e9'), 'deleting a child removes its send rows');
rollback;
