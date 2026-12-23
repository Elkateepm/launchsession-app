import { createClient } from '@supabase/supabase-js'
import { safeError, secretEquals, memberAccessOk, MEMBER_ACCESS_REFUSED } from '../src/server/apiGuards.js'
import webpush from 'web-push'
import { refuseIfReadOnly } from '../src/server/orgLock.js'
import { birthdayEmail, cleanNote, londonToday } from '../src/lib/birthdayEmail.js'
import { birthdayAlreadyError, claimBirthdayChannel, parseBirthdayRecipient, resolveBirthdayRecipient } from '../src/server/birthdayMessages.js'
import { handleWhatsapp } from '../src/lib/whatsappCloud.js'
import { DEFAULT_SUPPORT_INBOX, cleanSupportMessage, supportEmail } from '../src/lib/supportMessage.js'
import { sendPublicEnquiry } from '../src/server/publicEnquiry.js'
import { joinMailingList, joinMailingListFromWebsite, mailingListPopupConfig, mailingListPopupPreflight } from '../src/server/mailingListJoin.js'
import { sendDetailsChecks } from '../src/server/detailsCheckSend.js'
import { BULK_MAX } from '../src/lib/detailsCheck.js'
import { donationReceiptEmail, thankYouEmail, declarationRequestEmail } from '../src/lib/fundraisingEmail.js'
import { buildNotificationUrl, isUuid } from '../src/server/notificationUrl.js'
import { DEDUPE_WINDOW_HOURS, planBellWrites } from '../src/server/notificationDedupe.js'


// Server-generated notification copy — the frontend only ever sends an
// event_type + minimal targeting info, never raw title/body text. This is
// what keeps a compromised/buggy client from dictating arbitrary push
// content to arbitrary users. Deep links are relative; the SW/client resolve
// them against the app origin so org context (already in the session) holds.
const EVENT_TEMPLATES = {
  TEST_NOTIFICATION:            { title: 'LaunchSession notifications are working 🚀', body: "You're all set to receive important updates.", category: 'security', priority: 'low', url: '/?tab=settings' },
  SAFEGUARDING_ACTION_REQUIRED: { title: 'Action required', body: 'A safeguarding item requires your attention in LaunchSession.', category: 'safeguarding', priority: 'critical', url: '/?tab=safeguarding' },
  NEW_MESSAGE:                  { title: 'New message', body: 'You have a new message in LaunchSession.', category: 'messaging', priority: 'normal', url: '/?tab=messaging' },
  SESSION_STARTING_SOON:        { title: 'Session starting soon', body: "A session you're assigned to starts in 30 minutes.", category: 'sessions', priority: 'high', url: '/?tab=registers' },
  SESSION_CANCELLED:            { title: 'Session cancelled', body: 'A session you were assigned to has been cancelled.', category: 'sessions', priority: 'high', url: '/?tab=planner' },
  REGISTER_INCOMPLETE:          { title: 'Register needs attention', body: 'A session has ended with attendance still unresolved.', category: 'registers', priority: 'high', url: '/?tab=registers' },
  REGISTER_LEFT_OPEN:          { title: 'Register still open', body: "A session ended a while ago but its register hasn't been closed yet.", category: 'registers', priority: 'high', url: '/?tab=registers' },
  VOLUNTEER_COVER_REQUIRED:     { title: 'Volunteer cover needed', body: 'A session needs more volunteer cover.', category: 'volunteers', priority: 'normal', url: '/?tab=volunteers' },
  FORM_SUBMISSION_RECEIVED:     { title: 'New form submission', body: 'A new form response has come in.', category: 'forms', priority: 'normal', url: '/?tab=forms' },
  CONSENT_EXPIRING:             { title: 'Consent expiring', body: 'A consent record is expiring soon.', category: 'consents', priority: 'normal', url: '/?tab=children' },
  MEDICAL_INFO_UPDATED:         { title: 'Medical information updated', body: "A young person's medical information has been updated.", category: 'medical', priority: 'normal', url: '/?tab=children' },
  RISK_ASSESSMENT_DUE:          { title: 'Risk assessment due', body: 'A risk assessment needs review.', category: 'resources', priority: 'normal', url: '/?tab=risk_assessments' },
  RESOURCE_BOOKING_UPDATE:      { title: 'Resource booking update', body: 'A resource booking has been approved or changed.', category: 'resources', priority: 'low', url: '/?tab=resources' },
  REFLECTION_DUE:                { title: 'Reflection due', body: 'A session is ready for its reflection to be written up.', category: 'reflections', priority: 'low', url: '/?tab=planner&sub=reflect' },
  INVITATION_ACCEPTED:          { title: 'Invitation accepted', body: 'Someone has accepted your invitation.', category: 'volunteers', priority: 'low', url: '/?tab=volunteers' },
  STAFF_ADDED_TO_SESSION:       { title: 'Added to a session', body: "You've been added to a session.", category: 'sessions', priority: 'normal', url: '/?tab=registers' },
  SESSION_CREATED:              { title: 'New session created', body: 'A new session has been created.', category: 'sessions', priority: 'normal', url: '/?tab=registers' },
  SESSION_EDITED:                { title: 'Session updated', body: 'A session you\u2019re assigned to has been updated.', category: 'sessions', priority: 'normal', url: '/?tab=registers' },
  SECURITY_ALERT:                { title: 'Security alert', body: 'A security-related event needs your attention.', category: 'security', priority: 'critical', url: '/?tab=settings' },
  CHILD_REGISTRATION_SUBMITTED: { title: 'New registration to authorise', body: 'A parent has submitted a new registration awaiting approval.', category: 'children', priority: 'high', url: '/?tab=children&sub=requests' },
  VOLUNTEER_APPLICATION_SUBMITTED: { title: 'New volunteer application', body: 'Someone has applied to volunteer and is awaiting review.', category: 'volunteers', priority: 'high', url: '/?tab=volunteers' },
}


// Which event types are actually wired up to resolve real recipients today.
// Anything else is documented (has copy above) but intentionally rejected
// rather than silently resolving to nobody or the wrong audience.
// SESSION_CANCELLED, FORM_SUBMISSION_RECEIVED, MEDICAL_INFO_UPDATED,
// RESOURCE_BOOKING_UPDATE, and INVITATION_ACCEPTED are handled by DB
// triggers (see the notification_coverage_triggers migration) that write
// directly to the notifications table — bell-only, no real push. That's
// what makes them fire for every code path, including anonymous public-form
// submitters who have no session to call this endpoint with.
// REGISTER_INCOMPLETE and REFLECTION_DUE are raised by trg_notify_session_closed:
// REGISTER_INCOMPLETE stays bell-only; REFLECTION_DUE also fires a real push
// (lead_staff_id only) via the db_event_push path below, same pattern as
// SESSION_CREATED/EDITED.
// SESSION_STARTING_SOON, REGISTER_LEFT_OPEN, RISK_ASSESSMENT_DUE,
// CONSENT_EXPIRING, and VOLUNTEER_COVER_REQUIRED are time-based rather than
// event-based, so they're handled by the `cron_reminders` branch further
// down, polled by an external cron (see `starting_soon_notified_at` /
// `register_open_reminder_sent_at` / `review_reminder_sent_at` /
// `expiry_reminder_sent_at` / `volunteer_cover_reminder_sent_at` for the
// dedup mechanism — note this deliberately never auto-resolves anything
// itself, only alerts the people who can).
// SESSION_CREATED and SESSION_EDITED are handled by a DB trigger too
// (notify_session_created_or_edited migration) but — unlike the
// bell-only trigger group above — that trigger also fires an actual push
// via pg_net, hitting the `db_event_push` branch below with a
// per-call shared secret (DB_EVENT_SECRET, distinct from CRON_SECRET
// since this fires inside a user's own transaction rather than an
// external poll). This covers every place a session gets created/edited
// (wizard, session form, trip/event editor, future ones) from one place
// instead of instrumenting each call site separately.
// SECURITY_ALERT is raised by trg_notify_role_escalation on user_profiles
// (a user promoted to admin/owner) — org-wide rather than session-scoped, so
// it passes an explicit recipient_ids array to db_event_push instead of a
// session_id.
// VOLUNTEER_APPLICATION_SUBMITTED is raised by
// trg_notify_volunteer_application when an application becomes visible
// (status 'pending': straight away, or on email verification). Same shape
// as CHILD_REGISTRATION_SUBMITTED below.
// CHILD_REGISTRATION_SUBMITTED is raised by trg_notify_child_registration on
// child_registration_requests (INSERT). Submitted by a parent on the public
// registration form with no logged-in session, so — like SECURITY_ALERT —
// it can't go through the session-gated `push` branch below; the trigger
// resolves org admins/owners itself and passes them as recipient_ids to
// db_event_push, using the shared DB_EVENT_SECRET rather than a user token.
// This also writes the bell notification directly via notify_users, same as
// the bell-only trigger group above, so it works even if VAPID/push isn't
// configured.
const IMPLEMENTED_EVENTS = new Set(['TEST_NOTIFICATION', 'SAFEGUARDING_ACTION_REQUIRED', 'NEW_MESSAGE', 'STAFF_ADDED_TO_SESSION'])

// Shared delivery path for the cron_reminders sweeps below — resolves
// per-user notification prefs, writes the in-app notification row
// regardless of push eligibility, then sends + logs the actual push.
// (The user-triggered `push` type branch further down has its own copy of
// this logic — deliberately not merged, so a change to one code path can't
// silently affect the other.)
// Safeguarding/security-critical event types that must always reach their
// recipients, matching the locked (non-togglable) groups in the
// Notifications settings screen. Enforced here, not just in the UI --
// someone editing notification_preferences directly (bypassing the app)
// still can't silence these.
const CRITICAL_EVENT_TYPES = new Set(['SAFEGUARDING_ACTION_REQUIRED', 'SECURITY_ALERT'])

async function deliverSweepPush(adminClient, { org_id, event_type, category, title, body, url, priority, recipientIds, bellAlreadyWritten = false }) {
  const ids = [...new Set(recipientIds)].filter(Boolean)
  if (ids.length === 0) return 0

  const { data: prefsRows } = await adminClient.from('notification_preferences').select('*').in('user_id', ids)
  const prefsByUser = {}
  ;(prefsRows || []).forEach(p => { prefsByUser[p.user_id] = p })
  const eligibleIds = ids.filter(id => {
    if (CRITICAL_EVENT_TYPES.has(event_type)) return true // never silenceable, regardless of stored prefs
    const p = prefsByUser[id]
    if (!p) return true
    if (p.push_enabled === false) return false
    // A per-type override takes precedence over the broad category toggle
    // either direction — lets someone turn off one specific alert while
    // keeping the rest of its category on, or vice versa.
    const override = p.event_overrides?.[event_type]
    if (override !== undefined) return !!override
    if (category && p[category] === false) return false
    return true
  })

  // DB triggers that already wrote the bell rows (so they land even without
  // push configured) say so, and the rows are not written twice.
  // Rows the recipients already hold for this same alert are reused (and
  // given the session link if they lacked it) instead of written twice.
  if (!bellAlreadyWritten) {
    const since = new Date(Date.now() - DEDUPE_WINDOW_HOURS * 3600 * 1000).toISOString()
    const { data: existing, error: existingErr } = await adminClient.from('notifications')
      .select('id, user_id, target_url, read_at, created_at')
      .in('user_id', ids).eq('event_type', event_type).eq('body', body).gte('created_at', since)
    const { insertIds, upgradeRowIds } = existingErr ? { insertIds: ids, upgradeRowIds: [] } : planBellWrites(ids, existing, url)
    if (upgradeRowIds.length) await adminClient.from('notifications').update({ target_url: url }).in('id', upgradeRowIds)
    if (insertIds.length) {
      await adminClient.from('notifications').insert(insertIds.map(id => ({
        org_id, user_id: id, category, event_type, title, body, target_url: url, priority,
      })))
    }
  }

  if (eligibleIds.length === 0) return 0

  const { data: subs } = await adminClient.from('push_subscriptions').select('*').in('user_id', eligibleIds).eq('is_active', true)
  const payload = JSON.stringify({ title, body, url, event_type, category, priority, tag: `${event_type.toLowerCase()}-${url}` })
  let sent = 0
  const logRows = []
  await Promise.allSettled((subs || []).map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload)
      sent += 1
      logRows.push({ org_id, user_id: sub.user_id, subscription_id: sub.id, event_type, status: 'sent' })
      await adminClient.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id)
    } catch (err) {
      const code = err?.statusCode
      logRows.push({ org_id, user_id: sub.user_id, subscription_id: sub.id, event_type, status: 'failed', error_code: code ? String(code) : 'unknown' })
      if (code === 404 || code === 410) {
        await adminClient.from('push_subscriptions').update({ is_active: false, revoked_at: new Date().toISOString() }).eq('id', sub.id)
      }
    }
  }))
  if (logRows.length) await adminClient.from('push_delivery_logs').insert(logRows)
  return sent
}

export default async function handler(req, res) {
  try {
    // The mailing-list pop-up an organisation embeds on its own website
    // (public/embed/mailing-list.js). It is cross-origin, so it needs a
    // config read and a CORS preflight as well as the join itself; all
    // three live in src/server/mailingListJoin.js with the sign-up page.
    if (req.query?.type === 'mailing_list_popup_config' && req.method === 'GET') {
      const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_SERVICE_KEY: key } = process.env
      if (!url || !key) return res.status(503).json({ enabled: false })
      return await mailingListPopupConfig(req, res, createClient(url, key))
    }
    if (req.method === 'OPTIONS') return mailingListPopupPreflight(req, res)

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

    // The marketing form can only contact our inbox. Keep all member actions
    // behind their existing authentication checks.
    if (req.body?.type === 'public_enquiry') {
      const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_SERVICE_KEY: key } = process.env
      if (!url || !key) return res.status(503).json({ error: 'Contact form unavailable' })
      return await sendPublicEnquiry(req, res, createClient(url, key), process.env.SUPPORT_INBOX || DEFAULT_SUPPORT_INBOX)
    }

    // An organisation's public mailing-list page. It can only send the person
    // a confirmation of their own sign-up; see src/server/mailingListJoin.js.
    if (req.body?.type === 'mailing_list_join' || req.body?.type === 'mailing_list_popup_join') {
      const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_SERVICE_KEY: key } = process.env
      if (!url || !key) return res.status(503).json({ error: 'Sign-up is unavailable just now.' })
      return await joinMailingList(req, res, createClient(url, key), process.env.PUBLIC_APP_URL || 'https://app.launchsession.co.uk', req.body.type === 'mailing_list_popup_join')
    }

    // A website run from the Website tab, server to server: its own sign-up
    // form joins people to the organisation's mailing list with the key the
    // Website tab issued. See joinMailingListFromWebsite.
    if (req.body?.type === 'website_mailing_list_join') {
      const { REACT_APP_SUPABASE_URL: url, REACT_APP_SUPABASE_SERVICE_KEY: key } = process.env
      if (!url || !key) return res.status(503).json({ error: 'Sign-up is unavailable just now.' })
      return await joinMailingListFromWebsite(req, res, createClient(url, key), process.env.PUBLIC_APP_URL || 'https://app.launchsession.co.uk')
    }

    // ── Signup invite — called by create_trial_signup via pg_net once the
    // signup transaction commits, never by the browser. The whole point is
    // that admin_invite_token must reach the mailbox and nowhere else: the
    // email IS the proof that whoever filled in the form actually owns the
    // address they typed. Returning it in the RPC response skipped that proof
    // entirely and let an anonymous caller mint an admin token for any address.
    // Gated by the same shared secret as db_event_push. ──
    if (req.body?.type === 'signup_invite_email') {
      const providedSecret = req.headers['x-db-event-secret']
      const { DB_EVENT_SECRET } = process.env
      if (!DB_EVENT_SECRET || !secretEquals(providedSecret, DB_EVENT_SECRET)) return res.status(401).json({ error: 'Unauthorized' })

      const { REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY } = process.env
      if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_SERVICE_KEY) {
        console.error('send-form-email(signup_invite_email): missing Supabase env vars')
        return res.status(500).json({ error: 'Server misconfiguration' })
      }

      const { trial_id } = req.body
      if (!trial_id) return res.status(400).json({ error: 'Missing trial_id' })

      // The token is read here, server-side, rather than accepted from the
      // caller -- so even this endpoint cannot be used to post an arbitrary
      // token to an arbitrary address.
      const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)
      const { data: trial, error: trialErr } = await adminClient
        .from('trial_requests')
        .select('email, full_name, organisation_name, generated_slug, admin_invite_token, status')
        .eq('id', trial_id).maybeSingle()

      if (trialErr || !trial || trial.status !== 'approved' || !trial.admin_invite_token) {
        console.error('send-form-email(signup_invite_email): no approved trial for', trial_id)
        return res.status(400).json({ error: 'Invalid signup' })
      }

      const { error: fnErr } = await adminClient.functions.invoke('send-invite-email', {
        body: {
          email: trial.email,
          full_name: trial.full_name,
          org_name: trial.organisation_name,
          org_slug: trial.generated_slug,
          org_color: '#3B82F6',
          org_logo: null,
          token: trial.admin_invite_token,
          role: 'admin',
        },
      })
      if (fnErr) {
        console.error('send-form-email(signup_invite_email): send failed', fnErr.message)
        return res.status(500).json({ error: 'Could not send invite' })
      }
      return res.status(200).json({ ok: true })
    }

    // ── Trial reminders — swept once a day by the trial-reminders-daily
    // pg_cron job, which posts here with the same vault secret the signup
    // mailer uses. Lives in this handler rather than its own file because
    // Vercel's Hobby plan caps api/ at 12 serverless functions. ──
    if (req.body?.type === 'trial_reminders') {
      const providedSecret = req.headers['x-db-event-secret']
      const { DB_EVENT_SECRET, REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY } = process.env
      if (!DB_EVENT_SECRET || !secretEquals(providedSecret, DB_EVENT_SECRET)) return res.status(401).json({ error: 'Unauthorized' })
      if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_SERVICE_KEY) {
        console.error('send-form-email(trial_reminders): missing Supabase env vars')
        return res.status(500).json({ error: 'Server misconfiguration' })
      }

      const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)

      // orgs_due_trial_reminder() owns the windows, including a *lower* bound
      // on each. The lower bound is what stops this mailing organisations
      // whose trial lapsed months ago the first time it runs -- they have had
      // their answer, and a reminder about a trial that ended in August would
      // read as a bug, which it would be.
      const results = []
      for (const kind of ['ending_soon', 'ended', 'archived', 'deletion_warning']) {
        const { data: due, error: dueErr } = await adminClient.rpc('orgs_due_trial_reminder', { p_kind: kind })
        if (dueErr) {
          console.error(`send-form-email(trial_reminders): failed to list ${kind}`, dueErr)
          console.error('send-form-email(trial_reminders): due lookup failed', dueErr); results.push({ kind, error: 'lookup failed' })
          continue
        }

        let sent = 0
        for (const org of due || []) {
          // Claim the send first. If the mail then fails we have not sent it
          // and will not retry -- which is the right way round: a reminder
          // that silently goes out twice is worse than one that does not go
          // out at all, and the failure is in the logs either way.
          const { error: claimErr } = await adminClient
            .from('trial_reminders_sent')
            .insert({ org_id: org.org_id, kind })
          if (claimErr) continue // already claimed by an earlier run

          const { error: fnErr } = await adminClient.functions.invoke('send-trial-reminder', {
            body: { org_id: org.org_id, kind },
          })
          if (fnErr) {
            console.error(`send-form-email(trial_reminders): send failed for ${org.org_id}`, fnErr.message)
            // A deletion warning that did not go out must be retried, not
            // counted: run_org_retention() deletes only a week after the
            // warning's claim, so a stuck claim would delete unwarned.
            if (kind === 'archived' || kind === 'deletion_warning') {
              await adminClient.from('trial_reminders_sent').delete().eq('org_id', org.org_id).eq('kind', kind)
            }
          } else {
            sent += 1
          }
        }
        results.push({ kind, due: (due || []).length, sent })
      }

      return res.status(200).json({ ok: true, results })
    }

    // ── SESSION_CREATED / SESSION_EDITED — called by the
    // notify_session_created_or_edited Postgres trigger via pg_net right
    // after an insert/update commits, not by a logged-in user, so it's
    // gated by its own shared secret (kept separate from CRON_SECRET since
    // this fires inside a user's transaction, not an external poll). ──
    if (req.body?.type === 'db_event_push') {
      const providedSecret = req.headers['x-db-event-secret']
      const { DB_EVENT_SECRET, REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env
      if (!DB_EVENT_SECRET || !secretEquals(providedSecret, DB_EVENT_SECRET)) return res.status(401).json({ error: 'Unauthorized' })
      if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_SERVICE_KEY) {
        console.error('send-form-email(db_event_push): missing Supabase env vars')
        return res.status(500).json({ error: 'Server misconfiguration: missing Supabase credentials' })
      }
      if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
        console.error('send-form-email(db_event_push): missing VAPID keys')
        return res.status(500).json({ error: 'Push notifications are not configured on the server yet' })
      }

      const { event_type, session_id, actor_user_id, recipient_ids, org_id: bodyOrgId, body_override, bell_already_written } = req.body || {}
      if (!event_type || !EVENT_TEMPLATES[event_type]) return res.status(400).json({ error: 'Unknown or missing event_type' })

      const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)
      webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:support@launchsession.co.uk', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)

      const template = EVENT_TEMPLATES[event_type]
      let orgId, recipientIds, notifBody = body_override || template.body, notifUrl = template.url

      if (session_id) {
        // Session-scoped events: SESSION_CREATED, SESSION_EDITED, REFLECTION_DUE.
        if (!isUuid(session_id)) return res.status(400).json({ error: 'Invalid session_id' })
        const { data: sessionRow, error: sessionErr } = await adminClient.from('sessions').select('id, org_id, title, lead_staff_id').eq('id', session_id).maybeSingle()
        if (sessionErr || !sessionRow) return res.status(404).json({ error: 'Session not found' })
        orgId = sessionRow.org_id

        if (event_type === 'REFLECTION_DUE') {
          // Only the lead needs to write the reflection — not the whole team.
          recipientIds = [sessionRow.lead_staff_id].filter(Boolean)
          notifBody = `The session "${sessionRow.title}" is ready for its reflection to be written up.`
          notifUrl = buildNotificationUrl(template.url, event_type, { sessionId: sessionRow.id })
        } else {
          const { data: staffRows } = await adminClient.from('session_staff').select('user_id').eq('session_id', session_id).not('user_id', 'is', null)
          // Never notify whoever just made the change about their own action.
          recipientIds = [sessionRow.lead_staff_id, ...(staffRows || []).map(r => r.user_id)].filter(id => id && id !== actor_user_id)
          const verb = event_type === 'SESSION_CREATED' ? 'created' : 'updated'
          notifBody = `"${sessionRow.title}" has been ${verb}.`
          notifUrl = buildNotificationUrl(template.url, event_type, { sessionId: sessionRow.id })
        }
      } else if (bodyOrgId && Array.isArray(recipient_ids)) {
        // Org-wide events with no single session to hang off, e.g. SECURITY_ALERT.
        // The trigger computes and passes the recipient list itself since it
        // already has the context (role change, etc.) that decided who cares.
        orgId = bodyOrgId
        recipientIds = recipient_ids.filter(id => id && id !== actor_user_id)
      } else {
        return res.status(400).json({ error: 'Missing session_id or (org_id + recipient_ids)' })
      }

      const sent = await deliverSweepPush(adminClient, {
        org_id: orgId,
        event_type,
        category: template.category,
        title: template.title,
        body: notifBody,
        url: notifUrl,
        priority: template.priority,
        recipientIds,
        bellAlreadyWritten: bell_already_written === true,
      })

      return res.status(200).json({ success: true, recipients: recipientIds.length, pushes_sent: sent })
    }

    // ── SESSION_STARTING_SOON sweep — called by an external cron (e.g.
    // cron-job.org) every ~10 min, not by a logged-in user, so it's gated
    // by a shared secret instead of a Supabase session token. Lives here
    // too, same 12-function Hobby cap reason as everything else below. ──
    if (req.body?.type === 'cron_reminders') {
      const providedSecret = req.headers['x-cron-secret']
      const { CRON_SECRET, REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env
      if (!CRON_SECRET || !secretEquals(providedSecret, CRON_SECRET)) return res.status(401).json({ error: 'Unauthorized' })
      if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_SERVICE_KEY) {
        console.error('send-form-email(cron_reminders): missing Supabase env vars')
        return res.status(500).json({ error: 'Server misconfiguration: missing Supabase credentials' })
      }
      if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
        console.error('send-form-email(cron_reminders): missing VAPID keys')
        return res.status(500).json({ error: 'Push notifications are not configured on the server yet' })
      }

      const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)
      webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:support@launchsession.co.uk', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)

      // All orgs are UK-based today, so "starting soon" is computed against
      // UK wall-clock time rather than per-org/per-user timezones.
      const now = new Date()
      const ukParts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
        }).formatToParts(now).map(p => [p.type, p.value])
      )
      const todayStr = `${ukParts.year}-${ukParts.month}-${ukParts.day}`
      const nowMinutes = parseInt(ukParts.hour, 10) * 60 + parseInt(ukParts.minute, 10)

      const { data: candidates, error: candErr } = await adminClient
        .from('sessions')
        .select('id, org_id, title, start_time, lead_staff_id')
        .eq('session_date', todayStr)
        .is('cancelled_at', null)
        .is('closed_at', null)
        .is('starting_soon_notified_at', null)

      if (candErr) {
        console.error('send-form-email(cron_reminders): failed to query sessions', candErr)
        return res.status(500).json({ error: 'Failed to query sessions' })
      }

      // Window sized to the ~10-min cron cadence — every session starting
      // today passes through exactly one 25–35-min-out tick, with slack
      // for cron jitter, so it's caught once and only once.
      const due = (candidates || []).filter(s => {
        const [h, m] = String(s.start_time || '').split(':').map(Number)
        if (Number.isNaN(h) || Number.isNaN(m)) return false
        const diff = (h * 60 + m) - nowMinutes
        return diff >= 25 && diff <= 35
      })

      const startingSoonTemplate = EVENT_TEMPLATES.SESSION_STARTING_SOON
      let startingSoonSent = 0

      for (const session of due) {
        const { data: staffRows } = await adminClient.from('session_staff').select('user_id').eq('session_id', session.id).not('user_id', 'is', null)
        const recipientIds = [session.lead_staff_id, ...(staffRows || []).map(r => r.user_id)]

        startingSoonSent += await deliverSweepPush(adminClient, {
          org_id: session.org_id,
          event_type: 'SESSION_STARTING_SOON',
          category: startingSoonTemplate.category,
          title: startingSoonTemplate.title,
          body: `"${session.title}" starts in 30 minutes.`,
          url: buildNotificationUrl(startingSoonTemplate.url, 'SESSION_STARTING_SOON', { sessionId: session.id }),
          priority: startingSoonTemplate.priority,
          recipientIds,
        })

        // Mark as notified regardless of recipient count/push success, so a
        // session with no assigned staff (or a transient send failure)
        // doesn't get re-queried on every subsequent tick.
        await adminClient.from('sessions').update({ starting_soon_notified_at: new Date().toISOString() }).eq('id', session.id)
      }

      // ── REGISTER_LEFT_OPEN — never closes a register itself; only alerts
      // the people who can (the database closes it overnight). Looks at today + yesterday (not
      // just today) so a session ending late at night still gets caught
      // once the 15-min grace period rolls past midnight before the next
      // tick, without needing real timezone-aware date math. ──
      const y = new Date(now)
      y.setUTCDate(y.getUTCDate() - 1)
      const yParts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
        }).formatToParts(y).map(p => [p.type, p.value])
      )
      const yesterdayStr = `${yParts.year}-${yParts.month}-${yParts.day}`

      const { data: openCandidates, error: openErr } = await adminClient
        .from('sessions')
        .select('id, org_id, title, session_date, end_time, lead_staff_id')
        .in('session_date', [todayStr, yesterdayStr])
        .is('cancelled_at', null)
        .is('closed_at', null)
        .is('register_open_reminder_sent_at', null)

      if (openErr) {
        console.error('send-form-email(cron_reminders): failed to query open registers', openErr)
        return res.status(500).json({ error: 'Failed to query sessions' })
      }

      const overdue = (openCandidates || []).filter(s => {
        const [h, m] = String(s.end_time || '').split(':').map(Number)
        if (Number.isNaN(h) || Number.isNaN(m)) return false
        const endMinutes = h * 60 + m
        const diff = s.session_date === todayStr ? (nowMinutes - endMinutes) : (nowMinutes + 1440 - endMinutes)
        return diff >= 15 // at least 15 min past scheduled end
      })

      const openTemplate = EVENT_TEMPLATES.REGISTER_LEFT_OPEN
      let openSent = 0

      // Organisations with "Close registers automatically" on (the default)
      // hear that it will close overnight. Its own query, no embed; if the
      // column is not there yet the reminder reads as it always did.
      const autoCloseOrgs = new Set()
      const overdueOrgIds = [...new Set(overdue.map(s => s.org_id))]
      if (overdueOrgIds.length) {
        const { data: orgRows, error: orgErr } = await adminClient.from('organisations').select('id, auto_close_registers').in('id', overdueOrgIds)
        if (!orgErr) (orgRows || []).forEach(o => { if (o.auto_close_registers !== false) autoCloseOrgs.add(o.id) })
      }

      for (const session of overdue) {
        const { data: staffRows } = await adminClient.from('session_staff').select('user_id').eq('session_id', session.id).not('user_id', 'is', null)
        const recipientIds = [session.lead_staff_id, ...(staffRows || []).map(r => r.user_id)]

        openSent += await deliverSweepPush(adminClient, {
          org_id: session.org_id,
          event_type: 'REGISTER_LEFT_OPEN',
          category: openTemplate.category,
          title: openTemplate.title,
          body: `"${session.title}" ended at ${String(session.end_time).slice(0, 5)} but its register is still open.${autoCloseOrgs.has(session.org_id) ? " If nobody closes it, it will close itself overnight without changing anyone's marks." : ''}`,
          url: buildNotificationUrl(openTemplate.url, 'REGISTER_LEFT_OPEN', { sessionId: session.id }),
          priority: openTemplate.priority,
          recipientIds,
        })

        // Only marks the reminder as sent — never touches closed_at. This
        // sweep only ever alerts; the overnight close is auto_close_registers()
        // in the database, which changes no marks.
        await adminClient.from('sessions').update({ register_open_reminder_sent_at: new Date().toISOString() }).eq('id', session.id)
      }

      // ── RISK_ASSESSMENT_DUE — non-archived assessments whose next review
      // date is today or already passed, or due within the next 7 days.
      // Notified once per due-window via review_reminder_sent_at; a new
      // review (which should update next_review_date) naturally re-arms it. ──
      const dueWindow = new Date(now)
      dueWindow.setUTCDate(dueWindow.getUTCDate() + 7)
      const dueWindowStr = dueWindow.toISOString().slice(0, 10)

      const { data: dueAssessments, error: raErr } = await adminClient
        .from('risk_assessments')
        .select('id, org_id, name, next_review_date, assigned_reviewer_id')
        .eq('archived', false)
        .not('next_review_date', 'is', null)
        .lte('next_review_date', dueWindowStr)
        .is('review_reminder_sent_at', null)

      if (raErr) console.error('send-form-email(cron_reminders): failed to query risk_assessments', raErr)

      const raTemplate = EVENT_TEMPLATES.RISK_ASSESSMENT_DUE
      let raSent = 0
      for (const ra of (dueAssessments || [])) {
        const { data: admins } = await adminClient.from('user_profiles').select('id').eq('org_id', ra.org_id).in('role', ['admin', 'owner'])
        const recipientIds = [ra.assigned_reviewer_id, ...(admins || []).map(a => a.id)]
        const overdue = ra.next_review_date <= todayStr
        raSent += await deliverSweepPush(adminClient, {
          org_id: ra.org_id,
          event_type: 'RISK_ASSESSMENT_DUE',
          category: raTemplate.category,
          title: raTemplate.title,
          body: `"${ra.name}" ${overdue ? 'was due for review on' : 'is due for review on'} ${ra.next_review_date}.`,
          url: '/?tab=risk_assessments',
          priority: raTemplate.priority,
          recipientIds,
        })
        await adminClient.from('risk_assessments').update({ review_reminder_sent_at: new Date().toISOString() }).eq('id', ra.id)
      }

      // ── CONSENT_EXPIRING — granted consents with an expiry date within the
      // next 7 days. expires_at is optional/nullable (most consent types
      // don't expire), so this only ever fires for the ones that are set. ──
      const { data: expiringConsents, error: ceErr } = await adminClient
        .from('child_consents')
        .select('id, org_id, child_id, consent_type, expires_at')
        .eq('status', 'granted')
        .not('expires_at', 'is', null)
        .lte('expires_at', dueWindow.toISOString())
        .is('expiry_reminder_sent_at', null)

      if (ceErr) console.error('send-form-email(cron_reminders): failed to query child_consents', ceErr)

      const ceTemplate = EVENT_TEMPLATES.CONSENT_EXPIRING
      let ceSent = 0
      for (const consent of (expiringConsents || [])) {
        const { data: child } = await adminClient.from('children').select('first_name, last_name').eq('id', consent.child_id).maybeSingle()
        const { data: admins } = await adminClient.from('user_profiles').select('id').eq('org_id', consent.org_id).in('role', ['admin', 'owner'])
        const recipientIds = (admins || []).map(a => a.id)
        const childName = child ? `${child.first_name} ${child.last_name}` : 'A child'
        ceSent += await deliverSweepPush(adminClient, {
          org_id: consent.org_id,
          event_type: 'CONSENT_EXPIRING',
          category: ceTemplate.category,
          title: ceTemplate.title,
          body: `${childName}'s ${consent.consent_type} consent expires on ${new Date(consent.expires_at).toISOString().slice(0, 10)}.`,
          url: '/?tab=children',
          priority: ceTemplate.priority,
          recipientIds,
        })
        await adminClient.from('child_consents').update({ expiry_reminder_sent_at: new Date().toISOString() }).eq('id', consent.id)
      }

      // ── VOLUNTEER_COVER_REQUIRED — sessions starting within 24h that are
      // short of their volunteer_limit. Alerts admins (they arrange cover),
      // not the assigned team, since the team can't fix a staffing gap
      // themselves. Uses the same today/tomorrow UK-date approach as the
      // other sweeps rather than a single date, so anything within a
      // rolling 24h window is caught regardless of where in the day we are. ──
      const t = new Date(now)
      t.setUTCDate(t.getUTCDate() + 1)
      const tParts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
        }).formatToParts(t).map(p => [p.type, p.value])
      )
      const tomorrowStr = `${tParts.year}-${tParts.month}-${tParts.day}`

      const { data: coverCandidates, error: vcErr } = await adminClient
        .from('sessions')
        .select('id, org_id, title, session_date, start_time, volunteer_limit')
        .in('session_date', [todayStr, tomorrowStr])
        .is('cancelled_at', null)
        .is('closed_at', null)
        .not('volunteer_limit', 'is', null)
        .gt('volunteer_limit', 0)
        .is('volunteer_cover_reminder_sent_at', null)

      if (vcErr) console.error('send-form-email(cron_reminders): failed to query sessions for volunteer cover', vcErr)

      const withinNext24h = (coverCandidates || []).filter(s => {
        const [h, m] = String(s.start_time || '').split(':').map(Number)
        if (Number.isNaN(h) || Number.isNaN(m)) return false
        const startMinutes = h * 60 + m
        const diff = s.session_date === todayStr ? (startMinutes - nowMinutes) : (startMinutes + 1440 - nowMinutes)
        return diff >= 0 && diff <= 1440
      })

      const vcTemplate = EVENT_TEMPLATES.VOLUNTEER_COVER_REQUIRED
      let vcSent = 0
      for (const session of withinNext24h) {
        const { count } = await adminClient.from('session_staff').select('id', { count: 'exact', head: true }).eq('session_id', session.id).not('volunteer_id', 'is', null)
        if ((count || 0) >= session.volunteer_limit) {
          await adminClient.from('sessions').update({ volunteer_cover_reminder_sent_at: new Date().toISOString() }).eq('id', session.id)
          continue
        }
        const { data: admins } = await adminClient.from('user_profiles').select('id').eq('org_id', session.org_id).in('role', ['admin', 'owner'])
        const recipientIds = (admins || []).map(a => a.id)
        vcSent += await deliverSweepPush(adminClient, {
          org_id: session.org_id,
          event_type: 'VOLUNTEER_COVER_REQUIRED',
          category: vcTemplate.category,
          title: vcTemplate.title,
          body: `"${session.title}" has ${count || 0}/${session.volunteer_limit} volunteers signed up and starts soon.`,
          url: buildNotificationUrl('/?tab=registers', 'VOLUNTEER_COVER_REQUIRED', { sessionId: session.id }),
          priority: vcTemplate.priority,
          recipientIds,
        })
        await adminClient.from('sessions').update({ volunteer_cover_reminder_sent_at: new Date().toISOString() }).eq('id', session.id)
      }

      // ── DATA RETENTION — archives closed registers past an org's
      // retention window, then permanently deletes archived registers past
      // a further grace period. Both settings are opt-in (null = never
      // runs), so this is a no-op for every org unless they've explicitly
      // set it in Settings > Registers. Deletion goes through
      // delete_session_for_retention, which preserves safeguarding records
      // (nulls the link rather than deleting the concern) and writes a
      // minimal audit row before the actual attendance data is removed. ──
      const { data: retentionOrgs, error: retErr } = await adminClient
        .from('organisations')
        .select('id, register_retention_months, register_deletion_grace_months')
        .or('register_retention_months.not.is.null,register_deletion_grace_months.not.is.null')

      if (retErr) console.error('send-form-email(cron_reminders): failed to query organisations for retention', retErr)

      let archivedCount = 0
      let deletedCount = 0

      for (const orgRow of (retentionOrgs || [])) {
        if (orgRow.register_retention_months != null) {
          const cutoff = new Date(now)
          cutoff.setUTCMonth(cutoff.getUTCMonth() - orgRow.register_retention_months)
          const cutoffStr = cutoff.toISOString().slice(0, 10)

          const { data: toArchive } = await adminClient
            .from('sessions')
            .select('id')
            .eq('org_id', orgRow.id)
            .not('closed_at', 'is', null)
            .is('archived_at', null)
            .lte('session_date', cutoffStr)

          if (toArchive && toArchive.length > 0) {
            await adminClient.from('sessions').update({ archived_at: new Date().toISOString() }).in('id', toArchive.map(s => s.id))
            archivedCount += toArchive.length
          }
        }

        if (orgRow.register_deletion_grace_months != null) {
          const deleteCutoff = new Date(now)
          deleteCutoff.setUTCMonth(deleteCutoff.getUTCMonth() - orgRow.register_deletion_grace_months)

          const { data: toDelete } = await adminClient
            .from('sessions')
            .select('id')
            .eq('org_id', orgRow.id)
            .not('archived_at', 'is', null)
            .lte('archived_at', deleteCutoff.toISOString())

          for (const s of (toDelete || [])) {
            const { error: delErr } = await adminClient.rpc('delete_session_for_retention', { p_session_id: s.id })
            if (delErr) console.error('send-form-email(cron_reminders): failed to delete session for retention', s.id, delErr)
            else deletedCount += 1
          }
        }
      }

      return res.status(200).json({
        success: true,
        sessions_starting_soon: due.length,
        starting_soon_pushes: startingSoonSent,
        registers_left_open: overdue.length,
        left_open_pushes: openSent,
        risk_assessments_due: (dueAssessments || []).length,
        risk_assessment_pushes: raSent,
        consents_expiring: (expiringConsents || []).length,
        consent_pushes: ceSent,
        volunteer_cover_candidates: withinNext24h.length,
        volunteer_cover_pushes: vcSent,
        registers_archived: archivedCount,
        registers_deleted: deletedCount,
      })
    }

    // Retired endpoints must fail even for cached clients from older releases.
    if (typeof req.body?.type === 'string' && req.body.type.startsWith('passkey_')) {
      return res.status(410).json({ error: 'Passkey sign-in has been removed. Please sign in with your email and password.' })
    }

    // ── Yearly details checks — the details-check-yearly pg_cron job posts
    // here once a day with the shared vault secret, only when someone is due.
    // children_due_details_check() owns the rule (a year since the last
    // request, an email on file, the organisation's switch on, not
    // read-only). Capped per run; the rest go the next day. ──
    if (req.body?.type === 'details_check_yearly') {
      const providedSecret = req.headers['x-db-event-secret']
      const { DB_EVENT_SECRET, REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY } = process.env
      if (!DB_EVENT_SECRET || !secretEquals(providedSecret, DB_EVENT_SECRET)) return res.status(401).json({ error: 'Unauthorized' })
      if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_SERVICE_KEY) return res.status(500).json({ error: 'Server misconfiguration' })
      const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)
      const { data: due, error: dueErr } = await adminClient.rpc('children_due_details_check', { p_limit: 150 })
      if (dueErr) {
        console.error('send-form-email(details_check_yearly): could not list who is due', dueErr.message)
        return res.status(500).json({ error: 'Could not list who is due' })
      }
      const byOrg = new Map()
      for (const row of due || []) byOrg.set(row.org_id, [...(byOrg.get(row.org_id) || []), row.child_id])
      const totals = { sent: 0, failed: 0, skipped: 0 }
      for (const [orgId, childIds] of byOrg) {
        const r = await sendDetailsChecks(adminClient, { orgId, childIds, reason: 'yearly' })
        totals.sent += r.sent; totals.failed += r.failed; totals.skipped += r.skipped
      }
      return res.status(200).json({ ok: true, orgs: byOrg.size, ...totals })
    }

    const authHeader = req.headers.authorization
    if (!authHeader) return res.status(401).json({ error: 'Unauthorized' })

    const { REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, REACT_APP_SUPABASE_SERVICE_KEY } = process.env
    if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_ANON_KEY || !REACT_APP_SUPABASE_SERVICE_KEY) {
      console.error('send-form-email: missing required env vars')
      return res.status(500).json({ error: 'Server misconfiguration: missing Supabase credentials' })
    }

    // Verify the calling user is authenticated
    const anonClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY)
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userErr } = await anonClient.auth.getUser(token)
    if (userErr || !user) return res.status(401).json({ error: 'Invalid session' })
    if (!await memberAccessOk(token)) return res.status(403).json(MEMBER_ACCESS_REFUSED)

    const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)
    const { data: profile, error: profileErr } = await adminClient.from('user_profiles').select('org_id, full_name').eq('id', user.id).maybeSingle()
    if (profileErr || !profile?.org_id) return res.status(403).json({ error: 'No organisation found for this account' })

    // ── A message to LaunchSession from the help centre. Here for the same
    // 12-function cap. Who is writing comes from their sign-in, and where it
    // goes is fixed here, so this can only ever email LaunchSession. ──
    if (req.body?.type === 'support_message') {
      const asked = cleanSupportMessage(req.body)
      if (asked.error) return res.status(400).json({ error: asked.error })
      const [{ data: org }, { data: me }] = await Promise.all([
        adminClient.from('organisations').select('name').eq('id', profile.org_id).maybeSingle(),
        adminClient.from('user_profiles').select('role').eq('id', user.id).maybeSingle(),
      ])
      const email = supportEmail(asked, { name: profile.full_name, email: user.email, orgName: org?.name, role: me?.role })
      const { data: sent, error: sendErr } = await adminClient.functions.invoke('send-volunteer-broadcast', {
        body: {
          recipients: [{ email: process.env.SUPPORT_INBOX || DEFAULT_SUPPORT_INBOX }],
          subject: email.subject,
          body_html: email.html,
          prerendered: true,
          org_name: org?.name || 'LaunchSession',
          // Pressing Reply writes to the person who asked.
          ...(user.email ? { reply_to: user.email } : {}),
        },
      })
      if (sendErr || (sent?.results || [])[0]?.ok !== true) {
        console.error('send-form-email(support_message): send failed', sendErr?.message || (sent?.results || [])[0]?.error)
        return res.status(502).json({ error: 'Your message could not be sent. Please try again in a minute.' })
      }
      return res.status(200).json({ success: true })
    }

    // ── WhatsApp: the organisation's connection, and sending a form by it.
    // Here for the same 12-function cap; the work is in whatsappCloud.js. ──
    if (typeof req.body?.type === 'string' && req.body.type.startsWith('whatsapp_')) {
      // Sending a form and connecting an account both run with the service
      // key, which skips the database's read-only lock. Checking the status
      // and disconnecting stay open.
      if (['whatsapp_form', 'whatsapp_connect'].includes(req.body.type)
        && await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return
      const userClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      return await handleWhatsapp({ body: req.body, res, userClient, admin: adminClient, profile, user })
    }

    // ── Birthday email from Home's "Birthdays this week" card. Lives here for
    // the same 12-function Hobby cap. The browser sends only the young
    // person's id and an optional personal line; who is asking, whether they
    // may, and where the email goes are all decided here. ──
    if (req.body?.type === 'fundraising_receipt' || req.body?.type === 'fundraising_thank_you' || req.body?.type === 'fundraising_declaration_request') {
      // Transactional donor email. Admin-only: donor addresses are money-gated
      // data, and the address always comes from the supporter record, never
      // the request. Claim-then-send on the donation row stops double sends.
      if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return
      if (!['owner', 'admin'].includes(profile.role)) {
        return res.status(403).json({ error: 'Only organisation admins can send donor emails.' })
      }
      const donationId = String(req.body.donation_id || '')
      if (!/^[0-9a-f-]{36}$/i.test(donationId)) return res.status(400).json({ error: 'Missing donation_id' })
      const isReceipt = req.body.type === 'fundraising_receipt'
      const isDeclarationRequest = req.body.type === 'fundraising_declaration_request'
      const stampField = isReceipt ? 'receipt_sent_at' : 'thank_you_sent_at'
      const { data: donation } = await adminClient.from('fundraising_donations')
        .select('id, org_id, campaign_id, supporter_id, donor_name, amount, net_amount, donation_date, reference, gift_aid, status')
        .eq('id', donationId).eq('org_id', profile.org_id).maybeSingle()
      if (!donation) return res.status(404).json({ error: 'Not found in your organisation.' })
      if (!donation.supporter_id) return res.status(400).json({ error: 'This donation has no supporter to email.' })
      const { data: supporter } = await adminClient.from('fundraising_supporters')
        .select('id, first_name, last_name, email, do_not_contact, marketing_consent')
        .eq('id', donation.supporter_id).eq('org_id', profile.org_id).maybeSingle()
      if (!supporter?.email) return res.status(400).json({ error: 'There is no email address for this supporter.' })
      if (supporter.do_not_contact) return res.status(400).json({ error: 'This supporter has asked not to be contacted.' })

      const sentAt = new Date().toISOString()
      // Declaration requests may be re-sent (a donor can miss the first one),
      // so they skip the claim-then-send stamp; receipts and thank-yous keep it.
      let claim = { id: donation.id }
      if (!isDeclarationRequest) {
        // The receipt carries the campaign thank-you message, so sending one
        // is the automatic thank-you: stamp both, clearing the unthanked queue.
        const claimPatch = isReceipt
          ? { receipt_sent_at: sentAt, thank_you_sent_at: sentAt, thank_you_method: 'email' }
          : { thank_you_sent_at: sentAt, thank_you_method: 'email' }
        const claimRes = await adminClient.from('fundraising_donations')
          .update(claimPatch).eq('id', donation.id).is(stampField, null).select('id').maybeSingle()
        if (claimRes.error) {
          console.error('send-form-email(fundraising): claim failed', claimRes.error.message)
          return res.status(500).json({ error: 'The email could not be sent. Please try again.' })
        }
        claim = claimRes.data
        if (!claim) return res.status(409).json({ error: isReceipt ? 'A receipt has already been sent for this donation.' : 'This supporter has already been thanked for this donation.', already: true })
      }

      const [{ data: org }, { data: campaign }] = await Promise.all([
        adminClient.from('organisations')
          .select('name, primary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email, charity_number')
          .eq('id', profile.org_id).maybeSingle(),
        donation.campaign_id
          ? adminClient.from('fundraising_campaigns').select('name, thank_you_message').eq('id', donation.campaign_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ])
      const donorName = [supporter.first_name, supporter.last_name].filter(Boolean).join(' ') || donation.donor_name
      const args = {
        orgName: org?.name || 'Your organisation',
        donorName,
        amount: donation.net_amount ?? donation.amount,
        campaignName: campaign?.name,
        date: donation.donation_date,
        reference: donation.reference,
        giftAid: donation.gift_aid,
        charityNumber: org?.charity_number,
        thankYouMessage: campaign?.thank_you_message,
      }
      const email = isReceipt ? donationReceiptEmail(args) : isDeclarationRequest ? declarationRequestEmail(args) : thankYouEmail(args)

      let ok = false
      try {
        const { data: r, error: fnErr } = await adminClient.functions.invoke('send-volunteer-broadcast', {
          body: {
            recipients: [{ email: String(supporter.email).trim() }],
            subject: email.subject,
            preheader: isReceipt ? `Your donation receipt from ${org?.name || 'us'}` : `Thank you from ${org?.name || 'us'}`,
            body_html: email.html,
            prerendered: true,
            org_name: org?.name || 'Your organisation',
            org_color: org?.primary_color,
            org_logo: org?.email_logo_url || org?.logo_url,
            branded: org?.branding_enabled === true,
            org_sender_name: org?.email_sender_name || '',
            org_footer_text: org?.email_footer_text || '',
            ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(org?.contact_email || '') ? { reply_to: org.contact_email } : {}),
          },
        })
        ok = !fnErr && (r?.results || [])[0]?.ok === true
        if (!ok) console.error('send-form-email(fundraising): send failed', fnErr?.message || (r?.results || [])[0]?.error)
      } catch (sendErr) {
        console.error('send-form-email(fundraising): send threw', sendErr?.message || sendErr)
      }
      if (!ok) {
        if (!isDeclarationRequest) await adminClient.from('fundraising_donations').update(isReceipt ? { receipt_sent_at: null, thank_you_sent_at: null, thank_you_method: null } : { [stampField]: null }).eq('id', donation.id)
        return res.status(502).json({ error: 'The email could not be sent. Please try again in a minute.' })
      }
      await adminClient.from('fundraising_audit_log').insert({
        org_id: profile.org_id, actor_id: user.id, actor_role: profile.role,
        action: isReceipt ? 'receipt_sent' : isDeclarationRequest ? 'declaration_requested' : 'thank_you_sent', entity_type: 'donation', entity_id: donation.id,
        detail: { supporter_id: supporter.id },
      })
      return res.status(200).json({ success: true, sent_at: sentAt })
    }

    // ── Request updated details: one record, or many from the bulk sheet.
    // The family gets a link to a form filled in with what the record holds;
    // what they send back waits for staff (public.apply_details_check). ──
    if (req.body?.type === 'details_check') {
      if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return
      const ids = Array.isArray(req.body.child_ids) ? req.body.child_ids.map(String) : []
      if (!ids.length) return res.status(400).json({ error: 'Choose who to send it to.' })
      if (ids.length > BULK_MAX) return res.status(400).json({ error: `Send to up to ${BULK_MAX} people at a time.` })

      // Checked as the caller, so every database rule applies (suspended,
      // two-step owed, awaiting approval). Sending reveals nothing, but it
      // uses the email address on file, which is a personal detail.
      const userClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const [{ data: myOrg }, { data: isStaff }, { data: seesDetails }, { data: editsPeople }] = await Promise.all([
        userClient.rpc('get_my_org_id'),
        userClient.rpc('is_org_staff', { p_org: profile.org_id }),
        userClient.rpc('child_field_visible', { p_key: 'personal_details' }),
        userClient.rpc('module_can_edit', { p_module: 'people' }),
      ])
      if (!myOrg || myOrg !== profile.org_id || isStaff !== true || seesDetails !== true || editsPeople !== true) {
        return res.status(403).json({ error: 'You need access to personal details to send this. Ask an admin.' })
      }

      const result = await sendDetailsChecks(adminClient, {
        orgId: profile.org_id, childIds: ids, reason: ids.length > 1 ? 'bulk' : 'staff',
        sentBy: user.id, sentByName: profile.full_name || null,
      })
      if (ids.length === 1 && result.sent === 0) {
        const why = result.results[0]?.why
        if (why === 'no_email') return res.status(400).json({ error: 'There is no email address on this record.' })
        if (why === 'already_sending') return res.status(409).json({ error: 'Someone is sending this right now.' })
        return res.status(502).json({ error: 'The email could not be sent. Please try again in a minute.' })
      }
      return res.status(200).json({ success: true, sent: result.sent, failed: result.failed, skipped: result.skipped })
    }

    if (req.body?.type === 'birthday_email') {
      // Sent and logged with the service key, which skips the database's
      // read-only lock, so it is checked here.
      if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return
      const childId = String(req.body.child_id || '')
      if (!/^[0-9a-f-]{36}$/i.test(childId)) return res.status(400).json({ error: 'Missing child_id' })
      const note = cleanNote(req.body.note)

      // Checked as the caller, with their own token, so every database rule
      // applies: get_my_org_id() is null for a suspended account, one that
      // owes two-step sign-in, one awaiting approval or a lapsed support
      // grant; is_org_staff() admits owners, admins, managers and staff only,
      // never volunteers or portal accounts.
      const userClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const [{ data: myOrg }, { data: isStaff }] = await Promise.all([
        userClient.rpc('get_my_org_id'),
        userClient.rpc('is_org_staff', { p_org: profile.org_id }),
      ])
      if (!myOrg || myOrg !== profile.org_id || isStaff !== true) {
        return res.status(403).json({ error: 'Only staff can send birthday emails.' })
      }

      // The young person must belong to the caller's own organisation. The
      // address comes from this row, never from the request: the parent or
      // carer's, or the young person's own when a direct wish was chosen
      // (the resolver enforces the turning-13-or-older gate).
      const recipient = parseBirthdayRecipient(req.body.recipient)
      if (!recipient) return res.status(400).json({ error: 'Unknown birthday recipient.' })
      const { data: child } = await adminClient.from('children')
        .select('id, org_id, first_name, date_of_birth, parent_name, parent_email, young_person_email')
        .eq('id', childId).eq('org_id', profile.org_id).maybeSingle()
      if (!child) return res.status(404).json({ error: 'Not found in your organisation.' })

      const today = londonToday()
      const resolved = resolveBirthdayRecipient(child, { recipient, channel: 'email', today })
      if (!resolved.ok) return res.status(resolved.status).json({ error: resolved.error })
      const birthday = resolved.birthday

      // Claim this recipient's email channel first. The unique
      // (child_id, birthday_year, channel, recipient) stops a double-tap or
      // a second member of staff sending the same email twice, while
      // leaving the other channel and recipient free.
      const claimResult = await claimBirthdayChannel(adminClient, {
        orgId: profile.org_id, childId: child.id, birthday, channel: 'email', recipient,
        status: 'sending', sentBy: user.id, sentByName: profile.full_name || null,
      })
      if (claimResult.already) {
        return res.status(409).json({ error: birthdayAlreadyError('email', recipient), already: true, ...(claimResult.prior || {}) })
      }
      if (claimResult.error) {
        console.error('send-form-email(birthday_email): claim failed', claimResult.error.message)
        return res.status(500).json({ error: 'Birthday emails are not set up yet.' })
      }
      const claim = claimResult.claim

      const { data: org } = await adminClient.from('organisations')
        .select('name, primary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email')
        .eq('id', profile.org_id).maybeSingle()
      const email = birthdayEmail({ child, orgName: org?.name, primaryColor: org?.primary_color, senderName: profile.full_name, note, today, recipient })

      let ok = false
      try {
        // send-volunteer-broadcast is the org-branded wrapper (logo, colour,
        // footer, reply-to). No recipient id, so no unsubscribe link: this is
        // a one-off message, not a mailing list.
        const { data: r, error: fnErr } = await adminClient.functions.invoke('send-volunteer-broadcast', {
          body: {
            recipients: [{ email: resolved.contacts.emailAddress }],
            subject: email.subject,
            preheader: `Birthday wishes from ${org?.name || 'us'}`,
            body_html: email.html,
            prerendered: true,
            org_name: org?.name || 'Your organisation',
            org_color: org?.primary_color,
            org_logo: org?.email_logo_url || org?.logo_url,
            branded: org?.branding_enabled === true,
            org_sender_name: org?.email_sender_name || '',
            org_footer_text: org?.email_footer_text || '',
            ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(org?.contact_email || '') ? { reply_to: org.contact_email } : {}),
          },
        })
        ok = !fnErr && (r?.results || [])[0]?.ok === true
        if (!ok) console.error('send-form-email(birthday_email): send failed', fnErr?.message || (r?.results || [])[0]?.error)
      } catch (sendErr) {
        console.error('send-form-email(birthday_email): send threw', sendErr?.message || sendErr)
      }

      if (!ok) {
        // Nothing went out, so release the claim and let them try again.
        await adminClient.from('birthday_emails').delete().eq('id', claim.id)
        return res.status(502).json({ error: 'The email could not be sent. Please try again in a minute.' })
      }

      const sentAt = new Date().toISOString()
      await adminClient.from('birthday_emails').update({ status: 'sent', sent_at: sentAt }).eq('id', claim.id)
      return res.status(200).json({ success: true, channel: 'email', recipient, status: 'sent', sent_at: sentAt, sent_by_name: profile.full_name || null })
    }

    if (req.body?.type === 'birthday_whatsapp') {
      // Records that a staff member opened WhatsApp with the birthday
      // message typed. Nothing is sent from here — the wa.me link opens on
      // their phone and they press send — so the row is 'shared', the same
      // honest state Broadcast uses, never 'sent'. The claim is per
      // recipient and channel: a second member of staff cannot record the
      // same WhatsApp twice, while the other channel and recipient stay
      // free to use.
      if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return
      const childId = String(req.body.child_id || '')
      if (!/^[0-9a-f-]{36}$/i.test(childId)) return res.status(400).json({ error: 'Missing child_id' })

      const userClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const [{ data: myOrg }, { data: isStaff }] = await Promise.all([
        userClient.rpc('get_my_org_id'),
        userClient.rpc('is_org_staff', { p_org: profile.org_id }),
      ])
      if (!myOrg || myOrg !== profile.org_id || isStaff !== true) {
        return res.status(403).json({ error: 'Only staff can send birthday messages.' })
      }

      // The number is re-checked here from the child's own record, in the
      // caller's organisation — the request never carries a phone number.
      // A direct wish reads the young person's own mobile and must pass
      // the turning-13-or-older gate in the resolver.
      const recipient = parseBirthdayRecipient(req.body.recipient)
      if (!recipient) return res.status(400).json({ error: 'Unknown birthday recipient.' })
      const { data: child } = await adminClient.from('children')
        .select('id, org_id, first_name, date_of_birth, parent_phone, young_person_phone')
        .eq('id', childId).eq('org_id', profile.org_id).maybeSingle()
      if (!child) return res.status(404).json({ error: 'Not found in your organisation.' })

      const today = londonToday()
      const resolved = resolveBirthdayRecipient(child, { recipient, channel: 'whatsapp', today })
      if (!resolved.ok) return res.status(resolved.status).json({ error: resolved.error })
      const birthday = resolved.birthday

      const sharedAt = new Date().toISOString()
      const claimResult = await claimBirthdayChannel(adminClient, {
        orgId: profile.org_id, childId: child.id, birthday, channel: 'whatsapp', recipient,
        status: 'shared', sentAt: sharedAt, sentBy: user.id, sentByName: profile.full_name || null,
      })
      if (claimResult.already) {
        return res.status(409).json({ error: birthdayAlreadyError('whatsapp', recipient), already: true, ...(claimResult.prior || {}) })
      }
      if (claimResult.error) {
        console.error('send-form-email(birthday_whatsapp): claim failed', claimResult.error.message)
        return res.status(500).json({ error: 'Birthday messages are not set up yet.' })
      }
      return res.status(200).json({ success: true, channel: 'whatsapp', recipient, status: 'shared', sent_at: sharedAt, sent_by_name: profile.full_name || null })
    }

    // ── Push notifications (shares this function to stay within the Hobby
    // plan's 12-serverless-functions-per-deployment limit) ──
    if (req.body?.type === 'push') {
      const { event_type, target_user_ids, thread_id, session_id } = req.body || {}
      if (!event_type || !EVENT_TEMPLATES[event_type]) return res.status(400).json({ error: 'Unknown or missing event_type' })
      if (!IMPLEMENTED_EVENTS.has(event_type)) return res.status(400).json({ error: 'This event type is not yet wired to a recipient list' })

      const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env
      if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
        console.error('send-form-email(push): missing VAPID keys')
        return res.status(500).json({ error: 'Push notifications are not configured on the server yet' })
      }
      webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:support@launchsession.co.uk', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)

      const template = EVENT_TEMPLATES[event_type]

      // ── Resolve recipients — always scoped to the caller's own org, never
      // trusting client-supplied user ids without re-filtering by org_id. ──
      let recipientIds = []
      let notifBody = template.body
      let notifUrl = template.url

      if (event_type === 'TEST_NOTIFICATION') {
        recipientIds = [user.id]
      } else if (event_type === 'SAFEGUARDING_ACTION_REQUIRED') {
        const { data: admins } = await adminClient.from('user_profiles').select('id').eq('org_id', profile.org_id).in('role', ['admin', 'owner'])
        recipientIds = (admins || []).map(a => a.id)
      } else if (event_type === 'NEW_MESSAGE') {
        const requested = Array.isArray(target_user_ids) ? target_user_ids.slice(0, 200) : []
        if (requested.length === 0) return res.status(400).json({ error: 'Missing target_user_ids' })
        const { data: members } = await adminClient.from('user_profiles').select('id').eq('org_id', profile.org_id).in('id', requested)
        recipientIds = (members || []).map(m => m.id).filter(id => id !== user.id)
        notifUrl = buildNotificationUrl(template.url, event_type, { threadId: thread_id })
      } else if (event_type === 'STAFF_ADDED_TO_SESSION') {
        const requested = Array.isArray(target_user_ids) ? target_user_ids.slice(0, 200) : []
        if (requested.length === 0) return res.status(400).json({ error: 'Missing target_user_ids' })
        // Re-filter by org — a client can't push a colleague from another org this way.
        const { data: members } = await adminClient.from('user_profiles').select('id').eq('org_id', profile.org_id).in('id', requested)
        recipientIds = (members || []).map(m => m.id)
        if (isUuid(session_id)) {
          const { data: sessionRow } = await adminClient.from('sessions').select('id, title').eq('id', session_id).eq('org_id', profile.org_id).maybeSingle()
          if (sessionRow) {
            notifBody = `You've been added to "${sessionRow.title}".`
            notifUrl = buildNotificationUrl(template.url, event_type, { sessionId: sessionRow.id })
          }
        }
      }

      recipientIds = [...new Set(recipientIds)].slice(0, 500) // hard cap — basic abuse guard
      if (recipientIds.length === 0) return res.status(200).json({ success: true, sent: 0, recipients: 0 })

      // Respect each recipient's own preferences (default to enabled if they
      // haven't set any yet, matching the table's own column defaults).
      const { data: prefsRows } = await adminClient.from('notification_preferences').select('*').in('user_id', recipientIds)
      const prefsByUser = {}
      ;(prefsRows || []).forEach(p => { prefsByUser[p.user_id] = p })

      const eligibleIds = recipientIds.filter(id => {
        if (CRITICAL_EVENT_TYPES.has(event_type)) return true // never silenceable, regardless of stored prefs
        const p = prefsByUser[id]
        if (!p) return true // no row yet = defaults = enabled
        if (p.push_enabled === false) return false
        const override = p.event_overrides?.[event_type]
        if (override !== undefined) return !!override
        if (template.category && p[template.category] === false) return false
        return true
      })

      // Always write the in-app notification record, even for users with
      // push disabled — they should still see it when they next open the app.
      const notifRows = recipientIds.map(id => ({
        org_id: profile.org_id, user_id: id, category: template.category, event_type,
        title: template.title, body: notifBody, target_url: notifUrl, priority: template.priority,
      }))
      await adminClient.from('notifications').insert(notifRows)

      if (eligibleIds.length === 0) return res.status(200).json({ success: true, sent: 0, recipients: recipientIds.length })

      const { data: subs } = await adminClient.from('push_subscriptions').select('*').in('user_id', eligibleIds).eq('is_active', true)
      const payload = JSON.stringify({ title: template.title, body: notifBody, url: notifUrl, event_type, category: template.category, priority: template.priority, tag: event_type })

      let sent = 0
      const logRows = []
      await Promise.allSettled((subs || []).map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload)
          sent += 1
          logRows.push({ org_id: profile.org_id, user_id: sub.user_id, subscription_id: sub.id, event_type, status: 'sent' })
          await adminClient.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id)
        } catch (err) {
          const code = err?.statusCode
          logRows.push({ org_id: profile.org_id, user_id: sub.user_id, subscription_id: sub.id, event_type, status: 'failed', error_code: code ? String(code) : 'unknown' })
          // 404/410 mean the endpoint is gone for good — deactivate so we stop retrying it.
          if (code === 404 || code === 410) {
            await adminClient.from('push_subscriptions').update({ is_active: false, revoked_at: new Date().toISOString() }).eq('id', sub.id)
          }
        }
      }))
      if (logRows.length) await adminClient.from('push_delivery_logs').insert(logRows)

      return res.status(200).json({ success: true, sent, recipients: recipientIds.length, subscriptions: (subs || []).length })
    }

    // Everything from here on is a registration invite or a form email. Both
    // go out, and form recipients are recorded, with the service key, which
    // skips the database's read-only lock. A read-only organisation sends
    // neither.
    if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return

    // ── Child registration invite (shares this function to stay within the
    // Hobby plan's 12-serverless-functions-per-deployment limit) ──
    if (req.body?.type === 'registration') {
      const { emails, parent_name, session_id } = req.body || {}
      // The 18-and-over version: the person signs themselves up (&self=1),
      // and the email speaks to them rather than to a parent.
      const selfSignup = req.body?.self === true
      if (!Array.isArray(emails) || emails.length === 0) return res.status(400).json({ error: 'Missing emails' })

      const cleanEmails = [...new Set(emails.map(e => String(e).trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))]
      if (cleanEmails.length === 0) return res.status(400).json({ error: 'No valid email addresses provided' })
      if (cleanEmails.length > 50) return res.status(400).json({ error: 'Too many recipients — please send in smaller batches' })

      const { data: org, error: orgErr } = await adminClient.from('organisations')
        .select('name, slug, primary_color, secondary_color, logo_url, email_logo_url, email_footer_text, email_sender_name, contact_email, branding_enabled')
        .eq('id', profile.org_id).maybeSingle()
      if (orgErr || !org?.slug) return res.status(404).json({ error: 'Organisation not found' })

      // Sent from a register's Invite: the link names the session (its id
      // only), so approving the sign-up puts them on that register. Looked up
      // here so it can only ever be a session of the caller's organisation.
      let registrationUrl = `https://app.launchsession.co.uk/register-child/${org.slug}`
      if (session_id) {
        const { data: forSession } = await adminClient.from('sessions').select('id, closed_at')
          .eq('id', String(session_id)).eq('org_id', profile.org_id).maybeSingle()
        if (!forSession) return res.status(404).json({ error: 'Session not found for your organisation' })
        if (forSession.closed_at) return res.status(409).json({ error: 'This register is closed, so nobody can sign up to it now.' })
        registrationUrl += `?s=${encodeURIComponent(forSession.id)}`
      }
      if (selfSignup) registrationUrl += `${registrationUrl.includes('?') ? '&' : '?'}self=1`

      const sentAt = new Date().toISOString()
      const results = await Promise.allSettled(cleanEmails.map(email =>
        adminClient.functions.invoke('send-registration-invite', {
          body: {
            email,
            org_name: org.name,
            org_color: org.primary_color,
            org_color2: org.secondary_color,
            org_logo: org.email_logo_url || org.logo_url,
            org_sender_name: org.email_sender_name,
            org_footer_text: org.email_footer_text,
            org_reply_to: org.contact_email,
            // From the plan, via branding_enabled: no LaunchSession marks.
            branded: org.branding_enabled === true,
            registration_url: registrationUrl,
            sender_name: profile.full_name,
            parent_name: parent_name || null,
            self_signup: selfSignup,
          },
        })
      ))

      const failed = []
      const sent = []
      results.forEach((r, i) => {
        if (r.status === 'rejected' || r.value?.error || r.value?.data?.success !== true) failed.push(cleanEmails[i])
        else sent.push({ org_id: profile.org_id, email: cleanEmails[i], sent_at: sentAt })
      })
      if (sent.length) {
        const { error } = await adminClient.from('registration_invites').upsert(sent, { onConflict: 'org_id,email' })
        if (error) return res.status(500).json({ error: 'Email sent but the status could not be saved. Check before resending.' })
      }
      return res.status(200).json({ success: true, sent: sent.length, failed })
    }

    // ── Existing form-email flow ──
    const { form_id, emails, session_id } = req.body || {}
    if (!form_id || !Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: 'Missing form_id or emails' })
    }

    const cleanEmails = [...new Set(emails.map(e => String(e).trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))]
    if (cleanEmails.length === 0) return res.status(400).json({ error: 'No valid email addresses provided' })
    if (cleanEmails.length > 100) return res.status(400).json({ error: 'Too many recipients — please send in smaller batches' })

    // Confirm the form belongs to the caller's org — this is what prevents
    // one org from emailing out another org's form.
    const { data: form, error: formErr } = await adminClient.from('org_forms').select('id, name, description, org_id').eq('id', form_id).eq('org_id', profile.org_id).maybeSingle()
    if (formErr || !form) return res.status(404).json({ error: 'Form not found for your organisation' })

    const { data: org, error: orgErr } = await adminClient.from('organisations').select('name, slug, primary_color, secondary_color, logo_url, email_logo_url, email_footer_text, email_sender_name, contact_email, branding_enabled').eq('id', profile.org_id).maybeSingle()
    if (orgErr || !org?.slug) return res.status(404).json({ error: 'Organisation not found' })

    const baseFormUrl = `https://app.launchsession.co.uk/forms/${org.slug}/${form.id}`

    // Asking about a session that has run: the link names the session, so the
    // reply is kept with it. Looked up here so the email can only ever name a
    // session of the caller's own organisation.
    let about = null
    if (session_id) {
      const { data: ran } = await adminClient.from('sessions').select('id, title, session_date').eq('id', session_id).eq('org_id', profile.org_id).maybeSingle()
      if (!ran) return res.status(404).json({ error: 'Session not found for your organisation' })
      const day = ran.session_date ? new Date(`${ran.session_date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : null
      about = { id: ran.id, title: ran.title, line: `It is about ${ran.title}${day ? ` on ${day}` : ''}.` }
    }

    // Each link carries the recipient row it was sent to, so a response ticks
    // off the right invite instead of being matched back by whichever
    // email-shaped value turned up in the payload -- which cannot distinguish
    // siblings sharing one parent address, and so left both outstanding.
    // Anyone not on the recipient list still gets a plain link and can still
    // respond; the recipient list is for chasing, not for admission.
    const { data: recipientRows, error: recipErr } = await adminClient.from('form_recipients')
      .select('id, recipient_email')
      .eq('form_id', form.id)
      .eq('org_id', profile.org_id)
    if (recipErr) console.error('send-form-email: recipient lookup failed', recipErr.message)

    const recipientIdByEmail = new Map(
      (recipientRows || [])
        .filter(r => r.recipient_email)
        .map(r => [String(r.recipient_email).trim().toLowerCase(), r.id])
    )
    // cleanEmails are already trimmed and lowercased, so this matches directly.
    const formUrlFor = email => {
      // No recipient on a session link: feedback asks for a name only if people
      // want to give one, and the recipient row would name them anyway.
      if (about) return `${baseFormUrl}?s=${encodeURIComponent(about.id)}`
      const recipientId = recipientIdByEmail.get(email)
      return recipientId ? `${baseFormUrl}?r=${encodeURIComponent(recipientId)}` : baseFormUrl
    }

    const results = await Promise.allSettled(cleanEmails.map(email =>
      adminClient.functions.invoke('send-form-email', {
        body: {
          email,
          org_name: org.name,
          org_color: org.primary_color,
          org_color2: org.secondary_color,
          org_logo: org.email_logo_url || org.logo_url,
          org_sender_name: org.email_sender_name,
          org_footer_text: org.email_footer_text,
          org_reply_to: org.contact_email,
            // From the plan, via branding_enabled: no LaunchSession marks.
            branded: org.branding_enabled === true,
          form_name: about ? `${form.name}${/[?!.]$/.test(form.name) ? '' : ':'} ${about.title}` : form.name,
          form_description: about ? about.line : form.description,
          form_url: formUrlFor(email),
          sender_name: profile.full_name,
        },
      })
    ))

    const failed = []
    results.forEach((r, i) => {
      if (r.status === 'rejected' || r.value?.error) failed.push(cleanEmails[i])
    })

    return res.status(200).json({ success: true, sent: cleanEmails.length - failed.length, failed })
  } catch (err) {
    console.error('send-form-email: unhandled exception', err)
    return safeError(res, 500, 'Internal server error', err, 'send-form-email')
  }
}
