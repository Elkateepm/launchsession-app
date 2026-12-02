-- On top of ../support_access/helpers.sql: sign in the way PostgREST does,
-- with the role in request.jwt.claims as well as the sub. The lock tells a
-- signed-in member's RPC from a public form by that role, and current_user
-- alone cannot (inside SECURITY DEFINER it is the owner).
create or replace function t.as(p_name text) returns void language plpgsql as $$
declare v_id text := coalesce((select id::text from t.who where name = p_name), '');
begin
  perform set_config('request.jwt.claim.sub', v_id, false);
  perform set_config('request.jwt.claims',
    case when p_name is null then '{"role":"anon"}'
         else json_build_object('sub', v_id, 'role', 'authenticated')::text end, false);
  perform set_config('role', case when p_name is null then 'anon' else 'authenticated' end, false);
end $$;

-- A server route with the service key (Stripe webhook, api/ routes).
create function t.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', false);
  perform set_config('role', 'service_role', false);
end $$;

-- pg_cron / a migration: no request at all.
create function t.as_cron() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '', false);
  perform set_config('role', 'postgres', false);
end $$;
grant execute on function t.as_service(), t.as_cron() to anon, authenticated, service_role;
grant usage on schema t to service_role;
grant select on t.who to service_role;
grant execute on function t.id(text), t.org(text), t.ok(boolean, text), t.fails(text), t.as(text) to service_role;

-- True only when the statement is refused by the read-only lock itself, not
-- by some other rule -- so a "cannot" case proves the lock did it.
create function t.locked(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlerrm like 'ORG_BILLING_LOCKED:%';
end $$;
grant execute on function t.locked(text) to anon, authenticated, service_role;
