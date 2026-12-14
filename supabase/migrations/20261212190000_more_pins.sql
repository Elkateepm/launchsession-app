-- More sheet pins: each person's four pinned areas, stored on their
-- profile so they follow them between phones.
--
-- Additive and backward-compatible: the live frontend neither reads nor
-- writes this column, and nothing here makes the server require anything
-- current forms do not send. Safe to apply before the matching frontend
-- merges; the frontend must not ship before this lands, because it
-- selects the column with the profile.
--
-- Null means the person has never chosen pins (the sheet applies its
-- defaults); an empty array means they chose none. The sheet validates
-- the ids against the areas that viewer can open, so a stale pin for a
-- module since switched off is dropped in the UI, never followed.
--
-- No new policy: pins are written through the existing "update profiles"
-- policy (own row, or owner/admin/manager of the org) and read with the
-- profile. The privilege/status guard triggers do not cover this column
-- and do not need to -- it grants nothing.

alter table public.user_profiles
  add column if not exists more_pins text[];

comment on column public.user_profiles.more_pins is
  'Area ids pinned in the mobile More sheet (max 4, enforced in the UI). Null = never chosen, sheet defaults apply.';
