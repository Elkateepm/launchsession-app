-- Before the migration: the holes are real. Everything rolls back.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
begin;
select t.as('adminL');
select t.ok(t.fails($$insert into public.children (org_id, name) values (t.org('lapsed'), 'x')$$),
            'BEFORE: a direct insert was already refused (the part that worked)');
select t.ok(not t.fails($$select public.rpc_create_session('Snuck in')$$),
            'BEFORE: ...but the same member could create a session through an RPC (hole)');
select t.ok(not t.fails($$update public.organisations set name = 'Renamed' where id = t.org('lapsed')$$),
            'BEFORE: ...rename the organisation (hole)');
select t.ok(not t.fails($$select public.set_safeguarding_password('hunter2')$$),
            'BEFORE: ...set the safeguarding password (hole)');
select t.ok(not t.fails($$update public.user_profiles set role = 'manager' where id = t.id('staffL')$$),
            'BEFORE: ...re-role a team member (hole)');
select t.ok(not t.fails($$insert into public.org_payment_settings (org_id, account_name) values (t.org('lapsed'), 'x')$$),
            'BEFORE: ...save bank details (hole)');
select t.ok(not t.fails($$insert into storage.objects (bucket_id, name) values ('gallery', t.org('lapsed') || '/new.jpg')$$),
            'BEFORE: ...and upload files (hole)');
reset role;
rollback;
