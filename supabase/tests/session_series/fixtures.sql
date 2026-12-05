-- Two organisations. In A: Sam plans (the actor), Lee leads, Priya supports,
-- Vic volunteers. In B: Bo plans.
insert into public.organisations (id, slug) values
  ('00000000-0000-0000-0000-0000000000a1', 'org-a'), ('00000000-0000-0000-0000-0000000000b1', 'org-b');
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000005a'), ('00000000-0000-0000-0000-00000000006a'), ('00000000-0000-0000-0000-00000000008a'),
  ('00000000-0000-0000-0000-00000000007a'), ('00000000-0000-0000-0000-00000000005b');
insert into public.user_profiles (id, org_id, role, full_name) values
  ('00000000-0000-0000-0000-00000000005a', '00000000-0000-0000-0000-0000000000a1', 'staff', 'Sam'),
  ('00000000-0000-0000-0000-00000000006a', '00000000-0000-0000-0000-0000000000a1', 'staff', 'Lee'),
  ('00000000-0000-0000-0000-00000000008a', '00000000-0000-0000-0000-0000000000a1', 'staff', 'Priya'),
  ('00000000-0000-0000-0000-00000000007a', '00000000-0000-0000-0000-0000000000a1', 'volunteer', 'Vic'),
  ('00000000-0000-0000-0000-00000000005b', '00000000-0000-0000-0000-0000000000b1', 'staff', 'Bo');
insert into public.children (id, org_id, first_name, group_name) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'Ada', 'Juniors'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', 'Ben', 'Juniors');
insert into vault.decrypted_secrets values ('db_event_secret', 'test-secret');

-- Sign in the way the shim's auth.uid() reads it.
create schema t;
grant usage on schema t to authenticated, anon;
create function t.as_user(p_user uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', p_user::text, true) $$;
create function t.check(ok boolean, label text) returns text language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FAIL: %', label; end if; return 'ok  ' || label; end $$;
create function t.pushes(p_kind text) returns bigint language sql security definer as
  $$ select count(*) from net.calls where body->>'event_type' = p_kind $$;
grant execute on all functions in schema t to authenticated, anon;
