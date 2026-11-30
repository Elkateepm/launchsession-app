-- Support access, after 20261201120000_support_access.sql. Run with run.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

-- ── The org-move hole is closed ───────────────────────────────────────────
select t.as('adminX');
select t.ok(t.fails($$update public.user_profiles set org_id = t.org('livity') where id = t.id('adminX')$$),
            'an admin cannot move themselves into another organisation');
select t.ok(t.fails($$update public.user_profiles set org_id = t.org('livity') where id = t.id('staffX')$$),
            'an admin cannot move a member into another organisation');
select t.ok(not t.fails($$update public.user_profiles set role = 'manager' where id = t.id('staffX')$$),
            'an admin can still change a member''s role');
reset role;
update public.user_profiles set role = 'staff' where id = t.id('staffX');
select t.ok(not t.fails($$update public.user_profiles set org_id = org_id where id = t.id('adminX')$$)
            and (select count(*) from public.user_profiles where org_id = t.org('other')) = 2,
            'the server (no signed-in user) is unaffected');

-- ── Before anything is asked: the super admin is only in their own org ────
select t.as('super');
select t.ok(t.kids('home') = 1 and t.kids('livity') = 0 and t.kids('other') = 0, 'super admin sees only their own organisation');

-- ── Asking ────────────────────────────────────────────────────────────────
select t.as('adminL');
select t.ok(t.fails($$select public.support_request(t.org('other'), 'Fixing their registers')$$), 'an org admin cannot ask for support access');
select t.as(null);
select t.ok(t.fails($$select public.support_request(t.org('livity'), 'Fixing their registers')$$), 'signed out cannot ask');
select t.ok(t.fails($$select * from public.support_access_grants$$), 'anon cannot read grants');
select t.ok(t.fails($$select * from public.support_access_log$$), 'anon cannot read the log');
select t.as('super');
select t.ok(t.fails($$select public.support_request(t.org('home'), 'Look at my own')$$), 'cannot ask for your own organisation');
select t.ok(t.fails($$select public.support_request(t.org('livity'), '  ')$$), 'a reason is required');
select (public.support_request(t.org('livity'), 'Check the imported sessions')).id as g1 \gset
select t.ok(t.fails($$select public.support_request(t.org('livity'), 'Again')$$), 'only one open request per organisation');
select t.ok(t.fails($$select public.support_enter('$$ || :'g1' || $$')$$), 'cannot go in before approval');
select t.ok(t.kids('livity') = 0, 'still nothing of Livity visible');

reset role;
select t.ok((select array_agg(user_id order by user_id) from public.notifications where event_type = 'support_access_requested')
            = array[t.id('ownerL'), t.id('adminL')]::uuid[] or
            (select array_agg(user_id order by user_id) from public.notifications where event_type = 'support_access_requested')
            = array[t.id('adminL'), t.id('ownerL')]::uuid[],
            'Livity''s owner and admin are told; staff and the pending admin are not');

-- ── Who can answer ────────────────────────────────────────────────────────
select t.as('staffL');
select t.ok(t.fails($$select public.support_decide('$$ || :'g1' || $$', true)$$), 'Livity staff cannot approve');
select t.ok((select count(*) from public.support_access_grants) = 0, 'Livity staff cannot read the request');
select (public.my_support_access()->>'can_decide')::boolean = false as v \gset
select t.ok(:'v'::boolean, 'Livity staff are not offered the approval card');
select t.as('pendL');
select t.ok(t.fails($$select public.support_decide('$$ || :'g1' || $$', true)$$), 'an admin still waiting for approval cannot approve');
select t.as('adminX');
select t.ok(t.fails($$select public.support_decide('$$ || :'g1' || $$', true)$$), 'another organisation''s admin cannot approve');
select t.ok((select count(*) from public.support_access_grants) = 0, 'another organisation''s admin cannot see the request');
select t.as('adminL');
select t.ok((select count(*) from public.support_access_grants) = 1, 'Livity''s admin can see the request');
select t.ok((public.my_support_access()->'open'->>'status') = 'pending', 'Livity''s admin gets the pending request');
select t.ok((select (public.support_decide(:'g1', true)).status) = 'approved', 'Livity''s admin approves');
select t.ok((select expires_at between now() + interval '23 hours 59 minutes' and now() + interval '24 hours 1 minute'
               from public.support_access_grants where id = :'g1'), 'approval lasts 24 hours');

-- ── Inside ────────────────────────────────────────────────────────────────
select t.as('adminX');
select t.ok(t.fails($$select public.support_enter('$$ || :'g1' || $$')$$), 'nobody else can use the grant');
select t.as('super');
select t.ok((select (public.support_enter(:'g1')).inside_since is not null), 'super admin goes in');
select t.ok((select org_id = t.org('livity') and role = 'admin' from public.user_profiles where id = t.id('super')),
            'their profile now says admin of Livity');
select t.ok(public.get_my_org_id() = t.org('livity') and public.get_user_org_id() = t.org('livity') and public.is_org_admin(),
            'get_my_org_id / get_user_org_id / is_org_admin resolve to Livity');
select t.ok(public.module_can_edit('safeguarding') and public.module_can_edit('hr') and public.is_org_manager(),
            'module gates and manager rights resolve to full admin');
select t.ok(t.kids('livity') = 2 and t.kids('home') = 0 and t.kids('other') = 0, 'sees Livity''s children, not home''s, not other''s');
select t.ok((select count(*) from public.sessions) = 1, 'sessions (direct user_profiles policy) show Livity only');
select t.ok(not t.fails($$insert into public.children (org_id, name) values (t.org('livity'), 'Added by support')$$), 'can add a Livity record');
select t.ok(not t.fails($$insert into public.safeguarding_notes (org_id, body) values (t.org('livity'), 'note')$$), 'module-gated write works');
select t.ok(t.fails($$insert into public.children (org_id, name) values (t.org('other'), 'x')$$), 'cannot write into another organisation');
select t.ok(t.fails($$insert into public.children (org_id, name) values (t.org('home'), 'x')$$), 'cannot write into home while inside');
update public.sessions set closed_at = now() where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
select t.ok(true
            and (select closed_at is not null from public.sessions where id = 'aaaaaaaa-0000-0000-0000-00000000000a'),
            'can close a Livity register (staff-only close trigger)');
select t.ok(t.fails($$update public.user_profiles set org_id = t.org('other') where id = t.id('super')$$), 'cannot hop to a third organisation');
select t.ok(t.fails($$update public.user_profiles set role = 'owner' where id = t.id('super')$$), 'cannot promote themselves');
select t.ok(t.fails($$select public.support_decide('$$ || :'g1' || $$', true)$$), 'cannot answer requests as Livity''s admin');
select t.ok((public.my_support_access()->'inside'->>'org_name') = 'Livity'
            and (public.my_support_access()->'inside'->>'home_org_slug') = 'home'
            and (public.my_support_access()->>'can_decide')::boolean = false, 'my_support_access says inside Livity, not a decider');
select public.support_log_view('Children');
select public.support_log_view('Children');
select public.support_log_view('Settings');

select t.as('adminL');
select t.ok(t.fails($$delete from public.user_profiles where id = t.id('super')$$), 'Livity cannot delete the support profile');
select t.ok(t.fails($$update public.user_profiles set role = 'staff' where id = t.id('super')$$), 'Livity cannot re-role the support profile');
select t.ok((public.my_support_access()->'open'->>'inside')::boolean, 'Livity''s admin sees support is inside');
select t.ok((select count(*) from public.support_access_log where event = 'viewed') = 2, 'page views logged, repeats folded');
select t.ok((select count(*) from public.support_access_log where event = 'changed' and detail = 'Added to children') = 1, 'record changes logged');
select t.ok((select count(*) from public.support_access_log where event = 'changed' and detail = 'Added to safeguarding notes') = 1, 'module writes logged');
select t.ok((select count(*) from public.support_access_log where event in ('requested', 'approved', 'entered')) = 3, 'request, approval and entry logged');
select t.as('staffL');
select t.ok((select count(*) from public.support_access_log) = 0, 'Livity staff cannot read the log');
select t.as('adminX');
select t.ok((select count(*) from public.support_access_log) = 0, 'other organisations cannot read the log');
select t.ok(t.kids('livity') = 0, 'other organisations still cannot read Livity');
select t.as('adminS');
select t.ok(t.kids('home') = 1 and t.kids('livity') = 0, 'home organisation unaffected; Livity not reachable from home');
reset role;
select t.ok((select count(*) from public.notifications where event_type = 'support_access_entered') = 2, 'Livity''s owner and admin told support is in');

-- ── Expiry is immediate, before the sweep ────────────────────────────────
update public.support_access_grants set expires_at = now() - interval '1 second', decided_at = now() - interval '25 hours' where id = :'g1';
select t.as('super');
select t.ok(public.get_my_org_id() is null and not coalesce(public.is_org_admin(), false), 'expired: helpers give nothing');
select t.ok(t.kids('livity') = 0 and t.kids('home') = 0 and (select count(*) from public.sessions) = 0, 'expired: no Livity rows, before any tidying');
select t.ok(t.fails($$insert into public.children (org_id, name) values (t.org('livity'), 'late')$$), 'expired: cannot write');
select t.ok((select count(*) from public.user_profiles) = 1, 'expired: only their own profile');
reset role;
select t.ok(public.support_access_sweep() = 1, 'the sweep ends it');
select t.ok((select status = 'expired' and inside_since is null from public.support_access_grants where id = :'g1'), 'grant marked expired');
select t.ok((select org_id = t.org('home') and role = 'admin' from public.user_profiles where id = t.id('super')), 'super admin is back home');
select t.as('super');
select t.ok(t.kids('home') = 1 and t.kids('livity') = 0, 'home again, Livity gone');
select t.ok(t.fails($$select public.support_enter('$$ || :'g1' || $$')$$), 'an expired grant cannot be reused');
reset role;
select t.ok((select count(*) from public.support_access_log where grant_id = :'g1' and event = 'expired' and actor_kind = 'system') = 1, 'expiry logged');

-- ── The organisation ends it ─────────────────────────────────────────────
select t.as('super');
select (public.support_request(t.org('livity'), 'Second look')).id as g2 \gset
select t.as('ownerL');
select public.support_decide(:'g2', true);
select t.as('super');
select public.support_enter(:'g2');
select t.ok(t.kids('livity') = 3, 'inside again (2 + the one added)');
select t.as('ownerL');
select t.ok((select (public.support_end(:'g2')).status) = 'ended', 'Livity''s owner ends access');
reset role;
select t.ok((select org_id = t.org('home') from public.user_profiles where id = t.id('super')), 'ending sends support home at once');
select t.as('super');
select t.ok(t.kids('livity') = 0, 'and Livity is gone');

-- ── Leave and come back, then support ends it ────────────────────────────
select (public.support_request(t.org('livity'), 'Third look')).id as g3 \gset
select t.as('adminL');
select public.support_decide(:'g3', true);
select t.as('super');
select public.support_enter(:'g3');
select public.support_leave();
select t.ok(t.kids('home') = 1 and t.kids('livity') = 0, 'leaving goes home');
select t.ok((select status from public.support_access_grants where id = :'g3') = 'approved', 'the grant stays open after leaving');
select public.support_enter(:'g3');
select t.ok(t.kids('livity') = 3, 'can go back in while it lasts');
select t.ok((select (public.support_end(:'g3')).status) = 'ended', 'support can end it too');
select t.ok(t.kids('home') = 1, 'and is home');

-- ── Decline, withdraw, lapse ─────────────────────────────────────────────
select (public.support_request(t.org('livity'), 'Fourth')).id as g4 \gset
select t.as('adminL');
select t.ok((select (public.support_decide(:'g4', false, 'Not today')).status) = 'declined', 'Livity declines');
select t.as('super');
select t.ok(t.fails($$select public.support_enter('$$ || :'g4' || $$')$$), 'a declined request cannot be used');
select (public.support_request(t.org('livity'), 'Fifth')).id as g5 \gset
select t.ok((select (public.support_end(:'g5')).status) = 'cancelled', 'support withdraws a request');
select (public.support_request(t.org('livity'), 'Sixth')).id as g6 \gset
reset role;
update public.support_access_grants set requested_at = now() - interval '8 days' where id = :'g6';
select public.support_access_sweep();
select t.ok((select status from public.support_access_grants where id = :'g6') = 'expired', 'an unanswered request lapses after 7 days');

-- ── Command Centre read ──────────────────────────────────────────────────
select t.as('adminL');
select t.ok(t.fails($$select public.admin_support_access(t.org('livity'))$$), 'only LaunchSession can use the Command Centre reader');
select t.as('super');
select t.ok(jsonb_array_length(public.admin_support_access(t.org('livity'))->'grants') = 6, 'Command Centre lists the requests');
select t.ok(not (public.admin_support_access(t.org('livity'))->'grants'->0 ? 'home_org_id'), 'home details are not exposed');
select t.as(null);
select t.ok(t.fails($$select public.my_support_access()$$), 'anon cannot call my_support_access');
select t.ok(t.fails($$select public.support_access_sweep()$$), 'anon cannot call the sweep');
reset role;
select t.ok((select count(*) from cron.job where jobname = 'support-access-sweep' and schedule = '* * * * *') = 1, 'sweep scheduled every minute');

-- ── One organisation at a time ───────────────────────────────────────────
select t.as('super');
select (public.support_request(t.org('livity'), 'Seventh')).id as g7 \gset
select (public.support_request(t.org('other'), 'Help Other')).id as g8 \gset
select t.as('adminL');
select 1 from public.support_decide(:'g7', true);
select t.as('adminX');
select 1 from public.support_decide(:'g8', true);
select t.as('super');
select 1 from public.support_enter(:'g7');
select 1 from public.support_enter(:'g8');
select t.ok(t.kids('other') = 3 and t.kids('livity') = 0 and t.kids('home') = 0, 'entering a second organisation leaves the first');
select t.ok((select count(*) from public.support_access_grants where inside_since is not null) = 1, 'inside one grant only');
select public.support_leave();
select t.ok(t.kids('home') = 1 and t.kids('other') = 0, 'and leaving goes home, not back to the first');
reset role;
select t.ok((select count(*) from public.support_access_log where grant_id = :'g7' and event = 'left') = 1, 'the switch is logged as leaving the first');
