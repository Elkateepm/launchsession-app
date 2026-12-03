-- Feedback and reflection forms about a session that has run.
--
-- A public form link can now carry the session it is about
-- (/forms/<org>/<form>?s=<session id>), so one feedback form serves every
-- session and each reply says which one it describes.
--
-- The app works before this is applied: forms still open and send, the replies
-- are just not tied to a session until it is.

alter table public.form_submissions
  add column if not exists session_id uuid references public.sessions(id) on delete set null;

create index if not exists idx_form_submissions_session
  on public.form_submissions(session_id) where session_id is not null;

-- Same function as before with one more argument. The old signature has to go
-- first: kept beside this one, every four-argument call would be ambiguous.
drop function if exists public.submit_public_form(uuid, jsonb, text, uuid);

create or replace function public.submit_public_form(
  p_form_id uuid, p_data jsonb, p_name text default null,
  p_recipient_id uuid default null, p_session_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_org uuid;
  v_flags text[] := '{}';
  v_id uuid;
  v_answers text;
  v_recent int;
  v_recipient uuid;
  v_child uuid;
  v_session uuid;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Invalid submission.';
  end if;

  if length(p_data::text) > 100000 or (select count(*) from jsonb_object_keys(p_data)) > 200 then
    raise exception 'This submission is too large.';
  end if;

  select f.org_id into v_org
  from public.org_forms f
  where f.id = p_form_id
    and f.visibility = 'public'
    and coalesce(f.status, case when f.is_active then 'active' else 'draft' end) = 'active'
    and (f.closing_date is null or f.closing_date >= (now() at time zone 'Europe/London')::date);

  if v_org is null then
    raise exception 'This form is not accepting responses.';
  end if;

  if p_recipient_id is not null then
    select r.id, r.child_id into v_recipient, v_child
    from public.form_recipients r
    where r.id = p_recipient_id
      and r.form_id = p_form_id
      and r.org_id = v_org;
  end if;

  -- Only a session this form was sent out for, in the form's own organisation.
  -- Anything else is dropped rather than refused: the reply matters more than
  -- the link it came through.
  if p_session_id is not null then
    select s.id into v_session
    from public.sessions s
    where s.id = p_session_id
      and s.org_id = v_org
      and exists (
        select 1 from public.session_forms sf
        where sf.session_id = s.id and sf.form_id = p_form_id and sf.org_id = v_org
      );
  end if;

  -- A whole session answers at once when the QR code goes up at the end, so a
  -- form sent for a session gets more room than one opened from a plain link.
  select count(*) into v_recent
  from public.form_submissions
  where form_id = p_form_id and created_at > now() - interval '1 minute';
  if v_recent > (case when v_session is null then 20 else 100 end) then
    raise exception 'Too many submissions just now. Please try again shortly.';
  end if;

  select string_agg(value, ' ') into v_answers
  from jsonb_each_text(p_data) where value is not null;
  v_answers := coalesce(v_answers, '');

  if v_answers ~* '(allerg|epipen|anaphyla)'
     and v_answers !~* '(no known allerg|none|no allerg|n/?a)' then
    v_flags := array_append(v_flags, 'medical');
  end if;

  if v_answers ~* '(medication|inhaler|insulin|epipen)'
     and v_answers !~* '(no medication|none|not applicable|n/?a)' then
    v_flags := array_append(v_flags, 'medication');
  end if;

  if v_answers ~* 'withdraw' then
    v_flags := array_append(v_flags, 'consent_withdrawn');
  end if;

  insert into public.form_submissions (
    form_id, org_id, data, submitted_name, flags, review_status, recipient_id, linked_child_id, session_id
  )
  values (
    p_form_id, v_org, p_data, nullif(trim(coalesce(p_name, '')), ''), v_flags,
    case when array_length(v_flags, 1) is null then 'new' else 'needs_review' end,
    v_recipient, v_child, v_session
  )
  returning id into v_id;

  if v_recipient is not null then
    update public.form_recipients
       set status = 'completed', completed_at = now(), submission_id = v_id
     where id = v_recipient and status <> 'completed';
  end if;

  return v_id;
end $function$;

revoke all on function public.submit_public_form(uuid, jsonb, text, uuid, uuid) from public;
grant execute on function public.submit_public_form(uuid, jsonb, text, uuid, uuid) to anon, authenticated, service_role;

-- What the public page may say about the session: its title and date, and only
-- once staff have sent this form out for it. Never the venue or who was there.
create or replace function public.get_public_form_session(p_form_id uuid, p_session_id uuid)
returns table(title text, session_date date)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select s.title, s.session_date
  from public.sessions s
  join public.session_forms sf on sf.session_id = s.id and sf.form_id = p_form_id and sf.org_id = s.org_id
  join public.org_forms f on f.id = p_form_id and f.org_id = s.org_id
  where s.id = p_session_id
    and f.visibility = 'public'
    and coalesce(f.status, case when f.is_active then 'active' else 'draft' end) = 'active'
  limit 1;
$function$;

revoke all on function public.get_public_form_session(uuid, uuid) from public;
grant execute on function public.get_public_form_session(uuid, uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
