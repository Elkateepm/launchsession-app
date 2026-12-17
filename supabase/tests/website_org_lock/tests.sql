-- Website tables under the read-only lock. Every case prints one "ok - ..."
-- line or stops the run.
\set A '00000000-0000-0000-0000-00000000000a'
\set L '00000000-0000-0000-0000-00000000000c'
\set M '00000000-0000-0000-0000-00000000000d'
\set N '00000000-0000-0000-0000-00000000000e'
\set P '00000000-0000-0000-0000-00000000000f'
\set ownerA 'a0000000-0000-0000-0000-0000000000a1'
\set ownerL 'c0000000-0000-0000-0000-0000000000c1'
\set managerL 'c0000000-0000-0000-0000-0000000000c2'
\set ownerM 'd0000000-0000-0000-0000-0000000000d1'
\set adminP 'f0000000-0000-0000-0000-0000000000f1'
\set staff '99999999-0000-0000-0000-000000000001'

-- The triggers ----------------------------------------------------------------
select t.ok((select array_agg(c.relname || '=' || coalesce(nullif(encode(tg.tgargs, 'escape'), ''), 'all') order by c.relname)
             from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
             where tg.tgname = 'trg_org_write_lock' and c.relname like 'website%')
            = array['website_addon_requests=insert_only\000', 'website_connections=all',
                    'website_enquiries=all', 'website_notices=allow_delete\000'],
  'all four website tables carry the lock, each with its mode, once (after two runs)');
select t.ok((select bool_and(tg.tgtype = 31 and tg.tgfoid = 'public.enforce_org_write_lock'::regproc)
             from pg_trigger tg where tg.tgname = 'trg_org_write_lock'),
  'each is BEFORE INSERT OR UPDATE OR DELETE FOR EACH ROW on enforce_org_write_lock, like the other 144 on live');
select t.ok(not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'website%'
      and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped)
      and not exists (select 1 from pg_trigger tg where tg.tgrelid = c.oid and tg.tgname = 'trg_org_write_lock')),
  'no website table with an org_id is left without it');
select t.ok((select count(*) from public.website_notices) = 3 and (select count(*) from public.website_enquiries) = 2
            and (select count(*) from public.website_addon_requests) = 2 and (select count(*) from public.website_connections) = 2,
  'the migration changed no rows');

-- Site notices: a locked organisation ----------------------------------------
select t.as(:'ownerL');
set role authenticated;
select t.ok((select count(*) from public.website_notices) = 2, 'a locked organisation''s owner still sees its notices');
select t.raises(format($$insert into public.website_notices (org_id, message) values (%L, 'New')$$, :'L'),
  'ORG_BILLING_LOCKED', 'but can''t add a notice');
select t.raises($$update public.website_notices set message = 'Changed' where id = '10000000-0000-0000-0000-0000000000c1'$$,
  'ORG_BILLING_LOCKED', 'nor change one');
delete from public.website_notices where id = '10000000-0000-0000-0000-0000000000c1';
select t.ok((select count(*) from public.website_notices) = 1, 'and can take a notice down, so the public site isn''t stuck with it');
reset role;
select t.as(:'managerL');
set role authenticated;
select t.raises(format($$insert into public.website_notices (org_id, message) values (%L, 'New')$$, :'L'),
  'ORG_BILLING_LOCKED', 'a manager of the locked organisation can''t add one either');
reset role;

-- Site notices: a paying organisation ----------------------------------------
select t.as(:'ownerA');
set role authenticated;
insert into public.website_notices (org_id, message) values (:'A', 'Holiday club');
update public.website_notices set message = 'Holiday club, book now' where org_id = :'A' and message = 'Holiday club';
delete from public.website_notices where id = '10000000-0000-0000-0000-0000000000a1';
select t.ok((select array_agg(message) from public.website_notices) = array['Holiday club, book now'],
  'a paying organisation adds, changes and removes notices as before');
reset role;

-- Enquiries: a locked organisation -------------------------------------------
select t.as(:'ownerL');
set role authenticated;
select t.ok((select count(*) from public.website_enquiries) = 1, 'a locked organisation''s owner still reads its enquiries');
select t.raises($$update public.website_enquiries set status = 'done' where id = '20000000-0000-0000-0000-0000000000c1'$$,
  'ORG_BILLING_LOCKED', 'but can''t mark one done');
select t.raises($$update public.website_enquiries set note = 'rang back' where id = '20000000-0000-0000-0000-0000000000c1'$$,
  'ORG_BILLING_LOCKED', 'nor add a note');
select t.raises($$delete from public.website_enquiries where id = '20000000-0000-0000-0000-0000000000c1'$$,
  'ORG_BILLING_LOCKED', 'nor delete one');
reset role;

-- Enquiries keep arriving from the website (anon key) -------------------------
select t.as(null, 'anon');
set role anon;
select t.ok(public.submit_website_enquiry('org-l', 'key-l', 'Jo', 'jo@example.com', 'Is Tuesday on?') is not null,
  'a visitor''s enquiry to a locked organisation is still saved');
reset role;
select t.ok((select count(*) from public.website_enquiries where org_id = :'L') = 2
            and (select last_used_at is not null from public.website_connections where org_id = :'L')
            and (select count(*) from public.notifications where org_id = :'L') = 2,
  'it lands in the inbox, the key is marked used, and the owner and manager are told');
-- A signed-in person who isn't a member (someone with their own account using
-- the form) is treated like a visitor.
select t.as(:'adminP');
set role authenticated;
select t.ok(public.submit_website_enquiry('org-l', 'key-l', 'Kim', 'kim@example.com') is not null,
  'so is one sent while signed in to another organisation');
reset role;

-- Enquiries: a paying organisation -------------------------------------------
select t.as(:'ownerA');
set role authenticated;
update public.website_enquiries set status = 'done', note = 'replied' where id = '20000000-0000-0000-0000-0000000000a1';
select t.ok((select status = 'done' and handled_by = :'ownerA' from public.website_enquiries where id = '20000000-0000-0000-0000-0000000000a1'),
  'a paying organisation handles enquiries as before (done stamps who)');
delete from public.website_enquiries where id = '20000000-0000-0000-0000-0000000000a1';
select t.ok((select count(*) from public.website_enquiries) = 0, 'and deletes them');
reset role;

-- Asking for the add-on ------------------------------------------------------
-- M is locked and has a pending request; asking again just returns it.
select t.as(:'ownerM');
set role authenticated;
select t.ok(public.request_website_addon() = (select id from public.website_addon_requests where org_id = :'M'),
  'asking again while a request is pending returns that request (no write)');
select public.withdraw_website_addon_request();
select t.ok((select status from public.website_addon_requests where org_id = :'M') = 'withdrawn',
  'a locked organisation can withdraw its pending request');
select t.raises($$select public.request_website_addon('https://m.example')$$, 'ORG_BILLING_LOCKED',
  'but can''t ask for the add-on while its plan has ended');
reset role;
select t.ok((select count(*) from public.website_addon_requests where org_id = :'M') = 1, 'so no new request was stored');
select t.as(:'adminP');
set role authenticated;
select t.ok(public.request_website_addon('https://p.example', 'Please') is not null, 'a paying organisation asks as before');
reset role;
select t.ok((select status from public.website_addon_requests where org_id = :'P') = 'pending', 'and its request is pending');

-- LaunchSession staff (not members) ------------------------------------------
select t.as(:'staff');
set role authenticated;
select t.ok((public.set_organisation_website(:'N', true) ->> 'website_enabled')::boolean,
  'LaunchSession switches the add-on on for a locked organisation from Command Centre');
reset role;
select t.ok((select status from public.website_addon_requests where org_id = :'N') = 'approved',
  'and its pending request is approved');
select t.as(:'staff');
set role authenticated;
select t.ok(public.connect_website(:'L') like 'lsw_%', 'LaunchSession issues a new website key for a locked organisation');
reset role;
select t.ok((select key_hash <> encode(sha256(convert_to('key-l', 'UTF8')), 'hex') and last_used_at is null
             from public.website_connections where org_id = :'L'), 'the old key is replaced');

-- Members never reach the key table -------------------------------------------
select t.as(:'ownerA');
set role authenticated;
select t.raises($$select * from public.website_connections$$, 'permission denied', 'members still can''t read website keys');
select t.raises(format($$update public.website_connections set last_used_at = now() where org_id = %L$$, :'A'),
  'permission denied', 'nor write them');
reset role;

-- Server-side writes and cascades pass ---------------------------------------
select t.as(null, 'service_role');
set role service_role;
update public.website_enquiries set status = 'in_progress' where org_id = :'L';
insert into public.website_notices (org_id, message) values (:'L', 'From the server');
reset role;
select t.ok((select bool_and(status = 'in_progress') from public.website_enquiries where org_id = :'L')
            and exists (select 1 from public.website_notices where message = 'From the server'),
  'the service role (server routes, Command Centre) is not stopped');
select t.as(null, '');
delete from public.organisations where id = :'L';
select t.ok(not exists (select 1 from public.website_notices where org_id = :'L')
            and not exists (select 1 from public.website_enquiries where org_id = :'L')
            and not exists (select 1 from public.website_connections where org_id = :'L'),
  'deleting a locked organisation (retention job) cascades through all four tables');
