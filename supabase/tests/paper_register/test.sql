-- Disposable Postgres only. Load profile_updates/bootstrap.sql, then
-- register_first_sign_in/{bootstrap_extra,fixtures}.sql and the first-sign-in
-- migration before this file. Apply the paper migration at the marked line.
alter table sessions add column end_date date;
alter table attendance add column signed_in_by uuid, add column signed_out_by uuid, add column collection_note text;
create table children(id uuid primary key default gen_random_uuid(), org_id uuid, first_name text, last_name text, is_walk_in boolean, profile_incomplete boolean, active boolean);
create table attendance_corrections(org_id uuid, session_id uuid, attendance_id uuid, child_id uuid, previous_status text, new_status text, reason text, corrected_by uuid);
create table attendance_audit_log(org_id uuid, session_id uuid, attendance_id uuid, child_id uuid, previous_status text, new_status text, previous_signed_in_at timestamptz, new_signed_in_at timestamptz, previous_signed_out_at timestamptz, new_signed_out_at timestamptz, correction_reason text, changed_by uuid);
grant select,insert on children,attendance_audit_log,attendance_corrections to authenticated;
create function module_can_edit(text) returns boolean language sql as $$select coalesce(current_setting('test.edit',true),'yes') = 'yes'$$;
update sessions set session_date = '2026-07-03';
insert into children(id,org_id) select child_id,org_id from attendance;
insert into children(id,org_id) values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1');

\ir ../../migrations/20261205142000_save_paper_register.sql

begin;
set local role anon;
do $$ begin
  assert not has_function_privilege(current_user,'save_paper_register(uuid,uuid,date,boolean,jsonb)','execute');
end $$;
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-00000000005a';
do $$
declare
  org uuid := '00000000-0000-0000-0000-0000000000a1';
  closed uuid := '00000000-0000-0000-0000-0000000000c4';
  live uuid := '00000000-0000-0000-0000-0000000000c1';
  original attendance%rowtype;
  entry jsonb;
  visitor jsonb := '{"first_name":"Test","last_name":"Visitor","status":"signed_out","arrived":"2026-07-03T17:01Z","departed":"2026-07-03T19:00Z"}';
  result jsonb;
begin
  select * into strict original from attendance where session_id=closed;
  entry := jsonb_build_object('child_id',original.child_id,'attendance_id',original.id,'previous_status','expected','status','absent');
  result := save_paper_register(org,closed,'2026-07-03',true,jsonb_build_array(entry,visitor));
  assert jsonb_array_length(result->'rows')=2 and jsonb_array_length(result->'people')=1;
  assert (select closed_at is not null and opened_at is null from sessions where id=closed);
  assert (select count(*)=2 from attendance_corrections where attendance_id is not null);
  assert (select count(*)=2 from attendance_audit_log where changed_by=auth.uid());
  assert exists(select 1 from attendance_audit_log where new_signed_in_at='2026-07-03T17:01Z' and new_signed_out_at='2026-07-03T19:00Z');
  result := save_paper_register(org,live,'2026-07-03',false,jsonb_build_array(visitor));
  assert (select opened_at='2026-07-03T17:01Z' and closed_at is null from sessions where id=live);
  assert (select count(*)=2 from attendance_audit_log);
  begin
    perform save_paper_register(org,live,'2026-07-03',false,jsonb_build_array(visitor));
    raise exception 'duplicate walk-in on retry';
  exception when serialization_failure then null; end;
  begin
    perform save_paper_register(org,closed,'2026-07-03',true,jsonb_build_array(entry));
    raise exception 'stale mark accepted';
  exception when serialization_failure then null; end;
  begin
    perform save_paper_register(org,closed,'2026-07-03',true,jsonb_build_array(
      entry || '{"previous_status":"absent","status":"signed_in","arrived":"2026-07-03T18:00Z"}',
      '{"child_id":"ffffffff-ffff-ffff-ffff-ffffffffffff","status":"absent"}'::jsonb));
    raise exception 'invalid second entry accepted';
  exception when insufficient_privilege then null; end;
  assert (select status='absent' from attendance where id=original.id);
  assert (select count(*)=2 from attendance_audit_log);
  begin
    perform save_paper_register(org,live,'2026-07-03',false,'[{"child_id":"00000000-0000-0000-0000-000000000001","status":"absent"}]');
    raise exception 'foreign person accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform save_paper_register(org,closed,'2026-07-03',false,jsonb_build_array(visitor));
    raise exception 'closure bypassed';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000007a',true);
  begin
    perform save_paper_register(org,closed,'2026-07-03',true,jsonb_build_array(visitor));
    raise exception 'volunteer corrected closed register';
  exception when insufficient_privilege then null; end;
  perform set_config('test.edit','no',true);
  begin
    perform save_paper_register(org,live,'2026-07-03',false,jsonb_build_array(visitor));
    raise exception 'read-only user edited register';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
