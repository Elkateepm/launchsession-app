-- Test helpers: log in as a fixture, assert, expect a failure.
create schema t;
grant usage on schema t to anon, authenticated;
create table t.who (name text primary key, id uuid);
grant select on t.who to anon, authenticated;

-- Sign in as a fixture (null = signed out, as anon). Session-level, like PostgREST.
create function t.as(p_name text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce((select id::text from t.who where name = p_name), ''), false);
  perform set_config('role', case when p_name is null then 'anon' else 'authenticated' end, false);
end $$;
grant execute on function t.as(text) to anon, authenticated;

create function t.id(p_name text) returns uuid language sql stable as $$ select id from t.who where name = p_name $$;
grant execute on function t.id(text) to anon, authenticated;

create function t.ok(p_cond boolean, p_label text) returns text language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'FAIL: %', p_label; end if;
  return 'ok   ' || p_label;
end $$;
grant execute on function t.ok(boolean, text) to anon, authenticated;

-- True when the statement raises (an RLS refusal, a guard, a permission error).
create function t.fails(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end $$;
grant execute on function t.fails(text) to anon, authenticated;

create function t.org(p_slug text) returns uuid language sql stable security definer as
  $$ select id from public.organisations where slug = p_slug $$;
grant execute on function t.org(text) to anon, authenticated;
-- Rows of an org's children / sessions / notes the current login can see.
create function t.kids(p_org text) returns bigint language sql stable as
  $$ select count(*) from public.children c where c.org_id = t.org(p_org) $$;
grant execute on function t.kids(text) to anon, authenticated;
