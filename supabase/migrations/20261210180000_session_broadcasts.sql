-- Session broadcasts: one message to everyone involved in a session.
--
-- A broadcast is written once and sent individually to each person (never a
-- shared To/CC list), through the same Resend edge function the newsletters
-- use. Recipient rows are seeded before sending with a unique key per
-- person, so a retry or double-click cannot mail anyone twice -- the same
-- pattern newsletter_recipients uses.
--
-- Audiences are resolved by resolve_session_broadcast_audience() from the
-- session's register and team, never from a client-supplied address list:
-- the browser names a session, an audience and any people added from the
-- register; the database works out who that is, flags suppressed addresses
-- (newsletter_unsubscribes) instead of silently dropping them, and returns
-- families with no email on file so the sender can follow up by phone.

create table if not exists public.session_broadcasts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  audience text not null default 'everyone'
    check (audience in ('everyone', 'expected', 'signed_in', 'staff')),
  added_keys text[] not null default '{}'::text[],
  template_key text,
  subject text not null default '',
  body text not null default '',
  channel text not null default 'email'
    check (channel in ('email', 'whatsapp', 'copy')),
  status text not null default 'sending'
    check (status in ('sending', 'sent', 'failed', 'shared')),
  recipient_count integer not null default 0,
  emailed_count integer not null default 0,
  failed_count integer not null default 0,
  skipped_count integer not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists session_broadcasts_session_idx
  on public.session_broadcasts (session_id, created_at desc);
create index if not exists session_broadcasts_org_idx
  on public.session_broadcasts (org_id, created_at desc);

create table if not exists public.session_broadcast_recipients (
  id uuid primary key default gen_random_uuid(),
  broadcast_id uuid not null references public.session_broadcasts(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  person_key text,
  email text,
  first_name text,
  -- No FK: children is a view over the base records, so it cannot be
  -- referenced. The id is kept for the delivery log's follow-up list.
  child_id uuid,
  child_name text,
  parent_name text,
  parent_phone text,
  source text,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'skipped_no_email', 'skipped_opted_out')),
  error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists session_broadcast_recipients_broadcast_idx
  on public.session_broadcast_recipients (broadcast_id, status);
-- One row per address per broadcast: siblings share a parent's inbox, and a
-- retry re-seeds nothing.
create unique index if not exists session_broadcast_recipients_email_key
  on public.session_broadcast_recipients (broadcast_id, lower(email))
  where email is not null;
-- One row per person per broadcast, so no-email follow-ups are recorded once.
create unique index if not exists session_broadcast_recipients_person_key
  on public.session_broadcast_recipients (broadcast_id, person_key)
  where person_key is not null;

alter table public.session_broadcasts enable row level security;
alter table public.session_broadcast_recipients enable row level security;

-- Session broadcasts ----------------------------------------------------------
-- Same shape as newsletters: a permissive org policy, with the real gates
-- restrictive on top -- member access, no portal accounts, the messaging
-- module, and the sender roles (owner/admin/manager/staff via is_org_staff;
-- volunteers read the history but cannot send).
drop policy if exists "org members manage own org session broadcasts" on public.session_broadcasts;
create policy "org members manage own org session broadcasts" on public.session_broadcasts
  for all to authenticated
  using (org_id in (select up.org_id from public.user_profiles up where up.id = (select auth.uid())))
  with check (org_id in (select up.org_id from public.user_profiles up where up.id = (select auth.uid())));

drop policy if exists "member_access" on public.session_broadcasts;
create policy "member_access" on public.session_broadcasts
  as restrictive for all to authenticated
  using ((select public.member_access_ok()))
  with check ((select public.member_access_ok()));

drop policy if exists "portal accounts: none" on public.session_broadcasts;
create policy "portal accounts: none" on public.session_broadcasts
  as restrictive for all to authenticated
  using (not (select public.is_portal_user()))
  with check (not (select public.is_portal_user()));

drop policy if exists "module gate: messaging (read)" on public.session_broadcasts;
create policy "module gate: messaging (read)" on public.session_broadcasts
  as restrictive for select to authenticated
  using ((select public.module_can_view('messaging')));

drop policy if exists "module gate: messaging (insert)" on public.session_broadcasts;
create policy "module gate: messaging (insert)" on public.session_broadcasts
  as restrictive for insert to authenticated
  with check ((select public.module_can_edit('messaging')));

drop policy if exists "module gate: messaging (update)" on public.session_broadcasts;
create policy "module gate: messaging (update)" on public.session_broadcasts
  as restrictive for update to authenticated
  using ((select public.module_can_edit('messaging')))
  with check ((select public.module_can_edit('messaging')));

drop policy if exists "module gate: messaging (delete)" on public.session_broadcasts;
create policy "module gate: messaging (delete)" on public.session_broadcasts
  as restrictive for delete to authenticated
  using ((select public.module_can_edit('messaging')));

drop policy if exists "sender roles: insert" on public.session_broadcasts;
create policy "sender roles: insert" on public.session_broadcasts
  as restrictive for insert to authenticated
  with check (public.is_org_staff(org_id));

drop policy if exists "sender roles: update" on public.session_broadcasts;
create policy "sender roles: update" on public.session_broadcasts
  as restrictive for update to authenticated
  using (public.is_org_staff(org_id))
  with check (public.is_org_staff(org_id));

drop policy if exists "sender roles: delete" on public.session_broadcasts;
create policy "sender roles: delete" on public.session_broadcasts
  as restrictive for delete to authenticated
  using (public.is_org_staff(org_id));

-- Recipients ------------------------------------------------------------------
-- Read-only for the app (the delivery log); rows are written by the send
-- route with the service key, as newsletter_recipients are.
drop policy if exists "org members read own org session broadcast recipients" on public.session_broadcast_recipients;
create policy "org members read own org session broadcast recipients" on public.session_broadcast_recipients
  for select to authenticated
  using (org_id in (select up.org_id from public.user_profiles up where up.id = (select auth.uid())));

drop policy if exists "member_access" on public.session_broadcast_recipients;
create policy "member_access" on public.session_broadcast_recipients
  as restrictive for all to authenticated
  using ((select public.member_access_ok()))
  with check ((select public.member_access_ok()));

drop policy if exists "portal accounts: none" on public.session_broadcast_recipients;
create policy "portal accounts: none" on public.session_broadcast_recipients
  as restrictive for all to authenticated
  using (not (select public.is_portal_user()))
  with check (not (select public.is_portal_user()));

drop policy if exists "module gate: messaging (read)" on public.session_broadcast_recipients;
create policy "module gate: messaging (read)" on public.session_broadcast_recipients
  as restrictive for select to authenticated
  using ((select public.module_can_view('messaging')));

grant select, insert, update, delete on public.session_broadcasts to authenticated;
grant select on public.session_broadcast_recipients to authenticated;
grant all on public.session_broadcasts to service_role;
grant all on public.session_broadcast_recipients to service_role;
revoke all on public.session_broadcasts from anon;
revoke all on public.session_broadcast_recipients from anon;

-- Same write lock as the rest of the org's records: a plan that has ended
-- reads but does not write.
drop trigger if exists trg_org_write_lock on public.session_broadcasts;
create trigger trg_org_write_lock
  before insert or update or delete on public.session_broadcasts
  for each row execute function public.enforce_org_write_lock();
drop trigger if exists trg_org_write_lock on public.session_broadcast_recipients;
create trigger trg_org_write_lock
  before insert or update or delete on public.session_broadcast_recipients
  for each row execute function public.enforce_org_write_lock();

-- Audience resolution ---------------------------------------------------------
-- One row per person involved in the session, with `included` saying whether
-- the chosen audience (plus anyone added from the register) covers them.
-- The composer reads this for its counts and picker; the send route reads it
-- again server-side and trusts nothing the browser counted.
create or replace function public.resolve_session_broadcast_audience(
  p_session_id uuid,
  p_audience text default 'everyone',
  p_added_keys text[] default '{}'::text[]
)
returns table(
  person_key text,
  email text,
  first_name text,
  display_name text,
  source text,
  child_id uuid,
  child_name text,
  parent_name text,
  parent_phone text,
  register_status text,
  has_email boolean,
  suppressed boolean,
  included boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_lead uuid;
begin
  if p_audience not in ('everyone', 'expected', 'signed_in', 'staff') then
    raise exception 'Unknown broadcast audience: %', p_audience;
  end if;

  select s.org_id, s.lead_staff_id into v_org, v_lead
    from sessions s where s.id = p_session_id;
  if v_org is null then
    raise exception 'Session not found';
  end if;

  -- Signed-in callers (the composer) must be senders in this organisation
  -- with the messaging module. The send route calls with the service key
  -- (auth.uid() is null) after doing its own checks.
  if auth.uid() is not null then
    if v_org is distinct from (select up.org_id from user_profiles up where up.id = auth.uid()) then
      raise exception 'Not your organisation';
    end if;
    if not public.is_org_staff(v_org) or not public.module_can_view('messaging') then
      raise exception 'You cannot send broadcasts for this session';
    end if;
  end if;

  return query
  with people as (
    -- Families, via the register. The register is the expected list: rows
    -- are created from the session's groups and names when it is saved, and
    -- walk-ins join it when they sign in. Archived children are excluded.
    select
      'child:' || c.id::text as pkey,
      case when lower(trim(coalesce(c.parent_email, ''))) like '%@%'
           then lower(trim(c.parent_email)) end as addr,
      nullif(split_part(coalesce(c.parent_name, ''), ' ', 1), '') as fname,
      trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) as dname,
      'parent'::text as src,
      c.id as cid,
      trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) as cname,
      nullif(trim(coalesce(c.parent_name, '')), '') as pname,
      nullif(trim(coalesce(c.parent_phone, '')), '') as pphone,
      case when a.status in ('signed_in', 'signed_out') then 'signed_in'
           when a.status = 'absent' then 'absent'
           else 'expected' end as rstatus,
      (p_audience in ('everyone', 'expected')
        or (p_audience = 'signed_in' and a.status in ('signed_in', 'signed_out'))) as in_audience
    from attendance a
    join children c on c.id = a.child_id
    where a.session_id = p_session_id
      and c.org_id = v_org
      and coalesce(c.active, true)

    union all

    -- Someone added from the register who is not on it (defensive: the
    -- picker only offers register names, but the send route must not lose
    -- a person the sender explicitly picked).
    select
      'child:' || c.id::text,
      case when lower(trim(coalesce(c.parent_email, ''))) like '%@%'
           then lower(trim(c.parent_email)) end,
      nullif(split_part(coalesce(c.parent_name, ''), ' ', 1), ''),
      trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')),
      'parent'::text,
      c.id,
      trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')),
      nullif(trim(coalesce(c.parent_name, '')), ''),
      nullif(trim(coalesce(c.parent_phone, '')), ''),
      'expected',
      false
    from children c
    where c.org_id = v_org
      and coalesce(c.active, true)
      and ('child:' || c.id::text) = any(coalesce(p_added_keys, '{}'::text[]))
      and not exists (
        select 1 from attendance a where a.session_id = p_session_id and a.child_id = c.id
      )

    union all

    -- The team on the session: staff accounts and volunteers.
    select
      'staff:' || ss.id::text,
      case when lower(trim(coalesce(up.email, v.email, ''))) like '%@%'
           then lower(trim(coalesce(up.email, v.email))) end,
      coalesce(up.first_name, v.first_name),
      coalesce(nullif(trim(up.full_name), ''), trim(coalesce(v.first_name, '') || ' ' || coalesce(v.last_name, ''))),
      case when ss.volunteer_id is not null then 'volunteer' else 'staff' end,
      null::uuid,
      null::text,
      null::text,
      coalesce(nullif(trim(coalesce(v.phone, '')), ''), nullif(trim(coalesce(up.phone, '')), '')),
      'team',
      p_audience in ('everyone', 'staff')
    from session_staff ss
    left join user_profiles up on up.id = ss.user_id
    left join volunteers v on v.id = ss.volunteer_id and coalesce(v.active, true)
    where ss.session_id = p_session_id
      and ss.org_id = v_org
      and (ss.user_id is null or coalesce(up.status, 'active') = 'active')

    union all

    -- The lead, if they somehow have no session_staff row (the save path
    -- adds one, but a broadcast must not miss the person running it).
    select
      'lead:' || up.id::text,
      case when lower(trim(coalesce(up.email, ''))) like '%@%' then lower(trim(up.email)) end,
      up.first_name,
      nullif(trim(up.full_name), ''),
      'staff'::text,
      null::uuid,
      null::text,
      null::text,
      nullif(trim(coalesce(up.phone, '')), ''),
      'team',
      p_audience in ('everyone', 'staff')
    from user_profiles up
    where up.id = v_lead
      and up.org_id = v_org
      and coalesce(up.status, 'active') = 'active'
      and not exists (
        select 1 from session_staff ss
        where ss.session_id = p_session_id and ss.user_id = up.id
      )
  )
  select
    p.pkey,
    p.addr,
    p.fname,
    p.dname,
    p.src,
    p.cid,
    p.cname,
    p.pname,
    p.pphone,
    p.rstatus,
    p.addr is not null,
    p.addr is not null and exists (
      select 1 from newsletter_unsubscribes u
      where u.org_id = v_org and lower(u.email) = p.addr
    ),
    p.in_audience or p.pkey = any(coalesce(p_added_keys, '{}'::text[]))
  from people p
  order by p.src, p.dname;
end;
$$;

revoke all on function public.resolve_session_broadcast_audience(uuid, text, text[]) from public, anon;
grant execute on function public.resolve_session_broadcast_audience(uuid, text, text[]) to authenticated, service_role;

-- Claim pending recipients for one send batch, as newsletters do: the claim
-- is what stops two overlapping sends mailing the same person twice.
create or replace function public.claim_session_broadcast_recipients(p_broadcast_id uuid, p_limit integer default 500)
returns table(id uuid, email text, first_name text)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update session_broadcast_recipients r
  set claimed_at = now()
  where r.id in (
    select r2.id from session_broadcast_recipients r2
    where r2.broadcast_id = p_broadcast_id
      and r2.status = 'pending'
      and r2.claimed_at is null
    order by r2.id
    limit p_limit
    for update skip locked
  )
  returning r.id, r.email, r.first_name;
end;
$$;

revoke all on function public.claim_session_broadcast_recipients(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_session_broadcast_recipients(uuid, integer) to service_role;

-- Unsubscribe links in broadcast emails carry the recipient row id, exactly
-- as newsletter links do, so the same endpoint must understand both.
create or replace function public.unsubscribe_newsletter(p_token uuid)
returns table(org_name text, email text, already boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_org_id uuid;
  v_newsletter_id uuid;
  v_org_name text;
  v_already boolean;
begin
  select r.email, r.org_id, r.newsletter_id into v_email, v_org_id, v_newsletter_id
    from newsletter_recipients r where r.id = p_token;

  if v_email is null then
    select r.email, r.org_id, null::uuid into v_email, v_org_id, v_newsletter_id
      from session_broadcast_recipients r where r.id = p_token;
  end if;

  if v_email is null then
    raise exception 'That unsubscribe link is not valid.';
  end if;

  select o.name into v_org_name from organisations o where o.id = v_org_id;

  select exists (
    select 1 from newsletter_unsubscribes u
     where u.org_id = v_org_id and lower(u.email) = lower(v_email)
  ) into v_already;

  if not v_already then
    insert into newsletter_unsubscribes (org_id, email, source, newsletter_id)
    values (v_org_id, lower(v_email), 'link', v_newsletter_id)
    on conflict do nothing;
  end if;

  return query select v_org_name, v_email, v_already;
end;
$$;
