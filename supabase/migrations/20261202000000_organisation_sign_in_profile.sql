alter table public.organisations
  add column if not exists website text,
  add column if not exists description text,
  add column if not exists address text,
  add column if not exists show_sign_in_profile boolean not null default false;

-- Keep the existing directory's columns, filters and masking intact.
do $$
declare
  current_definition text := rtrim(pg_get_viewdef('public.organisations_safe'::regclass), E'; \n');
begin
  execute format($view$
    create or replace view public.organisations_safe as
    select directory.*,
           case when org.show_sign_in_profile or org.id = (select public.get_my_org_id())
                then org.website end as website,
           case when org.show_sign_in_profile or org.id = (select public.get_my_org_id())
                then org.description end as description,
           case when org.id = (select public.get_my_org_id()) then org.address end as address,
           org.show_sign_in_profile
      from (%s) directory
      join public.organisations org on org.id = directory.id
  $view$, current_definition);
end $$;
