-- Organisation legal acceptance, after 20261207150000_org_legal_acceptance.sql.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

create function t.n(p_sql text) returns bigint language plpgsql as $$
declare v bigint; begin execute 'select count(*) from (' || p_sql || ') q' into v; return v; end $$;
grant execute on function t.n(text) to authenticated, anon;

-- ── Versions ─────────────────────────────────────────────────────────────
select t.ok(public.legal_current_version('terms') = '2026-12-07' and public.legal_current_version('dpa') = '2026-12-07',
            'the current Terms and DPA are the 7 Dec 2026 versions');
select t.ok((select count(*) from public.legal_document_versions where is_current) = 7, 'one current version per document');
select t.ok(t.fails($$insert into public.legal_document_versions (document, version, published_on, url, is_current)
  values ('terms', '2099-01-01', '2099-01-01', '/x', true)$$), 'a second current Terms version is refused');
select t.as(null);
select t.ok(t.n('select * from public.legal_document_versions') = 11, 'anyone, signed out, can read the published versions');
select t.ok(t.fails($$insert into public.legal_document_versions (document, version, published_on, url) values ('terms', 'x', now(), '/x')$$),
            'nobody outside the database can publish a version');

-- ── Signup ───────────────────────────────────────────────────────────────
select t.as(null);
select t.ok(t.fails($$select * from public.create_trial_signup('No Box FC', 'Nia Box', 'nia@example.test', 'sports', false, '2026-12-07', '2026-12-07')$$),
            'signup without the box ticked is refused');
select t.ok(t.fails($$select * from public.create_trial_signup('Stale FC', 'Sam Stale', 'sam@example.test', 'sports', true, '2026-11-27', '2026-12-07')$$),
            'signup agreeing to an old Terms version is refused');
select t.ok(t.fails($$select * from public.create_trial_signup('Half FC', 'Hal Half', 'hal@example.test', 'sports', true, '2026-12-07', null)$$),
            'signup naming the Terms but not the DPA is refused');
select * from public.create_trial_signup('Hilltop Youth', 'Hana Hill', ' Hana@Example.test ', 'youth', true, '2026-12-07', '2026-12-07');
reset role;
select t.ok((select count(*) from public.org_legal_acceptances a join public.organisations o on o.id = a.org_id
              where o.slug = 'hilltop-youth' and a.source = 'signup' and a.accepted_by_email = 'hana@example.test'
                and a.accepted_by_name = 'Hana Hill' and a.version = '2026-12-07' and a.trial_request_id is not null) = 2,
            'signup records Terms and DPA with version, time, name, email and the trial request');
select t.ok((select terms_version = '2026-12-07' and dpa_version = '2026-12-07' and terms_agreed from public.trial_requests where email = 'hana@example.test'),
            'the trial request carries the versions too');
select t.as(null);
select * from public.create_trial_signup('Old Client FC', 'Ola Old', 'ola@example.test', 'sports', true);
reset role;
select t.ok((select count(*) from public.organisations where slug = 'old-client-fc') = 1
            and (select count(*) from public.org_legal_acceptances where org_name = 'Old Client FC') = 0,
            'a page from before this change still signs up, but records no acceptance (asked on first sign-in)');
select t.ok((select count(*) from net.sent) = 0, 'no secret configured, nothing sent (stub check)');

-- ── Status and accepting in the app ──────────────────────────────────────
select t.as('ownerM');
select t.ok((public.org_legal_status()->>'needs_acceptance')::boolean and (public.org_legal_status()->>'can_accept')::boolean,
            'an existing organisation''s owner is asked, and may accept');
select t.as('staffM');
select t.ok((public.org_legal_status()->>'needs_acceptance')::boolean and not (public.org_legal_status()->>'can_accept')::boolean,
            'staff see it is outstanding but cannot accept');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'staff cannot accept');
select t.as('mgrM');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'a manager cannot accept');
select t.as('volM');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'a volunteer cannot accept');
select t.as('pendM');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'an admin awaiting approval cannot accept');
select t.as(null);
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'signed out cannot accept');
select t.ok(t.fails($$select public.org_legal_status()$$), 'signed out cannot read status');

select t.as('ownerM');
select t.ok(t.fails($$select public.accept_org_legal('2026-11-27', '2026-12-07')$$), 'accepting an old version is refused');
select t.ok(t.fails($$insert into public.org_legal_acceptances (org_id, document, version, accepted_by_email, source)
  values (t.org('mine'), 'terms', '2026-12-07', 'o@example.test', 'in_app')$$), 'an owner cannot write an acceptance row directly');

-- A super admin switched in through support access is an admin of the org
-- for the length of the grant, but must not sign for it.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000aa', 'sup@example.test');
insert into public.user_profiles (id, email, org_id, full_name, role, approval_status)
  values ('00000000-0000-0000-0000-0000000000aa', 'sup@example.test', t.org('mine'), 'Sue Support', 'admin', 'approved');
insert into t.who values ('support', '00000000-0000-0000-0000-0000000000aa');
insert into public.support_access_grants (org_id, requested_by, inside_since, expires_at)
  values (t.org('mine'), t.id('support'), now(), now() + interval '1 hour');
select t.as('support');
select t.ok(not (public.org_legal_status()->>'can_accept')::boolean, 'a support session is told it cannot accept');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'a support session cannot accept for the organisation');
reset role;
insert into public.super_admins values (t.id('support'));
delete from public.support_access_grants;
select t.as('support');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'a super admin cannot accept for an organisation');

select t.as('ownerM');
select public.accept_org_legal('2026-12-07', '2026-12-07');
select t.ok(not (public.org_legal_status()->>'needs_acceptance')::boolean, 'after the owner accepts, nothing is outstanding');
select t.ok(t.n($$select * from public.org_legal_acceptances where accepted_by = t.id('ownerM') and accepted_by_role = 'owner'
                   and accepted_by_name = 'Olu Owner' and source = 'in_app'$$) = 2, 'the owner, their role and name are recorded');
select public.accept_org_legal('2026-12-07', '2026-12-07');
select t.ok(t.n('select * from public.org_legal_acceptances') = 2, 'accepting twice records nothing new');
select t.ok(t.fails($$update public.org_legal_acceptances set version = '2026-11-27'$$)
            or t.n($$select * from public.org_legal_acceptances where version = '2026-11-27'$$) = 0, 'the owner cannot alter the record');
select t.ok(t.fails($$delete from public.org_legal_acceptances$$)
            or t.n('select * from public.org_legal_acceptances') = 2, 'the owner cannot delete the record');

select t.as('staffM');
select t.ok(not (public.org_legal_status()->>'needs_acceptance')::boolean
            and (public.org_legal_status()->'documents'->0->>'accepted_by_name') is null,
            'staff see it is done, without who signed');
select t.ok(t.n('select * from public.org_legal_acceptances') = 0, 'staff cannot read the acceptance rows');
select t.as('adminX');
select t.ok(t.n('select * from public.org_legal_acceptances') = 0, 'another organisation''s admin cannot read mine');
select t.ok((public.org_legal_status()->>'needs_acceptance')::boolean, 'another organisation is still asked');

-- ── A new version asks again ─────────────────────────────────────────────
reset role;
update public.legal_document_versions set is_current = false where document = 'terms';
insert into public.legal_document_versions (document, version, published_on, url, requires_org_acceptance, is_current)
  values ('terms', '2027-06-01', '2027-06-01', '/terms.html', true, true);
select t.as('ownerM');
select t.ok((public.org_legal_status()->>'needs_acceptance')::boolean, 'publishing a new Terms version asks the owner again');
select t.ok(t.fails($$select public.accept_org_legal('2026-12-07', '2026-12-07')$$), 'the superseded version can no longer be accepted');

-- ── Evidence outlives the organisation ───────────────────────────────────
reset role;
delete from public.organisations where slug = 'hilltop-youth';
select t.ok((select count(*) from public.org_legal_acceptances where org_name = 'Hilltop Youth' and org_id is null) = 2,
            'deleting an organisation keeps its acceptance record');
