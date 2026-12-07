begin;
create temp table prc_results (check_name text, passed boolean, detail text) on commit drop;
grant insert, select on prc_results to authenticated;
do $$
declare
  v_org uuid := 'e2a7e9e8-4389-46cb-82ea-668277d1c7d0';
  v_admin uuid;
  v_imp jsonb; v_imp2 jsonb; v_undo jsonb; v_export jsonb; v_count int; v_blocked boolean := false; v_campaign uuid;
begin
  select id into v_admin from public.user_profiles where org_id = v_org and role in ('owner','admin') limit 1;
  insert into public.fundraising_campaigns (org_id, name, status) values (v_org, 'PRC import appeal', 'active') returning id into v_campaign;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  v_imp := public.import_fundraising_donations('test.csv', v_campaign, jsonb_build_array(
    jsonb_build_object('donor_name','Jane Smith','email','jane@test.invalid','amount',25,'date','2026-12-01','method','cash','reference','R1'),
    jsonb_build_object('donor_name','Jane Smith','email','jane@test.invalid','amount',25,'date','2026-12-01','method','cash','reference','R1'),
    jsonb_build_object('donor_name','','email','','amount','','date','bad'),
    jsonb_build_object('donor_name','Tom Baker','email','','amount',10,'date','2026-12-02','method','cheque')
  ));
  insert into prc_results values ('import counts new/dup/invalid', (v_imp->>'imported')::int=2 and (v_imp->>'duplicates')::int=1 and (v_imp->>'invalid')::int=1, v_imp::text);

  v_imp2 := public.import_fundraising_donations('test2.csv', v_campaign, jsonb_build_array(
    jsonb_build_object('donor_name','Jane Smith','email','jane@test.invalid','amount',25,'date','2026-12-01','method','cash','reference','R1')
  ));
  insert into prc_results values ('re-import dedupes against ledger', (v_imp2->>'imported')::int=0 and (v_imp2->>'duplicates')::int=1, v_imp2::text);

  select count(*) into v_count from public.fundraising_donations where import_batch_id = (v_imp->>'batch_id')::uuid and gift_aid;
  insert into prc_results values ('imported gift aid starts off', v_count=0, 'gift_aid rows='||v_count);

  v_export := public.fundraising_month_end_export(date '2026-12-01');
  insert into prc_results values ('month-end export rows', jsonb_array_length(v_export->'rows')=2, v_export::text);
  select count(*) into v_count from public.fundraising_audit_log where org_id=v_org and action='month_end_export';
  insert into prc_results values ('month-end export audited', v_count=1, 'audit='||v_count);

  update public.fundraising_donations set thank_you_sent_at = now() where import_batch_id = (v_imp->>'batch_id')::uuid and donor_name='Tom Baker';
  begin
    perform public.undo_fundraising_import((v_imp->>'batch_id')::uuid);
  exception when others then
    v_blocked := true;
  end;
  insert into prc_results values ('undo blocked after thank-you', v_blocked, '');

  update public.fundraising_donations set thank_you_sent_at = null where import_batch_id = (v_imp->>'batch_id')::uuid;
  v_undo := public.undo_fundraising_import((v_imp->>'batch_id')::uuid);
  insert into prc_results values ('undo removes batch', (v_undo->>'removed')::int=2, v_undo::text);

  begin
    insert into public.fundraising_documents (org_id, name, storage_path, linked_policy_id)
    values (v_org, 'Bad doc', 'x/y.pdf', gen_random_uuid());
    insert into prc_results values ('document single-source constraint', false, 'insert succeeded');
  exception when others then
    insert into prc_results values ('document single-source constraint', true, '');
  end;
end $$;
select check_name, passed, detail from prc_results;
rollback;
