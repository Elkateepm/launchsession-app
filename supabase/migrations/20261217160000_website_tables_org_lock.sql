-- Website add-on tables follow the read-only rule.
--
-- 20261202140000_trial_end_read_only put trg_org_write_lock on every
-- org-scoped table so an organisation whose plan has ended can read but not
-- write. The four tables from 20261215000000_website_tab came later and were
-- missed. The lock refuses writes made by a signed-in member of the locked
-- organisation, straight to the table or through an RPC; visitors, the
-- organisation's website (anon key), LaunchSession staff who are not members,
-- cascades and server jobs are not affected.
--
--   website_notices         'allow_delete'. No new or changed notices, but a
--                           member can still take a notice down: it is shown
--                           on the public website, and an organisation that
--                           has stopped paying must not be stuck with a wrong
--                           or out-of-date banner. Same reasoning as
--                           team_join_links.
--   website_enquiries       all writes. Triage (status, note, assigning) and
--                           deleting are refused, like every other record a
--                           locked organisation holds. New enquiries still
--                           arrive: submit_website_enquiry() is called by the
--                           organisation's website with the anon key, which
--                           the lock never applies to, so nothing a visitor
--                           sends is lost and the inbox stays readable.
--   website_addon_requests  'insert_only'. A locked organisation can't ask for
--                           the add-on (it's on top of a plan they no longer
--                           have, and the page would be read-only anyway); the
--                           error points them to Settings > Billing. Withdrawing
--                           a pending request stays possible, and LaunchSession
--                           approving or declining one is not affected.
--   website_connections     all writes. Members have no access to it at all;
--                           only connect_website() (LaunchSession staff) and
--                           submit_website_enquiry() (anon) write it, so this
--                           changes nothing today. It is here so the rule
--                           "every org-scoped table carries the lock" holds.
--
-- Additive: four triggers, no data changed. Re-runnable.

drop trigger if exists trg_org_write_lock on public.website_notices;
create trigger trg_org_write_lock
  before insert or update or delete on public.website_notices
  for each row execute function public.enforce_org_write_lock('allow_delete');

drop trigger if exists trg_org_write_lock on public.website_enquiries;
create trigger trg_org_write_lock
  before insert or update or delete on public.website_enquiries
  for each row execute function public.enforce_org_write_lock();

drop trigger if exists trg_org_write_lock on public.website_addon_requests;
create trigger trg_org_write_lock
  before insert or update or delete on public.website_addon_requests
  for each row execute function public.enforce_org_write_lock('insert_only');

drop trigger if exists trg_org_write_lock on public.website_connections;
create trigger trg_org_write_lock
  before insert or update or delete on public.website_connections
  for each row execute function public.enforce_org_write_lock();
