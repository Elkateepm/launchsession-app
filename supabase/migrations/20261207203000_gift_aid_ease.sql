-- Gift Aid ease pass: one batch function (selection + period + schedule
-- snapshot), declaration capture that works for existing supporters and
-- plain-language scope/country values from the client, and aggregates that
-- carry the amounts the prompts quote.
drop function if exists public.create_gift_aid_batch(date, date);
drop function if exists public.create_gift_aid_batch(uuid[]);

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
    'gift_aid_missing_amount', coalesce((
      select sum(net) from counted c
       where c.gift_aid and c.gift_aid_claim_status = 'not_claimed'
         and not exists (select 1 from ready r where r.id = c.id)
    ), 0),
    'awaiting_payout', jsonb_build_object(
      'count', (select count(*) from counted where payout_status = 'awaiting_payout'),
      'amount', coalesce((select sum(net) from counted where payout_status = 'awaiting_payout'), 0)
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
  v_decl jsonb := coalesce(p->'declaration', '{}'::jsonb);
  v_country text := case upper(trim(coalesce(p->>'country','')))
    when 'GB' then 'United Kingdom' when 'UK' then 'United Kingdom'
    when 'IE' then 'Ireland' when '' then 'United Kingdom'
    else trim(p->>'country') end;
  v_scope text := case coalesce(v_decl->>'scope','')
    when 'this_gift' then 'single' when 'past_future' then 'all'
    when 'single' then 'single' when 'past' then 'past'
    when 'all' then 'all' else 'present_future' end;
  v_email text := nullif(lower(trim(coalesce(p->>'email',''))), '');
  v_date date := coalesce((p->>'donation_date')::date, (now() at time zone 'Europe/London')::date);
  v_donation uuid;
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

  if v_name is null and v_supporter is not null then
    select nullif(trim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,'')), '')
      into v_name from public.fundraising_supporters s where s.id = v_supporter;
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
      and coalesce(nullif(trim(coalesce(p->>'address_line1','')), ''), nullif(trim(coalesce(v_decl->>'address_line1','')), '')) is not null
      and (coalesce(nullif(trim(coalesce(p->>'postcode','')), ''), nullif(trim(coalesce(v_decl->>'postcode','')), '')) is not null
           or v_country <> 'United Kingdom')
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
        v_scope,
        coalesce(nullif(v_decl->>'source',''), 'recorded'),
        v_name,
        coalesce(nullif(trim(coalesce(p->>'address_line1','')), ''), nullif(trim(coalesce(v_decl->>'address_line1','')), '')),
        nullif(trim(coalesce(p->>'address_line2','')), ''),
        coalesce(nullif(trim(coalesce(p->>'city','')), ''), nullif(trim(coalesce(v_decl->>'city','')), '')),
        coalesce(nullif(upper(trim(coalesce(p->>'postcode',''))), ''), nullif(upper(trim(coalesce(v_decl->>'postcode',''))), '')),
        v_country,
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

create or replace function public.create_gift_aid_batch(
  p_donation_ids uuid[] default null,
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
       and (p_donation_ids is null or d.id = any(p_donation_ids))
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


revoke execute on function public.create_gift_aid_batch(uuid[], date, date) from public;
grant execute on function public.create_gift_aid_batch(uuid[], date, date) to authenticated;
