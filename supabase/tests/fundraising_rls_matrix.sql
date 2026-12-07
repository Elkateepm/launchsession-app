-- Fundraising RLS + RPC matrix test. Run inside a transaction and roll back:
-- it creates throwaway profiles in the Riverside demo org and exercises the
-- exact paths the client uses. Every check records pass/fail into a temp
-- table; the final select is the report.
--
--   begin; \i supabase/tests/fundraising_rls_matrix.sql rollback;

create temp table fr_results (check_name text, passed boolean, detail text) on commit drop;
grant all on fr_results to authenticated, anon;

do $$
declare
  v_org uuid := 'e2a7e9e8-4389-46cb-82ea-668277d1c7d0'; -- Riverside Youth Club (demo)
  v_admin uuid := 'ef8a6a8c-9236-4989-87c4-d9fd886926a2';
  v_manager uuid := '11111111-1111-4111-8111-111111111111';
  v_staff uuid := '22222222-2222-4222-8222-222222222222';
  v_staff_cash uuid := '33333333-3333-4333-8333-333333333333';
  v_volunteer uuid := '44444444-4444-4444-8444-444444444444';
  v_campaign uuid;
  v_donation uuid;
  v_batch uuid;
  v_caps jsonb;
  v_count integer;
  v_raised numeric;
  v_ok boolean;
  v_detail text;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  values
    (v_manager, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fr-manager@test.invalid', '', now(), now(), now()),
    (v_staff, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fr-staff@test.invalid', '', now(), now(), now()),
    (v_staff_cash, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fr-cash@test.invalid', '', now(), now(), now()),
    (v_volunteer, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fr-vol@test.invalid', '', now(), now(), now())
  on conflict (id) do nothing;

  insert into public.user_profiles (id, org_id, role, email, full_name, approval_status)
  values
    (v_manager, v_org, 'manager', 'fr-manager@test.invalid', 'FR Manager', 'approved'),
    (v_staff, v_org, 'staff', 'fr-staff@test.invalid', 'FR Staff', 'approved'),
    (v_staff_cash, v_org, 'staff', 'fr-cash@test.invalid', 'FR Cash', 'approved'),
    (v_volunteer, v_org, 'volunteer', 'fr-vol@test.invalid', 'FR Volunteer', 'approved')
  on conflict (id) do nothing;

  insert into public.module_access_grants (org_id, user_id, module_key, level)
  values (v_org, v_staff_cash, 'fundraising', 'edit')
  on conflict do nothing;

  insert into public.fundraising_campaigns (org_id, name, status, target_amount)
  values (v_org, 'FR matrix campaign', 'active', 1000)
  returning id into v_campaign;

  -- Helper pattern repeated below: become a user, run checks, reset role.
  -- ADMIN: records a £100 Gift Aid donation with a full declaration.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  v_caps := public.fundraising_capabilities();
  insert into fr_results values ('admin capabilities', (v_caps->>'donor_details')::boolean and (v_caps->>'export_gift_aid')::boolean, v_caps::text);
  select (public.record_fundraising_donation(jsonb_build_object(
    'campaign_id', v_campaign, 'amount', 100, 'payment_method', 'bank_transfer',
    'supporter_mode', 'new', 'donor_name', 'Test Donor', 'email', 'donor@test.invalid',
    'address_line1', '1 Test Street', 'city', 'Testtown', 'postcode', 'TE1 1ST',
    'gift_aid', true,
    'declaration', jsonb_build_object('tax_confirmed', true, 'scope', 'present_future', 'source', 'recorded')
  ))->>'donation_id')::uuid into v_donation;
  select raised into v_raised from public.fundraising_campaigns where id = v_campaign;
  insert into fr_results values ('trigger total after record', v_raised = 100, 'raised=' || v_raised);
  select count(*) into v_count from public.fundraising_donations where id = v_donation;
  insert into fr_results values ('admin reads donation', v_count = 1, 'count=' || v_count);
  v_caps := public.fundraising_aggregates();
  insert into fr_results values ('gift aid ready £100 -> £25 reclaim',
    (v_caps->'gift_aid_ready'->>'reclaim')::numeric = 25, v_caps->'gift_aid_ready'::text);
  reset role;

  -- MANAGER (default view): aggregates yes, donor rows no, record no.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_manager, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  v_caps := public.fundraising_capabilities();
  insert into fr_results values ('manager capabilities',
    (v_caps->>'aggregates')::boolean and (v_caps->>'manage_grants')::boolean
    and not (v_caps->>'donor_details')::boolean
    and not (v_caps->>'record_donations')::boolean and not (v_caps->>'export_gift_aid')::boolean, v_caps::text);
  begin
    insert into public.grant_applications (org_id, custom_name, stage) values (v_org, 'FR manager application', 'researching');
    insert into fr_results values ('manager works grants pipeline', true, 'application insert ok');
  exception when others then
    insert into fr_results values ('manager works grants pipeline', false, sqlerrm);
  end;
  select count(*) into v_count from public.fundraising_donations;
  insert into fr_results values ('manager cannot read donations', v_count = 0, 'count=' || v_count);
  select count(*) into v_count from public.fundraising_supporters;
  insert into fr_results values ('manager cannot read supporters', v_count = 0, 'count=' || v_count);
  select count(*) into v_count from public.fundraising_campaigns;
  insert into fr_results values ('manager reads campaigns', v_count >= 1, 'count=' || v_count);
  begin
    perform public.record_fundraising_donation(jsonb_build_object(
      'campaign_id', v_campaign, 'amount', 5, 'payment_method', 'cash', 'supporter_mode', 'anonymous'));
    insert into fr_results values ('manager record blocked', false, 'record succeeded');
  exception when others then
    insert into fr_results values ('manager record blocked', true, sqlerrm);
  end;
  begin
    insert into public.fundraising_campaigns (org_id, name) values (v_org, 'Manager campaign');
    insert into fr_results values ('manager view cannot create campaign', false, 'insert succeeded');
  exception when others then
    insert into fr_results values ('manager view cannot create campaign', true, sqlerrm);
  end;
  reset role;

  -- STAFF default: nothing.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_staff, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.fundraising_campaigns;
  insert into fr_results values ('staff default sees no campaigns', v_count = 0, 'count=' || v_count);
  begin
    perform public.fundraising_aggregates();
    insert into fr_results values ('staff aggregates blocked', false, 'aggregates succeeded');
  exception when others then
    insert into fr_results values ('staff aggregates blocked', true, sqlerrm);
  end;
  reset role;

  -- STAFF with edit grant: record cash only.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_staff_cash, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  v_caps := public.fundraising_capabilities();
  insert into fr_results values ('staff cash capabilities',
    (v_caps->>'record_donations')::boolean and not (v_caps->>'aggregates')::boolean
    and not (v_caps->>'donor_details')::boolean, v_caps::text);
  perform public.record_fundraising_donation(jsonb_build_object(
    'campaign_id', v_campaign, 'amount', 20, 'payment_method', 'cash', 'supporter_mode', 'anonymous'));
  select count(*) into v_count from public.fundraising_donations;
  insert into fr_results values ('staff cash cannot read ledger back', v_count = 0, 'count=' || v_count);
  begin
    perform public.record_fundraising_donation(jsonb_build_object(
      'campaign_id', v_campaign, 'amount', 20, 'payment_method', 'card', 'supporter_mode', 'anonymous'));
    insert into fr_results values ('staff card method blocked', false, 'card record succeeded');
  exception when others then
    insert into fr_results values ('staff card method blocked', true, sqlerrm);
  end;
  reset role;

  -- VOLUNTEER: nothing.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_volunteer, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.fundraising_campaigns;
  insert into fr_results values ('volunteer sees no campaigns', v_count = 0, 'count=' || v_count);
  reset role;

  -- ADMIN: refund £40 of the £100, totals and audit follow; then the claim path.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  perform public.fundraising_correct_donation(v_donation, 'refund', 'Matrix test refund', 40);
  select raised into v_raised from public.fundraising_campaigns where id = v_campaign;
  insert into fr_results values ('trigger total after refund (100+20-40)', v_raised = 80, 'raised=' || v_raised);
  select count(*) into v_count from public.fundraising_audit_log where entity_id = v_donation;
  insert into fr_results values ('audit rows written', v_count >= 2, 'count=' || v_count);

  select (public.create_gift_aid_batch()->>'batch_id')::uuid into v_batch;
  v_caps := public.validate_gift_aid_batch(v_batch);
  insert into fr_results values ('validate blocked without HMRC recognition',
    v_caps->>'status' = 'draft' and v_caps::text like '%hmrc_not_recognised%', v_caps::text);
  reset role;

  update public.organisations set hmrc_recognised = true, charity_number = '1234567' where id = v_org;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  set local role authenticated;
  v_caps := public.validate_gift_aid_batch(v_batch);
  insert into fr_results values ('validate ready with HMRC recognition', v_caps->>'status' = 'ready', v_caps::text);
  perform public.submit_gift_aid_batch(v_batch, 'FR-TEST-1');
  v_caps := public.record_hmrc_payment(v_batch, 15, (now() at time zone 'Europe/London')::date, 'FR-TEST-1');
  insert into fr_results values ('HMRC payment reconciles (£60 net -> £15)', (v_caps->>'matches')::boolean, v_caps::text);
  select gift_aid_claim_status into v_detail from public.fundraising_donations where id = v_donation;
  insert into fr_results values ('donation claimed', v_detail = 'claimed', v_detail);
  -- Refunding a claimed donation flags adjustment instead of rewriting history.
  perform public.fundraising_correct_donation(v_donation, 'refund', 'Post-claim refund', 10);
  select gift_aid_claim_status into v_detail from public.fundraising_donations where id = v_donation;
  insert into fr_results values ('post-claim refund flags adjustment', v_detail = 'adjustment_needed', v_detail);
  reset role;
end $$;

select check_name, passed, detail from fr_results order by check_name;
