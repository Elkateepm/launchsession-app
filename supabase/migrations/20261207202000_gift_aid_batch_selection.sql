-- Claim batches can be built from a chosen subset of the ready queue (the
-- Gift Aid screen lets admins tick gifts), not only "everything ready".
drop function if exists public.create_gift_aid_batch();

create or replace function public.create_gift_aid_batch(p_donation_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public'
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_batch uuid;
  v_count integer;
  v_total numeric;
  v_reclaim numeric;
begin
  if not public.fundraising_can('export_gift_aid') then
    raise exception 'Only organisation admins can create Gift Aid claim batches';
  end if;

  insert into public.gift_aid_claim_batches (org_id, status, created_by)
  values (v_org, 'draft', auth.uid())
  returning id into v_batch;

  update public.fundraising_donations d
     set gift_aid_claim_status = 'in_batch',
         gift_aid_claim_batch_id = v_batch,
         updated_at = now()
   where d.org_id = v_org
     and d.gift_aid_claim_status = 'ready'
     and (p_donation_ids is null or d.id = any(p_donation_ids));

  select count(*), coalesce(sum(d.net_amount), 0), coalesce(sum(round(d.net_amount * 0.25, 2)), 0)
    into v_count, v_total, v_reclaim
    from public.fundraising_donations d where d.gift_aid_claim_batch_id = v_batch;

  if v_count = 0 then
    delete from public.gift_aid_claim_batches where id = v_batch;
    raise exception 'No donations are ready to claim';
  end if;

  update public.gift_aid_claim_batches
     set donation_count = v_count,
         total_amount = v_total,
         expected_reclaim = v_reclaim,
         updated_at = now()
   where id = v_batch;

  perform public.fundraising_audit('gift_aid_batch_created', 'gift_aid_batch', v_batch,
    jsonb_build_object('donation_count', v_count, 'total_amount', v_total));

  return jsonb_build_object('batch_id', v_batch, 'donation_count', v_count,
    'total_amount', v_total, 'expected_reclaim', v_reclaim);
end $$;

revoke execute on function public.create_gift_aid_batch(uuid[]) from public;
grant execute on function public.create_gift_aid_batch(uuid[]) to authenticated;
