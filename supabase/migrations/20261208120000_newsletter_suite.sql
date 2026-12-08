-- Newsletter Studio suite: scheduling, colour themes, per-newsletter
-- unsubscribe numbers, and owners/managers in the audience.
--
-- Additive only: new nullable columns, a widened status check, replaced
-- functions with the same signatures, one trigger and one cron job.

-- 1. Columns ------------------------------------------------------------------
alter table public.newsletters
  add column if not exists scheduled_at timestamptz,
  add column if not exists scheduled_by uuid references auth.users(id) on delete set null,
  add column if not exists design jsonb not null default '{}'::jsonb,
  add column if not exists template_key text,
  add column if not exists last_error text;

alter table public.newsletters drop constraint if exists newsletters_status_check;
alter table public.newsletters add constraint newsletters_status_check
  check (status = any (array['draft', 'scheduled', 'sending', 'sent']));

create index if not exists newsletters_due_idx
  on public.newsletters (scheduled_at) where status = 'scheduled';

-- Which newsletter someone unsubscribed from, for its report. Nullable: an
-- unsubscribe added by hand belongs to no newsletter.
alter table public.newsletter_unsubscribes
  add column if not exists newsletter_id uuid references public.newsletters(id) on delete set null;

-- One unsubscribe per address per organisation. unsubscribe_newsletter()
-- said "on conflict do nothing" with nothing to conflict on, so a second click
-- added a second row. Existing duplicates (none at the time of writing) are
-- folded into the earliest first.
delete from public.newsletter_unsubscribes u
 using public.newsletter_unsubscribes v
 where u.org_id = v.org_id and lower(u.email) = lower(v.email)
   and (u.created_at, u.id) > (v.created_at, v.id);
create unique index if not exists newsletter_unsubscribes_org_email_key
  on public.newsletter_unsubscribes (org_id, lower(email));

-- 2. Who scheduled it ---------------------------------------------------------
-- The scheduled sender sends as scheduled_by, and checks then that this person
-- may still send. So the browser must not be able to name somebody else:
-- whoever puts a newsletter into "scheduled" (or edits one that is) becomes it.
create or replace function public.newsletter_stamp_scheduler()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'scheduled' then
    if new.scheduled_at is null then
      raise exception 'A scheduled newsletter needs a time to go out';
    end if;
    if auth.uid() is not null then
      new.scheduled_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_newsletter_stamp_scheduler on public.newsletters;
create trigger trg_newsletter_stamp_scheduler
  before insert or update on public.newsletters
  for each row execute function public.newsletter_stamp_scheduler();

-- 3. Unsubscribe remembers the newsletter ------------------------------------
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

-- 4. Owners and managers are in the audience ----------------------------------
-- The staff source only took 'admin' and 'staff', so an organisation's owner
-- and managers never got a newsletter sent "to staff". Owners join the
-- admins; managers join the staff. Everything else is unchanged.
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

-- 5. The scheduled sender ------------------------------------------------------
-- Every five minutes; does nothing (no HTTP call) unless a newsletter is due or
-- a big send has batches left. The API route does the sending and all the
-- permission checks; this only knocks on its door with the shared secret, as
-- trigger_trial_reminders() does for send-form-email.
create or replace function public.trigger_scheduled_newsletters()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
begin
  if not exists (
    select 1 from newsletters n
     where (n.status = 'scheduled' and n.scheduled_at <= now())
        or (n.status = 'sending' and exists (
              select 1 from newsletter_recipients r
               where r.newsletter_id = n.id and r.status = 'pending' and r.claimed_at is null))
  ) then
    return;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'db_event_secret' limit 1;
  if v_secret is null then
    raise warning 'trigger_scheduled_newsletters: db_event_secret missing, nothing sent';
    return;
  end if;

  perform net.http_post(
    url := 'https://app.launchsession.co.uk/api/send-volunteer-broadcast',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
    body := jsonb_build_object('type', 'scheduled_newsletters'),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function public.trigger_scheduled_newsletters() from public, anon, authenticated;
revoke all on function public.newsletter_stamp_scheduler() from public, anon, authenticated;

select cron.unschedule('newsletters-scheduled-send')
 where exists (select 1 from cron.job where jobname = 'newsletters-scheduled-send');
select cron.schedule('newsletters-scheduled-send', '*/5 * * * *', 'select public.trigger_scheduled_newsletters()');
