-- Managers work the grants pipeline (save grants, run applications, keep
-- document packs) at their default View level, while donor details, exports,
-- refunds and campaign management stay closed. The generic module edit gate
-- would block those pipeline writes at View, so the three pipeline tables
-- gate writes on the manage_grants capability instead.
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
    'manage_grants', v_admin or (v_manager and v_level <> 'none'),
    'export_gift_aid', v_admin,
    'payments_refunds', v_admin,
    'online_giving_plan', v_online_plan
  );
end $$;

do $$
declare t text;
begin
  foreach t in array array['grant_applications','grant_saves','fundraising_documents']
  loop
    execute format('drop policy if exists "module gate: fundraising (insert)" on public.%I', t);
    execute format('create policy "module gate: fundraising (insert)" on public.%I as restrictive for insert to authenticated with check ((select public.fundraising_can(''manage_grants'')))', t);
    execute format('drop policy if exists "module gate: fundraising (update)" on public.%I', t);
    execute format('create policy "module gate: fundraising (update)" on public.%I as restrictive for update to authenticated using ((select public.fundraising_can(''manage_grants''))) with check ((select public.fundraising_can(''manage_grants'')))', t);
    execute format('drop policy if exists "module gate: fundraising (delete)" on public.%I', t);
    execute format('create policy "module gate: fundraising (delete)" on public.%I as restrictive for delete to authenticated using ((select public.fundraising_can(''manage_grants'')))', t);
  end loop;
end $$;
