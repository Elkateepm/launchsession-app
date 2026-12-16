-- Livity's case: reminded 25 Nov for an 18 Dec end, then moved to 12 Jan.
insert into organisations (id, name, trial_expires_at) values ('00000000-0000-0000-0000-000000000001', 'livity', now() + interval '2 days');
insert into trial_reminders_sent (org_id, kind, sent_at) values ('00000000-0000-0000-0000-000000000001', 'ending_soon', now() - interval '1 day');
select t.ok(not t.due('00000000-0000-0000-0000-000000000001', 'ending_soon'), 'before: reminded once, not due again');
update organisations set trial_expires_at = now() + interval '27 days' where id = '00000000-0000-0000-0000-000000000001';
select t.ok(not t.has('00000000-0000-0000-0000-000000000001', 'ending_soon'), 'extended: the old reminder is cleared');
select t.ok(not t.due('00000000-0000-0000-0000-000000000001', 'ending_soon'), 'extended: not due yet, 27 days out');
update organisations set trial_expires_at = now() + interval '2 days 12 hours' where id = '00000000-0000-0000-0000-000000000001';
select t.ok(t.due('00000000-0000-0000-0000-000000000001', 'ending_soon'), 'three days before the new end: due again');

-- Nudged by an hour inside the window: no second email.
insert into organisations (id, name, trial_expires_at) values ('00000000-0000-0000-0000-000000000002', 'nudge', now() + interval '2 days');
insert into trial_reminders_sent (org_id, kind, sent_at) values ('00000000-0000-0000-0000-000000000002', 'ending_soon', now() - interval '2 hours');
update organisations set trial_expires_at = trial_expires_at + interval '1 hour' where id = '00000000-0000-0000-0000-000000000002';
select t.ok(t.has('00000000-0000-0000-0000-000000000002', 'ending_soon'), 'moved an hour: reminder kept, no repeat');

-- Lapsed, then given more time: the "ended" email can go again later.
insert into organisations (id, name, trial_expires_at) values ('00000000-0000-0000-0000-000000000003', 'lapsed', now() - interval '1 day');
insert into trial_reminders_sent (org_id, kind, sent_at) values
  ('00000000-0000-0000-0000-000000000003', 'ending_soon', now() - interval '3 days'),
  ('00000000-0000-0000-0000-000000000003', 'ended', now() - interval '12 hours'),
  ('00000000-0000-0000-0000-000000000003', 'archived', now() - interval '1 hour');
update organisations set trial_expires_at = now() + interval '14 days' where id = '00000000-0000-0000-0000-000000000003';
select t.ok(not t.has('00000000-0000-0000-0000-000000000003', 'ended') and not t.has('00000000-0000-0000-0000-000000000003', 'ending_soon'),
  'lapsed then extended: both trial reminders cleared');
select t.ok(t.has('00000000-0000-0000-0000-000000000003', 'archived'), 'archive reminder untouched');

-- Shortened: nothing cleared (no double send for the same window).
insert into organisations (id, name, trial_expires_at) values ('00000000-0000-0000-0000-000000000004', 'short', now() + interval '2 days');
insert into trial_reminders_sent (org_id, kind, sent_at) values ('00000000-0000-0000-0000-000000000004', 'ending_soon', now() - interval '1 hour');
update organisations set trial_expires_at = now() + interval '1 day' where id = '00000000-0000-0000-0000-000000000004';
select t.ok(t.has('00000000-0000-0000-0000-000000000004', 'ending_soon'), 'shortened: reminder kept');

-- Other column updates never fire it.
insert into organisations (id, name, trial_expires_at) values ('00000000-0000-0000-0000-000000000005', 'rename', now() + interval '2 days');
insert into trial_reminders_sent (org_id, kind, sent_at) values ('00000000-0000-0000-0000-000000000005', 'ending_soon', now() - interval '20 days');
update organisations set name = 'renamed' where id = '00000000-0000-0000-0000-000000000005';
select t.ok(t.has('00000000-0000-0000-0000-000000000005', 'ending_soon'), 'renaming leaves reminders alone');

-- From no end date to one: a stale reminder from an old trial is cleared.
insert into organisations (id, name, trial_expires_at) values ('00000000-0000-0000-0000-000000000006', 'nulled', null);
insert into trial_reminders_sent (org_id, kind, sent_at) values ('00000000-0000-0000-0000-000000000006', 'ending_soon', now() - interval '60 days');
update organisations set trial_expires_at = now() + interval '10 days' where id = '00000000-0000-0000-0000-000000000006';
select t.ok(not t.has('00000000-0000-0000-0000-000000000006', 'ending_soon'), 'null to a date: old reminder cleared');

-- Members cannot call the trigger function directly.
select t.ok(not has_function_privilege('authenticated', 'public.trg_trial_reminder_follows_end_date()', 'execute'), 'not callable by members');
