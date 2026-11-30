-- Three organisations: livity (L, the one asking for help), home (S, the
-- super admin's own organisation) and other (X, must never be reachable).
insert into public.organisations (id, slug, name, plan) values
  ('11111111-0000-0000-0000-000000000000', 'livity', 'Livity', 'trial'),
  ('22222222-0000-0000-0000-000000000000', 'home',   'Home org', 'trial'),
  ('33333333-0000-0000-0000-000000000000', 'other',  'Other org', 'trial');

insert into t.who values
  ('super',   '00000000-0000-0000-0000-0000000000c1'),
  ('ownerL',  '00000000-0000-0000-0000-0000000000d1'),
  ('adminL',  '00000000-0000-0000-0000-0000000000d2'),
  ('staffL',  '00000000-0000-0000-0000-0000000000d3'),
  ('pendL',   '00000000-0000-0000-0000-0000000000d4'),
  ('adminS',  '00000000-0000-0000-0000-0000000000e1'),
  ('adminX',  '00000000-0000-0000-0000-0000000000f1'),
  ('staffX',  '00000000-0000-0000-0000-0000000000f2');
insert into auth.users (id, email) select id, name || '@example.test' from t.who;
insert into public.user_profiles (id, email, org_id, full_name, role, approval_status) values
  (t.id('super'),  'super@example.test',  '22222222-0000-0000-0000-000000000000', 'Sam Support', 'admin', 'approved'),
  (t.id('ownerL'), 'ownerL@example.test', '11111111-0000-0000-0000-000000000000', 'Olu Owner',   'owner', 'approved'),
  (t.id('adminL'), 'adminL@example.test', '11111111-0000-0000-0000-000000000000', 'Ada Admin',   'admin', 'approved'),
  (t.id('staffL'), 'staffL@example.test', '11111111-0000-0000-0000-000000000000', 'Stu Staff',   'staff', 'approved'),
  (t.id('pendL'),  'pendL@example.test',  '11111111-0000-0000-0000-000000000000', 'Pat Pending', 'admin', 'pending'),
  (t.id('adminS'), 'adminS@example.test', '22222222-0000-0000-0000-000000000000', 'Hal Home',    'admin', 'approved'),
  (t.id('adminX'), 'adminX@example.test', '33333333-0000-0000-0000-000000000000', 'Xan Other',   'admin', 'approved'),
  (t.id('staffX'), 'staffX@example.test', '33333333-0000-0000-0000-000000000000', 'Xi Staff',    'staff', 'approved');
insert into public.super_admins values (t.id('super'));

insert into public.children (org_id, name) values
  (t.org('livity'), 'L child 1'), (t.org('livity'), 'L child 2'),
  (t.org('home'), 'S child 1'),
  (t.org('other'), 'X child 1'), (t.org('other'), 'X child 2'), (t.org('other'), 'X child 3');
insert into public.sessions (id, org_id, title) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', t.org('livity'), 'L session'),
  ('aaaaaaaa-0000-0000-0000-00000000000b', t.org('home'), 'S session'),
  ('aaaaaaaa-0000-0000-0000-00000000000c', t.org('other'), 'X session');
-- The deadline would otherwise make the tests depend on today's date.
update public.security_settings set two_step_required_from = null;
