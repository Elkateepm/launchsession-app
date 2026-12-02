-- Birthday emails from Home's "Birthdays this week" card.
--
-- One row per young person per birthday year. The unique key is the whole
-- point: a double-tap, a retry or a second member of staff on another phone
-- can never send a family two birthday emails for the same birthday. The row
-- is claimed by the server (api/send-form-email.js, type 'birthday_email')
-- before the email goes out, and removed again if the send fails, so a failed
-- send can be retried while a successful one cannot be repeated.
--
-- Rows are written only by the server with the service role. Staff can read
-- their own organisation's rows so the card can say "Sent". The row holds no
-- email address: the address stays on the children row and is looked up by
-- the server at send time.

create table if not exists public.birthday_emails (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organisations(id) on delete cascade,
  child_id       uuid not null references public.children(id) on delete cascade,
  birthday_year  integer not null check (birthday_year between 1900 and 2200),
  birthday_date  date not null,
  status         text not null default 'sending' check (status in ('sending', 'sent')),
  sent_by        uuid,
  sent_by_name   text,
  created_at     timestamptz not null default now(),
  sent_at        timestamptz,
  constraint birthday_emails_once_per_year unique (child_id, birthday_year)
);

create index if not exists birthday_emails_org_year on public.birthday_emails (org_id, birthday_year);

alter table public.birthday_emails enable row level security;

revoke all on public.birthday_emails from anon, authenticated;
grant select on public.birthday_emails to authenticated;
grant all on public.birthday_emails to service_role;

-- Read: the organisation's own approved staff (owner, admin, manager, staff),
-- not volunteers or portal accounts. Both helpers are wrapped so they run once
-- per query; is_org_staff gets the caller's org, not the row's, which is why
-- it can be wrapped -- the org_id test on the row does the per-row part.
drop policy if exists birthday_emails_staff_read on public.birthday_emails;
create policy birthday_emails_staff_read on public.birthday_emails
  for select to authenticated
  using (
    org_id = (select public.get_my_org_id())
    and (select public.is_org_staff((select public.get_my_org_id())))
  );

-- No insert, update or delete policies: only the service role writes.
