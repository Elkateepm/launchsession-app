-- Read-only once the plan ends, after 20261202140000_trial_end_read_only.sql.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

-- ── Who is locked ─────────────────────────────────────────────────────────
reset role;
select t.ok(public.org_write_locked(t.org('lapsed')) and public.org_write_locked(t.org('fresh'))
            and public.org_write_locked(t.org('canceled')), 'lapsed trial, unfinished signup and cancelled plan are locked');
select t.ok(not public.org_write_locked(t.org('active')) and not public.org_write_locked(t.org('nulltrial')),
            'a running trial, and a trial with no end date (Solidarity Sports), are not');
select t.as('super');
select t.ok(not public.org_write_lock_applies(true, t.org('lapsed')), 'LaunchSession staff are never locked out');

-- ── Direct writes (worked before; must still) ─────────────────────────────
select t.as('adminL');
select t.ok(t.locked($$insert into public.children (org_id, name) values (t.org('lapsed'), 'x')$$), 'lapsed: cannot add a young person');
select t.ok(t.locked($$update public.children set name = 'x' where org_id = t.org('lapsed')$$), 'lapsed: cannot edit a young person');
select t.ok(t.locked($$delete from public.children where org_id = t.org('lapsed')$$), 'lapsed: cannot delete a young person');
select t.ok(t.kids('lapsed') = 1, 'lapsed: can still read their young people');
select t.as('adminC');
select t.ok(t.locked($$insert into public.children (org_id, name) values (t.org('canceled'), 'x')$$), 'cancelled plan: cannot add');
select t.as('adminA');
select t.ok(not t.fails($$insert into public.children (org_id, name) values (t.org('active'), 'new')$$), 'running trial: can add');
select t.as('adminN');
select t.ok(not t.fails($$insert into public.children (org_id, name) values (t.org('nulltrial'), 'new')$$), 'no end date: can add');

-- ── Through RPCs (the main hole) ──────────────────────────────────────────
select t.as('adminL');
select t.ok(t.locked($$select public.rpc_create_session('Snuck in')$$), 'lapsed: cannot create a session through an RPC');
select t.ok(t.locked($$select public.set_safeguarding_password('hunter2')$$), 'lapsed: cannot set a section password');
select t.ok(t.locked($$select public.rpc_add_member('00000000-0000-0000-0000-0000000000aa', 'add@example.test')$$),
            'lapsed: cannot add a member through an RPC');
select t.ok(t.locked($$select public.rpc_move_session('5e000000-0000-0000-0000-000000000001', t.org('active'))$$),
            'cannot move a row out of a locked organisation');
reset role;
select t.ok((select count(*) from public.sessions where org_id = t.org('lapsed')) = 1
            and (select safeguarding_password_hash from public.organisations where id = t.org('lapsed')) is null,
            'lapsed: nothing was written');
select t.as('adminA');
select t.ok(not t.fails($$select public.rpc_create_session('Allowed')$$), 'running trial: RPCs still work');
select t.ok(not t.fails($$select public.set_safeguarding_password('ok')$$), 'running trial: section password still works');

-- ── Public forms and the server stay open ─────────────────────────────────
select t.as(null);
select t.ok(not t.fails($$select public.submit_child_registration('lapsed', 'From a parent')$$),
            'a parent (signed out) can still register a child with a lapsed organisation');
select t.as('memberA');
select t.ok(not t.fails($$select public.submit_child_registration('lapsed', 'From a signed-in parent')$$),
            '...and so can someone signed in to a different organisation');
select t.as('staffL');
select t.ok(t.locked($$select public.submit_child_registration('lapsed', 'From inside')$$),
            '...but the lapsed organisation''s own staff cannot use the public form to write in');
reset role;
select t.as_service();
select t.ok(not t.fails($$insert into public.children (org_id, name) values (t.org('lapsed'), 'server')$$),
            'the service role (webhook, server routes) is not locked by the database');
reset role;
select t.as_cron();
select t.ok(not t.fails($$insert into public.children (org_id, name) values (t.org('lapsed'), 'cron')$$),
            'pg_cron and migrations are not locked');

-- ── The organisation itself ───────────────────────────────────────────────
select t.as('adminL');
select t.ok(t.locked($$update public.organisations set name = 'Renamed' where id = t.org('lapsed')$$), 'lapsed: cannot rename the organisation');
select t.ok(t.locked($$update public.organisations set primary_color = '#000' where id = t.org('lapsed')$$), 'lapsed: cannot change branding');
select t.ok(t.locked($$update public.organisations set name = 'Renamed', charity_number = '1234567' where id = t.org('lapsed')$$),
            'lapsed: cannot slip a change in with the charity claim');
select t.ok(not t.fails($$update public.organisations set charity_number = '1234567', charity_regulator = 'ccew',
                          charity_status = 'claimed', charity_claimed_at = now() where id = t.org('lapsed')$$),
            'lapsed: can still claim the charity discount in Billing');
reset role;
select t.ok((select name = 'Lapsed FC' and charity_number = '1234567' from public.organisations where id = t.org('lapsed')),
            'lapsed: name unchanged, charity number saved');
select t.as('adminA');
select t.ok(not t.fails($$update public.organisations set name = 'Active FC!' where id = t.org('active')$$), 'running trial: can rename');

-- A founder whose trial ran out before they set up must still get through
-- onboarding, or they could never reach Billing.
select t.as('founderF');
select t.ok(t.locked($$update public.organisations set city = 'Leeds', name = 'Sneaky' , onboarding_complete = true where id = t.org('fresh')$$),
            'unfinished signup: onboarding cannot carry other changes');
select t.ok(not t.fails($$update public.organisations set type = 'charity', city = 'Leeds', country = 'UK', size = '50-100',
                          focus = 'sport', contact_name = 'Fay', contact_email = 'fay@example.test',
                          onboarding_data = '{"done":true}', onboarding_complete = true where id = t.org('fresh')$$),
            'unfinished signup: can finish onboarding');
select t.ok(t.locked($$update public.organisations set city = 'York' where id = t.org('fresh')$$),
            '...and once finished, it is read-only like any other');
select t.ok(not t.fails($$update public.user_profiles set onboarding_complete = true where id = t.id('founderF')$$),
            '...and the founder can mark their own onboarding done');

-- ── Team ──────────────────────────────────────────────────────────────────
select t.as('adminL');
select t.ok(t.locked($$update public.user_profiles set role = 'manager' where id = t.id('staffL')$$), 'lapsed: cannot re-role a member');
select t.ok(t.locked($$update public.user_profiles set full_name = 'x' where id = t.id('staffL')$$), 'lapsed: cannot edit a member');
select t.ok(t.locked($$insert into public.admin_invites (org_id, email) values (t.org('lapsed'), 'new@example.test')$$), 'lapsed: cannot send a new invite');
select t.ok(not t.fails($$delete from public.admin_invites where email = 'old@example.test'$$), 'lapsed: can cancel an invite');
select t.ok(t.locked($$update public.team_join_requests set status = 'approved' where org_id = t.org('lapsed')$$),
            'lapsed: cannot approve someone who asked to join');
select t.ok(not t.fails($$delete from public.team_join_links where org_id = t.org('lapsed')$$), 'lapsed: can remove the join link');
select t.ok(t.locked($$insert into public.team_join_links (org_id) values (t.org('lapsed'))$$), 'lapsed: cannot make a new join link');
select t.ok(not t.fails($$delete from public.user_profiles where id = t.id('volL')$$),
            'lapsed: can remove a volunteer who has left (the SET NULL cascade into a locked table is allowed)');
reset role;
select t.ok((select created_by from public.session_reflections where org_id = t.org('lapsed')) is null
            and not exists (select 1 from public.user_profiles where id = t.id('volL')),
            'lapsed: the volunteer is gone and their reflection kept');
select t.as('staffL');
select t.ok(not t.fails($$update public.user_profiles set full_name = 'Stuart Staff' where id = t.id('staffL')$$),
            'lapsed: anyone can still change their own profile');

-- An invite sent before the trial ended can still be claimed: it is the
-- only way a founder who never signed in gets to Billing.
select t.as('newbie');
select t.ok(not t.fails($$select public.claim_invite_profile('cccccccc-0000-0000-0000-000000000001')$$),
            'lapsed: an invite can still be claimed');
reset role;
select t.ok((select org_id from public.user_profiles where id = t.id('newbie')) = t.org('lapsed')
            and (select status from public.admin_invites where token = 'cccccccc-0000-0000-0000-000000000001') = 'accepted'
            and exists (select 1 from public.module_access_grants where user_id = t.id('newbie')),
            '...and the invitee is in, read-only, with the access they were invited with');
select t.as('adminL');
select t.ok(t.locked($$insert into public.module_access_grants (org_id, user_id, module_key, level) values (t.org('lapsed'), t.id('staffL'), 'hr', 'edit')$$),
            'lapsed: outside a claim, nobody can change someone''s access');

select t.as('adminL');
select t.ok(t.locked($$insert into public.org_payment_settings (org_id, account_name) values (t.org('lapsed'), 'x')$$),
            'lapsed: cannot save bank details for pay links');

-- ── Files ─────────────────────────────────────────────────────────────────
select t.as('adminL');
select t.ok(t.fails($$insert into storage.objects (bucket_id, name) values ('gallery', t.org('lapsed') || '/new.jpg')$$), 'lapsed: cannot upload');
select t.ok(not t.fails($$update storage.objects set name = name || '.bak' where bucket_id = 'gallery'$$)
            and (select count(*) from storage.objects where name like '%.bak') = 0, 'lapsed: cannot replace a file (no rows change)');
select t.ok(not t.fails($$delete from storage.objects where bucket_id = 'gallery'$$), 'lapsed: delete statement runs...');
reset role;
select t.ok((select count(*) from storage.objects where name = t.org('lapsed') || '/team.jpg') = 1, '...but the file is still there');
select t.as('adminL');
select t.ok((select count(*) from storage.objects where bucket_id = 'gallery') = 1, 'lapsed: can still open their files');
select t.as('adminA');
select t.ok(not t.fails($$insert into storage.objects (bucket_id, name) values ('gallery', t.org('active') || '/new.jpg')$$), 'running trial: can upload');

-- ── Paying lifts it ───────────────────────────────────────────────────────
reset role;
select t.as_service();
select t.ok(not t.fails($$update public.organisations set plan = 'platform', subscription_status = 'active' where id = t.org('lapsed')$$),
            'the Stripe webhook (service role) can move a locked organisation onto a plan');
select t.as('adminL');
select t.ok(not t.fails($$select public.rpc_create_session('Back in business')$$)
            and not t.fails($$update public.organisations set name = 'Paid FC' where id = t.org('lapsed')$$)
            and not t.fails($$insert into storage.objects (bucket_id, name) values ('gallery', t.org('lapsed') || '/new.jpg')$$),
            'once it pays, everything works again');

-- ── Every org-scoped table is covered ─────────────────────────────────────
reset role;
select t.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped)
    and not exists (select 1 from pg_trigger tg where tg.tgrelid = c.oid and tg.tgname in ('trg_org_write_lock', 'trg_profile_write_lock'))
    and c.relname not in ('notifications', 'notification_preferences', 'push_subscriptions', 'push_delivery_logs',
      'attendance_audit_log', 'case_audit_log', 'hr_audit_log', 'module_access_audit', 'risk_assessment_audit',
      'safeguarding_audit_log', 'deleted_register_audit', 'ai_insights_cache', 'org_stats', 'webauthn_credentials',
      'support_access_grants', 'support_access_log', 'birthday_emails', 'trial_reminders_sent', 'payment_checkouts',
      'org_legal_acceptances')),
  'every table with org_id has the lock, or is on the documented exempt list');
