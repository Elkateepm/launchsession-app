-- The website's own form (20261219020000): sign-ups recorded as website_form.
-- Run after tests.sql, on the same database. Every case prints "ok - ...".
\set A '00000000-0000-0000-0000-00000000000a'

set role service_role;
select kind as k, subscriber_id as wsid from public.join_mailing_list('org-a', 'web@example.org', 'Wendy', 'website_form') \gset
reset role;
select t.ok(:'k' = 'confirm' and (select source = 'website_form'
                and consent_text = 'Yes, I would like news and updates from Org A by email. I can unsubscribe at any time.'
             from public.newsletter_subscribers where id = :'wsid'),
  'a website-form sign-up is recorded as website_form, with the same consent sentence');

set role service_role;
select subscriber_id as psid from public.join_mailing_list('org-a', 'popup@example.org', null, 'website_popup') \gset
select subscriber_id as usid from public.join_mailing_list('org-a', 'odd@example.org', 'Odd', 'somewhere_else') \gset
reset role;
select t.ok((select source from public.newsletter_subscribers where id = :'psid') = 'website_popup'
        and (select source from public.newsletter_subscribers where id = :'usid') = 'sign_up_page',
  'the pop-up keeps its own source, and an unknown source still falls back to the sign-up page');

select t.raises($q$insert into public.newsletter_subscribers (org_id, email, source, consent_text) values ('00000000-0000-0000-0000-00000000000a', 'x@example.org', 'carrier_pigeon', 'x')$q$,
  'newsletter_subscribers_source_check', 'only the three known doors are allowed');

-- Confirmed through the website, then joining again from the sign-up page:
-- a confirmed row keeps the door it came through.
update public.newsletter_subscribers set confirmed_at = now(), confirmation_sent_at = now() - interval '6 minutes' where id = :'wsid';
set role service_role;
select kind as k from public.join_mailing_list('org-a', 'web@example.org', 'Someone Else', 'sign_up_page') \gset
reset role;
select t.ok(:'k' = 'already' and (select source = 'website_form' and first_name = 'Wendy' from public.newsletter_subscribers where id = :'wsid'),
  'a confirmed website sign-up keeps its source and name when someone joins again');
select t.ok(exists (select 1 from public.resolve_newsletter_audience(:'A', '{subscriber}') where lower(email) = 'web@example.org'),
  'once confirmed, a website sign-up is in the newsletter audience');

select t.ok(not has_function_privilege('anon', 'public.join_mailing_list(text, text, text, text)', 'execute')
        and not has_function_privilege('authenticated', 'public.join_mailing_list(text, text, text, text)', 'execute')
        and has_function_privilege('service_role', 'public.join_mailing_list(text, text, text, text)', 'execute'),
  'joining is still for the server only');
