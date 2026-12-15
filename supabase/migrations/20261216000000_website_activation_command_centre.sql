-- The Website add-on is switched on only from Command Centre, by a signed-in
-- LaunchSession super admin, through set_organisation_website().
--
-- Before: the guard let any write with no auth.uid() through (the service
-- role, which Command Centre's table proxy uses, and raw SQL), and any
-- platform user could call the function. Now:
--   * set_organisation_website() needs a signed-in super admin and records who
--     switched it and when (website_enabled_at, website_enabled_by);
--   * the guard refuses every other change to website_enabled, the service
--     role included, and an organisation can't be created with it on.
--
-- Additive: two nullable columns; existing values are left as they are.

alter table public.organisations
  add column if not exists website_enabled_at timestamptz,
  add column if not exists website_enabled_by uuid;

comment on column public.organisations.website_enabled is
  'Website add-on (£20/month). Switched on only from Command Centre via set_organisation_website().';

create or replace function public.guard_organisation_website()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
begin
  if coalesce(current_setting('launchsession.website_switch', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.website_enabled := false;
    new.website_enabled_at := null;
    new.website_enabled_by := null;
    return new;
  end if;
  if new.website_enabled is distinct from old.website_enabled
     or new.website_enabled_at is distinct from old.website_enabled_at
     or new.website_enabled_by is distinct from old.website_enabled_by
  then
    raise exception 'The Website add-on is switched on from Command Centre'
      using errcode = '42501';
  end if;
  return new;
end $function$;

drop trigger if exists trg_guard_organisation_website on public.organisations;
create trigger trg_guard_organisation_website
  before insert or update on public.organisations
  for each row execute function public.guard_organisation_website();

-- The return type changes (void -> jsonb), so drop the old one first.
drop function if exists public.set_organisation_website(uuid, boolean);

create or replace function public.set_organisation_website(p_org uuid, p_enabled boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_on boolean := coalesce(p_enabled, false);
  v_row public.organisations%rowtype;
begin
  if auth.uid() is null
     or not exists (select 1 from public.super_admins where id = auth.uid()) then
    raise exception 'Only a LaunchSession super admin can switch the Website add-on'
      using errcode = '42501';
  end if;

  perform set_config('launchsession.website_switch', 'on', true);
  update public.organisations
     set website_enabled = v_on,
         website_enabled_at = case when v_on then now() else null end,
         website_enabled_by = case when v_on then auth.uid() else null end
   where id = p_org
  returning * into v_row;
  perform set_config('launchsession.website_switch', '', true);

  if v_row.id is null then
    raise exception 'No such organisation' using errcode = 'P0002';
  end if;

  update public.website_addon_requests
     set status = case when v_on then 'approved' else 'declined' end, decided_at = now()
   where org_id = p_org and status = 'pending';

  return jsonb_build_object('id', v_row.id, 'website_enabled', v_row.website_enabled,
                            'website_enabled_at', v_row.website_enabled_at,
                            'website_enabled_by', v_row.website_enabled_by);
end $function$;

revoke all on function public.set_organisation_website(uuid, boolean) from public, anon;
grant execute on function public.set_organisation_website(uuid, boolean) to authenticated;
