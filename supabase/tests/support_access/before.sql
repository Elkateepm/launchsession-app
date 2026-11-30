-- Before the support migration: the org-move hole is real.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
begin;
select t.as('adminX');
update public.user_profiles set org_id = t.org('livity') where id = t.id('adminX');
reset role;
select t.ok((select org_id from public.user_profiles where id = t.id('adminX')) = t.org('livity'),
            'BEFORE: an admin of another organisation can move themselves into Livity (the hole)');
select t.as('adminX');
select t.ok(t.kids('livity') = 2, 'BEFORE: ...and then read Livity''s children');
reset role;
rollback;
