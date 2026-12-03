-- Policies & procedures: each organisation's own library of policy documents.
--
-- Until now the only place for a policy was one safeguarding file in
-- Settings, saved to the safeguarding-docs bucket, which only admins can read.
-- So the "Read our safeguarding policy" button failed for staff and
-- volunteers, the very people it was for. (On 3 Dec 2026 no organisation had
-- uploaded one, so nothing moves across.)
--
-- Now:
--   * org_policies holds any number of documents. Each one is either for
--     everyone in the organisation (staff and volunteers) or for staff only.
--   * One of them can be chosen as the organisation's safeguarding policy.
--     It has to be for everyone.
--   * org_policy_reads records who opened which policy, and when, so a
--     manager can see who has read the current version.
--   * Files go in a new private bucket, org-policies, under <org id>/...
--     Anyone may read a file only if a policy they may see points at it.
--
-- Owners, admins and managers manage the library. Everyone else only reads.

-- ── Who manages the library ───────────────────────────────────────────────
create or replace function public.can_manage_policies(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $$
  select exists (
    select 1 from public.user_profiles p
     where p.id = auth.uid() and p.org_id = p_org
       and p.role in ('owner', 'admin', 'manager')
       and coalesce(p.approval_status, 'approved') = 'approved'
       and not public.is_access_suspended(p.id)
  ) and public.member_access_ok()
$$;
revoke all on function public.can_manage_policies(uuid) from public, anon;
grant execute on function public.can_manage_policies(uuid) to authenticated, service_role;

-- ── The library ───────────────────────────────────────────────────────────
create table if not exists public.org_policies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  category text not null default 'other' check (category in (
    'safeguarding', 'health_safety', 'data_protection', 'behaviour', 'equality',
    'complaints', 'whistleblowing', 'first_aid', 'online_safety', 'staff_conduct', 'other')),
  summary text check (summary is null or length(summary) <= 600),
  file_path text not null,
  file_name text not null check (length(file_name) between 1 and 255),
  file_type text,
  file_size bigint check (file_size is null or file_size >= 0),
  audience text not null default 'everyone' check (audience in ('everyone', 'staff')),
  is_safeguarding_policy boolean not null default false,
  version_label text check (version_label is null or length(version_label) <= 40),
  approved_on date,
  review_due date,
  uploaded_by uuid references auth.users(id) on delete set null,
  file_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The file always sits in the organisation's own folder.
  constraint org_policies_file_in_org_folder check (split_part(file_path, '/', 1) = org_id::text),
  -- Staff and volunteers must be able to open the safeguarding policy.
  constraint org_policies_safeguarding_for_everyone check (not is_safeguarding_policy or audience = 'everyone')
);

create unique index if not exists org_policies_one_safeguarding
  on public.org_policies (org_id) where is_safeguarding_policy;
create index if not exists org_policies_org on public.org_policies (org_id, category);
create unique index if not exists org_policies_file on public.org_policies (file_path);

alter table public.org_policies enable row level security;
revoke all on public.org_policies from public, anon;
grant select, insert, update, delete on public.org_policies to authenticated;
grant all on public.org_policies to service_role;

drop policy if exists "policies: read" on public.org_policies;
create policy "policies: read" on public.org_policies for select to authenticated
  using (
    org_id = (select public.get_my_org_id())
    and (audience = 'everyone' or public.is_org_staff(org_id))
  );

drop policy if exists "policies: managers add" on public.org_policies;
create policy "policies: managers add" on public.org_policies for insert to authenticated
  with check (org_id = (select public.get_my_org_id()) and public.can_manage_policies(org_id));

drop policy if exists "policies: managers change" on public.org_policies;
create policy "policies: managers change" on public.org_policies for update to authenticated
  using (org_id = (select public.get_my_org_id()) and public.can_manage_policies(org_id))
  with check (org_id = (select public.get_my_org_id()) and public.can_manage_policies(org_id));

drop policy if exists "policies: managers remove" on public.org_policies;
create policy "policies: managers remove" on public.org_policies for delete to authenticated
  using (org_id = (select public.get_my_org_id()) and public.can_manage_policies(org_id));

-- Every table carries the two-step / approval gate (child_data_security).
drop policy if exists member_access on public.org_policies;
create policy member_access on public.org_policies as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));

-- Read-only once a plan ends, like every other organisation table.
drop trigger if exists trg_org_write_lock on public.org_policies;
create trigger trg_org_write_lock before insert or update or delete on public.org_policies
  for each row execute function public.enforce_org_write_lock();

-- Keeps the dates right, and makes choosing a new safeguarding policy
-- un-choose the old one in the same step.
create or replace function public.org_policies_before_write()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $$
begin
  if tg_op = 'UPDATE' then
    if new.org_id is distinct from old.org_id then
      raise exception 'A policy cannot move to another organisation' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    new.uploaded_by := case when new.file_path is distinct from old.file_path then auth.uid() else old.uploaded_by end;
    new.file_updated_at := case when new.file_path is distinct from old.file_path then now() else old.file_updated_at end;
    new.updated_at := now();
  else
    new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
    new.file_updated_at := now();
    new.created_at := now();
    new.updated_at := now();
  end if;
  if new.is_safeguarding_policy then
    new.audience := 'everyone';
    update public.org_policies set is_safeguarding_policy = false
     where org_id = new.org_id and is_safeguarding_policy and id <> new.id;
  end if;
  return new;
end $$;

drop trigger if exists trg_org_policies_before_write on public.org_policies;
create trigger trg_org_policies_before_write before insert or update on public.org_policies
  for each row execute function public.org_policies_before_write();

-- ── Who has read what ─────────────────────────────────────────────────────
create table if not exists public.org_policy_reads (
  policy_id uuid not null references public.org_policies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (policy_id, user_id)
);
create index if not exists org_policy_reads_org on public.org_policy_reads (org_id);

alter table public.org_policy_reads enable row level security;
revoke all on public.org_policy_reads from public, anon, authenticated;
grant select on public.org_policy_reads to authenticated;
grant all on public.org_policy_reads to service_role;

-- Your own reads, and staff see everyone's in their organisation. Written
-- only by mark_policy_read(), so nobody can claim someone else read it.
drop policy if exists "policy reads: own or staff" on public.org_policy_reads;
create policy "policy reads: own or staff" on public.org_policy_reads for select to authenticated
  using (
    org_id = (select public.get_my_org_id())
    and (user_id = (select auth.uid()) or public.is_org_staff(org_id))
  );

drop policy if exists member_access on public.org_policy_reads;
create policy member_access on public.org_policy_reads as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));

-- Opening a policy records that you read it. Only a policy you may see.
-- Reading is allowed while an organisation is read-only.
create or replace function public.mark_policy_read(p_policy uuid)
returns timestamptz
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_org uuid;
  v_at timestamptz := now();
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select p.org_id into v_org from public.org_policies p
   where p.id = p_policy
     and p.org_id = public.get_my_org_id()
     and (p.audience = 'everyone' or public.is_org_staff(p.org_id));
  if v_org is null then
    raise exception 'No such policy' using errcode = '42501';
  end if;
  insert into public.org_policy_reads (policy_id, user_id, org_id, read_at)
  values (p_policy, v_me, v_org, v_at)
  on conflict (policy_id, user_id) do update set read_at = excluded.read_at;
  return v_at;
end $$;
revoke all on function public.mark_policy_read(uuid) from public, anon;
grant execute on function public.mark_policy_read(uuid) to authenticated;

-- ── The files ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-policies', 'org-policies', false, 20971520, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/plain',
  'image/png', 'image/jpeg'
])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Read: a file a policy you may see points at, or anything in your
-- organisation's folder if you manage the library (to tidy up half-finished
-- uploads).
drop policy if exists "org policies: read" on storage.objects;
create policy "org policies: read" on storage.objects for select to authenticated
  using (
    bucket_id = 'org-policies'
    and (
      exists (
        select 1 from public.org_policies p
         where p.file_path = storage.objects.name
           and p.org_id = (select public.get_my_org_id())
           and (p.audience = 'everyone' or public.is_org_staff(p.org_id))
      )
      or (
        (storage.foldername(name))[1] = (select public.get_my_org_id())::text
        and (select public.can_manage_policies((select public.get_my_org_id())))
      )
    )
  );

drop policy if exists "org policies: managers upload" on storage.objects;
create policy "org policies: managers upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'org-policies'
    and (storage.foldername(name))[1] = (select public.get_my_org_id())::text
    and (select public.can_manage_policies((select public.get_my_org_id())))
    and not (select public.org_write_locked((select public.get_my_org_id())))
  );

drop policy if exists "org policies: managers replace" on storage.objects;
create policy "org policies: managers replace" on storage.objects for update to authenticated
  using (
    bucket_id = 'org-policies'
    and (storage.foldername(name))[1] = (select public.get_my_org_id())::text
    and (select public.can_manage_policies((select public.get_my_org_id())))
  )
  with check (
    bucket_id = 'org-policies'
    and (storage.foldername(name))[1] = (select public.get_my_org_id())::text
    and (select public.can_manage_policies((select public.get_my_org_id())))
    and not (select public.org_write_locked((select public.get_my_org_id())))
  );

drop policy if exists "org policies: managers remove" on storage.objects;
create policy "org policies: managers remove" on storage.objects for delete to authenticated
  using (
    bucket_id = 'org-policies'
    and (storage.foldername(name))[1] = (select public.get_my_org_id())::text
    and (select public.can_manage_policies((select public.get_my_org_id())))
    and not (select public.org_write_locked((select public.get_my_org_id())))
  );
