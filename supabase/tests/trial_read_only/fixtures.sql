-- Six organisations, one per state the lock has to get right.
insert into public.organisations (id, slug, name, plan, trial_expires_at, subscription_status, onboarding_complete) values
  ('a0000000-0000-0000-0000-000000000001', 'lapsed',    'Lapsed FC',    'trial',    now() - interval '1 day',  null,       true),
  ('a0000000-0000-0000-0000-000000000002', 'active',    'Active FC',    'trial',    now() + interval '7 days', null,       true),
  ('a0000000-0000-0000-0000-000000000003', 'fresh',     'Fresh FC',     'trial',    now() - interval '1 day',  null,       false),
  ('a0000000-0000-0000-0000-000000000004', 'nulltrial', 'No Expiry FC', 'trial',    null,                      null,       true),
  ('a0000000-0000-0000-0000-000000000005', 'canceled',  'Cancelled FC', 'platform', null,                      'canceled', true),
  ('a0000000-0000-0000-0000-000000000006', 'home',      'LaunchSession','trial',    null,                      null,       true);

insert into t.who values
  ('super',    '00000000-0000-0000-0000-0000000000c1'),
  ('ownerL',   '00000000-0000-0000-0000-0000000000d1'),
  ('adminL',   '00000000-0000-0000-0000-0000000000d2'),
  ('staffL',   '00000000-0000-0000-0000-0000000000d3'),
  ('volL',     '00000000-0000-0000-0000-0000000000d4'),
  ('adminA',   '00000000-0000-0000-0000-0000000000e1'),
  ('memberA',  '00000000-0000-0000-0000-0000000000e2'),
  ('founderF', '00000000-0000-0000-0000-0000000000f1'),
  ('adminN',   '00000000-0000-0000-0000-0000000000a1'),
  ('adminC',   '00000000-0000-0000-0000-0000000000b1'),
  ('newbie',   '00000000-0000-0000-0000-000000000099');
insert into auth.users (id, email) select id, name || '@example.test' from t.who;
insert into public.user_profiles (id, email, org_id, full_name, role, onboarding_complete) values
  (t.id('super'),    'super@example.test',    t.org('home'),      'Sam Support', 'admin', true),
  (t.id('ownerL'),   'ownerL@example.test',   t.org('lapsed'),    'Olu Owner',   'owner', true),
  (t.id('adminL'),   'adminL@example.test',   t.org('lapsed'),    'Ada Admin',   'admin', true),
  (t.id('staffL'),   'staffL@example.test',   t.org('lapsed'),    'Stu Staff',   'staff', true),
  (t.id('volL'),     'volL@example.test',     t.org('lapsed'),    'Val Vol',     'volunteer', true),
  (t.id('adminA'),   'adminA@example.test',   t.org('active'),    'Abi Active',  'admin', true),
  (t.id('memberA'),  'memberA@example.test',  t.org('active'),    'Max Member',  'staff', true),
  (t.id('founderF'), 'founderF@example.test', t.org('fresh'),     'Fay Founder', 'admin', false),
  (t.id('adminN'),   'adminN@example.test',   t.org('nulltrial'), 'Ned NoExpiry','admin', true),
  (t.id('adminC'),   'adminC@example.test',   t.org('canceled'),  'Cal Cancel',  'admin', true);
insert into public.super_admins values (t.id('super'));

insert into public.children (org_id, name)
  select o.id, o.slug || ' child' from public.organisations o;
insert into public.sessions (id, org_id, title) values
  ('5e000000-0000-0000-0000-000000000001', t.org('lapsed'), 'Lapsed session'),
  ('5e000000-0000-0000-0000-000000000002', t.org('active'), 'Active session');
insert into public.session_reflections (org_id, created_by, body) values (t.org('lapsed'), t.id('volL'), 'Went well');
insert into storage.objects (bucket_id, name) values
  ('gallery', 'a0000000-0000-0000-0000-000000000001/team.jpg'),
  ('gallery', 'a0000000-0000-0000-0000-000000000002/team.jpg');
insert into public.admin_invites (org_id, email, role, token) values
  (t.org('lapsed'), 'newbie@example.test', 'staff', 'cccccccc-0000-0000-0000-000000000001'),
  (t.org('lapsed'), 'old@example.test',    'staff', 'cccccccc-0000-0000-0000-000000000002');
insert into public.team_join_links (org_id) values (t.org('lapsed'));
insert into public.team_join_requests (org_id, full_name) values (t.org('lapsed'), 'Jo Joiner');

-- The two-step deadline would otherwise make the tests depend on the date.
update public.security_settings set two_step_required_from = null;
