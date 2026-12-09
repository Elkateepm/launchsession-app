-- Deleting a session takes everything that only exists because of it.
--
-- Before this, session_reflections pointed at sessions with no ON DELETE
-- rule, so any session with a reflection could not be deleted at all
-- ("violates foreign key constraint session_reflections_session_id_fkey"),
-- and the Sessions list's Delete failed silently.
--
-- Goes with the session (ON DELETE CASCADE):
--   already: attendance, attendance_corrections, session_staff, session_notes,
--            session_outcomes, session_tasks, session_forms, session_headcounts,
--            session_volunteer_requests, session_volunteer_slots,
--            session_follow_up_actions, risk_assessment_sessions
--   now:     session_reflections (its follow-up actions cascade from it),
--            resource_bookings (frees the room or kit), volunteer_attendance,
--            risk_dynamic_updates (no link before)
--
-- Kept, with the link to the session cleared (ON DELETE SET NULL), because
-- they are records in their own right that must outlive a session:
--   child_injuries, form_submissions, payment_charges, gallery_photos,
--   message_threads (already), org_forms and fundraising_campaigns (now; no
--   link before).
--
-- Left alone on purpose: cause_for_concern (safeguarding), and the audit logs
-- (attendance_audit_log, deleted_register_audit). They keep the session id as
-- history and have no foreign key.

alter table public.session_reflections drop constraint session_reflections_session_id_fkey,
  add constraint session_reflections_session_id_fkey foreign key (session_id) references public.sessions(id) on delete cascade;

alter table public.resource_bookings drop constraint resource_bookings_session_id_fkey,
  add constraint resource_bookings_session_id_fkey foreign key (session_id) references public.sessions(id) on delete cascade;

alter table public.volunteer_attendance drop constraint volunteer_attendance_session_id_fkey,
  add constraint volunteer_attendance_session_id_fkey foreign key (session_id) references public.sessions(id) on delete cascade;

update public.risk_dynamic_updates r set session_id = null
  where r.session_id is not null and not exists (select 1 from public.sessions s where s.id = r.session_id);
alter table public.risk_dynamic_updates
  add constraint risk_dynamic_updates_session_id_fkey foreign key (session_id) references public.sessions(id) on delete cascade;

update public.org_forms f set linked_session_id = null
  where f.linked_session_id is not null and not exists (select 1 from public.sessions s where s.id = f.linked_session_id);
alter table public.org_forms
  add constraint org_forms_linked_session_id_fkey foreign key (linked_session_id) references public.sessions(id) on delete set null;

update public.fundraising_campaigns c set linked_session_id = null
  where c.linked_session_id is not null and not exists (select 1 from public.sessions s where s.id = c.linked_session_id);
alter table public.fundraising_campaigns
  add constraint fundraising_campaigns_linked_session_id_fkey foreign key (linked_session_id) references public.sessions(id) on delete set null;

create index if not exists risk_dynamic_updates_session_id_idx on public.risk_dynamic_updates(session_id);
create index if not exists org_forms_linked_session_id_idx on public.org_forms(linked_session_id);
create index if not exists fundraising_campaigns_linked_session_id_idx on public.fundraising_campaigns(linked_session_id);
