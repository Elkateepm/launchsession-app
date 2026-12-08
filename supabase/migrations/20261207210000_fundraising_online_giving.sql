-- Fundraising online giving: donation checkouts, idempotent recording,
-- refunds/disputes/payout reconciliation, and an evolved public page RPC.
-- Public reads stay RPC-only; no anon policy touches campaigns or donations.

create table if not exists public.donation_checkouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  campaign_id uuid not null,
  stripe_account_id text not null,
  livemode boolean not null default false,
  checkout_session_id text not null unique,
  payment_intent_id text,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'open' check (status in ('open','paid','expired')),
  donor_payload jsonb not null default '{}'::jsonb,
  donation_id uuid references public.fundraising_donations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint donation_checkouts_campaign_org_fk
    foreign key (campaign_id, org_id) references public.fundraising_campaigns(id, org_id) on delete cascade
);
create index if not exists donation_checkouts_org_status_idx on public.donation_checkouts(org_id, status);
create index if not exists donation_checkouts_pi_idx on public.donation_checkouts(payment_intent_id);

alter table public.donation_checkouts enable row level security;
drop policy if exists "org donation checkouts admin read" on public.donation_checkouts;
create policy "org donation checkouts admin read" on public.donation_checkouts for select
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));
drop trigger if exists trg_org_write_lock on public.donation_checkouts;
create trigger trg_org_write_lock before insert or update or delete on public.donation_checkouts
  for each row execute function public.enforce_org_write_lock();

-- The public page: everything a supporter needs, nothing they should not see.
-- Card availability is computed here (plan + Connect + campaign switch) so
-- the page can never offer a checkout the server would refuse.
drop function if exists public.get_public_donation_page(text);
create or replace function public.get_public_donation_page(p_slug text)
returns jsonb language sql stable security definer set search_path to 'pg_catalog','public'
as $$
  select jsonb_build_object(
    'slug', l.slug,
    'suggested_amounts', l.suggested_amounts,
    'allow_custom_amount', l.allow_custom_amount,
    'campaign_name', c.name,
    'campaign_description', c.description,
    'campaign_image_url', c.image_url,
    'target_amount', c.target_amount,
    'raised', c.raised,
    'end_date', c.end_date,
    'restricted_fund_label', c.restricted_fund_label,
    'thank_you_message', c.thank_you_message,
    'bank_transfer_instructions', c.bank_transfer_instructions,
    'org_name', o.name,
    'org_logo_url', o.logo_url,
    'org_primary_color', o.primary_color,
    'org_contact_email', o.contact_email,
    'charity_number', o.charity_number,
    'card_available',
      c.allow_online_giving
      and coalesce(o.stripe_connect_charges_enabled, false)
      and (
        (o.plan = 'trial' and (o.trial_expires_at is null or o.trial_expires_at > now()))
        or exists (select 1 from public.plan_entitlements pe where pe.plan = o.plan and 'payments' = any(coalesce(pe.modules,'{}')))
        or 'payments' = any(coalesce(o.modules,'{}'))
      )
  )
  from public.fundraising_payment_links l
  join public.fundraising_campaigns c on c.id = l.campaign_id and c.org_id = l.org_id
  join public.organisations o on o.id = l.org_id
  where lower(l.slug) = lower(p_slug)
    and l.status = 'active'
    and c.public_status = 'public'
    and c.status in ('active','completed')
    and o.status <> 'suspended'
  limit 1;
$$;
revoke execute on function public.get_public_donation_page(text) from public;
grant execute on function public.get_public_donation_page(text) to anon, authenticated;

-- Returning-donor recognition for the public page. Deliberately thin: a first
-- name and whether a declaration is on file. The full address is never sent
-- to an unauthenticated browser; "use my saved details" is resolved
-- server-side at checkout.
create or replace function public.public_donor_prefill(p_slug text, p_email text)
returns jsonb language sql stable security definer set search_path to 'pg_catalog','public'
as $$
  select coalesce((
    select jsonb_build_object(
      'known', true,
      'first_name', s.first_name,
      'declaration_on_file', exists (
        select 1 from public.gift_aid_declarations g
         where g.supporter_id = s.id and g.org_id = s.org_id
           and g.cancelled_at is null and g.tax_statement_confirmed
           and g.scope in ('present_future','all')
           and (g.postcode is not null or g.country <> 'United Kingdom')
      )
    )
    from public.fundraising_payment_links l
    join public.fundraising_supporters s
      on s.org_id = l.org_id and lower(s.email) = lower(trim(p_email)) and s.merged_into_id is null
    where lower(l.slug) = lower(p_slug) and l.status = 'active'
    limit 1
  ), jsonb_build_object('known', false, 'declaration_on_file', false));
$$;
revoke execute on function public.public_donor_prefill(text, text) from public;
grant execute on function public.public_donor_prefill(text, text) to anon, authenticated;

-- Record a paid online donation exactly once. Called by the server (webhook
-- or polling fallback) with the service key; the checkout row is the
-- idempotency anchor, so a duplicate webhook returns the same donation.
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

  perform public.fundraising_audit('donation', v_donation, 'online_recorded', null, null,
    jsonb_build_object('amount', p_amount, 'fee', coalesce(p_fee, 0), 'checkout_session_id', p_checkout_session_id));

  return jsonb_build_object('donation_id', v_donation, 'duplicate', false,
    'supporter_id', v_supporter, 'gift_aid_ready', v_declaration is not null,
    'email', v_email, 'org_id', v_checkout.org_id, 'campaign_id', v_checkout.campaign_id);
end $$;
revoke execute on function public.record_online_donation(text, text, numeric, numeric) from public;
grant execute on function public.record_online_donation(text, text, numeric, numeric) to service_role;

-- Refunds and disputes land here from the server (admin action, webhook or
-- polling). Mirrors fundraising_correct_donation's accounting, with the
-- acting admin recorded for the audit trail.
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

  perform public.fundraising_audit('donation', p_donation_id, 'online_refund', p_reason,
    jsonb_build_object('refunded_amount', v_before.refunded_amount),
    jsonb_build_object('refunded_amount', v_new_refunded, 'provider_refund_id', p_provider_refund_id));

  return jsonb_build_object('donation_id', p_donation_id, 'duplicate', false, 'refunded_amount', v_new_refunded);
end $$;
revoke execute on function public.record_online_refund(uuid, numeric, text, uuid, text) from public;
grant execute on function public.record_online_refund(uuid, numeric, text, uuid, text) to service_role;

create or replace function public.record_online_dispute(
  p_payment_intent_id text, p_dispute_status text, p_dispute_id text default null
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_donation uuid;
begin
  update public.fundraising_donations set
    dispute_status = p_dispute_status, dispute_id = coalesce(p_dispute_id, dispute_id), updated_at = now()
  where provider_payment_id = p_payment_intent_id and source = 'online'
  returning id into v_donation;
  if v_donation is null then return jsonb_build_object('matched', false); end if;
  perform public.fundraising_audit('donation', v_donation, 'dispute_' || p_dispute_status, null, null,
    jsonb_build_object('dispute_id', p_dispute_id, 'payment_intent_id', p_payment_intent_id));
  return jsonb_build_object('matched', true, 'donation_id', v_donation);
end $$;
revoke execute on function public.record_online_dispute(text, text, text) from public;
grant execute on function public.record_online_dispute(text, text, text) to service_role;

-- Payout reconciliation: the server lists a payout's balance transactions
-- and hands the payment-intent ids here; matching donations flip to
-- reconciled and anything left awaiting is the mismatch report.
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
  perform public.fundraising_audit('organisation', p_org_id, 'payout_reconciled', null, null,
    jsonb_build_object('payout_id', p_payout_id, 'matched', v_matched, 'still_awaiting', v_awaiting));
  return jsonb_build_object('matched', v_matched, 'still_awaiting', v_awaiting);
end $$;
revoke execute on function public.reconcile_donation_payout(uuid, text, text[]) from public;
grant execute on function public.reconcile_donation_payout(uuid, text, text[]) to service_role;

-- Keep the legacy payment-account row in step with the fee Connect state so
-- older reads (and the public RPC's history) agree with organisations.
create unique index if not exists organisation_payment_accounts_org_provider_uidx
  on public.organisation_payment_accounts(org_id, provider);
create or replace function public.sync_donation_payment_account(p_org_id uuid)
returns void language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org public.organisations;
begin
  select * into v_org from public.organisations where id = p_org_id;
  if v_org.stripe_connect_account_id is null then
    delete from public.organisation_payment_accounts where org_id = p_org_id and provider = 'stripe';
    return;
  end if;
  insert into public.organisation_payment_accounts
    (org_id, provider, provider_account_id, status, payments_enabled, connected_at, updated_at)
  values (
    p_org_id, 'stripe', v_org.stripe_connect_account_id,
    case when v_org.stripe_connect_charges_enabled then 'connected' else 'onboarding' end,
    coalesce(v_org.stripe_connect_charges_enabled, false), now(), now()
  )
  on conflict (org_id, provider) do update set
    provider_account_id = excluded.provider_account_id,
    status = excluded.status,
    payments_enabled = excluded.payments_enabled,
    updated_at = now();
end $$;
revoke execute on function public.sync_donation_payment_account(uuid) from public;
grant execute on function public.sync_donation_payment_account(uuid) to service_role;
