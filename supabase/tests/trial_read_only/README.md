# Read-only after the trial tests

`./run.sh` starts a throwaway local Postgres 16 (port 54996, or `PGPORT_TEST`)
and never connects to Supabase. It:

1. loads `../profile_updates/bootstrap.sql`, `../support_access/bootstrap_extra.sql`
   and `bootstrap_extra.sql` (organisations' columns and update policy,
   invites, join links and requests, bank details, a gallery bucket's
   policies, and stand-ins for the live SECURITY DEFINER RPCs, copied from the
   live project on 2 Dec 2026);
2. replays the profile, child-data and support-access migrations so the
   RESTRICTIVE `member_access` policy and the support-note trigger are as live;
3. signs in the PostgREST way (`helpers.sql`: role in `request.jwt.claims`
   too, which is how the lock tells a member's RPC from a public form);
4. runs `before.sql`, which shows the holes: a lapsed organisation could
   create sessions through an RPC, rename itself, set section passwords,
   re-role people, save bank details and upload files;
5. applies `20261202120000_trial_end_read_only.sql` twice;
6. runs `tests.sql`: six organisations (lapsed, running, unfinished signup,
   no end date, cancelled, LaunchSession's own), every "cannot" checked to be
   refused by the lock itself (`t.locked`), every "can" (reading, own
   profile, charity claim, onboarding, claiming an invite, removing a member
   through the SET NULL cascade, public forms, service role, cron, paying)
   checked to still work, and a catalogue check that every table with
   `org_id` has the lock or is on the exempt list.

If the live definitions change, refresh the bootstrap files before trusting
the run.
