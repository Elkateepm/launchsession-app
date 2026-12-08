-- Donations always belong to a campaign (campaign_id is not null), so the
-- import RPC requires one instead of failing mid-batch.
create or replace function public.import_fundraising_donations(
  p_file_name text, p_campaign_id uuid, p_rows jsonb
) returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch uuid;
  v_row jsonb;
  v_supporter uuid;
  v_email text;
  v_name text;
  v_amount numeric;
  v_date date;
  v_imported integer := 0;
  v_duplicates integer := 0;
  v_invalid integer := 0;
  v_total integer := 0;
  v_is_dup boolean;
begin
  if v_org is null or not public.fundraising_can('donor_details') then
    raise exception 'Only organisation admins can import donations';
  end if;
  -- Every donation belongs to a campaign (campaign_id is not null), so an
  -- import must name one; general giving goes to a general campaign.
  if p_campaign_id is null then
    raise exception 'Choose a campaign for these gifts';
  end if;
  if not exists (
    select 1 from public.fundraising_campaigns where id = p_campaign_id and org_id = v_org
  ) then
    raise exception 'That campaign does not belong to this organisation';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a list'; end if;

  insert into public.fundraising_import_batches (org_id, file_name, created_by)
  values (v_org, nullif(trim(coalesce(p_file_name,'')), ''), auth.uid())
  returning id into v_batch;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_total := v_total + 1;
    v_name := nullif(trim(coalesce(v_row->>'donor_name','')), '');
    v_email := nullif(lower(trim(coalesce(v_row->>'email',''))), '');
    begin
      v_amount := nullif(trim(coalesce(v_row->>'amount','')), '')::numeric;
      v_date := nullif(trim(coalesce(v_row->>'date','')), '')::date;
    exception when others then
      v_amount := null; v_date := null;
    end;
    if v_amount is null or v_amount <= 0 or v_date is null
       or v_date > (now() at time zone 'Europe/London')::date
       or (v_name is null and v_email is null) then
      v_invalid := v_invalid + 1;
      continue;
    end if;

    v_supporter := null;
    if v_email is not null then
      select s.id into v_supporter from public.fundraising_supporters s
       where s.org_id = v_org and lower(s.email) = v_email and s.merged_into_id is null
       limit 1;
    end if;

    select exists (
      select 1 from public.fundraising_donations d
       where d.org_id = v_org
         and d.donation_date = v_date
         and d.amount = v_amount
         and coalesce(d.reference,'') = coalesce(nullif(trim(coalesce(v_row->>'reference','')), ''),'')
         and (
           (v_supporter is not null and d.supporter_id = v_supporter)
           or (v_name is not null and lower(d.donor_name) = lower(v_name))
         )
    ) into v_is_dup;
    if v_is_dup then
      v_duplicates := v_duplicates + 1;
      continue;
    end if;

    if v_supporter is null and v_email is not null then
      insert into public.fundraising_supporters (org_id, first_name, last_name, email, email_consent_status)
      values (
        v_org,
        nullif(split_part(coalesce(v_name,''), ' ', 1), ''),
        nullif(trim(substr(coalesce(v_name,''), length(split_part(coalesce(v_name,''), ' ', 1)) + 1)), ''),
        v_email, 'transactional_only'
      ) returning id into v_supporter;
    end if;

    insert into public.fundraising_donations
      (org_id, campaign_id, supporter_id, donor_name, amount, currency, payment_method,
       status, gift_aid, donation_date, source, reference, notes, import_batch_id, created_by, net_amount)
    values (
      v_org, p_campaign_id, v_supporter, coalesce(v_name, 'Anonymous'), v_amount, 'GBP',
      coalesce(nullif(trim(coalesce(v_row->>'method','')), ''), 'other'),
      'paid', false, v_date, 'import',
      nullif(trim(coalesce(v_row->>'reference','')), ''),
      nullif(trim(coalesce(v_row->>'notes','')), ''),
      v_batch, auth.uid(), v_amount
    );
    v_imported := v_imported + 1;
  end loop;

  update public.fundraising_import_batches set
    row_count = v_total, imported_count = v_imported,
    duplicate_count = v_duplicates, invalid_count = v_invalid
  where id = v_batch;

  perform public.fundraising_audit('import_batch', v_batch, 'imported', null, null,
    jsonb_build_object('rows', v_total, 'imported', v_imported, 'duplicates', v_duplicates, 'invalid', v_invalid));

  return jsonb_build_object('batch_id', v_batch, 'rows', v_total,
    'imported', v_imported, 'duplicates', v_duplicates, 'invalid', v_invalid);
end $$;
