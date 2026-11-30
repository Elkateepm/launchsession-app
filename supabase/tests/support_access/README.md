# Support access tests

`./run.sh` starts a throwaway local Postgres 16 (port 54997, or `PGPORT_TEST`)
and never connects to Supabase. It:

1. loads `../profile_updates/bootstrap.sql` (the live `user_profiles` slice) and
   `bootstrap_extra.sql` (notify_users, the org write lock, the register-close
   trigger, the module gates and three stand-in org tables, copied from the
   live project on 30 Nov 2026);
2. replays `20261126_profile_updates_staff_only.sql` and
   `20261130120000_child_data_security.sql`, so the RESTRICTIVE
   `member_access` policy is on every table as it is live;
3. runs `before.sql`, which shows the org-move hole this migration closes;
4. applies `20261201120000_support_access.sql` twice (it must be re-runnable);
5. runs `tests.sql`: three organisations (Livity asking for help, the super
   admin's home organisation, and an unrelated one that must never be
   reachable), every step of request, approve, enter, leave, end, expire,
   decline, withdraw and lapse, and who can and cannot see or do each.

Expiry is tested by moving `expires_at` into the past and checking access is
gone **before** the sweep runs, then that the sweep sends the super admin home.

If the live definitions change, refresh the bootstrap files before trusting
the run.
