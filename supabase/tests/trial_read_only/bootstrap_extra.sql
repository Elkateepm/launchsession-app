-- The rest of the live slice the read-only tests need, on top of
-- ../profile_updates/bootstrap.sql and ../support_access/bootstrap_extra.sql.
-- Shapes and policies copied from project ssahcqeqrxawmwtjpwvh on 2 Dec 2026
-- (pg_policies, information_schema.columns). Created BEFORE the child-data
-- migration so they get its RESTRICTIVE member_access policy, as live.

-- organisations: the columns the settings lock compares, and the live
-- "Admins can update own org" policy (organisations had no RLS in the
-- profile_updates slice).
alter table public.organisations
  add column if not exists type text, add column if not exists city text,
  add column if not exists country text, add column if not exists size text,
  add column if not exists focus text, add column if not exists contact_name text,
  add column if not exists contact_email text, add column if not exists onboarding_data jsonb,
  add column if not exists onboarding_complete boolean default false,
  add column if not exists custom_groups jsonb, add column if not exists primary_color text,
  add column if not exists safeguarding_password_hash text,
  add column if not exists charity_number text, add column if not exists charity_regulator text,
  add column if not exists charity_status text not null default 'none',
  add column if not exists charity_claimed_at timestamptz;
alter table public.organisations enable row level security;
create policy "orgs readable" on public.organisations for select using (true);
create policy "Admins can update own org" on public.organisations for update
  using ((id = (select get_user_org_id())) and (select is_org_admin()))
  with check ((id = (select get_user_org_id())) and (select is_org_admin()));
create policy "service writes orgs" on public.organisations for all to service_role using (true) with check (true);
grant select, update on public.organisations to authenticated, service_role;

-- Invites: admins of the org create, change and cancel them.
create table public.admin_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organisations(id), email text, role text default 'staff',
  status text default 'pending', token uuid default gen_random_uuid());
alter table public.admin_invites enable row level security;
create policy "read invites" on public.admin_invites for select to authenticated using (org_id = (select get_admin_org_id()));
create policy "Admins can create invites" on public.admin_invites for insert to authenticated with check (org_id = (select get_admin_org_id()));
create policy "Admins can update own org invites" on public.admin_invites for update to authenticated
  using (org_id = (select get_admin_org_id())) with check (org_id = (select get_admin_org_id()));
create policy "Admins can delete own org invites" on public.admin_invites for delete to authenticated using (org_id = (select get_admin_org_id()));
grant select, insert, update, delete on public.admin_invites to authenticated;

-- Join link + requests (20261010_team_join_link.sql, can_manage_team ~ admin).
create table public.team_join_links (org_id uuid primary key references public.organisations(id), code uuid not null default gen_random_uuid());
alter table public.team_join_links enable row level security;
create policy team_join_links_read on public.team_join_links for select to authenticated using (org_id = (select get_my_org_id()));
create policy team_join_links_create on public.team_join_links for insert to authenticated with check (org_id = (select get_my_org_id()) and (select is_org_admin()));
create policy team_join_links_remove on public.team_join_links for delete to authenticated using (org_id = (select get_my_org_id()) and (select is_org_admin()));
grant select, insert, delete on public.team_join_links to authenticated;

create table public.team_join_requests (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organisations(id),
  full_name text, status text not null default 'pending');
alter table public.team_join_requests enable row level security;
create policy team_join_requests_read on public.team_join_requests for select to authenticated using (org_id = (select get_my_org_id()));
create policy team_join_requests_decide on public.team_join_requests for update to authenticated
  using (org_id = (select get_my_org_id()) and (select is_org_admin())) with check (org_id = (select get_my_org_id()));
grant select on public.team_join_requests to authenticated;
grant update (status) on public.team_join_requests to authenticated;

-- Bank details for pay links (PR #109).
create table public.org_payment_settings (org_id uuid primary key references public.organisations(id), account_name text);
alter table public.org_payment_settings enable row level security;
create policy "read bank details" on public.org_payment_settings for select to authenticated using (org_id = (select get_my_org_id()));
create policy "admins add bank details" on public.org_payment_settings for insert to authenticated with check (org_id = (select get_my_org_id()) and (select is_org_admin()));
create policy "admins change bank details" on public.org_payment_settings for update to authenticated
  using (org_id = (select get_my_org_id()) and (select is_org_admin())) with check (org_id = (select get_my_org_id()) and (select is_org_admin()));
grant select, insert, update on public.org_payment_settings to authenticated;

-- A locked table that references user_profiles ON DELETE SET NULL, as
-- session_reflections, cases etc. do live: removing a member must not trip
-- the lock through the cascade.
create table public.session_reflections (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organisations(id),
  created_by uuid references public.user_profiles(id) on delete set null, body text);
create trigger trg_org_write_lock before insert or update or delete on public.session_reflections
  for each row execute function public.enforce_org_write_lock();
grant select on public.session_reflections to authenticated;

-- Storage: a gallery bucket scoped to the caller's organisation folder, like
-- the live "Gallery upload/update/delete own org" policies.
create policy "Gallery read own org" on storage.objects for select to authenticated
  using (bucket_id = 'gallery' and split_part(name, '/', 1) = (select get_my_org_id())::text);
create policy "Gallery upload own org" on storage.objects for insert to authenticated
  with check (bucket_id = 'gallery' and split_part(name, '/', 1) = (select get_my_org_id())::text);
create policy "Gallery update own org" on storage.objects for update to authenticated
  using (bucket_id = 'gallery' and split_part(name, '/', 1) = (select get_my_org_id())::text)
  with check (bucket_id = 'gallery' and split_part(name, '/', 1) = (select get_my_org_id())::text);
create policy "Gallery delete own org" on storage.objects for delete to authenticated
  using (bucket_id = 'gallery' and split_part(name, '/', 1) = (select get_my_org_id())::text);
grant select, insert, update, delete on storage.objects to authenticated;

-- Stand-ins for the live SECURITY DEFINER RPCs, reduced to the write that
-- matters. Owned by the bootstrap superuser, like the live ones (postgres).
--   create_session_with_dependencies, duplicate_project, hr_* ...
create function public.rpc_create_session(p_title text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into public.sessions (org_id, title) values (public.get_my_org_id(), p_title) returning id into v;
  return v;
end $$;
--   set_safeguarding_password / set_children_password / set_fundraising_password
create function public.set_safeguarding_password(new_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_admin() then raise exception 'admins only'; end if;
  update public.organisations set safeguarding_password_hash = md5(new_password) where id = public.get_my_org_id();
end $$;
--   manual_add_user_profile
create function public.rpc_add_member(p_id uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into auth.users (id, email) values (p_id, p_email) on conflict do nothing;
  insert into public.user_profiles (id, email, org_id, role) values (p_id, p_email, public.get_my_org_id(), 'staff');
end $$;
--   a definer write that moves a row between organisations
create function public.rpc_move_session(p_id uuid, p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.sessions set org_id = p_org where id = p_id;
end $$;
--   submit_child_registration (anon-executable public form)
create function public.submit_child_registration(p_org_slug text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.children (org_id, name) select o.id, p_name from public.organisations o where o.slug = p_org_slug;
end $$;
--   claim_invite_profile (20261202120000_invite_access): the invitee's own
--   row, the access the inviter chose, then the invite. It flags itself with
--   app.claiming_invite, as live.
alter table public.module_access_grants add column if not exists note text;
create trigger trg_org_write_lock before insert or update or delete on public.module_access_grants
  for each row execute function public.enforce_org_write_lock();
grant select, insert, update, delete on public.module_access_grants to authenticated;
create function public.claim_invite_profile(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i public.admin_invites;
begin
  select * into i from public.admin_invites where token = p_token and status = 'pending';
  if i.id is null then raise exception 'no such invite'; end if;
  perform set_config('app.claiming_invite', 'on', true);
  insert into public.user_profiles (id, email, org_id, role) values (auth.uid(), i.email, i.org_id, i.role)
    on conflict (id) do update set org_id = excluded.org_id, role = excluded.role;
  insert into public.module_access_grants (org_id, user_id, module_key, level, note)
    values (i.org_id, auth.uid(), 'registers', 'view', 'Chosen when invited');
  update public.admin_invites set status = 'accepted' where id = i.id;
end $$;
grant execute on function public.rpc_create_session(text), public.set_safeguarding_password(text),
  public.rpc_add_member(uuid, text), public.rpc_move_session(uuid, uuid),
  public.claim_invite_profile(uuid) to authenticated;
grant execute on function public.submit_child_registration(text, text) to anon, authenticated;

-- The service role writes children directly (api/import-children, webhooks).
create policy "service writes children" on public.children for all to service_role using (true) with check (true);
