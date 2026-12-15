-- Birthday wishes by WhatsApp as well as email (Home's "Birthdays this
-- week" card, 10 Dec 2026).
--
-- The table keeps its name and its one-row-per-birthday-year promise: a
-- family gets one birthday wish, whichever channel staff chose, so an
-- email and a WhatsApp can never both land for the same birthday. The new
-- channel column says which one it was. A WhatsApp row is 'shared', not
-- 'sent': tapping the button opens WhatsApp with the message typed, and
-- only the staff member's own tap inside WhatsApp sends it — the same
-- honest wording Broadcast uses for its WhatsApp shares.
--
-- Writes stay service-role only (api/send-form-email.js claims the row);
-- the staff read policy is unchanged.

alter table public.birthday_emails
  add column if not exists channel text not null default 'email'
    check (channel in ('email', 'whatsapp'));

alter table public.birthday_emails
  drop constraint if exists birthday_emails_status_check;

alter table public.birthday_emails
  add constraint birthday_emails_status_check
    check (status in ('sending', 'sent', 'shared'));
