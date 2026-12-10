-- Broadcast duplicate window + delivery-log names.
--
-- last_sent_at is stamped on every dispatch (the first send and each
-- Retry failed), so the duplicate warning and the identical-send guard
-- run from the last send activity. Keying them to creation meant an
-- identical re-send a minute after a retry produced no warning at all.
-- sent_at keeps the original send time; history display is unchanged.
alter table public.session_broadcasts
  add column if not exists last_sent_at timestamptz;

update public.session_broadcasts
   set last_sent_at = sent_at
 where last_sent_at is null
   and sent_at is not null;

-- display_name is the name the delivery log shows for a recipient.
-- resolve_session_broadcast_audience has always resolved it (the
-- child's name for a family, the full name for staff and volunteers)
-- but it was never stored, so team members reached the log as bare
-- email addresses.
alter table public.session_broadcast_recipients
  add column if not exists display_name text;

update public.session_broadcast_recipients
   set display_name = coalesce(
         nullif(trim(coalesce(child_name, '')), ''),
         nullif(trim(coalesce(parent_name, '')), ''),
         nullif(trim(coalesce(first_name, '')), ''))
 where display_name is null;

-- Team rows: prefer the full name from the profile / volunteer record
-- over the first-name fallback above.
update public.session_broadcast_recipients r
   set display_name = coalesce(
         nullif(trim(coalesce(up.full_name, '')), ''),
         nullif(trim(coalesce(v.first_name, '') || ' ' || coalesce(v.last_name, '')), ''),
         r.display_name)
  from public.session_staff ss
  left join public.user_profiles up on up.id = ss.user_id
  left join public.volunteers v on v.id = ss.volunteer_id
 where r.person_key = 'staff:' || ss.id::text
   and ss.org_id = r.org_id;

update public.session_broadcast_recipients r
   set display_name = coalesce(nullif(trim(coalesce(up.full_name, '')), ''), r.display_name)
  from public.user_profiles up
 where r.person_key = 'lead:' || up.id::text
   and up.org_id = r.org_id;
