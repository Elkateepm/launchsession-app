\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set fresh '11111111-1111-4111-8111-111111111111'
\set old   '22222222-2222-4222-8222-222222222222'
\set other '33333333-3333-4333-8333-333333333333'
\set staffA 'a0000000-0000-0000-0000-0000000000a1'
\set noPersonal 'a0000000-0000-0000-0000-0000000000a2'
\set portalA 'a0000000-0000-0000-0000-0000000000a3'
\set staffB 'b0000000-0000-0000-0000-0000000000b1'
insert into public.organisations values (:'A', 'org-a'), (:'B', 'org-b');
insert into public.user_profiles (id, org_id, role, portal, can_personal) values
  (:'staffA', :'A', 'admin', false, true), (:'noPersonal', :'A', 'staff', false, false),
  (:'portalA', :'A', 'volunteer', true, true), (:'staffB', :'B', 'admin', false, true);
insert into public.volunteer_applications (id, org_id, status, first_name, submitted_at) values
  (:'fresh', :'A', 'unverified', 'Sam', now()),
  (:'old', :'A', 'pending', 'Old', now() - interval '2 hours'),
  (:'other', :'B', 'pending', 'Bo', now());

select t.ok((select public = false and file_size_limit = 10485760 from storage.buckets where id = 'volunteer-dbs'), 'the bucket is private, 10 MB, images and PDF');

-- A visitor (anon) uploads to their fresh application ----------------------
select t.as(null);
set role anon;
insert into storage.objects (bucket_id, name) values ('volunteer-dbs', :'fresh' || '/dbs-abc123def.jpg');
select t.ok(true, 'a visitor can upload a photo to a fresh application');
do $$ begin
  begin insert into storage.objects (bucket_id, name) values ('volunteer-dbs', '22222222-2222-4222-8222-222222222222/dbs-abc123def.jpg');
    raise exception 'FAIL: uploaded to an old application'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('volunteer-dbs', '99999999-9999-4999-8999-999999999999/dbs-abc123def.jpg');
    raise exception 'FAIL: uploaded to a made-up application'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('volunteer-dbs', '11111111-1111-4111-8111-111111111111/../x.jpg');
    raise exception 'FAIL: odd path accepted'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('volunteer-dbs', '11111111-1111-4111-8111-111111111111/dbs-abc123def.exe');
    raise exception 'FAIL: odd file type accepted'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('gallery', '11111111-1111-4111-8111-111111111111/dbs-abc123def.jpg');
    raise exception 'FAIL: other bucket accepted'; exception when insufficient_privilege or foreign_key_violation then null; end;
end $$;
select t.ok(true, 'but not to an old or made-up application, an odd path or file type, or another bucket');
select t.ok((select count(*) from storage.objects) = 0, 'a visitor can read no files, not even their own');
do $$ begin
  update storage.objects set name = name; delete from storage.objects;
end $$;
reset role;
select t.ok((select count(*) from storage.objects) = 1, 'and can change or delete none');

set role anon;
insert into storage.objects (bucket_id, name) values ('volunteer-dbs', :'fresh' || '/dbs-second11.png'), ('volunteer-dbs', :'fresh' || '/dbs-third111.pdf');
do $$ begin
  begin insert into storage.objects (bucket_id, name) values ('volunteer-dbs', '11111111-1111-4111-8111-111111111111/dbs-fourth11.jpg');
    raise exception 'FAIL: a fourth file went in'; exception when insufficient_privilege then null; end;
end $$;
select t.ok(true, 'at most 3 files per application');

-- Attaching -------------------------------------------------------------------
do $$ begin
  begin perform public.attach_volunteer_dbs_certificate('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333/dbs-abc123def.jpg');
    raise exception 'FAIL: attached another application''s path'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin perform public.attach_volunteer_dbs_certificate('11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111/dbs-missing1.jpg');
    raise exception 'FAIL: attached a missing file'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select t.ok(public.attach_volunteer_dbs_certificate(:'fresh', :'fresh' || '/dbs-abc123def.jpg'), 'the applicant attaches their uploaded photo');
select t.ok(not public.attach_volunteer_dbs_certificate(:'fresh', :'fresh' || '/dbs-second11.png'), 'only once');
reset role;
select t.ok((select dbs_certificate_path = :'fresh' || '/dbs-abc123def.jpg' from public.volunteer_applications where id = :'fresh'), 'the path is on the application');
set role anon;
do $$ begin
  begin insert into storage.objects (bucket_id, name) values ('volunteer-dbs', '11111111-1111-4111-8111-111111111111/dbs-late1111.jpg');
    raise exception 'FAIL: uploaded after a photo was attached'; exception when insufficient_privilege then null; end;
end $$;
select t.ok(true, 'and no more uploads once a photo is attached');
reset role;

-- Reading -----------------------------------------------------------------------
select t.as(:'staffA'); set role authenticated;
select t.ok((select count(*) from storage.objects) = 3, 'the organisation''s team can open its applicants'' photos');
reset role;
insert into storage.objects (bucket_id, name) values ('volunteer-dbs', :'other' || '/dbs-bbbbbbbb.jpg');
select t.as(:'staffA'); set role authenticated;
select t.ok((select count(*) from storage.objects where name like :'other' || '%') = 0, 'but not another organisation''s');
reset role;
select t.as(:'staffB'); set role authenticated;
select t.ok((select count(*) from storage.objects) = 1, 'which that organisation''s team can');
reset role;
select t.as(:'noPersonal'); set role authenticated;
select t.ok((select count(*) from storage.objects) = 0, 'staff without personal details can''t open any');
reset role;
select t.as(:'portalA'); set role authenticated;
select t.ok((select count(*) from storage.objects) = 0, 'nor can portal accounts (volunteers, families)');
reset role;
select t.as(null);
