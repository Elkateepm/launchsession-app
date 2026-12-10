-- WhatsApp-link and copy broadcasts are recorded too, so the session's
-- history shows them. Their recipients were not emailed by LaunchSession --
-- the sender shared the message from their own WhatsApp -- so they get a
-- 'shared' status rather than borrowing 'sent'.

alter table public.session_broadcast_recipients
  drop constraint if exists session_broadcast_recipients_status_check;
alter table public.session_broadcast_recipients
  add constraint session_broadcast_recipients_status_check
  check (status in ('pending', 'sent', 'failed', 'skipped_no_email', 'skipped_opted_out', 'shared'));
