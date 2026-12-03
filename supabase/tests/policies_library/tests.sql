-- Policies library, after 20261203150000_policies_library.sql. Run with run.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

create function t.pol(p_title text) returns uuid language sql stable security definer as
  $$ select id from public.org_policies where title = p_title $$;
grant execute on function t.pol(text) to authenticated, anon;
create function t.n(p_sql text) returns bigint language plpgsql as $$
declare v bigint; begin execute 'select count(*) from (' || p_sql || ') q' into v; return v; end $$;
grant execute on function t.n(text) to authenticated, anon;

-- ── Who may add ──────────────────────────────────────────────────────────
select t.as('staffM');
select t.ok(t.fails($$insert into public.org_policies (org_id, title, file_path, file_name)
  values (t.org('mine'), 'Staff try', t.org('mine') || '/a/x.pdf', 'x.pdf')$$), 'staff cannot add a policy');
select t.as('volM');
select t.ok(t.fails($$insert into public.org_policies (org_id, title, file_path, file_name)
  values (t.org('mine'), 'Vol try', t.org('mine') || '/a/x.pdf', 'x.pdf')$$), 'a volunteer cannot add a policy');
select t.as('pendM');
select t.ok(t.fails($$insert into public.org_policies (org_id, title, file_path, file_name)
  values (t.org('mine'), 'Pending try', t.org('mine') || '/a/x.pdf', 'x.pdf')$$), 'an admin awaiting approval cannot add a policy');
select t.as('adminX');
select t.ok(t.fails($$insert into public.org_policies (org_id, title, file_path, file_name)
  values (t.org('mine'), 'Cross org', t.org('mine') || '/a/x.pdf', 'x.pdf')$$), 'another organisation''s admin cannot add to mine');

select t.as('mgrM');
select t.ok(t.fails($$insert into public.org_policies (org_id, title, file_path, file_name)
  values (t.org('mine'), 'Wrong folder', t.org('other') || '/a/x.pdf', 'x.pdf')$$), 'a file outside the organisation''s folder is refused');
insert into public.org_policies (org_id, title, category, file_path, file_name, audience)
  values (t.org('mine'), 'Health and safety', 'health_safety', t.org('mine') || '/hs/hs.pdf', 'hs.pdf', 'everyone');
insert into public.org_policies (org_id, title, category, file_path, file_name, audience)
  values (t.org('mine'), 'Staff disciplinary', 'staff_conduct', t.org('mine') || '/disc/d.pdf', 'd.pdf', 'staff');
select t.ok(true, 'a manager can add policies for everyone and for staff only');
select t.ok((select uploaded_by from public.org_policies where title = 'Health and safety') = t.id('mgrM'), 'the uploader is recorded as the signed-in person');

select t.as('ownerM');
insert into public.org_policies (org_id, title, category, file_path, file_name, audience, is_safeguarding_policy)
  values (t.org('mine'), 'Safeguarding 2025', 'safeguarding', t.org('mine') || '/sg1/sg.pdf', 'sg.pdf', 'staff', true);
select t.ok((select audience from public.org_policies where title = 'Safeguarding 2025') = 'everyone',
            'a safeguarding policy is always for everyone, even if saved as staff only');
insert into public.org_policies (org_id, title, category, file_path, file_name, is_safeguarding_policy)
  values (t.org('mine'), 'Safeguarding 2026', 'safeguarding', t.org('mine') || '/sg2/sg.pdf', 'sg.pdf', true);
select t.ok((select array_agg(title) from public.org_policies where is_safeguarding_policy) = array['Safeguarding 2026'],
            'choosing a new safeguarding policy un-chooses the old one');
update public.org_policies set is_safeguarding_policy = true where title = 'Safeguarding 2025';
select t.ok((select array_agg(title) from public.org_policies where is_safeguarding_policy) = array['Safeguarding 2025'],
            'switching back by update works too');
update public.org_policies set audience = 'staff' where title = 'Safeguarding 2025';
select t.ok((select audience from public.org_policies where title = 'Safeguarding 2025') = 'everyone', 'the safeguarding policy cannot be hidden from volunteers');
select t.ok(t.fails($$update public.org_policies set org_id = t.org('other') where title = 'Health and safety'$$), 'a policy cannot be moved to another organisation');

select t.as('adminX');
insert into public.org_policies (org_id, title, file_path, file_name, is_safeguarding_policy)
  values (t.org('other'), 'Other safeguarding', t.org('other') || '/o/o.pdf', 'o.pdf', true);
select t.ok((select count(*) from public.org_policies) = 1, 'another organisation sees only its own policy');
select t.ok(true, 'two organisations can each have a safeguarding policy');

-- ── Who may read ─────────────────────────────────────────────────────────
select t.as('staffM');
select t.ok((select count(*) from public.org_policies) = 4, 'staff see all four of their organisation''s policies');
select t.as('volM');
select t.ok((select array_agg(title order by title) from public.org_policies)
            = array['Health and safety', 'Safeguarding 2025', 'Safeguarding 2026'], 'a volunteer sees only the everyone policies');
select t.ok((select title from public.org_policies where is_safeguarding_policy) = 'Safeguarding 2025', 'a volunteer can find the chosen safeguarding policy');
select t.ok(t.fails($$update public.org_policies set title = 'x' where title = 'Health and safety'$$)
            or (select title from public.org_policies where id = t.pol('Health and safety')) = 'Health and safety', 'a volunteer cannot change a policy');
with d as (delete from public.org_policies returning 1) select t.ok((select count(*) from d) = 0, 'a volunteer cannot delete policies');
select t.as('pendM');
select t.ok((select count(*) from public.org_policies) = 0, 'someone awaiting approval sees nothing');
select t.as(null);
select t.ok(t.fails($$select * from public.org_policies$$), 'signed out cannot read policies');

-- ── Marking as read ──────────────────────────────────────────────────────
select t.as('volM');
select t.ok(public.mark_policy_read(t.pol('Health and safety')) is not null, 'a volunteer can mark an everyone policy as read');
select t.ok(t.fails($$select public.mark_policy_read(t.pol('Staff disciplinary'))$$), 'a volunteer cannot mark a staff-only policy as read');
select t.ok(t.fails($$select public.mark_policy_read(t.pol('Other safeguarding'))$$), 'nor another organisation''s');
select t.ok(public.mark_policy_read(t.pol('Health and safety')) is not null
            and (select count(*) from public.org_policy_reads) = 1, 'reading again updates the one record');
select t.ok(t.fails($$insert into public.org_policy_reads (policy_id, user_id, org_id) values (t.pol('Health and safety'), t.id('staffM'), t.org('mine'))$$),
            'nobody can write a read record for someone else');
select t.as('staffM');
select public.mark_policy_read(t.pol('Staff disciplinary'));
select t.ok((select count(*) from public.org_policy_reads) = 2, 'staff see everyone''s reads in their organisation');
select t.as('volM');
select t.ok((select count(*) from public.org_policy_reads) = 1, 'a volunteer sees only their own reads');
select t.as('adminX');
select t.ok((select count(*) from public.org_policy_reads) = 0, 'another organisation sees none of the reads');

-- Replacing the file moves file_updated_at so old reads no longer count.
select t.as('mgrM');
select file_updated_at as before_at from public.org_policies where title = 'Health and safety' \gset
update public.org_policies set summary = 'Just a note' where title = 'Health and safety';
select t.ok((select file_updated_at from public.org_policies where title = 'Health and safety') = :'before_at', 'editing the details keeps the file date');
update public.org_policies set file_path = t.org('mine') || '/hs2/hs.pdf', file_name = 'hs.pdf' where title = 'Health and safety';
select t.ok((select file_updated_at from public.org_policies where title = 'Health and safety') > :'before_at', 'replacing the file moves the file date on');

-- ── Files ────────────────────────────────────────────────────────────────
reset role;
insert into storage.objects (bucket_id, name) values
  ('org-policies', '11111111-0000-0000-0000-000000000000/hs2/hs.pdf'),
  ('org-policies', '11111111-0000-0000-0000-000000000000/disc/d.pdf'),
  ('org-policies', '11111111-0000-0000-0000-000000000000/sg1/sg.pdf'),
  ('org-policies', '11111111-0000-0000-0000-000000000000/stray/leftover.pdf'),
  ('org-policies', '33333333-0000-0000-0000-000000000000/o/o.pdf');
select t.ok((select public from storage.buckets where id = 'org-policies') = false, 'the bucket is private');

select t.as('volM');
select t.ok((select array_agg(name order by name) from storage.objects) = array[
  '11111111-0000-0000-0000-000000000000/hs2/hs.pdf', '11111111-0000-0000-0000-000000000000/sg1/sg.pdf'],
  'a volunteer can open only the files of policies they may see');
select t.ok(t.fails($$insert into storage.objects (bucket_id, name) values ('org-policies', '11111111-0000-0000-0000-000000000000/v/x.pdf')$$),
            'a volunteer cannot upload');
select t.as('staffM');
select t.ok((select count(*) from storage.objects) = 3, 'staff can open the three policy files, not stray uploads');
select t.ok(t.fails($$insert into storage.objects (bucket_id, name) values ('org-policies', '11111111-0000-0000-0000-000000000000/s/x.pdf')$$),
            'staff cannot upload');
select t.as('mgrM');
select t.ok((select count(*) from storage.objects) = 4, 'a manager sees every file in their folder, including stray uploads');
insert into storage.objects (bucket_id, name) values ('org-policies', '11111111-0000-0000-0000-000000000000/new/n.pdf');
select t.ok(true, 'a manager can upload to their own folder');
select t.ok(t.fails($$insert into storage.objects (bucket_id, name) values ('org-policies', '33333333-0000-0000-0000-000000000000/n/n.pdf')$$),
            'a manager cannot upload into another organisation''s folder');
with d as (delete from storage.objects where name like '%/stray/%' returning 1) select t.ok((select count(*) from d) = 1, 'a manager can delete a stray file');
select t.as('adminX');
select t.ok((select array_agg(name) from storage.objects) = array['33333333-0000-0000-0000-000000000000/o/o.pdf'], 'another organisation sees only its own file');
with d as (delete from storage.objects where name like '11111111%' returning 1) select t.ok((select count(*) from d) = 0, 'and cannot delete mine');

-- ── Read-only once the plan ends ─────────────────────────────────────────
reset role;
update public.organisations set plan = 'expired' where slug = 'mine';
select t.as('ownerM');
select t.ok(t.fails($$insert into public.org_policies (org_id, title, file_path, file_name) values (t.org('mine'), 'Late', t.org('mine') || '/l/l.pdf', 'l.pdf')$$),
            'a locked organisation cannot add a policy');
select t.ok(t.fails($$update public.org_policies set title = 'Changed' where title = 'Health and safety'$$), 'nor change one');
select t.ok(t.fails($$insert into storage.objects (bucket_id, name) values ('org-policies', '11111111-0000-0000-0000-000000000000/l/l.pdf')$$),
            'nor upload a file');
select t.ok((select count(*) from public.org_policies) = 4, 'but can still read every policy');
select t.as('volM');
select t.ok(public.mark_policy_read(t.pol('Safeguarding 2025')) is not null, 'and volunteers can still open and mark them read');
reset role;
update public.organisations set plan = 'active' where slug = 'mine';

-- ── Catalogue ────────────────────────────────────────────────────────────
select t.ok((select count(*) from pg_policies where tablename in ('org_policies', 'org_policy_reads') and policyname = 'member_access' and permissive = 'RESTRICTIVE') = 2,
            'both tables carry the restrictive member_access gate');
select t.ok(exists (select 1 from pg_trigger where tgname = 'trg_org_write_lock' and tgrelid = 'public.org_policies'::regclass), 'org_policies has the write lock');
select t.ok(not has_function_privilege('anon', 'public.mark_policy_read(uuid)', 'execute'), 'anon cannot call mark_policy_read');
