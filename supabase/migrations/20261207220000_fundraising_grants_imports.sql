-- Fundraising PR-C schema: grants curation, application outcomes, document
-- packs, CSV import batches, month-end export. Directory corrections and
-- new rows land in the companion data migration.

-- ------------------------------------------------------------------ grants
alter table public.grants
  add column if not exists source_url text,
  add column if not exists last_verified_at date,
  add column if not exists review_due_at date,
  add column if not exists nations text[] not null default '{}',
  add column if not exists status text not null default 'active',
  add column if not exists income_min numeric,
  add column if not exists income_max numeric,
  add column if not exists requires_registered_charity boolean;

alter table public.grants drop constraint if exists grants_status_check;
alter table public.grants add constraint grants_status_check
  check (status in ('active','needs_review','archived'));

update public.grants set status = case when active then 'active' else 'archived' end;

-- ------------------------------------------------------------ applications
alter table public.grant_applications
  add column if not exists amount_awarded numeric,
  add column if not exists contact_name text,
  add column if not exists contact_email text,
  add column if not exists report_due_date date,
  add column if not exists project_id uuid references public.projects(id) on delete set null,
  add column if not exists restricted_fund_label text;

alter table public.grant_applications drop constraint if exists grant_applications_stage_check;
alter table public.grant_applications add constraint grant_applications_stage_check
  check (stage in ('researching','drafting','submitted','awarded','declined'));

-- -------------------------------------------------------------- documents
-- A pack entry is one of: an uploaded private file, a live link to a
-- Policies document, or a live link to an HR staff document. Links never
-- copy the file, so the pack always shows the current version.
alter table public.fundraising_documents
  add column if not exists storage_path text,
  add column if not exists file_name text,
  add column if not exists file_size bigint,
  add column if not exists mime_type text,
  add column if not exists linked_policy_id uuid references public.org_policies(id) on delete set null,
  add column if not exists linked_staff_document_id uuid references public.staff_documents(id) on delete set null,
  add column if not exists owner_name text,
  add column if not exists expires_at date,
  add column if not exists review_at date,
  add column if not exists grant_application_id uuid references public.grant_applications(id) on delete set null;

alter table public.fundraising_documents drop constraint if exists fundraising_documents_single_source;
alter table public.fundraising_documents add constraint fundraising_documents_single_source
  check ((storage_path is not null)::int + (linked_policy_id is not null)::int + (linked_staff_document_id is not null)::int <= 1);

insert into storage.buckets (id, name, public)
values ('fundraising-documents', 'fundraising-documents', false)
on conflict (id) do nothing;

drop policy if exists "fundraising documents: read" on storage.objects;
create policy "fundraising documents: read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'fundraising-documents'
    and (storage.foldername(name))[1] = (select get_my_org_id())::text
    and (select fundraising_can('grants_read'))
  );

drop policy if exists "fundraising documents: upload" on storage.objects;
create policy "fundraising documents: upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fundraising-documents'
    and (storage.foldername(name))[1] = (select get_my_org_id())::text
    and (select fundraising_can('manage_grants'))
  );

drop policy if exists "fundraising documents: replace" on storage.objects;
create policy "fundraising documents: replace" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'fundraising-documents'
    and (storage.foldername(name))[1] = (select get_my_org_id())::text
    and (select fundraising_can('manage_grants'))
  );

drop policy if exists "fundraising documents: remove" on storage.objects;
create policy "fundraising documents: remove" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'fundraising-documents'
    and (storage.foldername(name))[1] = (select get_my_org_id())::text
    and (select fundraising_can('manage_grants'))
  );

-- ---------------------------------------------------------------- imports
create table if not exists public.fundraising_import_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  file_name text,
  row_count integer not null default 0,
  imported_count integer not null default 0,
  duplicate_count integer not null default 0,
  invalid_count integer not null default 0,
  status text not null default 'imported' check (status in ('imported','undone')),
  created_by uuid,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
alter table public.fundraising_import_batches enable row level security;

drop policy if exists "org import batches read" on public.fundraising_import_batches;
create policy "org import batches read" on public.fundraising_import_batches
  for select using (org_id = (select get_my_org_id()) and (select fundraising_can('donor_details')));

alter table public.fundraising_donations
  drop constraint if exists fundraising_donations_import_batch_fk;
alter table public.fundraising_donations
  add constraint fundraising_donations_import_batch_fk
  foreign key (import_batch_id) references public.fundraising_import_batches(id) on delete set null;

-- Server-side import: the client previews, this decides. Duplicates are
-- donor + date + amount + reference (reference may be blank on both sides,
-- in which case donor name + date + amount decides). Imported Gift Aid
-- starts declaration-needed: a CSV cannot carry a valid declaration.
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
revoke execute on function public.import_fundraising_donations(text, uuid, jsonb) from public;
grant execute on function public.import_fundraising_donations(text, uuid, jsonb) to authenticated;

-- Undo is all-or-nothing and refuses once any gift in the batch has been
-- thanked or claimed: at that point the money trail is real and a bulk
-- delete would rewrite history.
create or replace function public.undo_fundraising_import(p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch public.fundraising_import_batches;
  v_blocked integer;
  v_removed integer;
begin
  if v_org is null or not public.fundraising_can('donor_details') then
    raise exception 'Only organisation admins can undo an import';
  end if;
  select * into v_batch from public.fundraising_import_batches
   where id = p_batch_id and org_id = v_org for update;
  if not found then raise exception 'Import batch not found'; end if;
  if v_batch.status = 'undone' then return jsonb_build_object('removed', 0, 'already_undone', true); end if;

  select count(*) into v_blocked from public.fundraising_donations
   where import_batch_id = p_batch_id
     and (thank_you_sent_at is not null or gift_aid_claim_status <> 'not_claimed' or refunded_amount > 0);
  if v_blocked > 0 then
    raise exception 'This import can no longer be undone: % gift(s) have been thanked, claimed or refunded', v_blocked;
  end if;

  delete from public.fundraising_donations where import_batch_id = p_batch_id;
  get diagnostics v_removed = row_count;

  update public.fundraising_import_batches set status = 'undone', undone_at = now() where id = p_batch_id;
  perform public.fundraising_audit('import_batch', p_batch_id, 'undone', null, null,
    jsonb_build_object('removed', v_removed));
  return jsonb_build_object('removed', v_removed);
end $$;
revoke execute on function public.undo_fundraising_import(uuid) from public;
grant execute on function public.undo_fundraising_import(uuid) to authenticated;

-- ------------------------------------------------------------- month-end
-- One audited export for the treasurer: every donation in the month with
-- campaign, restricted label and Gift Aid state. Admin-only, like every
-- other donor-level export.
create or replace function public.fundraising_month_end_export(p_month date)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_rows jsonb;
begin
  if v_org is null or not public.fundraising_can('donor_details') then
    raise exception 'Only organisation admins can export donor data';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'date', d.donation_date,
      'donor', d.donor_name,
      'campaign', c.name,
      'restricted_fund', c.restricted_fund_label,
      'amount', d.amount,
      'fee', d.fee_amount,
      'net', d.net_amount,
      'refunded', d.refunded_amount,
      'method', d.payment_method,
      'source', d.source,
      'status', d.status,
      'gift_aid_ready', (d.gift_aid_declaration_id is not null and d.gift_aid_claim_status = 'not_claimed'),
      'gift_aid_claim_status', d.gift_aid_claim_status,
      'reference', d.reference
    ) order by d.donation_date, d.created_at), '[]'::jsonb)
    into v_rows
    from public.fundraising_donations d
    left join public.fundraising_campaigns c on c.id = d.campaign_id and c.org_id = d.org_id
   where d.org_id = v_org and d.donation_date >= v_from and d.donation_date < v_to;

  perform public.fundraising_audit('organisation', v_org, 'month_end_export', null, null,
    jsonb_build_object('month', v_from, 'rows', jsonb_array_length(v_rows)));
  return jsonb_build_object('month', v_from, 'rows', v_rows);
end $$;
revoke execute on function public.fundraising_month_end_export(date) from public;
grant execute on function public.fundraising_month_end_export(date) to authenticated;
