-- The live shape that broke "Open their account" on 1 Dec 2026: an HR record
-- tied to a login *and* its organisation.
create table if not exists public.hr_staff (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id),
  user_id uuid,
  full_name text,
  constraint hr_staff_user_org_fk foreign key (user_id, org_id) references public.user_profiles (id, org_id) on delete set null (user_id)
);
insert into public.hr_staff (id, org_id, user_id, full_name) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1', '22222222-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'Sam Support'),
  ('bbbbbbbb-0000-0000-0000-0000000000e1', '22222222-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000e1', 'Hal Home');
