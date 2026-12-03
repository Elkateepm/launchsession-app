-- Payments: pay links for families, card payments through each organisation's
-- own Stripe account (Connect, Standard accounts, direct charges), and fixes
-- found while redesigning the Payments tab.
--
-- LaunchSession's Stripe account is the platform. An organisation connects its
-- own Standard account from Office -> Payments; every card payment is a direct
-- charge on that account, so the money, Stripe's fee, refunds and disputes are
-- the organisation's, and no platform fee is taken. There is no webhook: the
-- server asks Stripe about open Checkout sessions when a family comes back from
-- Stripe, when a pay link opens, and when the Payments tab loads.

-- 1. The connected account lives on the organisation. Only the server (service
--    role, auth.uid() is null) may change it: an admin who could set it could
--    point their families' card payments at any Stripe account.
alter table public.organisations
  add column if not exists stripe_connect_account_id text,
  add column if not exists stripe_connect_livemode boolean,
  add column if not exists stripe_connect_charges_enabled boolean not null default false,
  add column if not exists stripe_connect_details_submitted boolean not null default false,
  add column if not exists stripe_connect_checked_at timestamptz;

create or replace function public.guard_organisation_stripe_connect()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
begin
  -- Service role (api/ server code) and migrations.
  if auth.uid() is null then
    return new;
  end if;
  if new.stripe_connect_account_id        is distinct from old.stripe_connect_account_id
  or new.stripe_connect_livemode          is distinct from old.stripe_connect_livemode
  or new.stripe_connect_charges_enabled   is distinct from old.stripe_connect_charges_enabled
  or new.stripe_connect_details_submitted is distinct from old.stripe_connect_details_submitted
  or new.stripe_connect_checked_at        is distinct from old.stripe_connect_checked_at
  then
    raise exception 'The connected Stripe account is set by LaunchSession when you connect it'
      using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.guard_organisation_stripe_connect() from public, anon, authenticated;

drop trigger if exists trg_guard_organisation_stripe_connect on public.organisations;
create trigger trg_guard_organisation_stripe_connect
  before update on public.organisations
  for each row execute function public.guard_organisation_stripe_connect();

-- 2. How families pay by bank transfer. Its own table, not organisations, so
--    only people who can see Payments can read it; families get it from the
--    server, and only on a valid pay link.
create table if not exists public.org_payment_settings (
  org_id uuid primary key references public.organisations(id) on delete cascade,
  bank_account_name text,
  bank_sort_code text,
  bank_account_number text,
  bank_reference_hint text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint org_payment_settings_sort_code check (bank_sort_code is null or bank_sort_code ~ '^[0-9]{2}-[0-9]{2}-[0-9]{2}$'),
  constraint org_payment_settings_account_number check (bank_account_number is null or bank_account_number ~ '^[0-9]{8}$')
);

alter table public.org_payment_settings enable row level security;

drop policy if exists "payments staff read bank details" on public.org_payment_settings;
create policy "payments staff read bank details" on public.org_payment_settings
  for select to authenticated
  using (org_id = public.get_my_org_id()
     and public.module_can_view('payments')
     and exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.role in ('owner', 'admin', 'staff')));

drop policy if exists "admins add bank details" on public.org_payment_settings;
create policy "admins add bank details" on public.org_payment_settings
  for insert to authenticated
  with check (org_id = public.get_my_org_id() and public.is_org_admin() and public.module_can_edit('payments'));

drop policy if exists "admins change bank details" on public.org_payment_settings;
create policy "admins change bank details" on public.org_payment_settings
  for update to authenticated
  using (org_id = public.get_my_org_id() and public.is_org_admin() and public.module_can_edit('payments'))
  with check (org_id = public.get_my_org_id() and public.is_org_admin() and public.module_can_edit('payments'));

revoke all on public.org_payment_settings from anon, authenticated;
grant select, insert, update on public.org_payment_settings to authenticated;

-- 3. Every charge gets an unguessable pay link token (two random UUIDs, no
--    dashes). Existing charges get one each when the column is added.
alter table public.payment_charges
  add column if not exists pay_token text not null
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

create unique index if not exists payment_charges_pay_token_key on public.payment_charges (pay_token);

-- 4. Card checkouts. Written only by the server; staff can read them.
create table if not exists public.payment_checkouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  charge_id uuid not null references public.payment_charges(id) on delete cascade,
  stripe_account_id text not null,
  livemode boolean not null default false,
  checkout_session_id text not null unique,
  amount numeric(10,2) not null check (amount > 0),
  status text not null default 'open' check (status in ('open', 'paid', 'expired')),
  payment_intent_id text,
  transaction_id uuid references public.payment_transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists payment_checkouts_open_idx on public.payment_checkouts (org_id, status) where status = 'open';
create index if not exists payment_checkouts_charge_idx on public.payment_checkouts (charge_id);

alter table public.payment_checkouts enable row level security;

drop policy if exists "payments staff read checkouts" on public.payment_checkouts;
create policy "payments staff read checkouts" on public.payment_checkouts
  for select to authenticated
  using (org_id = public.get_my_org_id()
     and public.module_can_view('payments')
     and exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.role in ('owner', 'admin', 'staff')));

revoke all on public.payment_checkouts from anon, authenticated;
grant select on public.payment_checkouts to authenticated;

-- Records a paid Checkout exactly once. Two callers reconciling the same
-- session at the same moment (the family's return and the Payments tab) both
-- reach here; the row lock makes the second one find it already paid.
create or replace function public.record_card_checkout(p_checkout_session_id text, p_payment_intent_id text, p_amount numeric)
returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v public.payment_checkouts;
  v_charge public.payment_charges;
  v_tx uuid;
begin
  select * into v from public.payment_checkouts where checkout_session_id = p_checkout_session_id for update;
  if not found then
    raise exception 'Unknown checkout %', p_checkout_session_id;
  end if;
  if v.status = 'paid' then
    return v.transaction_id;
  end if;
  select * into v_charge from public.payment_charges where id = v.charge_id;
  insert into public.payment_transactions (org_id, charge_id, child_id, amount, payment_method, payment_date, reference, notes, transaction_type, recorded_by)
  values (v.org_id, v.charge_id, v_charge.child_id, coalesce(p_amount, v.amount), 'card',
          (now() at time zone 'Europe/London')::date, p_payment_intent_id,
          'Paid online by card through Stripe', 'payment', null)
  returning id into v_tx;
  update public.payment_checkouts
     set status = 'paid', payment_intent_id = p_payment_intent_id, transaction_id = v_tx, completed_at = now()
   where id = v.id;
  return v_tx;
end $$;

revoke all on function public.record_card_checkout(text, text, numeric) from public, anon, authenticated;
grant execute on function public.record_card_checkout(text, text, numeric) to service_role;

-- 5. A payment belongs to its charge's organisation and child. Without this a
--    row could name one organisation and another's charge.
create or replace function public.payment_transaction_matches_charge()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_org uuid;
  v_child uuid;
begin
  select org_id, child_id into v_org, v_child from public.payment_charges where id = new.charge_id;
  if v_org is distinct from new.org_id or v_child is distinct from new.child_id then
    raise exception 'That payment does not match its charge' using errcode = '23514';
  end if;
  return new;
end $$;

revoke all on function public.payment_transaction_matches_charge() from public, anon, authenticated;

drop trigger if exists trg_payment_transaction_matches_charge on public.payment_transactions;
create trigger trg_payment_transaction_matches_charge
  before insert or update of org_id, charge_id, child_id on public.payment_transactions
  for each row execute function public.payment_transaction_matches_charge();

-- 6. Overdue by the UK calendar, not UTC: between midnight and 1am BST,
--    CURRENT_DATE is yesterday, so a charge due today showed as not yet due
--    and one due yesterday was not overdue. pay_token is added at the end so
--    the Payments tab can build a charge's link.
create or replace view public.payment_charge_balances
with (security_invoker = true) as
select pc.id,
    pc.org_id,
    pc.child_id,
    pc.session_id,
    pc.title,
    pc.description,
    pc.charge_type,
    pc.amount,
    pc.due_date,
    pc.status,
    pc.created_by,
    pc.created_at,
    pc.waived_by,
    pc.waived_at,
    pc.waiver_reason,
    (coalesce(paid.total_paid, 0::numeric))::numeric(10,2) as paid_amount,
    (greatest(pc.amount - coalesce(paid.total_paid, 0::numeric), 0::numeric))::numeric(10,2) as remaining,
    case
        when pc.status = 'waived' then 'waived'
        when (pc.amount - coalesce(paid.total_paid, 0::numeric)) <= 0::numeric then 'paid'
        when coalesce(paid.total_paid, 0::numeric) > 0::numeric and pc.due_date is not null and pc.due_date < (now() at time zone 'Europe/London')::date then 'overdue'
        when coalesce(paid.total_paid, 0::numeric) > 0::numeric then 'part_paid'
        when pc.due_date is not null and pc.due_date < (now() at time zone 'Europe/London')::date then 'overdue'
        else 'unpaid'
    end as computed_status,
    pc.pay_token
   from public.payment_charges pc
     left join (
       select payment_transactions.charge_id,
            sum(case when payment_transactions.transaction_type = 'refund' then - payment_transactions.amount else payment_transactions.amount end) as total_paid
           from public.payment_transactions
          group by payment_transactions.charge_id
     ) paid on paid.charge_id = pc.id;
