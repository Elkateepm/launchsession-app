-- A public mailing-list sign-up for each organisation.
--
-- Until now "the mailing list" was only people already in the records:
-- parents, volunteers and the team. There was no way for someone new -- a
-- neighbour, a funder, a parent thinking about joining -- to ask for the
-- newsletter. An organisation can now share one link,
-- app.launchsession.co.uk/subscribe/<slug>, where anyone leaves a first name
-- and an email address.
--
-- Double opt-in. Nobody is on the list until they click the link emailed to
-- that address, so the form cannot be used to sign somebody else up. The
-- wording they agreed to is kept with the row, with when they agreed and when
-- they confirmed, which is the record consent needs.
--
--   newsletter_subscribers         one row per address per organisation
--   join_mailing_list()            service_role only: api/send-form-email calls
--                                  it after its own origin, honeypot and per-IP
--                                  checks, then emails the link itself
--   confirm_mailing_list()         the emailed link: anon, single use, 7 days
--   resolve_newsletter_audience()  confirmed sign-ups join as 'subscriber'
--   cron 'mailing-list-tidy'       unconfirmed rows are deleted after 30 days
--
-- Leaving uses what is already there: every newsletter carries an unsubscribe
-- link, and newsletter_unsubscribes suppresses the address. Confirming again
-- later is a fresh, explicit yes, so it lifts that suppression; nothing else
-- does.

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  email text not null,
  first_name text,
  source text not null default 'sign_up_page',
  consent_text text not null,
  consented_at timestamptz not null default now(),
  confirm_token uuid,
  token_expires_at timestamptz,
  confirmation_sent_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint newsletter_subscribers_email_check
    check (email = lower(btrim(email)) and length(email) between 3 and 254 and position('@' in email) > 1),
  constraint newsletter_subscribers_first_name_check
    check (first_name is null or length(first_name) <= 80),
  constraint newsletter_subscribers_org_email_key unique (org_id, email)
);

create unique index if not exists newsletter_subscribers_confirm_token_key
  on public.newsletter_subscribers (confirm_token) where confirm_token is not null;
create index if not exists newsletter_subscribers_unconfirmed_idx
  on public.newsletter_subscribers (created_at) where confirmed_at is null;

-- The team can see their own sign-ups, behind the same gates as the
-- unsubscribe list. Nobody writes to the table directly: rows arrive through
-- join_mailing_list() and change through confirm_mailing_list().
alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from anon, authenticated;
grant select on public.newsletter_subscribers to authenticated;

drop policy if exists "org members read own org mailing list" on public.newsletter_subscribers;
create policy "org members read own org mailing list" on public.newsletter_subscribers
  for select to authenticated
  using (org_id in (select up.org_id from public.user_profiles up where up.id = (select auth.uid())));

drop policy if exists "member_access" on public.newsletter_subscribers;
create policy "member_access" on public.newsletter_subscribers
  as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));

drop policy if exists "module gate: messaging (all)" on public.newsletter_subscribers;
create policy "module gate: messaging (all)" on public.newsletter_subscribers
  as restrictive for all to authenticated
  using ((select public.module_can_view('messaging'))) with check ((select public.module_can_edit('messaging')));

drop policy if exists "portal accounts: none" on public.newsletter_subscribers;
create policy "portal accounts: none" on public.newsletter_subscribers
  as restrictive for all to authenticated
  using (not (select public.is_portal_user())) with check (not (select public.is_portal_user()));

-- Joining. Returns what the mailer needs and nothing reaches the browser: the
-- api/ route answers every accepted request the same way, so the form cannot
-- be used to find out who is already on a list.
--   kind 'confirm'  email the confirmation link (token)
--   kind 'already'  already on the list: email to say so, no link needed
--   kind 'none'     nothing to send (an email went to this address in the
--                   last five minutes)
create or replace function public.join_mailing_list(
  p_org_slug text,
  p_email text,
  p_first_name text default null
)
returns table (
  kind text, subscriber_id uuid, email text, first_name text, confirm_token uuid,
  org_id uuid, org_name text, org_slug text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_org record;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := nullif(btrim(coalesce(p_first_name, '')), '');
  v_consent text;
  v_row public.newsletter_subscribers%rowtype;
  v_unsubscribed boolean;
  v_kind text;
  v_send boolean;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That email address does not look valid.';
  end if;
  if length(coalesce(v_name, '')) > 80 then
    raise exception 'That name is longer than we can accept.';
  end if;

  select o.id, o.name, o.slug into v_org
    from public.organisations o
   where o.slug = p_org_slug and o.status in ('active', 'trial');
  if v_org.id is null then
    raise exception 'This mailing list is not available.';
  end if;

  if not public.check_rate_limit('mailing-list:org:' || v_org.id::text, 60, 3600)
     or not public.check_rate_limit('mailing-list:global', 500, 3600) then
    raise exception 'A lot of people have signed up just now. Please try again in a little while.';
  end if;

  v_consent := format('Yes, I would like news and updates from %s by email. I can unsubscribe at any time.', v_org.name);

  -- Two sign-ups for one address at the same moment meet here rather than
  -- failing on the unique key.
  insert into public.newsletter_subscribers (org_id, email, first_name, consent_text)
  values (v_org.id, v_email, v_name, v_consent)
  on conflict on constraint newsletter_subscribers_org_email_key do nothing;

  select * into v_row from public.newsletter_subscribers s
   where s.org_id = v_org.id and s.email = v_email
   for update;

  select exists (
    select 1 from public.newsletter_unsubscribes u
     where u.org_id = v_org.id and lower(u.email) = v_email
  ) into v_unsubscribed;

  -- Already confirmed and still receiving: nothing to agree to again.
  if v_row.confirmed_at is not null and not v_unsubscribed then
    v_kind := 'already';
  else
    v_kind := 'confirm';
  end if;

  v_send := v_row.confirmation_sent_at is null
            or v_row.confirmation_sent_at <= now() - interval '5 minutes';

  -- The name only changes on the way to a confirmation, never on a confirmed
  -- row: anyone can type someone's address, and newsletters greet people by
  -- this name.
  update public.newsletter_subscribers s set
    first_name = case when v_kind = 'confirm' then coalesce(v_name, s.first_name) else s.first_name end,
    consent_text = case when v_kind = 'confirm' then v_consent else s.consent_text end,
    consented_at = case when v_kind = 'confirm' then now() else s.consented_at end,
    -- A link already sent stays good, so an earlier email still works.
    confirm_token = case
      when v_kind <> 'confirm' then s.confirm_token
      when s.confirm_token is not null and s.token_expires_at > now() then s.confirm_token
      else gen_random_uuid() end,
    token_expires_at = case when v_kind = 'confirm' then now() + interval '7 days' else s.token_expires_at end,
    confirmation_sent_at = case when v_send then now() else s.confirmation_sent_at end
  where s.id = v_row.id
  returning * into v_row;

  return query select
    case when v_send then v_kind else 'none' end,
    v_row.id, v_row.email, v_row.first_name,
    case when v_send and v_kind = 'confirm' then v_row.confirm_token else null end,
    v_org.id, v_org.name, v_org.slug;
end;
$function$;

revoke execute on function public.join_mailing_list(text, text, text) from public, anon, authenticated;
grant  execute on function public.join_mailing_list(text, text, text) to service_role;

-- The emailed link. Anon-callable because the person has no account, but it
-- needs a token only their inbox holds; the token works once and for seven
-- days. Unknown, used and expired tokens all get the same answer.
create or replace function public.confirm_mailing_list(p_token uuid)
returns table (org_name text, org_slug text, first_name text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_row public.newsletter_subscribers%rowtype;
begin
  if not public.check_rate_limit('mailing-confirm:global', 300, 3600) then
    raise exception 'Too many attempts. Please try again shortly.';
  end if;

  select * into v_row from public.newsletter_subscribers s
   where s.confirm_token = p_token and s.token_expires_at > now()
   for update;
  if v_row.id is null then
    raise exception 'This link has expired or has already been used.';
  end if;

  update public.newsletter_subscribers s
     set confirmed_at = now(), confirm_token = null, token_expires_at = null
   where s.id = v_row.id;

  -- They have just said yes again, by email, to this organisation.
  delete from public.newsletter_unsubscribes u
   where u.org_id = v_row.org_id and lower(u.email) = v_row.email;

  return query
    select o.name, o.slug, v_row.first_name
      from public.organisations o where o.id = v_row.org_id;
end;
$function$;

revoke execute on function public.confirm_mailing_list(uuid) from public;
grant  execute on function public.confirm_mailing_list(uuid) to anon, authenticated;

-- The audience: everything as before, plus confirmed sign-ups as
-- 'subscriber'. Like volunteers they are not young people, so a group or
-- project filter skips them rather than letting everyone through.
create or replace function public.resolve_newsletter_audience(
  p_org_id uuid,
  p_roles text[],
  p_group_names text[] default '{}'::text[],
  p_project_ids uuid[] default '{}'::uuid[],
  p_manual_emails text[] default '{}'::text[],
  p_excluded_emails text[] default '{}'::text[]
)
returns table(email text, first_name text, source text, suppressed boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and p_org_id is distinct from (select up.org_id from user_profiles up where up.id = auth.uid()) then
    raise exception 'Not your organisation';
  end if;

  return query
  with raw as (
    -- Parents, via the child record. Archived children are excluded: their
    -- parents have left and should not keep receiving newsletters.
    select lower(trim(c.parent_email)) as addr,
           nullif(split_part(coalesce(c.parent_name,''), ' ', 1), '') as fname,
           'parent'::text as src
      from children c
     where c.org_id = p_org_id
       and 'parent' = any(p_roles)
       and coalesce(c.active, true)
       and coalesce(c.parent_email, '') <> ''
       and (cardinality(p_group_names) = 0 or c.group_name = any(p_group_names))
       and (
         cardinality(p_project_ids) = 0
         or exists (
           select 1 from attendance a
             join sessions s on s.id = a.session_id
            where a.child_id = c.id and s.project_id = any(p_project_ids)
         )
       )

    union all

    -- Volunteers. Inactive volunteers have left the organisation.
    -- Group and project filters describe young people, so they cannot narrow
    -- volunteers; while one is on, this source is skipped rather than silently
    -- returning everybody.
    select lower(trim(v.email)), v.first_name, 'volunteer'
      from volunteers v
     where v.org_id = p_org_id
       and 'volunteer' = any(p_roles)
       and coalesce(v.active, true)
       and coalesce(v.email, '') <> ''
       and cardinality(p_group_names) = 0
       and cardinality(p_project_ids) = 0

    union all

    select lower(trim(t.email)), t.first_name, t.bucket
      from (
        select up2.email, up2.first_name,
               case when up2.role in ('owner', 'admin') then 'admin'
                    when up2.role in ('manager', 'staff') then 'staff' end as bucket
          from user_profiles up2
         where up2.org_id = p_org_id
           and up2.status = 'active'
           and coalesce(up2.email, '') <> ''
      ) t
     where t.bucket = any(p_roles)
       and cardinality(p_group_names) = 0
       and cardinality(p_project_ids) = 0

    union all

    -- People who joined through the public sign-up page and confirmed by
    -- email. Unconfirmed sign-ups never get a newsletter.
    select ns.email, ns.first_name, 'subscriber'
      from newsletter_subscribers ns
     where ns.org_id = p_org_id
       and 'subscriber' = any(p_roles)
       and ns.confirmed_at is not null
       and cardinality(p_group_names) = 0
       and cardinality(p_project_ids) = 0

    union all

    -- Hand-added addresses: trustees, funders, a partner school.
    select lower(trim(m)), null::text, 'manual'
      from unnest(p_manual_emails) m
     where coalesce(trim(m), '') <> ''
  ),
  deduped as (
    -- One person, one email, even if they are a parent and a volunteer.
    select distinct on (r.addr) r.addr, r.fname, r.src
      from raw r
     where r.addr like '%@%'
     order by r.addr, r.src
  )
  select d.addr, d.fname, d.src,
         exists (
           select 1 from newsletter_unsubscribes u
            where u.org_id = p_org_id and lower(u.email) = d.addr
         )
    from deduped d
   where not exists (
     select 1 from unnest(p_excluded_emails) x where lower(trim(x)) = d.addr
   )
   order by d.addr;
end;
$$;

-- Sign-ups nobody confirmed are not kept: a name and an address that never
-- said yes are gone after 30 days.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'mailing-list-tidy') then
      perform cron.unschedule('mailing-list-tidy');
    end if;
    perform cron.schedule('mailing-list-tidy', '40 3 * * *',
      $job$delete from public.newsletter_subscribers where confirmed_at is null and created_at < now() - interval '30 days'$job$);
  end if;
end $$;
