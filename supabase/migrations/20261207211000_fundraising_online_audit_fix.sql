-- Service-role callers (webhook, polling) have no auth.uid(), so the audit
-- helper's get_my_org_id() is null and the insert fails. Give the online
-- RPCs an explicit-org audit path; the client RPCs keep the session-derived
-- one.
create or replace function public.fundraising_audit_for(
  p_org_id uuid, p_entity_type text, p_entity_id uuid, p_action text,
  p_reason text default null, p_before jsonb default null, p_after jsonb default null,
  p_actor_id uuid default null, p_actor_role text default null
) returns void language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
begin
  insert into public.fundraising_audit_log
    (org_id, actor_id, actor_role, entity_type, entity_id, action, reason, before, after)
  values
    (p_org_id, p_actor_id, p_actor_role, p_entity_type, p_entity_id, p_action, p_reason, p_before, p_after);
end $$;
revoke execute on function public.fundraising_audit_for(uuid, text, uuid, text, text, jsonb, jsonb, uuid, text) from public;

create or replace function public.record_online_donation(
  p_checkout_session_id text, p_payment_intent_id text, p_amount numeric, p_fee numeric default 0
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_checkout public.donation_checkouts;
  v_payload jsonb;
  v_supporter uuid;
  v_declaration uuid;
  v_donation uuid;
  v_email text;
  v_name text;
  v_anonymous boolean;
  v_gift_aid boolean;
  v_country text;
  v_scope text;
  v_date date := (now() at time zone 'Europe/London')::date;
begin
  select * into v_checkout from public.donation_checkouts
   where checkout_session_id = p_checkout_session_id for update;
  if not found then raise exception 'Checkout not found'; end if;
  if v_checkout.status = 'paid' and v_checkout.donation_id is not null then
    return jsonb_build_object('donation_id', v_checkout.donation_id, 'duplicate', true);
  end if;

  v_payload := v_checkout.donor_payload;
  v_email := nullif(lower(trim(coalesce(v_payload->>'email',''))), '');
  v_name := nullif(trim(coalesce(v_payload->>'name','')), '');
  v_anonymous := coalesce((v_payload->>'anonymous')::boolean, false);
  v_gift_aid := coalesce((v_payload->>'gift_aid')::boolean, false) and not v_anonymous;
  v_country := case upper(trim(coalesce(v_payload->>'country','')))
    when 'GB' then 'United Kingdom' when 'UK' then 'United Kingdom'
    when 'IE' then 'Ireland' when '' then 'United Kingdom'
    else trim(v_payload->>'country') end;
  v_scope := case coalesce(v_payload->>'scope','')
    when 'this_gift' then 'single' when 'past_future' then 'all'
    when 'single' then 'single' when 'past' then 'past'
    when 'all' then 'all' else 'present_future' end;

  if v_email is not null then
    select s.id into v_supporter from public.fundraising_supporters s
     where s.org_id = v_checkout.org_id and lower(s.email) = v_email and s.merged_into_id is null
     limit 1;
  end if;
  if v_supporter is null and not v_anonymous then
    insert into public.fundraising_supporters
      (org_id, first_name, last_name, email, address_line1, city, postcode, country, email_consent_status)
    values (
      v_checkout.org_id,
      nullif(split_part(coalesce(v_name,''), ' ', 1), ''),
      nullif(trim(substr(coalesce(v_name,''), length(split_part(coalesce(v_name,''), ' ', 1)) + 1)), ''),
      v_email,
      nullif(trim(coalesce(v_payload->>'address_line1','')), ''),
      nullif(trim(coalesce(v_payload->>'city','')), ''),
      nullif(upper(trim(coalesce(v_payload->>'postcode',''))), ''),
      v_country,
      case when coalesce((v_payload->>'marketing_opt_in')::boolean, false) then 'marketing' else 'transactional_only' end
    ) returning id into v_supporter;
  elsif v_supporter is not null and coalesce((v_payload->>'marketing_opt_in')::boolean, false) then
    update public.fundraising_supporters
       set email_consent_status = 'marketing', updated_at = now()
     where id = v_supporter and email_consent_status <> 'unsubscribed';
  end if;

  if v_gift_aid and v_supporter is not null then
    if coalesce((v_payload->>'use_saved_declaration')::boolean, false) then
      select g.id into v_declaration from public.gift_aid_declarations g
       where g.supporter_id = v_supporter and g.org_id = v_checkout.org_id
         and g.cancelled_at is null and g.tax_statement_confirmed
         and g.scope in ('present_future','all')
         and (g.postcode is not null or g.country <> 'United Kingdom')
       order by g.declaration_date desc limit 1;
    end if;
    if v_declaration is null
       and coalesce((v_payload->>'tax_confirmed')::boolean, false)
       and nullif(trim(coalesce(v_payload->>'address_line1','')), '') is not null
       and (nullif(trim(coalesce(v_payload->>'postcode','')), '') is not null or v_country <> 'United Kingdom')
       and v_name is not null then
      insert into public.gift_aid_declarations
        (org_id, supporter_id, declaration_date, wording_version, scope, source,
         donor_name, address_line1, city, postcode, country, tax_statement_confirmed)
      values (
        v_checkout.org_id, v_supporter, v_date,
        coalesce(nullif(v_payload->>'wording_version',''), '2026-12'),
        v_scope, 'online', v_name,
        nullif(trim(coalesce(v_payload->>'address_line1','')), ''),
        nullif(trim(coalesce(v_payload->>'city','')), ''),
        nullif(upper(trim(coalesce(v_payload->>'postcode',''))), ''),
        v_country, true
      ) returning id into v_declaration;
    end if;
    if v_declaration is not null then
      update public.fundraising_supporters set gift_aid_status = 'declaration_held', updated_at = now()
       where id = v_supporter and gift_aid_status <> 'declaration_held';
    end if;
  end if;

  insert into public.fundraising_donations
    (org_id, campaign_id, supporter_id, donor_name, amount, currency, payment_method,
     payment_provider, provider_payment_id, status, gift_aid, anonymous, message,
     donation_date, source, fee_amount, net_amount, payout_status, gift_aid_declaration_id)
  values (
    v_checkout.org_id, v_checkout.campaign_id, v_supporter,
    case when v_anonymous then 'Anonymous' else coalesce(v_name, 'Anonymous') end,
    p_amount, 'GBP', 'card', 'stripe', p_payment_intent_id, 'paid', v_gift_aid, v_anonymous,
    nullif(trim(coalesce(v_payload->>'message','')), ''),
    v_date, 'online', coalesce(p_fee, 0), p_amount - coalesce(p_fee, 0), 'awaiting_payout', v_declaration
  ) returning id into v_donation;

  update public.donation_checkouts set
    status = 'paid', payment_intent_id = p_payment_intent_id, donation_id = v_donation,
    completed_at = now(), updated_at = now()
  where id = v_checkout.id;

  perform public.fundraising_audit_for(v_checkout.org_id, 'donation', v_donation, 'online_recorded', null, null,
    jsonb_build_object('amount', p_amount, 'fee', coalesce(p_fee, 0), 'checkout_session_id', p_checkout_session_id));

  return jsonb_build_object('donation_id', v_donation, 'duplicate', false,
    'supporter_id', v_supporter, 'gift_aid_ready', v_declaration is not null,
    'email', v_email, 'org_id', v_checkout.org_id, 'campaign_id', v_checkout.campaign_id);
end $$;

create or replace function public.record_online_refund(
  p_donation_id uuid, p_amount numeric, p_provider_refund_id text, p_actor uuid default null, p_reason text default null
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_before public.fundraising_donations;
  v_new_refunded numeric;
begin
  select * into v_before from public.fundraising_donations where id = p_donation_id for update;
  if not found then raise exception 'Donation not found'; end if;
  if p_provider_refund_id is not null and v_before.provider_refund_id = p_provider_refund_id then
    return jsonb_build_object('donation_id', p_donation_id, 'duplicate', true);
  end if;
  v_new_refunded := v_before.refunded_amount + coalesce(p_amount, 0);
  if v_new_refunded > v_before.amount then raise exception 'That refund is more than the donation'; end if;

  update public.fundraising_donations set
    refunded_amount = v_new_refunded,
    status = case when v_new_refunded >= v_before.amount then 'refunded' else 'partially_refunded' end,
    net_amount = amount - v_new_refunded - fee_amount,
    provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
    corrected_by = p_actor, corrected_at = now(),
    correction_reason = coalesce(p_reason, correction_reason),
    updated_at = now()
  where id = p_donation_id;

  if v_before.gift_aid_claim_status = 'claimed' then
    update public.fundraising_donations set gift_aid_claim_status = 'adjustment_needed' where id = p_donation_id;
    update public.gift_aid_claim_batches set status = 'needs_attention', updated_at = now()
     where id = v_before.gift_aid_claim_batch_id and status in ('submitted','paid');
  end if;

  perform public.fundraising_audit_for(v_before.org_id, 'donation', p_donation_id, 'online_refund', p_reason,
    jsonb_build_object('refunded_amount', v_before.refunded_amount),
    jsonb_build_object('refunded_amount', v_new_refunded, 'provider_refund_id', p_provider_refund_id),
    p_actor, case when p_actor is null then 'stripe' else 'admin' end);

  return jsonb_build_object('donation_id', p_donation_id, 'duplicate', false, 'refunded_amount', v_new_refunded);
end $$;

create or replace function public.record_online_dispute(
  p_payment_intent_id text, p_dispute_status text, p_dispute_id text default null
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_donation public.fundraising_donations;
begin
  update public.fundraising_donations set
    dispute_status = p_dispute_status, dispute_id = coalesce(p_dispute_id, dispute_id), updated_at = now()
  where provider_payment_id = p_payment_intent_id and source = 'online'
  returning * into v_donation;
  if v_donation.id is null then return jsonb_build_object('matched', false); end if;
  perform public.fundraising_audit_for(v_donation.org_id, 'donation', v_donation.id, 'dispute_' || p_dispute_status, null, null,
    jsonb_build_object('dispute_id', p_dispute_id, 'payment_intent_id', p_payment_intent_id), null, 'stripe');
  return jsonb_build_object('matched', true, 'donation_id', v_donation.id);
end $$;

create or replace function public.reconcile_donation_payout(
  p_org_id uuid, p_payout_id text, p_payment_intent_ids text[]
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_matched integer;
  v_awaiting integer;
begin
  update public.fundraising_donations set
    payout_id = p_payout_id, payout_status = 'reconciled', updated_at = now()
  where org_id = p_org_id and source = 'online' and payout_status = 'awaiting_payout'
    and provider_payment_id = any(coalesce(p_payment_intent_ids, '{}'));
  get diagnostics v_matched = row_count;
  select count(*) into v_awaiting from public.fundraising_donations
   where org_id = p_org_id and source = 'online' and payout_status = 'awaiting_payout';
  perform public.fundraising_audit_for(p_org_id, 'organisation', p_org_id, 'payout_reconciled', null, null,
    jsonb_build_object('payout_id', p_payout_id, 'matched', v_matched, 'still_awaiting', v_awaiting), null, 'stripe');
  return jsonb_build_object('matched', v_matched, 'still_awaiting', v_awaiting);
end $$;
