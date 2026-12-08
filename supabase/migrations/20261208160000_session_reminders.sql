-- Share session: email reminders for one session.
--
-- A reminder is a newsletter (template_key 'session_reminder') whose
-- audience is { session_id }. /api/send-volunteer-broadcast resolves its
-- people here instead of resolve_newsletter_audience, and the Share session
-- panel calls it to count who would get it.
--
-- Additive only: one new function. No table changes.
--
-- Who counts, matching lib/sessionPeople.js:
--   parent    : parent_email of each young person on the session's register
--               (attendance rows), except anyone marked absent or archived
--   staff     : the lead, plus session_staff rows that are not volunteers
--   volunteer : session_staff rows with role 'volunteer', or the old shape
--               with only a volunteer_id (read from volunteers)
-- Each address appears once, under one source, with its unsubscribe state, so
-- the composer can say "3 people have unsubscribed" as newsletters do.

create or replace function public.resolve_session_reminder_audience(
  p_org_id uuid,
  p_session_id uuid,
  p_groups text[],
  p_excluded_emails text[] default '{}'::text[]
)
returns table(email text, first_name text, source text, suppressed boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_lead uuid;
begin
  -- Signed-in callers: only their own organisation, and only people who can
  -- send newsletters. This returns parents' email addresses, so volunteers
  -- and portal accounts must not be able to read it. The service role (the
  -- send route) has no auth.uid() and checks the sender itself.
  if auth.uid() is not null then
    if not exists (
      select 1 from user_profiles up
       where up.id = auth.uid()
         and up.org_id = p_org_id
         and up.role in ('owner', 'admin', 'manager', 'staff')
         and coalesce(up.status, 'active') = 'active'
    ) then
      raise exception 'Not allowed';
    end if;
  end if;

  select s.lead_staff_id into v_lead
    from sessions s
   where s.id = p_session_id and s.org_id = p_org_id;
  if not found then
    raise exception 'Session not found';
  end if;

  return query
  with raw as (
    select lower(trim(c.parent_email)) as addr,
           nullif(split_part(coalesce(c.parent_name, ''), ' ', 1), '') as fname,
           'parent'::text as src
      from attendance a
      join children c on c.id = a.child_id and c.org_id = p_org_id
     where a.session_id = p_session_id
       and a.org_id = p_org_id
       and 'parent' = any(p_groups)
       and coalesce(a.status, 'expected') <> 'absent'
       and coalesce(c.active, true)
       and coalesce(c.parent_email, '') <> ''

    union all

    select lower(trim(up.email)), up.first_name, 'staff'
      from user_profiles up
     where up.org_id = p_org_id
       and 'staff' = any(p_groups)
       and coalesce(up.status, 'active') = 'active'
       and coalesce(up.email, '') <> ''
       and (
         up.id = v_lead
         or exists (
           select 1 from session_staff ss
            where ss.session_id = p_session_id
              and ss.org_id = p_org_id
              and ss.user_id = up.id
              and coalesce(ss.role, '') <> 'volunteer'
         )
       )

    union all

    select lower(trim(up.email)), up.first_name, 'volunteer'
      from session_staff ss
      join user_profiles up on up.id = ss.user_id and up.org_id = p_org_id
     where ss.session_id = p_session_id
       and ss.org_id = p_org_id
       and ss.role = 'volunteer'
       and 'volunteer' = any(p_groups)
       and coalesce(up.status, 'active') = 'active'
       and coalesce(up.email, '') <> ''

    union all

    select lower(trim(v.email)), v.first_name, 'volunteer'
      from session_staff ss
      join volunteers v on v.id = ss.volunteer_id and v.org_id = p_org_id
     where ss.session_id = p_session_id
       and ss.org_id = p_org_id
       and ss.user_id is null
       and 'volunteer' = any(p_groups)
       and coalesce(v.active, true)
       and coalesce(v.email, '') <> ''
  ),
  deduped as (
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
$function$;

revoke all on function public.resolve_session_reminder_audience(uuid, uuid, text[], text[]) from public, anon;
grant execute on function public.resolve_session_reminder_audience(uuid, uuid, text[], text[]) to authenticated, service_role;
