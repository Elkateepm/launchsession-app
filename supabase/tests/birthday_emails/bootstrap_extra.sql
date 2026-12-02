-- What the birthday_emails migration needs beyond profile_updates/bootstrap.sql.
-- is_org_staff is the live definition minus two_step_ok()/support_ok(), which
-- need auth.mfa_factors and the support tables; they only ever narrow it.
create table public.children (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id),
  first_name text, last_name text, date_of_birth date, parent_email text
);
alter table public.children enable row level security;
grant select on public.children to authenticated;
create policy children_read on public.children for select to authenticated
  using (org_id = (select public.get_my_org_id()));

create function public.is_org_staff(p_org uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.user_profiles p
    where p.id = auth.uid() and p.org_id = p_org
      and p.role in ('owner', 'admin', 'manager', 'staff')
      and coalesce(p.approval_status, 'approved') = 'approved')
$$;
grant execute on function public.is_org_staff(uuid) to authenticated, service_role;
