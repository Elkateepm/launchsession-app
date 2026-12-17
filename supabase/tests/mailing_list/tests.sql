-- Mailing list sign-up: join, confirm, audience, privileges, tidy.
-- Every case prints one "ok - ..." line or stops the run.
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'

-- Joining ------------------------------------------------------------------
set role service_role;
select kind as k, coalesce(confirm_token::text, '') as tok1, subscriber_id as sid, email as em, org_name as oname
  from public.join_mailing_list('org-a', '  Sam@Example.ORG ', ' Sam ') \gset
reset role;
select t.ok(:'k' = 'confirm' and :'tok1' <> '' and :'em' = 'sam@example.org' and :'oname' = 'Org A',
  'a new address is sent a confirmation link, and stored trimmed and lower case');
select t.ok((select confirmed_at is null and first_name = 'Sam'
                and consent_text = 'Yes, I would like news and updates from Org A by email. I can unsubscribe at any time.'
                and token_expires_at > now() + interval '6 days 23 hours'
             from public.newsletter_subscribers where id = :'sid'),
  'it waits unconfirmed, with the wording they agreed to and a link good for 7 days');
select t.ok(not exists (select 1 from public.resolve_newsletter_audience(:'A', '{subscriber}')),
  'an unconfirmed sign-up gets no newsletters');

set role service_role;
select kind as k, coalesce(confirm_token::text, '') as tok from public.join_mailing_list('org-a', 'sam@example.org', 'Sam') \gset
reset role;
select t.ok(:'k' = 'none' and :'tok' = '' and (select count(*) from public.newsletter_subscribers where org_id = :'A') = 1,
  'signing up again within five minutes sends nothing and adds no row');

update public.newsletter_subscribers set confirmation_sent_at = now() - interval '6 minutes' where id = :'sid';
set role service_role;
select kind as k, coalesce(confirm_token::text, '') as tok2 from public.join_mailing_list('org-a', 'sam@example.org', 'Samuel') \gset
reset role;
select t.ok(:'k' = 'confirm' and :'tok2' = :'tok1', 'later it sends the same link again, so the first email still works');
select t.ok((select first_name from public.newsletter_subscribers where id = :'sid') = 'Samuel', 'before confirming, the latest name is kept');

set role service_role;
select kind as k from public.join_mailing_list('org-a', 'noname@example.org', '   ') \gset
reset role;
select t.ok(:'k' = 'confirm' and (select first_name is null from public.newsletter_subscribers where email = 'noname@example.org'),
  'a blank name is stored as no name');

set role service_role;
select t.raises($q$select * from public.join_mailing_list('nope', 'x@example.org', 'X')$q$, 'not available', 'an unknown organisation is refused');
select t.raises($q$select * from public.join_mailing_list('org-closed', 'x@example.org', 'X')$q$, 'not available', 'a closed organisation is refused');
select t.raises($q$select * from public.join_mailing_list('org-a', 'not-an-email', 'X')$q$, 'does not look valid', 'a malformed address is refused');
select t.raises($q$select * from public.join_mailing_list('org-a', 'a@b.org,c@d.org', 'X')$q$, 'does not look valid', 'two addresses in one are refused');
select t.raises($q$select * from public.join_mailing_list('org-a', 'x@example.org', repeat('n', 81))$q$, 'longer than', 'an overlong name is refused');
reset role;

-- Who may call what -------------------------------------------------------
set role anon;
select t.raises($q$select * from public.join_mailing_list('org-a', 'x@example.org', 'X')$q$, 'permission denied', 'the browser cannot call join itself (anon)');
select t.raises($q$select count(*) from public.newsletter_subscribers$q$, 'permission denied', 'the browser cannot read the list (anon)');
reset role;
set role authenticated;
select t.raises($q$select * from public.join_mailing_list('org-a', 'x@example.org', 'X')$q$, 'permission denied', 'nor can a signed-in member call join');
reset role;
select t.ok((select bool_and(prosecdef) and bool_and(array_to_string(proconfig, ',') like '%search_path=%')
               from pg_proc where proname in ('join_mailing_list', 'confirm_mailing_list')),
  'both functions run as definer with a fixed search_path');

-- Confirming ----------------------------------------------------------------
set role anon;
select org_name as cn, org_slug as cs, coalesce(first_name, '') as cf from public.confirm_mailing_list(:'tok1') \gset
reset role;
select t.ok(:'cn' = 'Org A' and :'cs' = 'org-a' and :'cf' = 'Samuel', 'the emailed link confirms, signed out, and names the organisation');
select t.ok((select confirmed_at is not null and confirm_token is null and token_expires_at is null
             from public.newsletter_subscribers where id = :'sid'),
  'confirming stamps the time and spends the token');
set role anon;
select t.raises(format('select * from public.confirm_mailing_list(%L)', :'tok1'), 'expired or has already been used', 'the link works once');
select t.raises($q$select * from public.confirm_mailing_list(gen_random_uuid())$q$, 'expired or has already been used', 'an unknown link gets the same answer');
reset role;

-- The audience ----------------------------------------------------------------
select t.ok((select source = 'subscriber' and first_name = 'Samuel' and not suppressed
             from public.resolve_newsletter_audience(:'A', '{subscriber}') where email = 'sam@example.org'),
  'a confirmed sign-up is in the audience as a subscriber');
select t.ok(not exists (select 1 from public.resolve_newsletter_audience(:'A', '{parent,volunteer,staff,admin}') where email = 'sam@example.org'),
  'only when sign-ups are chosen');
select t.ok(not exists (select 1 from public.resolve_newsletter_audience(:'A', '{subscriber}', '{Juniors}') where email = 'sam@example.org'),
  'a group filter skips sign-ups, as it skips volunteers');
select t.ok(not exists (select 1 from public.resolve_newsletter_audience(:'B', '{subscriber}')),
  'another organisation does not get them');

set role service_role;
select coalesce(confirm_token::text, '') as tokb from public.join_mailing_list('org-a', 'both@example.org', 'Bo') \gset
reset role;
set role anon;
select org_slug as x from public.confirm_mailing_list(:'tokb') \gset
reset role;
select t.ok((select count(*) from public.resolve_newsletter_audience(:'A', '{volunteer,subscriber}') where email = 'both@example.org') = 1,
  'a volunteer who also signed up gets one copy');

-- Already on the list -------------------------------------------------------
update public.newsletter_subscribers set confirmation_sent_at = now() - interval '6 minutes' where id = :'sid';
set role service_role;
select kind as k, coalesce(confirm_token::text, '') as tok from public.join_mailing_list('org-a', 'SAM@example.org', 'Rude Name') \gset
reset role;
select t.ok(:'k' = 'already' and :'tok' = '', 'signing up when already on the list sends a note with no link');
select t.ok((select first_name from public.newsletter_subscribers where id = :'sid') = 'Samuel',
  'a confirmed name cannot be changed by typing someone''s address');

-- Unsubscribed, then back -------------------------------------------------------
insert into public.newsletter_unsubscribes (org_id, email, source) values (:'A', 'sam@example.org', 'link'), (:'B', 'sam@example.org', 'link');
select t.ok((select suppressed from public.resolve_newsletter_audience(:'A', '{subscriber}') where email = 'sam@example.org'),
  'an unsubscribe still stops newsletters to a sign-up');
update public.newsletter_subscribers set confirmation_sent_at = now() - interval '6 minutes' where id = :'sid';
set role service_role;
select kind as k, coalesce(confirm_token::text, '') as tok3 from public.join_mailing_list('org-a', 'sam@example.org', 'Sam') \gset
reset role;
select t.ok(:'k' = 'confirm' and :'tok3' <> '' and :'tok3' <> :'tok1', 'someone who unsubscribed has to confirm again, with a fresh link');
select t.ok((select suppressed from public.resolve_newsletter_audience(:'A', '{subscriber}') where email = 'sam@example.org'),
  'filling in the form alone does not lift the unsubscribe');
set role anon;
select org_slug as x from public.confirm_mailing_list(:'tok3') \gset
reset role;
select t.ok(not exists (select 1 from public.newsletter_unsubscribes where org_id = :'A' and email = 'sam@example.org')
            and (select not suppressed from public.resolve_newsletter_audience(:'A', '{subscriber}') where email = 'sam@example.org'),
  'confirming again lifts their unsubscribe and they get newsletters again');
select t.ok(exists (select 1 from public.newsletter_unsubscribes where org_id = :'B' and email = 'sam@example.org'),
  'another organisation''s unsubscribe is untouched');

-- Expiry ------------------------------------------------------------------------
set role service_role;
select coalesce(confirm_token::text, '') as tokx from public.join_mailing_list('org-a', 'late@example.org', 'Lee') \gset
reset role;
update public.newsletter_subscribers set token_expires_at = now() - interval '1 minute' where email = 'late@example.org';
set role anon;
select t.raises(format('select * from public.confirm_mailing_list(%L)', :'tokx'), 'expired or has already been used', 'a link older than seven days does not work');
reset role;
update public.newsletter_subscribers set confirmation_sent_at = now() - interval '6 minutes' where email = 'late@example.org';
set role service_role;
select kind as k, coalesce(confirm_token::text, '') as toky from public.join_mailing_list('org-a', 'late@example.org', 'Lee') \gset
reset role;
select t.ok(:'k' = 'confirm' and :'toky' <> '' and :'toky' <> :'tokx', 'signing up again after it expires sends a new link');

-- What the team sees --------------------------------------------------------------
set role service_role;
select subscriber_id as bsid from public.join_mailing_list('org-b', 'bee@example.org', 'Bee') \gset
reset role;
select count(*) as na from public.newsletter_subscribers where org_id = :'A' \gset
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select t.ok((select count(*) from public.newsletter_subscribers) = :na
            and not exists (select 1 from public.newsletter_subscribers where org_id = :'B'),
  'a member sees their own organisation''s sign-ups, and not another''s');
select t.raises($q$insert into public.newsletter_subscribers (org_id, email, consent_text) values ('00000000-0000-0000-0000-00000000000a', 'x@example.org', 'x')$q$,
  'permission denied', 'members cannot add sign-ups by hand');
select t.raises($q$update public.newsletter_subscribers set confirmed_at = now()$q$, 'permission denied', 'or confirm them');
select t.raises($q$delete from public.newsletter_subscribers$q$, 'permission denied', 'or delete them');
select set_config('t.portal', 'on', false);
select t.ok((select count(*) from public.newsletter_subscribers) = 0, 'portal accounts see none');
select set_config('t.portal', 'off', false);
select set_config('t.module_ok', 'off', false);
select t.ok((select count(*) from public.newsletter_subscribers) = 0, 'nor does a member without the messaging module');
select set_config('t.module_ok', 'on', false);
select set_config('t.member_ok', 'off', false);
select t.ok((select count(*) from public.newsletter_subscribers) = 0, 'nor a member whose access is paused');
select set_config('t.member_ok', 'on', false);
reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select t.raises(format('select * from public.resolve_newsletter_audience(%L, %L)', :'A', '{subscriber}'),
  'Not your organisation', 'another organisation''s member cannot read this audience');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- Limits, stored shape, tidy, deletion ----------------------------------------------
insert into public.rate_limit_events (bucket) select 'mailing-list:org:' || :'B' from generate_series(1, 60);
set role service_role;
select t.raises($q$select * from public.join_mailing_list('org-b', 'flood@example.org', 'F')$q$, 'A lot of people',
  'sixty sign-ups an hour per organisation, then a pause');
reset role;
select t.ok(not exists (select 1 from public.newsletter_subscribers where email = 'flood@example.org'), 'and nothing is stored');

select t.raises($q$insert into public.newsletter_subscribers (org_id, email, consent_text) values ('00000000-0000-0000-0000-00000000000a', 'Upper@Example.org', 'x')$q$,
  'newsletter_subscribers_email_check', 'addresses are only ever stored lower case');

insert into public.newsletter_subscribers (org_id, email, consent_text, created_at) values (:'A', 'old@example.org', 'x', now() - interval '31 days');
insert into public.newsletter_subscribers (org_id, email, consent_text, created_at, confirmed_at)
  values (:'A', 'oldyes@example.org', 'x', now() - interval '90 days', now() - interval '89 days');
-- The cron job's own statement, read from the migration by run.sh.
:tidy;
select t.ok(not exists (select 1 from public.newsletter_subscribers where email = 'old@example.org')
            and exists (select 1 from public.newsletter_subscribers where email = 'oldyes@example.org')
            and exists (select 1 from public.newsletter_subscribers where email = 'late@example.org'),
  'the nightly tidy deletes month-old unconfirmed sign-ups and nothing else');

delete from public.user_profiles where org_id = :'B';
delete from public.organisations where id = :'B';
select t.ok(not exists (select 1 from public.newsletter_subscribers where org_id = :'B'), 'deleting an organisation deletes its sign-ups');
