-- L: plan ended, add-on on.      A: paying, add-on on.
-- M: plan ended, add-on off, a pending request.   N: plan ended, add-on off,
-- a pending request (for LaunchSession to approve).   P: paying, add-on off.
select set_config('launchsession.website_switch', 'on', false);
insert into public.organisations (id, name, slug, plan) values
  ('00000000-0000-0000-0000-00000000000a', 'Org A', 'org-a', 'starter'),
  ('00000000-0000-0000-0000-00000000000c', 'Org L', 'org-l', 'expired'),
  ('00000000-0000-0000-0000-00000000000d', 'Org M', 'org-m', 'expired'),
  ('00000000-0000-0000-0000-00000000000e', 'Org N', 'org-n', 'expired'),
  ('00000000-0000-0000-0000-00000000000f', 'Org P', 'org-p', 'starter');
update public.organisations set website_enabled = true where slug in ('org-a', 'org-l');
select set_config('launchsession.website_switch', '', false);

insert into public.user_profiles (id, org_id, role) values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('c0000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', 'owner'),
  ('c0000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000c', 'manager'),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000d', 'owner'),
  ('f0000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000f', 'admin');
insert into public.super_admins (id) values ('99999999-0000-0000-0000-000000000001');

insert into public.website_notices (id, org_id, message) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', 'Closed for half term'),
  ('10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000c', 'Summer fair Saturday'),
  ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'New club starts Monday');
insert into public.website_enquiries (id, org_id, name, email, message) values
  ('20000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', 'Pat', 'pat@example.com', 'Hello'),
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Sam', 'sam@example.com', 'Hi');
-- Both add-on-on organisations have a website key: 'key-l' and 'key-a'.
insert into public.website_connections (org_id, key_hash) values
  ('00000000-0000-0000-0000-00000000000c', encode(sha256(convert_to('key-l', 'UTF8')), 'hex')),
  ('00000000-0000-0000-0000-00000000000a', encode(sha256(convert_to('key-a', 'UTF8')), 'hex'));
insert into public.website_addon_requests (org_id, status) values
  ('00000000-0000-0000-0000-00000000000d', 'pending'),
  ('00000000-0000-0000-0000-00000000000e', 'pending');
