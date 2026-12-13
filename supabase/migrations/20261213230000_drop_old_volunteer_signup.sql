-- 20261212133000_volunteer_ethnicity added p_ethnicity by creating a new
-- 24-argument submit_volunteer_application, but the previous 23-argument
-- version was left behind, still executable by anon. Both give defaults to
-- their optional fields, so a call without p_ethnicity matches both and
-- PostgREST refuses it as ambiguous. The app always sends p_ethnicity, so
-- only the 24-argument version is in use: drop the leftover.
drop function if exists public.submit_volunteer_application(
  text, text, text, text, text, date, text, text, text[], text[], text, date,
  text, text, text, text, text, text, text, text, text, integer, boolean
);
