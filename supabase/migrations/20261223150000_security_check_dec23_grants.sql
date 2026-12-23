-- Security check, 23 Dec 2026: least-privilege grants. NOT APPLIED LIVE.
--
-- Nothing here is reachable today (PostgREST exposes only public and
-- graphql_public, and no anon policy matches these tables), so this closes
-- defence-in-depth gaps rather than a live leak:
--
-- 1. private.children_records -- every young person's record -- carried
--    the default ALL grant to anon, TRUNCATE included. TRUNCATE ignores RLS.
--    public.children is a security_invoker view, so signed-in members still
--    need SELECT/INSERT/UPDATE/DELETE here; anon needs nothing, and nobody
--    needs TRUNCATE, REFERENCES or TRIGGER.
-- 2. Four public tables still granted anon every privilege. Anon reaches
--    them only through SECURITY DEFINER RPCs (submit_website_enquiry and
--    friends), which do not need the grant.
-- 3. retention_deletion_starts() had no fixed search_path (advisor 0011).
-- 4. current_user_org_id() looked a member up by the e-mail in their JWT.
--    Nothing calls it (no policy, function, app or console code), and
--    e-mail confirmation is off, so an e-mail is not proof of anything.
--    Callers lose EXECUTE; the function itself is left for the user to drop.

revoke all on table private.children_records from anon;
revoke truncate, references, trigger on table private.children_records from authenticated;

revoke all on table public.session_review_snoozes from anon;
revoke all on table public.website_addon_requests from anon;
revoke all on table public.website_enquiries from anon;
revoke all on table public.website_notices from anon;

alter function public.retention_deletion_starts() set search_path = pg_catalog, public;

revoke execute on function public.current_user_org_id() from public, anon, authenticated;
