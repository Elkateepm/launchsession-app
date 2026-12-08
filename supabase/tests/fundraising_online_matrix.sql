begin;
create temp table prb_results (check_name text, passed boolean, detail text) on commit drop;
do $$
declare
  v_org uuid := 'e2a7e9e8-4389-46cb-82ea-668277d1c7d0';
  v_campaign uuid; v_page jsonb; v_rec jsonb; v_rec2 jsonb; v_ref jsonb; v_pay jsonb; v_raised numeric; v_count int;
begin
  insert into public.fundraising_campaigns (org_id, name, status, public_status, allow_online_giving, target_amount, bank_transfer_instructions)
  values (v_org, 'PRB matrix appeal', 'active', 'public', true, 1000, 'Sort code 00-00-00') returning id into v_campaign;
  insert into public.fundraising_payment_links (org_id, campaign_id, slug, status, suggested_amounts, allow_custom_amount)
  values (v_org, v_campaign, 'prb-matrix-appeal', 'active', '{10,25,50}', true);
  update public.organisations set stripe_connect_account_id='acct_test', stripe_connect_charges_enabled=true where id=v_org;

  v_page := public.get_public_donation_page('prb-matrix-appeal');
  insert into prb_results values ('public page card available on trial', (v_page->>'card_available')::boolean, v_page::text);
  insert into prb_results values ('public page hides donor data', v_page::text not like '%donor%', '');

  insert into public.donation_checkouts (org_id, campaign_id, stripe_account_id, checkout_session_id, amount, donor_payload)
  values (v_org, v_campaign, 'acct_test', 'cs_prb_1', 20, '{"name":"Jane Smith","email":"jane@test.invalid","gift_aid":true,"tax_confirmed":true,"scope":"present_future","address_line1":"1 High Street","postcode":"SW1A 1AA","country":"GB"}'::jsonb);

  v_rec := public.record_online_donation('cs_prb_1','pi_prb_1',20,0.59);
  insert into prb_results values ('online gift recorded gift-aid ready', (v_rec->>'gift_aid_ready')::boolean, v_rec::text);
  select raised into v_raised from public.fundraising_campaigns where id=v_campaign;
  insert into prb_results values ('trigger total includes online gift net of fee? gross', v_raised=20, 'raised='||v_raised);
  v_rec2 := public.record_online_donation('cs_prb_1','pi_prb_1',20,0.59);
  insert into prb_results values ('duplicate recording refused', (v_rec2->>'duplicate')::boolean, v_rec2::text);
  select count(*) into v_count from public.fundraising_donations where campaign_id=v_campaign;
  insert into prb_results values ('one donation row only', v_count=1, 'count='||v_count);

  v_ref := public.record_online_refund((v_rec->>'donation_id')::uuid, 5, 're_prb_1', null, 'test');
  select raised into v_raised from public.fundraising_campaigns where id=v_campaign;
  insert into prb_results values ('partial refund nets total', v_raised=15, 'raised='||v_raised);

  v_pay := public.reconcile_donation_payout(v_org,'po_prb_1', array['pi_prb_1']);
  insert into prb_results values ('payout reconciles gift', (v_pay->>'matched')::int=1, v_pay::text);

  v_rec := public.public_donor_prefill('prb-matrix-appeal','jane@test.invalid');
  insert into prb_results values ('returning donor prefill thin', (v_rec->>'declaration_on_file')::boolean and v_rec::text not like '%High Street%', v_rec::text);
end $$;
select check_name, passed, detail from prb_results;
rollback;
