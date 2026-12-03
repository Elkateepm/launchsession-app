-- After 20261201160000_support_enter_hr_link.sql. Run with run.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

reset role;
create or replace function t.hr(p text) returns uuid language sql stable security definer as
  $$ select user_id from public.hr_staff where id = ('bbbbbbbb-0000-0000-0000-0000000000' || p)::uuid $$;
-- Whatever tests.sql left behind: home again, no open requests for Other.
update public.support_access_grants set status = 'ended', ended_at = now() where status in ('pending', 'approved');
select public.support_switch_home(id) from public.support_access_grants where inside_since is not null;

select t.ok(t.hr('c1') = t.id('super'), 'start: the super admin''s home HR record is linked to them');

select t.as('super');
select (public.support_request(t.org('other'), 'Check their HR')).id as gh \gset
select t.as('adminX');
select public.support_decide(:'gh', true);
select t.as('super');
select t.ok(not t.fails($$select public.support_enter('$$ || :'gh' || $$')$$), 'with an HR record at home, the super admin can now go in');
reset role;
select t.ok((select org_id = t.org('other') from public.user_profiles where id = t.id('super')), 'they are inside Other');
select t.ok(t.hr('c1') is null, 'their home HR record is unlinked for the visit, not deleted');
select t.ok((select count(*) = 2 from public.hr_staff), 'no HR record was removed');
select t.ok(t.hr('e1') = t.id('adminS'), 'nobody else''s HR record is touched');
select t.ok((select home_hr_staff_ids = array['bbbbbbbb-0000-0000-0000-0000000000c1']::uuid[] from public.support_access_grants where id = :'gh'), 'the grant remembers which record to link back');

select t.as('super');
select public.support_leave();
reset role;
select t.ok((select org_id = t.org('home') from public.user_profiles where id = t.id('super')), 'Leave: home again');
select t.ok(t.hr('c1') = t.id('super'), 'Leave: the HR record is linked back');
select t.ok((select home_hr_staff_ids is null from public.support_access_grants where id = :'gh'), 'Leave: the grant forgets it');

-- In again, then let it expire: the sweep links it back too.
select t.as('super');
select public.support_enter(:'gh');
reset role;
select t.ok(t.hr('c1') is null, 'in again: unlinked again');
update public.support_access_grants set expires_at = now() - interval '1 second' where id = :'gh';
select public.support_access_sweep();
select t.ok((select org_id = t.org('home') from public.user_profiles where id = t.id('super')) and t.hr('c1') = t.id('super'),
            'expiry sweep: home again with the HR record linked back');

-- If someone re-linked the record to another login meanwhile, leave theirs alone.
select t.as('super');
select (public.support_request(t.org('other'), 'Second look')).id as gh2 \gset
select t.as('adminX');
select public.support_decide(:'gh2', true);
select t.as('super');
select public.support_enter(:'gh2');
reset role;
update public.hr_staff set user_id = t.id('adminS') where id = 'bbbbbbbb-0000-0000-0000-0000000000c1';
select t.as('super');
select public.support_leave();
reset role;
select t.ok(t.hr('c1') = t.id('adminS') and (select org_id = t.org('home') from public.user_profiles where id = t.id('super')),
            'a record linked to someone else meanwhile is not taken back, and Leave still works');
