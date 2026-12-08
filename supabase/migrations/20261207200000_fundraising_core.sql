-- Fundraising v1 core (PR-A): access model, ledger foundations, Gift Aid.
--
-- The module was hibernated with donor rows readable by any org member who
-- passed the module gate, Gift Aid as a bare boolean, and a shared password
-- as the only extra lock. This migration makes donor data admin-only in the
-- database (not just in the UI), gives managers aggregates and the grants
-- pipeline without donor details, lets staff record event cash through one
-- insert-only RPC, and replaces the password with module access plus audited
-- step-up actions in the client.
--
-- Additive on live tables: new columns and tables only. The one destructive
-- step is dropping the fundraising password RPCs; the shipped gate fails
-- open when they error, and PR-A removes the gate from the client.

-- ── Organisation Gift Aid settings ─────────────────────────────────────────
-- Charity number/regulator already exist for the charity discount; HMRC
-- recognition is a separate status and is what Gift Aid claims depend on.
alter table public.organisations
  add column if not exists hmrc_recognised boolean not null default false,
  add column if not exists hmrc_reference text,
  add column if not exists hmrc_recognition_date date,
  add column if not exists gift_aid_wording_version text not null default '2026-12';

-- ── Supporters: address + consent ──────────────────────────────────────────
alter table public.fundraising_supporters
  add column if not exists address_line1 text,
  add column if not exists address_line2 text,
  add column if not exists city text,
  add column if not exists postcode text,
  add column if not exists country text not null default 'United Kingdom',
  add column if not exists email_consent_status text not null default 'unknown',
  add column if not exists marketing_consent_at timestamptz,
  add column if not exists marketing_consent_source text,
  add column if not exists do_not_contact boolean not null default false,
  add column if not exists external_ref text,
  add column if not exists merged_into_id uuid references public.fundraising_supporters(id) on delete set null;

alter table public.fundraising_supporters
  drop constraint if exists fundraising_supporters_email_consent_check;
alter table public.fundraising_supporters
  add constraint fundraising_supporters_email_consent_check
  check (email_consent_status in ('unknown','transactional_only','marketing','unsubscribed'));

-- ── Campaigns: public/restricted-fund fields ───────────────────────────────
alter table public.fundraising_campaigns
  add column if not exists public_status text not null default 'private',
  add column if not exists restricted_fund_label text,
  add column if not exists allow_online_giving boolean not null default false,
  add column if not exists bank_transfer_instructions text,
  add column if not exists thank_you_message text;

alter table public.fundraising_campaigns
  drop constraint if exists fundraising_campaigns_public_status_check;
alter table public.fundraising_campaigns
  add constraint fundraising_campaigns_public_status_check
  check (public_status in ('private','public'));

-- ── Gift Aid declarations ──────────────────────────────────────────────────
-- A declaration is evidence, so it snapshots the donor name and home address
-- as declared. Editing a supporter's address later must not rewrite what a
-- past claim relied on.
create table if not exists public.gift_aid_declarations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  supporter_id uuid not null,
  declaration_date date not null default (now() at time zone 'Europe/London')::date,
  wording_version text not null default '2026-12',
  scope text not null default 'present_future',
  source text not null default 'recorded',
  donor_name text not null,
  address_line1 text,
  address_line2 text,
  city text,
  postcode text,
  country text not null default 'United Kingdom',
  tax_statement_confirmed boolean not null default false,
  evidence_note text,
  cancelled_at timestamptz,
  cancelled_reason text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gift_aid_declarations_supporter_org_fk
    foreign key (supporter_id, org_id) references public.fundraising_supporters(id, org_id) on delete cascade,
  constraint gift_aid_declarations_scope_check
    check (scope in ('single','past','present_future','all')),
  constraint gift_aid_declarations_source_check
    check (source in ('online','paper','verbal','import','recorded'))
);
create index if not exists gift_aid_declarations_org_supporter_idx
  on public.gift_aid_declarations(org_id, supporter_id, cancelled_at);

-- ── Gift Aid claim batches ─────────────────────────────────────────────────
create table if not exists public.gift_aid_claim_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  reference text,
  status text not null default 'draft',
  period_start date,
  period_end date,
  donation_count integer not null default 0,
  total_amount numeric not null default 0,
  gift_aid_amount numeric not null default 0,
  schedule_snapshot jsonb not null default '[]'::jsonb,
  validation_errors jsonb not null default '[]'::jsonb,
  submitted_at timestamptz,
  submitted_by uuid,
  hmrc_reference text,
  hmrc_payment_amount numeric,
  hmrc_payment_date date,
  paid_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gift_aid_claim_batches_status_check
    check (status in ('draft','ready','submitted','paid','needs_attention','cancelled'))
);
create index if not exists gift_aid_claim_batches_org_status_idx
  on public.gift_aid_claim_batches(org_id, status, created_at desc);

-- ── Audit log ──────────────────────────────────────────────────────────────
-- Money edits, refunds, exports, claim submissions and payment setup changes
-- land here. Rows are written by security-definer RPCs only; there is no
-- direct insert policy, so a client cannot forge or skip an entry.
create table if not exists public.fundraising_audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  actor_id uuid,
  actor_role text,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  reason text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index if not exists fundraising_audit_log_org_created_idx
  on public.fundraising_audit_log(org_id, created_at desc);

-- ── Donations: source, fees, Gift Aid claim state, corrections ────────────
alter table public.fundraising_donations
  add column if not exists source text not null default 'manual',
  add column if not exists external_id text,
  add column if not exists import_batch_id uuid,
  add column if not exists fee_amount numeric not null default 0,
  add column if not exists net_amount numeric,
  add column if not exists payout_id text,
  add column if not exists payout_status text,
  add column if not exists gift_aid_declaration_id uuid references public.gift_aid_declarations(id) on delete set null,
  add column if not exists gift_aid_claim_status text not null default 'not_claimed',
  add column if not exists gift_aid_claim_batch_id uuid references public.gift_aid_claim_batches(id) on delete set null,
  add column if not exists gift_aid_claimed_at timestamptz,
  add column if not exists thank_you_sent_at timestamptz,
  add column if not exists thank_you_method text,
  add column if not exists receipt_sent_at timestamptz,
  add column if not exists corrected_by uuid,
  add column if not exists corrected_at timestamptz,
  add column if not exists correction_reason text,
  add column if not exists provider_refund_id text,
  add column if not exists provider_dispute_id text,
  add column if not exists dispute_status text;

alter table public.fundraising_donations
  drop constraint if exists fundraising_donations_source_check;
alter table public.fundraising_donations
  add constraint fundraising_donations_source_check
  check (source in ('manual','online','import'));
alter table public.fundraising_donations
  drop constraint if exists fundraising_donations_claim_status_check;
alter table public.fundraising_donations
  add constraint fundraising_donations_claim_status_check
  check (gift_aid_claim_status in ('not_claimed','in_batch','claimed','adjustment_needed'));

update public.fundraising_donations
   set net_amount = amount - refunded_amount - fee_amount
 where net_amount is null;

create unique index if not exists fundraising_donations_org_external_uidx
  on public.fundraising_donations(org_id, external_id) where external_id is not null;
create unique index if not exists fundraising_donations_provider_payment_uidx
  on public.fundraising_donations(payment_provider, provider_payment_id)
  where provider_payment_id is not null;
create index if not exists fundraising_donations_org_date_idx
  on public.fundraising_donations(org_id, donation_date desc);
create index if not exists fundraising_donations_org_claim_idx
  on public.fundraising_donations(org_id, gift_aid_claim_status) where gift_aid;

-- ── Capability model ───────────────────────────────────────────────────────
-- One definition the RLS policies, the RPCs and the client all read. The
-- module level (none/view/edit) is deliberately coarse, so fundraising maps
-- it to money capabilities by role:
--   owner/admin  everything
--   manager      view/edit -> aggregates + grants pipeline; edit adds
--                campaign management. Never donor details, exports or refunds.
--   staff        edit -> record event cash only (insert-only, via RPC).
--   volunteer/parent -> nothing.
create or replace function public.fundraising_my_role()
returns text language sql stable security definer set search_path to 'pg_catalog','public'
as $$ select role from public.user_profiles where id = auth.uid() $$;

create or replace function public.fundraising_capabilities()
returns jsonb language plpgsql stable security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_role text := public.fundraising_my_role();
  v_level text := public.module_access('fundraising');
  v_org uuid := public.get_my_org_id();
  v_admin boolean := v_role in ('owner','admin');
  v_manager boolean := v_role = 'manager';
  v_staff boolean := v_role = 'staff';
  v_online_plan boolean;
begin
  select coalesce((
    select (o.plan = 'trial' and (o.trial_expires_at is null or o.trial_expires_at > now()))
        or 'payments' = any(coalesce(pe.modules, '{}'))
        or 'payments' = any(coalesce(o.modules, '{}'))
    from public.organisations o
    left join public.plan_entitlements pe on pe.plan = o.plan
    where o.id = v_org
  ), false) into v_online_plan;

  return jsonb_build_object(
    'role', v_role,
    'level', v_level,
    'aggregates', v_admin or (v_manager and v_level <> 'none'),
    'campaigns_read', v_admin or (v_manager and v_level <> 'none') or (v_staff and v_level = 'edit'),
    'donor_details', v_admin,
    'record_donations', v_admin or (v_staff and v_level = 'edit'),
    'manage_campaigns', v_admin or (v_manager and v_level = 'edit'),
    'grants_read', v_admin or (v_manager and v_level <> 'none'),
    'manage_grants', v_admin or (v_manager and v_level = 'edit'),
    'export_gift_aid', v_admin,
    'payments_refunds', v_admin,
    'online_giving_plan', v_online_plan
  );
end $$;

create or replace function public.fundraising_can(p_capability text)
returns boolean language sql stable security definer set search_path to 'pg_catalog','public'
as $$ select coalesce((public.fundraising_capabilities() ->> p_capability)::boolean, false) $$;

-- Fundraising joins the sensitive set: staff get nothing by default, managers
-- get view (aggregates + grants) rather than the legacy blanket edit.
create or replace function public.module_access_legacy_default(p_role text, p_module text)
returns text language sql immutable set search_path to 'pg_catalog','public'
as $$
  select case
    when p_role in ('owner','admin') then 'edit'
    when p_module in ('hr','templates','settings','branding') then 'none'
    when p_module = 'fundraising' and p_role = 'manager' then 'view'
    when p_role = 'staff' and p_module in ('safeguarding','medical_alerts','payments','hr_sensitive','fundraising') then 'none'
    when p_role in ('manager','staff','volunteer','parent') then 'edit'
    else 'none'
  end;
$$;

-- Managers must not be able to hand out fundraising access either.
create or replace function public.enforce_module_grant_rules()
returns trigger language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_actor_role  text;
  v_actor_org   uuid;
  v_target_role text;
  v_target_org  uuid;
  v_row         public.module_access_grants;
  v_old_level   text;
begin
  v_row := coalesce(new, old);
  if current_setting('app.applying_invite_access', true) = 'on' then
    return v_row;
  end if;
  if auth.uid() is null then
    return v_row;
  end if;
  select role, org_id into v_actor_role, v_actor_org
    from public.user_profiles where id = auth.uid();
  if v_actor_role is null or v_actor_role not in ('owner','admin','manager') then
    raise exception 'Only administrators and managers can change module access';
  end if;
  if v_row.org_id is distinct from v_actor_org then
    raise exception 'Cannot change module access outside your organisation';
  end if;
  select role, org_id into v_target_role, v_target_org
    from public.user_profiles where id = v_row.user_id;
  if v_target_org is distinct from v_actor_org then
    raise exception 'That person is not a member of your organisation';
  end if;
  if v_target_role in ('owner','admin') then
    raise exception 'Administrators have access to every module and cannot be restricted';
  end if;
  if v_target_role in ('volunteer','parent') then
    raise exception 'Volunteers and parents use their own portal and are not governed by module access';
  end if;
  if v_actor_role = 'manager' then
    if v_row.module_key in ('safeguarding','medical_alerts','payments','hr','hr_sensitive','fundraising') then
      raise exception 'Only an administrator can change access to sensitive information';
    end if;
    if v_row.user_id = auth.uid() then
      raise exception 'You cannot change your own module access';
    end if;
    if v_target_role = 'manager' then
      raise exception 'Only administrators can change a manager''s module access';
    end if;
    if tg_op <> 'DELETE'
       and public.module_level_rank(new.level)
           > public.module_level_rank(public.module_access(new.module_key)) then
      raise exception 'You cannot grant a higher level of access than you have yourself';
    end if;
  end if;
  if tg_op = 'UPDATE' then v_old_level := old.level; end if;
  insert into public.module_access_audit (org_id, actor_id, target_user, module_key, old_level, new_level, action)
  values (v_row.org_id, auth.uid(), v_row.user_id, v_row.module_key,
          v_old_level, case when tg_op = 'DELETE' then null else new.level end, tg_op);
  return v_row;
end;
$$;

-- Fundraising is in the Platform plan, so every org type gets it suggested.
create or replace function public.default_modules_for_org_type(p_type text)
returns text[] language sql immutable set search_path to 'pg_catalog'
as $$
  select case lower(coalesce(p_type,''))
    when 'charity' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','case_management','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','hr','parent_portal','events_trips']
    when 'sports_club' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','risk_assessments','medical_alerts',
      'reports','payments','fundraising','parent_portal','resource_booking','events_trips','hr']
    when 'community_centre' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','resource_booking','events_trips','hr']
    when 'after_school' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','risk_assessments','medical_alerts',
      'reports','payments','fundraising','parent_portal','hr']
    when 'youth_club' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','case_management','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','mentoring','events_trips','hr']
    when 'faith_community' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','risk_assessments','medical_alerts',
      'reports','fundraising','events_trips','parent_portal']
    when 'holiday_club' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','risk_assessments','medical_alerts',
      'reports','payments','fundraising','parent_portal','events_trips','resource_booking','hr']
    when 'mentoring' then array[
      'calendar','planner','registers','volunteers','messaging',
      'safeguarding','forms','case_management','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','mentoring','hr']
    when 'education' then array[
      'calendar','planner','registers','messaging','gallery',
      'safeguarding','forms','case_management','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','parent_portal','resource_booking','hr']
    when 'local_authority' then array[
      'calendar','planner','registers','volunteers','messaging',
      'safeguarding','forms','case_management','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','resource_booking','hr']
    when 'social_enterprise' then array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','payments','hr']
    else array[
      'calendar','planner','registers','volunteers','messaging','gallery',
      'safeguarding','forms','case_management','risk_assessments','medical_alerts',
      'reports','impact_outcomes','fundraising','hr','payments',
      'resource_booking','events_trips','parent_portal','mentoring']
  end;
$$;

-- Organisations whose plan already includes fundraising get it in their
-- suggested set, so the nav can show it without a settings visit.
update public.organisations o
   set modules = array_append(coalesce(o.modules, '{}'), 'fundraising')
 where not ('fundraising' = any(coalesce(o.modules, '{}')))
   and exists (
     select 1 from public.plan_entitlements pe
      where pe.plan = o.plan and 'fundraising' = any(pe.modules)
   );

-- ── Audit helper ───────────────────────────────────────────────────────────
create or replace function public.fundraising_audit(
  p_entity_type text, p_entity_id uuid, p_action text,
  p_reason text default null, p_before jsonb default null, p_after jsonb default null
) returns void language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
begin
  insert into public.fundraising_audit_log
    (org_id, actor_id, actor_role, entity_type, entity_id, action, reason, before, after)
  values
    (public.get_my_org_id(), auth.uid(), public.fundraising_my_role(),
     p_entity_type, p_entity_id, p_action, p_reason, p_before, p_after);
end $$;

create or replace function public.log_fundraising_action(
  p_action text, p_entity_type text, p_entity_id uuid,
  p_reason text default null, p_after jsonb default null
) returns void language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can record fundraising actions';
  end if;
  perform public.fundraising_audit(p_entity_type, p_entity_id, p_action, p_reason, null, p_after);
end $$;

-- ── Aggregates (manager-safe: no donor rows ever leave this function) ─────
create or replace function public.fundraising_aggregates()
returns jsonb language plpgsql stable security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_today date := (now() at time zone 'Europe/London')::date;
  v_result jsonb;
begin
  if not public.fundraising_can('aggregates') then
    raise exception 'You do not have access to fundraising totals';
  end if;

  with counted as (
    select d.*, (d.amount - d.refunded_amount) as net
      from public.fundraising_donations d
     where d.org_id = v_org
       and d.status in ('paid','recorded','partially_refunded')
  ),
  ready as (
    select c.* from counted c
     join public.gift_aid_declarations g on g.id = c.gift_aid_declaration_id
    where c.gift_aid and g.cancelled_at is null and g.tax_statement_confirmed
      and (g.postcode is not null or g.country <> 'United Kingdom')
      and c.gift_aid_claim_status = 'not_claimed'
  )
  select jsonb_build_object(
    'total', coalesce((select sum(net) from counted), 0),
    'this_month', coalesce((select sum(net) from counted where donation_date >= date_trunc('month', v_today)::date), 0),
    'this_year', coalesce((select sum(net) from counted where extract(year from donation_date) = extract(year from v_today)), 0),
    'donation_count', (select count(*) from counted),
    'average', coalesce((select round(avg(net), 2) from counted), 0),
    'gift_aid_ready', jsonb_build_object(
      'count', (select count(*) from ready),
      'amount', coalesce((select sum(net) from ready), 0),
      'reclaim', coalesce((select sum(round(net * 0.25, 2)) from ready), 0)
    ),
    'gift_aid_missing', (
      select count(*) from counted c
       where c.gift_aid and c.gift_aid_claim_status = 'not_claimed'
         and not exists (select 1 from ready r where r.id = c.id)
    ),
    'unthanked_count', (
      select count(*) from counted c
       join public.fundraising_supporters s on s.id = c.supporter_id
      where c.thank_you_sent_at is null and s.email is not null and not s.do_not_contact
    ),
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'campaign_id', c.id,
        'donation_count', (select count(*) from counted d where d.campaign_id = c.id),
        'last_donation_at', (select max(d.created_at) from counted d where d.campaign_id = c.id),
        'gift_aid_ready_amount', coalesce((select sum(r.net) from ready r where r.campaign_id = c.id), 0),
        'unthanked_count', (select count(*) from counted d
          join public.fundraising_supporters s on s.id = d.supporter_id
          where d.campaign_id = c.id and d.thank_you_sent_at is null and s.email is not null and not s.do_not_contact)
      ) order by c.created_at desc)
      from public.fundraising_campaigns c where c.org_id = v_org
    ), '[]'::jsonb),
    'recent_activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'amount', d.net, 'campaign_id', d.campaign_id,
        'date', d.donation_date, 'gift_aid', d.gift_aid
      ) order by d.created_at desc)
      from (select * from counted order by created_at desc limit 6) d
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- ── Record a donation (admins + staff cash recorders) ─────────────────────
create or replace function public.record_fundraising_donation(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_role text := public.fundraising_my_role();
  v_campaign uuid := (p->>'campaign_id')::uuid;
  v_amount numeric := (p->>'amount')::numeric;
  v_method text := coalesce(p->>'payment_method', 'cash');
  v_mode text := coalesce(p->>'supporter_mode', 'new');
  v_supporter uuid;
  v_declaration uuid;
  v_anonymous boolean := v_mode = 'anonymous';
  v_gift_aid boolean := coalesce((p->>'gift_aid')::boolean, false) and not v_anonymous;
  v_name text := nullif(trim(coalesce(p->>'donor_name','')), '');
  v_email text := nullif(lower(trim(coalesce(p->>'email',''))), '');
  v_date date := coalesce((p->>'donation_date')::date, (now() at time zone 'Europe/London')::date);
  v_donation uuid;
  v_decl jsonb := coalesce(p->'declaration', '{}'::jsonb);
  v_has_declaration_payload boolean;
begin
  if not public.fundraising_can('record_donations') then
    raise exception 'You do not have access to record donations';
  end if;
  if v_campaign is null or not exists (
    select 1 from public.fundraising_campaigns c where c.id = v_campaign and c.org_id = v_org
  ) then
    raise exception 'Choose a campaign in your organisation';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Enter an amount above zero';
  end if;
  -- Staff record event cash: offline methods only, no backdating beyond a
  -- year, and no reading the ledger back. Card money arrives via checkout.
  if v_role = 'staff' then
    if v_method not in ('cash','bank_transfer','cheque','other') then
      raise exception 'Staff recording is for cash, transfers and cheques taken at events';
    end if;
    if v_date < (now() at time zone 'Europe/London')::date - interval '1 year' then
      raise exception 'That date is too far in the past for event recording';
    end if;
  end if;
  if v_date > (now() at time zone 'Europe/London')::date then
    raise exception 'A donation cannot be dated in the future';
  end if;

  if not v_anonymous then
    if v_mode = 'existing' then
      v_supporter := (p->>'supporter_id')::uuid;
      if v_supporter is null or not exists (
        select 1 from public.fundraising_supporters s where s.id = v_supporter and s.org_id = v_org
      ) then
        raise exception 'Choose a supporter, or switch to New or Anonymous';
      end if;
    else
      if v_email is not null then
        select s.id into v_supporter
          from public.fundraising_supporters s
         where s.org_id = v_org and lower(s.email) = v_email and s.merged_into_id is null
         limit 1;
      end if;
      if v_supporter is null then
        insert into public.fundraising_supporters
          (org_id, first_name, last_name, email, phone, address_line1, address_line2, city, postcode, country)
        values (
          v_org,
          nullif(split_part(coalesce(v_name,''), ' ', 1), ''),
          nullif(trim(substr(coalesce(v_name,''), length(split_part(coalesce(v_name,''), ' ', 1)) + 1)), ''),
          v_email,
          nullif(trim(coalesce(p->>'phone','')), ''),
          nullif(trim(coalesce(p->>'address_line1','')), ''),
          nullif(trim(coalesce(p->>'address_line2','')), ''),
          nullif(trim(coalesce(p->>'city','')), ''),
          nullif(upper(trim(coalesce(p->>'postcode',''))), ''),
          coalesce(nullif(trim(coalesce(p->>'country','')), ''), 'United Kingdom')
        ) returning id into v_supporter;
      else
        update public.fundraising_supporters s set
          address_line1 = coalesce(nullif(trim(coalesce(p->>'address_line1','')), ''), s.address_line1),
          address_line2 = coalesce(nullif(trim(coalesce(p->>'address_line2','')), ''), s.address_line2),
          city = coalesce(nullif(trim(coalesce(p->>'city','')), ''), s.city),
          postcode = coalesce(nullif(upper(trim(coalesce(p->>'postcode',''))), ''), s.postcode),
          country = coalesce(nullif(trim(coalesce(p->>'country','')), ''), s.country),
          updated_at = now()
        where s.id = v_supporter;
      end if;
    end if;
  end if;

  if v_gift_aid and v_supporter is not null then
    -- Reuse a live declaration whose scope covers future gifts.
    select g.id into v_declaration
      from public.gift_aid_declarations g
     where g.supporter_id = v_supporter and g.org_id = v_org
       and g.cancelled_at is null and g.tax_statement_confirmed
       and g.scope in ('present_future','all')
     order by g.declaration_date desc limit 1;

    v_has_declaration_payload :=
      coalesce((v_decl->>'tax_confirmed')::boolean, false)
      and nullif(trim(coalesce(p->>'address_line1','')), '') is not null
      and (nullif(trim(coalesce(p->>'postcode','')), '') is not null
           or coalesce(nullif(trim(coalesce(p->>'country','')), ''), 'United Kingdom') <> 'United Kingdom')
      and v_name is not null;

    if v_declaration is null and v_has_declaration_payload then
      insert into public.gift_aid_declarations
        (org_id, supporter_id, declaration_date, wording_version, scope, source,
         donor_name, address_line1, address_line2, city, postcode, country,
         tax_statement_confirmed, evidence_note, created_by)
      values (
        v_org, v_supporter,
        coalesce((v_decl->>'declaration_date')::date, v_date),
        coalesce(nullif(v_decl->>'wording_version',''), '2026-12'),
        coalesce(nullif(v_decl->>'scope',''), 'present_future'),
        coalesce(nullif(v_decl->>'source',''), 'recorded'),
        v_name,
        nullif(trim(coalesce(p->>'address_line1','')), ''),
        nullif(trim(coalesce(p->>'address_line2','')), ''),
        nullif(trim(coalesce(p->>'city','')), ''),
        nullif(upper(trim(coalesce(p->>'postcode',''))), ''),
        coalesce(nullif(trim(coalesce(p->>'country','')), ''), 'United Kingdom'),
        true,
        nullif(trim(coalesce(v_decl->>'evidence_note','')), ''),
        auth.uid()
      ) returning id into v_declaration;
    end if;

    if v_declaration is not null then
      update public.fundraising_supporters
         set gift_aid_status = 'declaration_held', updated_at = now()
       where id = v_supporter and gift_aid_status <> 'declaration_held';
    end if;
  end if;

  insert into public.fundraising_donations
    (org_id, campaign_id, supporter_id, donor_name, amount, currency, payment_method,
     status, gift_aid, anonymous, reference, notes, message, donation_date,
     source, gift_aid_declaration_id, net_amount, created_by)
  values (
    v_org, v_campaign, v_supporter,
    case when v_anonymous then 'Anonymous' else coalesce(v_name, 'Anonymous') end,
    v_amount, 'GBP', v_method, 'recorded', v_gift_aid, v_anonymous,
    nullif(trim(coalesce(p->>'reference','')), ''),
    nullif(trim(coalesce(p->>'notes','')), ''),
    nullif(trim(coalesce(p->>'message','')), ''),
    v_date, 'manual', v_declaration, v_amount, auth.uid()
  ) returning id into v_donation;

  perform public.fundraising_audit('donation', v_donation, 'recorded',
    null, null, jsonb_build_object('amount', v_amount, 'campaign_id', v_campaign,
      'method', v_method, 'gift_aid', v_gift_aid, 'declaration_linked', v_declaration is not null));

  return jsonb_build_object(
    'donation_id', v_donation,
    'supporter_id', v_supporter,
    'declaration_id', v_declaration,
    'gift_aid_ready', v_declaration is not null,
    'campaign_raised', (select raised from public.fundraising_campaigns where id = v_campaign)
  );
end $$;

-- ── Refund / correction (admin only, reason required, audited) ────────────
create or replace function public.fundraising_correct_donation(
  p_donation_id uuid, p_action text, p_reason text,
  p_amount numeric default null, p_campaign_id uuid default null
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_before public.fundraising_donations;
  v_after public.fundraising_donations;
  v_new_refunded numeric;
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can refund or correct donations';
  end if;
  if nullif(trim(coalesce(p_reason,'')), '') is null then
    raise exception 'A reason is required so the audit trail explains this change';
  end if;
  select * into v_before from public.fundraising_donations
   where id = p_donation_id and org_id = v_org for update;
  if not found then raise exception 'Donation not found'; end if;

  if p_action = 'refund' then
    if p_amount is null or p_amount <= 0 then raise exception 'Enter the refund amount'; end if;
    v_new_refunded := v_before.refunded_amount + p_amount;
    if v_new_refunded > v_before.amount then
      raise exception 'That refund is more than the donation';
    end if;
    update public.fundraising_donations set
      refunded_amount = v_new_refunded,
      status = case when v_new_refunded >= v_before.amount then 'refunded' else 'partially_refunded' end,
      net_amount = amount - v_new_refunded - fee_amount,
      corrected_by = auth.uid(), corrected_at = now(), correction_reason = p_reason,
      updated_at = now()
    where id = p_donation_id;
  elsif p_action = 'correct_amount' then
    if p_amount is null or p_amount <= 0 then raise exception 'Enter the corrected amount'; end if;
    if p_amount < v_before.refunded_amount then
      raise exception 'The corrected amount cannot be below what was refunded';
    end if;
    update public.fundraising_donations set
      amount = p_amount,
      net_amount = p_amount - refunded_amount - fee_amount,
      corrected_by = auth.uid(), corrected_at = now(), correction_reason = p_reason,
      updated_at = now()
    where id = p_donation_id;
  elsif p_action = 'move_campaign' then
    if p_campaign_id is null or not exists (
      select 1 from public.fundraising_campaigns c where c.id = p_campaign_id and c.org_id = v_org
    ) then raise exception 'Choose a campaign in your organisation'; end if;
    update public.fundraising_donations set
      campaign_id = p_campaign_id,
      corrected_by = auth.uid(), corrected_at = now(), correction_reason = p_reason,
      updated_at = now()
    where id = p_donation_id;
  elsif p_action = 'void' then
    update public.fundraising_donations set
      status = 'cancelled',
      corrected_by = auth.uid(), corrected_at = now(), correction_reason = p_reason,
      updated_at = now()
    where id = p_donation_id;
  else
    raise exception 'Unknown correction action';
  end if;

  -- A claimed donation that changes leaves the claim wrong; flag both the
  -- donation and its batch rather than quietly rewriting history.
  if v_before.gift_aid_claim_status = 'claimed' then
    update public.fundraising_donations
       set gift_aid_claim_status = 'adjustment_needed'
     where id = p_donation_id;
    update public.gift_aid_claim_batches
       set status = 'needs_attention', updated_at = now()
     where id = v_before.gift_aid_claim_batch_id and status in ('submitted','paid');
  end if;

  select * into v_after from public.fundraising_donations where id = p_donation_id;
  perform public.fundraising_audit('donation', p_donation_id, p_action, p_reason,
    jsonb_build_object('amount', v_before.amount, 'refunded_amount', v_before.refunded_amount,
      'status', v_before.status, 'campaign_id', v_before.campaign_id),
    jsonb_build_object('amount', v_after.amount, 'refunded_amount', v_after.refunded_amount,
      'status', v_after.status, 'campaign_id', v_after.campaign_id));

  return jsonb_build_object('donation_id', p_donation_id, 'status', v_after.status,
    'amount', v_after.amount, 'refunded_amount', v_after.refunded_amount);
end $$;

-- ── Gift Aid claim workflow ────────────────────────────────────────────────
create or replace function public.create_gift_aid_batch(
  p_period_start date default null, p_period_end date default null
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch uuid;
  v_rows jsonb;
  v_count integer;
  v_total numeric;
  v_reclaim numeric;
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can build a Gift Aid claim';
  end if;

  with ready as (
    select d.id, d.donation_date, (d.amount - d.refunded_amount) as net,
           g.donor_name, g.address_line1, g.address_line2, g.city, g.postcode, g.country,
           g.declaration_date
      from public.fundraising_donations d
      join public.gift_aid_declarations g on g.id = d.gift_aid_declaration_id
     where d.org_id = v_org and d.gift_aid
       and d.status in ('paid','recorded','partially_refunded')
       and d.gift_aid_claim_status = 'not_claimed'
       and g.cancelled_at is null and g.tax_statement_confirmed
       and (g.postcode is not null or g.country <> 'United Kingdom')
       and (p_period_start is null or d.donation_date >= p_period_start)
       and (p_period_end is null or d.donation_date <= p_period_end)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'donation_id', id, 'donor_name', donor_name,
           'address_line1', address_line1, 'address_line2', address_line2,
           'city', city, 'postcode', postcode, 'country', country,
           'donation_date', donation_date, 'amount', net,
           'gift_aid', round(net * 0.25, 2), 'declaration_date', declaration_date
         ) order by donation_date, donor_name), '[]'::jsonb),
         count(*), coalesce(sum(net), 0), coalesce(sum(round(net * 0.25, 2)), 0)
    into v_rows, v_count, v_total, v_reclaim
    from ready;

  if v_count = 0 then
    raise exception 'No Gift Aid donations are ready to claim in that period';
  end if;

  insert into public.gift_aid_claim_batches
    (org_id, status, period_start, period_end, donation_count, total_amount,
     gift_aid_amount, schedule_snapshot, created_by)
  values (v_org, 'draft', p_period_start, p_period_end, v_count, v_total, v_reclaim, v_rows, auth.uid())
  returning id into v_batch;

  update public.fundraising_donations d
     set gift_aid_claim_status = 'in_batch', gift_aid_claim_batch_id = v_batch, updated_at = now()
   where d.id in (select (r->>'donation_id')::uuid from jsonb_array_elements(v_rows) r);

  perform public.fundraising_audit('gift_aid_batch', v_batch, 'created', null, null,
    jsonb_build_object('donation_count', v_count, 'total_amount', v_total, 'gift_aid_amount', v_reclaim));

  return jsonb_build_object('batch_id', v_batch, 'donation_count', v_count,
    'total_amount', v_total, 'gift_aid_amount', v_reclaim);
end $$;

create or replace function public.validate_gift_aid_batch(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch public.gift_aid_claim_batches;
  v_orgrow public.organisations;
  v_errors jsonb := '[]'::jsonb;
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can validate a Gift Aid claim';
  end if;
  select * into v_batch from public.gift_aid_claim_batches
   where id = p_batch_id and org_id = v_org for update;
  if not found then raise exception 'Claim batch not found'; end if;
  select * into v_orgrow from public.organisations where id = v_org;

  if not coalesce(v_orgrow.hmrc_recognised, false) then
    v_errors := v_errors || jsonb_build_object('code','hmrc_not_recognised',
      'message','HMRC recognition is not recorded for this organisation. Gift Aid can only be claimed by an HMRC-recognised charity or CASC.');
  end if;
  if nullif(trim(coalesce(v_orgrow.charity_number,'')), '') is null then
    v_errors := v_errors || jsonb_build_object('code','charity_number_missing',
      'message','No charity number is recorded. Add it in Settings so the claim can identify the charity.');
  end if;
  if v_batch.donation_count = 0 then
    v_errors := v_errors || jsonb_build_object('code','empty_batch',
      'message','This batch has no donations.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_batch.schedule_snapshot) r
     where nullif(r->>'postcode','') is null
       and coalesce(nullif(r->>'country',''), 'United Kingdom') = 'United Kingdom'
  ) then
    v_errors := v_errors || jsonb_build_object('code','postcode_missing',
      'message','A donor in this batch has no postcode. HMRC needs the donor''s full home address including postcode.');
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_batch.schedule_snapshot) r
     where (r->>'donation_date')::date < v_today - interval '5 years'
  ) then
    v_errors := v_errors || jsonb_build_object('code','donation_too_old',
      'message','A donation in this batch is over five years old. Claims must be made within four years of the end of the financial period the donation was received in.');
  end if;
  if exists (
    select 1 from public.fundraising_donations d
     where d.gift_aid_claim_batch_id = p_batch_id and d.gift_aid_claim_status = 'adjustment_needed'
  ) then
    v_errors := v_errors || jsonb_build_object('code','adjustment_needed',
      'message','A donation in this batch changed after it was claimed. Rebuild the batch before submitting.');
  end if;

  update public.gift_aid_claim_batches set
    validation_errors = v_errors,
    status = case when jsonb_array_length(v_errors) = 0 then 'ready' else 'draft' end,
    updated_at = now()
  where id = p_batch_id;

  perform public.fundraising_audit('gift_aid_batch', p_batch_id, 'validated', null, null,
    jsonb_build_object('errors', v_errors));

  return jsonb_build_object('batch_id', p_batch_id, 'errors', v_errors,
    'status', case when jsonb_array_length(v_errors) = 0 then 'ready' else 'draft' end);
end $$;

create or replace function public.submit_gift_aid_batch(p_batch_id uuid, p_hmrc_reference text default null)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch public.gift_aid_claim_batches;
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can submit a Gift Aid claim';
  end if;
  select * into v_batch from public.gift_aid_claim_batches
   where id = p_batch_id and org_id = v_org for update;
  if not found then raise exception 'Claim batch not found'; end if;
  if v_batch.status <> 'ready' then
    raise exception 'Validate the batch and clear its blockers before submitting';
  end if;

  update public.gift_aid_claim_batches set
    status = 'submitted', submitted_at = now(), submitted_by = auth.uid(),
    hmrc_reference = nullif(trim(coalesce(p_hmrc_reference,'')), ''), updated_at = now()
  where id = p_batch_id;

  update public.fundraising_donations set
    gift_aid_claim_status = 'claimed', gift_aid_claimed_at = now(), updated_at = now()
  where gift_aid_claim_batch_id = p_batch_id;

  perform public.fundraising_audit('gift_aid_batch', p_batch_id, 'submitted',
    nullif(trim(coalesce(p_hmrc_reference,'')), ''), null,
    jsonb_build_object('gift_aid_amount', v_batch.gift_aid_amount, 'donation_count', v_batch.donation_count));

  return jsonb_build_object('batch_id', p_batch_id, 'status', 'submitted');
end $$;

create or replace function public.record_hmrc_payment(
  p_batch_id uuid, p_amount numeric, p_date date, p_reference text default null
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch public.gift_aid_claim_batches;
  v_matches boolean;
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can record an HMRC payment';
  end if;
  select * into v_batch from public.gift_aid_claim_batches
   where id = p_batch_id and org_id = v_org for update;
  if not found then raise exception 'Claim batch not found'; end if;
  if v_batch.status not in ('submitted','needs_attention') then
    raise exception 'Only a submitted claim can receive an HMRC payment';
  end if;
  v_matches := abs(coalesce(p_amount,0) - v_batch.gift_aid_amount) <= 0.01;

  update public.gift_aid_claim_batches set
    hmrc_payment_amount = p_amount,
    hmrc_payment_date = p_date,
    hmrc_reference = coalesce(nullif(trim(coalesce(p_reference,'')), ''), hmrc_reference),
    status = case when v_matches then 'paid' else 'needs_attention' end,
    paid_at = case when v_matches then now() else paid_at end,
    validation_errors = case when v_matches then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
      'code','payment_variance',
      'message','HMRC paid a different amount than claimed. Check the remittance advice before closing this batch.')) end,
    updated_at = now()
  where id = p_batch_id;

  perform public.fundraising_audit('gift_aid_batch', p_batch_id, 'hmrc_payment_recorded',
    nullif(trim(coalesce(p_reference,'')), ''), null,
    jsonb_build_object('amount', p_amount, 'expected', v_batch.gift_aid_amount, 'matches', v_matches));

  return jsonb_build_object('batch_id', p_batch_id, 'matches', v_matches,
    'status', case when v_matches then 'paid' else 'needs_attention' end);
end $$;

create or replace function public.cancel_gift_aid_batch(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch public.gift_aid_claim_batches;
begin
  if not public.is_org_admin() then
    raise exception 'Only an administrator can cancel a Gift Aid batch';
  end if;
  select * into v_batch from public.gift_aid_claim_batches
   where id = p_batch_id and org_id = v_org for update;
  if not found then raise exception 'Claim batch not found'; end if;
  if v_batch.status in ('submitted','paid') then
    raise exception 'A submitted claim cannot be cancelled here; contact HMRC to amend it';
  end if;
  update public.fundraising_donations set
    gift_aid_claim_status = 'not_claimed', gift_aid_claim_batch_id = null, updated_at = now()
  where gift_aid_claim_batch_id = p_batch_id;
  update public.gift_aid_claim_batches set status = 'cancelled', updated_at = now()
   where id = p_batch_id;
  perform public.fundraising_audit('gift_aid_batch', p_batch_id, 'cancelled', null, null, null);
  return jsonb_build_object('batch_id', p_batch_id, 'status', 'cancelled');
end $$;

-- ── RLS ────────────────────────────────────────────────────────────────────
alter table public.gift_aid_declarations enable row level security;
alter table public.gift_aid_claim_batches enable row level security;
alter table public.fundraising_audit_log enable row level security;

-- Restrictive gates matching the established pattern on the existing tables.
do $$
declare t text;
begin
  foreach t in array array['gift_aid_declarations','gift_aid_claim_batches','fundraising_audit_log']
  loop
    execute format('drop policy if exists member_access on public.%I', t);
    execute format('create policy member_access on public.%I as restrictive for all to authenticated using ((select public.member_access_ok())) with check ((select public.member_access_ok()))', t);
    execute format('drop policy if exists "module gate: fundraising (read)" on public.%I', t);
    execute format('create policy "module gate: fundraising (read)" on public.%I as restrictive for select to authenticated using ((select public.module_can_view(''fundraising'')))', t);
    execute format('drop policy if exists "module gate: fundraising (insert)" on public.%I', t);
    execute format('create policy "module gate: fundraising (insert)" on public.%I as restrictive for insert to authenticated with check ((select public.module_can_edit(''fundraising'')))', t);
    execute format('drop policy if exists "module gate: fundraising (update)" on public.%I', t);
    execute format('create policy "module gate: fundraising (update)" on public.%I as restrictive for update to authenticated using ((select public.module_can_edit(''fundraising''))) with check ((select public.module_can_edit(''fundraising'')))', t);
    execute format('drop policy if exists "module gate: fundraising (delete)" on public.%I', t);
    execute format('create policy "module gate: fundraising (delete)" on public.%I as restrictive for delete to authenticated using ((select public.module_can_edit(''fundraising'')))', t);
    execute format('drop trigger if exists trg_org_write_lock on public.%I', t);
    execute format('create trigger trg_org_write_lock before insert or update or delete on public.%I for each row execute function public.enforce_org_write_lock()', t);
  end loop;
end $$;

-- Donor-detail tables: admins only. RPCs above are the only write path for
-- everyone else, and they check capabilities themselves.
drop policy if exists "org donations read" on public.fundraising_donations;
create policy "org donations read" on public.fundraising_donations for select
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));

drop policy if exists "org supporters read" on public.fundraising_supporters;
create policy "org supporters read" on public.fundraising_supporters for select
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));

create policy "org declarations admin" on public.gift_aid_declarations for all
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()))
  with check (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));

create policy "org claim batches admin" on public.gift_aid_claim_batches for all
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()))
  with check (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));

create policy "org audit read" on public.fundraising_audit_log for select
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));

-- Campaigns carry no donor PII: aggregates and cash recorders may read them;
-- admins and editing managers may manage them.
drop policy if exists "org fundraising read" on public.fundraising_campaigns;
create policy "org fundraising read" on public.fundraising_campaigns for select
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('campaigns_read')));
drop policy if exists "org fundraising write" on public.fundraising_campaigns;
create policy "org fundraising write" on public.fundraising_campaigns for insert
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_campaigns')));
drop policy if exists "org fundraising update" on public.fundraising_campaigns;
create policy "org fundraising update" on public.fundraising_campaigns for update
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_campaigns')))
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_campaigns')));
drop policy if exists "org fundraising delete" on public.fundraising_campaigns;
create policy "org fundraising delete" on public.fundraising_campaigns for delete
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));

-- Payment links: readable with campaigns, changed by admins (PR-B builds on this).
drop policy if exists "org paylinks read" on public.fundraising_payment_links;
create policy "org paylinks read" on public.fundraising_payment_links for select
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('campaigns_read')));

-- Grants pipeline: managers read with view, write with edit; staff none.
drop policy if exists "org grant applications access" on public.grant_applications;
create policy "org grant applications read" on public.grant_applications for select
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('grants_read')));
create policy "org grant applications write" on public.grant_applications for insert
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));
create policy "org grant applications update" on public.grant_applications for update
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')))
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));
create policy "org grant applications delete" on public.grant_applications for delete
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));

drop policy if exists "org grant saves access" on public.grant_saves;
create policy "org grant saves read" on public.grant_saves for select
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('grants_read')));
create policy "org grant saves write" on public.grant_saves for insert
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));
create policy "org grant saves delete" on public.grant_saves for delete
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));

drop policy if exists "org fundraising documents read" on public.fundraising_documents;
create policy "org fundraising documents read" on public.fundraising_documents for select
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('grants_read')));
drop policy if exists "org fundraising documents write" on public.fundraising_documents;
create policy "org fundraising documents write" on public.fundraising_documents for insert
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));
drop policy if exists "org fundraising documents update" on public.fundraising_documents;
create policy "org fundraising documents update" on public.fundraising_documents for update
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')))
  with check (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));
drop policy if exists "org fundraising documents delete" on public.fundraising_documents;
create policy "org fundraising documents delete" on public.fundraising_documents for delete
  using (org_id = (select public.get_my_org_id()) and (select public.fundraising_can('manage_grants')));

-- ── Remove the shared password gate ────────────────────────────────────────
drop function if exists public.fundraising_password_status();
drop function if exists public.verify_fundraising_password(text);
drop function if exists public.set_fundraising_password(text);
drop function if exists public.clear_fundraising_password();

-- ── Function grants ────────────────────────────────────────────────────────
revoke all on function public.fundraising_my_role() from public;
revoke all on function public.fundraising_capabilities() from public;
revoke all on function public.fundraising_can(text) from public;
revoke all on function public.fundraising_audit(text, uuid, text, text, jsonb, jsonb) from public;
revoke all on function public.log_fundraising_action(text, text, uuid, text, jsonb) from public;
revoke all on function public.fundraising_aggregates() from public;
revoke all on function public.record_fundraising_donation(jsonb) from public;
revoke all on function public.fundraising_correct_donation(uuid, text, text, numeric, uuid) from public;
revoke all on function public.create_gift_aid_batch(date, date) from public;
revoke all on function public.validate_gift_aid_batch(uuid) from public;
revoke all on function public.submit_gift_aid_batch(uuid, text) from public;
revoke all on function public.record_hmrc_payment(uuid, numeric, date, text) from public;
revoke all on function public.cancel_gift_aid_batch(uuid) from public;

grant execute on function public.fundraising_my_role() to authenticated;
grant execute on function public.fundraising_capabilities() to authenticated;
grant execute on function public.fundraising_can(text) to authenticated;
grant execute on function public.log_fundraising_action(text, text, uuid, text, jsonb) to authenticated;
grant execute on function public.fundraising_aggregates() to authenticated;
grant execute on function public.record_fundraising_donation(jsonb) to authenticated;
grant execute on function public.fundraising_correct_donation(uuid, text, text, numeric, uuid) to authenticated;
grant execute on function public.create_gift_aid_batch(date, date) to authenticated;
grant execute on function public.validate_gift_aid_batch(uuid) to authenticated;
grant execute on function public.submit_gift_aid_batch(uuid, text) to authenticated;
grant execute on function public.record_hmrc_payment(uuid, numeric, date, text) to authenticated;
grant execute on function public.cancel_gift_aid_batch(uuid) to authenticated;
