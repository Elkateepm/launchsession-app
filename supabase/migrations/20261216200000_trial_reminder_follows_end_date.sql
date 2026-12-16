-- Trial reminders follow the trial's current end date.
--
-- Every organisation on a trial is emailed three days before its trial ends
-- (ending_soon) and once it has lapsed (ended). trial_reminders_sent holds one
-- row per (org, kind) so the daily sweep never sends twice. That row outlived
-- the date it was about: when staff extended a trial, the organisation had
-- already "used" its reminder and heard nothing before the new end date.
-- Livity Youth Edinburgh, moved from 18 Dec to 12 Jan on 16 Dec 2026, was
-- the case that showed it.
--
-- Now, whenever trial_expires_at moves later, a reminder that was about the
-- old date is cleared, so the sweep sends it again for the new one:
--   ending_soon: cleared if it went out before the new three-day window opens
--   ended:       cleared if it went out before the new end date
-- A reminder already sent inside the new window is left alone, so nudging
-- the date by an hour never sends a second email. Archive and deletion
-- reminders are not touched.

create or replace function public.trg_trial_reminder_follows_end_date()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.trial_expires_at is not null
     and (old.trial_expires_at is null or new.trial_expires_at > old.trial_expires_at) then
    delete from public.trial_reminders_sent r
    where r.org_id = new.id
      and (
        (r.kind = 'ending_soon' and r.sent_at < new.trial_expires_at - interval '3 days')
        or (r.kind = 'ended' and r.sent_at < new.trial_expires_at)
      );
  end if;
  return new;
end;
$$;

revoke all on function public.trg_trial_reminder_follows_end_date() from public, anon, authenticated;

drop trigger if exists trial_reminder_follows_end_date on public.organisations;
create trigger trial_reminder_follows_end_date
  after update of trial_expires_at on public.organisations
  for each row
  when (new.trial_expires_at is distinct from old.trial_expires_at)
  execute function public.trg_trial_reminder_follows_end_date();
