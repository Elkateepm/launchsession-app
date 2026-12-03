-- What 20261203150000_policies_library.sql needs, on top of
-- ../profile_updates/bootstrap.sql (the live user_profiles slice). Live
-- definitions copied on 3 Dec 2026; two_step_ok / support_ok are stubbed to
-- true here (their own tests cover them) and approval is read from the row.

alter table public.organisations add column if not exists name text,
  add column if not exists plan text default 'trial',
  add column if not exists trial_expires_at timestamptz,
  add column if not exists subscription_status text;

create function public.two_step_ok() returns boolean language sql stable as $$ select true $$;
create function public.support_ok() returns boolean language sql stable as $$ select true $$;
create function public.member_access_ok() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public' as $$
  select public.two_step_ok()
     and coalesce((select coalesce(p.approval_status, 'approved') = 'approved'
                      from public.user_profiles p where p.id = auth.uid()), true)
     and public.support_ok()
$$;
-- Live get_my_org_id also requires member_access_ok().
create or replace function public.get_my_org_id() returns uuid
language sql stable security definer set search_path to 'pg_catalog', 'public' as $$
  select org_id from user_profiles where id = auth.uid()
     and not public.is_access_suspended(id) and public.member_access_ok() limit 1;
$$;
create function public.is_org_staff(p_org uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.user_profiles p
    where p.id = auth.uid() and p.org_id = p_org
      and p.role in ('owner', 'admin', 'manager', 'staff')
      and coalesce(p.approval_status, 'approved') = 'approved'
  ) and public.two_step_ok() and public.support_ok()
$$;

create function public.org_write_locked(p_org_id uuid) returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public' as $$
  select coalesce((
    select (o.plan = 'trial' and o.trial_expires_at is not null and o.trial_expires_at <= now())
      or o.plan = 'expired' or o.subscription_status in ('canceled', 'unpaid')
    from public.organisations o where o.id = p_org_id), false)
  and not exists (select 1 from public.super_admins sa where sa.id = auth.uid());
$$;
create function public.support_note_write(p_table text, p_op text, p_org uuid) returns void
language sql as $$ select $$;
create function public.enforce_org_write_lock() returns trigger
language plpgsql set search_path to 'pg_catalog', 'public' as $function$
declare v_org uuid;
begin
  if current_user is distinct from 'authenticated' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' then v_org := old.org_id; else v_org := new.org_id; end if;
  if v_org is not null and public.org_write_locked(v_org) then
    raise exception 'ORG_BILLING_LOCKED: This organisation is read-only because its plan has ended.' using errcode = '42501';
  end if;
  perform public.support_note_write(tg_table_name, tg_op, v_org);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

-- Supabase storage, the parts the migration uses.
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end $$;
grant execute on function storage.foldername(text) to anon, authenticated;
-- Live has this RESTRICTIVE gate on storage.objects too.
create policy member_access on storage.objects as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));
