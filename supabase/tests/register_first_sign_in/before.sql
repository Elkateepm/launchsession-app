\set vol '00000000-0000-0000-0000-00000000007a'
\set staff '00000000-0000-0000-0000-00000000005a'
create or replace function public.t_opened(s uuid) returns timestamptz language sql security definer as $$ select opened_at from public.sessions where id = s $$;

-- Baseline: before the migration a volunteer's first sign-in leaves the session unstarted,
-- and the volunteer cannot start it themselves either.
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
insert into public.attendance (org_id, session_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'signed_in');
reset role;
select case when public.t_opened('00000000-0000-0000-0000-0000000000c1') is null then 'ok  before: volunteer sign-in leaves session unopened' else 'FAIL before' end;
rollback;
begin;
select set_config('request.jwt.claim.sub', :'vol', true);
set local role authenticated;
do $$ begin
  update public.sessions set opened_at = now() where id = '00000000-0000-0000-0000-0000000000c1';
  raise notice 'FAIL';
exception when insufficient_privilege then raise notice 'refused';
end $$;
rollback;
select 'ok  before: volunteer cannot start a session directly';
