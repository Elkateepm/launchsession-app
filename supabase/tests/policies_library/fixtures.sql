-- Two organisations: mine (M) and other (X).
insert into public.organisations (id, slug, name, plan) values
  ('11111111-0000-0000-0000-000000000000', 'mine',  'Riverside', 'active'),
  ('33333333-0000-0000-0000-000000000000', 'other', 'Other org', 'active');
insert into t.who values
  ('ownerM', '00000000-0000-0000-0000-0000000000d1'),
  ('mgrM',   '00000000-0000-0000-0000-0000000000d2'),
  ('staffM', '00000000-0000-0000-0000-0000000000d3'),
  ('volM',   '00000000-0000-0000-0000-0000000000d4'),
  ('pendM',  '00000000-0000-0000-0000-0000000000d5'),
  ('adminX', '00000000-0000-0000-0000-0000000000f1'),
  ('volX',   '00000000-0000-0000-0000-0000000000f2');
insert into auth.users (id, email) select id, name || '@example.test' from t.who;
insert into public.user_profiles (id, email, org_id, full_name, role, approval_status) values
  (t.id('ownerM'), 'o@example.test', t.org('mine'),  'Olu Owner',     'owner',     'approved'),
  (t.id('mgrM'),   'm@example.test', t.org('mine'),  'Mo Manager',    'manager',   'approved'),
  (t.id('staffM'), 's@example.test', t.org('mine'),  'Stu Staff',     'staff',     'approved'),
  (t.id('volM'),   'v@example.test', t.org('mine'),  'Val Volunteer', 'volunteer', 'approved'),
  (t.id('pendM'),  'p@example.test', t.org('mine'),  'Pat Pending',   'admin',     'pending'),
  (t.id('adminX'), 'x@example.test', t.org('other'), 'Xan Other',     'admin',     'approved'),
  (t.id('volX'),   'y@example.test', t.org('other'), 'Xi Volunteer',  'volunteer', 'approved');
