import { createClient } from '@supabase/supabase-js'
import { refuseIfReadOnly, orgIsReadOnly } from '../src/server/orgLock.js'
import { secretEquals, userScopedClient, isActiveProfile, moduleCanEdit, safeError, memberAccessOk, MEMBER_ACCESS_REFUSED } from '../src/server/apiGuards.js'
import { renderBlocks } from '../src/lib/newsletterRender.js'
import { sendSessionBroadcast, retrySessionBroadcast } from '../src/server/sessionBroadcast.js'
import { sendVolunteerApplication } from '../src/server/volunteerApplication.js'
import { attachUnsubscribeTokens } from '../src/server/unsubscribeTokens.js'

// This route serves two senders, not one.
//
// Vercel Hobby caps the project at 12 serverless functions and we are exactly
// at 12, so the Newsletter Studio branches in here rather than adding a
// thirteenth file and breaking the deploy. POST { newsletterId } for a
// newsletter; everything else is the original volunteer broadcast.

// Blocks -> email HTML lives in src/lib/newsletterRender.js, shared with the
// Studio's preview so the two cannot drift apart.

// What an organisation's emails carry, decided here from its own row and never
// from anything the browser sent. branding_enabled follows the plan (see
// trg_branding_follows_plan): a plan with the Branding Centre, or a trial,
// sends under the organisation's own name, footer and colours with no
// LaunchSession marks; the rest send as "<Org> via LaunchSession".
const ORG_EMAIL_COLUMNS = 'name, primary_color, secondary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email'
const isEmail = v => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
function orgEmailIdentity(org) {
  return {
    branded: org?.branding_enabled === true,
    org_sender_name: org?.email_sender_name || '',
    org_footer_text: org?.email_footer_text || '',
    ...(isEmail(org?.contact_email) ? { reply_to: org.contact_email } : {}),
  }
}

// Owners and managers rank above staff, who could already send; leaving
// them out meant an owner could not send their own organisation's newsletter.
const SENDER_ROLES = ['owner', 'admin', 'manager', 'staff']

const themeOf = (org, nl) => ({
  primary: org?.primary_color || '#3B82F6',
  secondary: org?.secondary_color || null,
  design: nl?.design || null,
})

// Totals from the recipient rows, not added up batch by batch: a list sent in
// several batches, or retried, would otherwise report only the last batch.
async function recipientTotals(adminClient, newsletterId) {
  const count = async (status) => {
    const { count: n } = await adminClient.from('newsletter_recipients')
      .select('id', { count: 'exact', head: true }).eq('newsletter_id', newsletterId).eq('status', status)
    return n || 0
  }
  const [sent, failed, pending] = await Promise.all([count('sent'), count('failed'), count('pending')])
  return { sent, failed, pending }
}

// One newsletter, one batch. Returns { status, body } rather than writing a
// response, so the scheduled sender can run it too.
async function sendNewsletter(adminClient, nl, profile, { testTo, retryFailed } = {}) {
  if (nl.status === 'sent' && !retryFailed && !testTo) {
    return { status: 400, body: { error: 'This newsletter has already been sent' } }
  }

  const { data: org } = await adminClient
    .from('organisations').select(ORG_EMAIL_COLUMNS).eq('id', nl.org_id).single()
  const theme = themeOf(org, nl)
  const body_html = renderBlocks(nl.blocks, theme)

  // Test send. Deliberately touches nothing: no recipient rows, no status
  // change, no claim. It exists so you can look at the real thing in a real
  // inbox before committing, and a test that mutated the newsletter's state
  // would defeat that.
  if (testTo) {
    // Only ever to the person asking. Accepting an arbitrary address here
    // would turn the app into a way to send branded mail to strangers.
    if (String(testTo).toLowerCase() !== String(profile.email || '').toLowerCase()) {
      return { status: 403, body: { error: 'Test emails can only be sent to your own address.' } }
    }
    try {
      const { data: r, error: e } = await adminClient.functions.invoke('send-volunteer-broadcast', {
        body: {
          // No id, so no unsubscribe link -- clicking it in a test would
          // genuinely suppress your own address.
          recipients: [{ email: testTo, first_name: profile.first_name || 'there' }],
          subject: `[Test] ${nl.subject}`,
          preheader: nl.preheader || '',
          body_html,
          prerendered: true,
          org_name: org?.name || 'Your organisation',
          org_color: theme.primary,
          org_logo: org?.email_logo_url || org?.logo_url,
          sender_name: profile.full_name,
          ...orgEmailIdentity(org),
        },
      })
      if (e) throw e
      const ok = (r?.results || [])[0]?.ok
      if (!ok) return { status: 502, body: { error: (r?.results || [])[0]?.error || 'The mail service rejected it.' } }
      return { status: 200, body: { success: true, test: true, to: testTo } }
    } catch (err) {
      return { status: 502, body: { error: 'Could not reach the mail service.' } }
    }
  }

  let suppressed = 0
  if (retryFailed) {
    // Only the rows that failed go round again. Re-resolving the audience
    // here would also mail anyone who joined since, which a retry must not.
    await adminClient.from('newsletter_recipients')
      .update({ status: 'pending', claimed_at: null, error: null })
      .eq('newsletter_id', nl.id).eq('status', 'failed')
    await adminClient.from('newsletters').update({ status: 'sending' }).eq('id', nl.id)
  } else {
    const roles = nl.audience_roles || []

    // One resolver, shared with the composer. Assembling the audience here by
    // hand is what previously let the confirmation dialog promise one number
    // while a different set of people got the email.
    const aud = nl.audience || {}
    const { data: resolved, error: resolveErr } = await adminClient
      .rpc('resolve_newsletter_audience', {
        p_org_id: nl.org_id,
        p_roles: roles,
        p_group_names: aud.group_names || [],
        p_project_ids: aud.project_ids || [],
        p_manual_emails: nl.manual_emails || [],
        p_excluded_emails: nl.excluded_emails || [],
      })
    if (resolveErr) { console.error('newsletter: audience resolve failed', resolveErr); return { status: 500, body: { error: 'Could not work out the audience' } } }

    // Suppressed addresses are resolved and then dropped here rather than being
    // filtered out in SQL, so the composer can show "3 people have unsubscribed"
    // instead of silently returning a smaller number.
    const audience = (resolved || []).filter(r => !r.suppressed)
    suppressed = (resolved || []).length - audience.length

    if (audience.length === 0 && nl.status !== 'sending') {
      return {
        status: 400,
        body: {
          error: suppressed
            ? 'Everyone matching that audience has unsubscribed.'
            : 'Nobody in this organisation matches that audience',
        },
      }
    }

    // Recipient rows first, then claim. The unique (newsletter_id, email) means
    // a retry re-inserts nothing and re-claims nothing already sent, so a
    // double-click or a timeout retry cannot mail anyone twice.
    if (audience.length) {
      const { error: seedErr } = await adminClient.from('newsletter_recipients')
        .upsert(audience.map(a => ({
          newsletter_id: nl.id, org_id: nl.org_id, email: a.email, first_name: a.first_name,
        })), { onConflict: 'newsletter_id,email', ignoreDuplicates: true })
      if (seedErr) { console.error('newsletter: recipient seed failed', seedErr); return { status: 500, body: { error: 'Could not prepare recipients' } } }
    }

    const { count: seeded } = await adminClient.from('newsletter_recipients')
      .select('id', { count: 'exact', head: true }).eq('newsletter_id', nl.id)
    await adminClient.from('newsletters')
      .update({ status: 'sending', recipient_count: seeded || audience.length }).eq('id', nl.id)
  }

  const { data: claimed, error: claimErr } = await adminClient
    .rpc('claim_newsletter_recipients', { p_newsletter_id: nl.id, p_limit: 500 })
  if (claimErr) { console.error('newsletter: recipient claim failed', claimErr); return { status: 500, body: { error: 'Could not claim recipients' } } }

  if (!claimed || claimed.length === 0) {
    const t = await recipientTotals(adminClient, nl.id)
    if (!t.pending) {
      await adminClient.from('newsletters').update({ status: 'sent', sent_count: t.sent, failed_count: t.failed }).eq('id', nl.id)
    }
    return { status: 200, body: { success: true, sent: 0, failed: 0, already: true, remaining: t.pending } }
  }

  const withTokens = await attachUnsubscribeTokens(adminClient, 'newsletter_recipients', claimed)
  let results = []
  try {
    const { data: fnResult, error: fnError } = await adminClient.functions.invoke('send-volunteer-broadcast', {
      body: {
        // An opaque per-person unsubscribe token (only its hash is
        // stored) rather than a shared mailto nobody reads.
        recipients: withTokens.map(c => ({ unsub_token: c.unsub_token, email: c.email, first_name: c.first_name })),
        app_url: process.env.PUBLIC_APP_URL || 'https://app.launchsession.co.uk',
        subject: nl.subject,
        preheader: nl.preheader || '',
        body_html,
        prerendered: true,
        org_name: org?.name || 'Your organisation',
        org_color: theme.primary,
        org_logo: org?.email_logo_url || org?.logo_url,
        sender_name: profile.full_name,
        ...orgEmailIdentity(org),
      },
    })
    if (fnError) throw fnError
    results = fnResult?.results || []
  } catch (sendErr) {
    console.error('newsletter: edge function invoke failed', sendErr)
    // The whole batch failed to dispatch. Release the claim so a retry can
    // pick these up again rather than stranding them as permanently claimed.
    await adminClient.from('newsletter_recipients')
      .update({ claimed_at: null, status: 'pending' })
      .in('id', claimed.map(c => c.id))
    // Back to a draft only if nothing has gone out yet; a half-sent newsletter
    // stays "sending" so it is finished rather than started again.
    const t = await recipientTotals(adminClient, nl.id)
    await adminClient.from('newsletters').update({ status: t.sent || t.failed ? 'sending' : 'draft' }).eq('id', nl.id)
    return { status: 502, body: { error: 'Could not reach the mail service. Nothing more was sent — try again.' } }
  }

  const byEmail = new Map(results.map(r => [String(r.email).toLowerCase(), r]))
  let sent = 0, failed = 0
  await Promise.all(claimed.map(async (c) => {
    const r = byEmail.get(String(c.email).toLowerCase())
    const ok = !!r?.ok
    if (ok) sent++; else failed++
    await adminClient.from('newsletter_recipients').update({
      status: ok ? 'sent' : 'failed',
      error: ok ? null : (r?.error || 'No result returned'),
      sent_at: ok ? new Date().toISOString() : null,
      // A failure releases its claim so it can be retried.
      claimed_at: ok ? new Date().toISOString() : null,
    }).eq('id', c.id)
  }))

  const t = await recipientTotals(adminClient, nl.id)
  await adminClient.from('newsletters').update({
    status: t.pending ? 'sending' : 'sent',
    sent_count: t.sent,
    failed_count: t.failed,
    sent_at: nl.sent_at || new Date().toISOString(),
  }).eq('id', nl.id)

  return { status: 200, body: { success: true, sent, failed, suppressed, remaining: t.pending } }
}

async function handleNewsletter(req, res, { adminClient, profile }) {
  const { newsletterId, testTo, retryFailed } = req.body || {}
  const { data: nl, error: nlErr } = await adminClient
    .from('newsletters').select('*').eq('id', newsletterId).single()
  if (nlErr || !nl) return res.status(404).json({ error: 'Newsletter not found' })
  if (nl.org_id !== profile.org_id) return res.status(403).json({ error: 'You do not have access to this newsletter' })
  // A retry only means something once sending has started; on a draft it
  // would find nothing to retry and wrongly mark the newsletter sent.
  const retry = !!retryFailed && ['sent', 'sending'].includes(nl.status)
  const out = await sendNewsletter(adminClient, nl, profile, { testTo, retryFailed: retry })
  return res.status(out.status).json(out.body)
}

// Scheduled newsletters. pg_cron calls trigger_scheduled_newsletters() every
// five minutes; when something is due it posts here with the shared
// DB_EVENT_SECRET (as the trial reminders do through send-form-email). Each
// newsletter is sent as the person who scheduled it, and only if that person
// could still send it now: still in the organisation, still a sender, and the
// organisation not read-only. Anything that cannot go back to being a draft
// with the reason on it, rather than vanishing.
async function handleScheduled(adminClient) {
  const now = new Date().toISOString()
  const [{ data: due }, { data: unfinished }] = await Promise.all([
    adminClient.from('newsletters').select('*').eq('status', 'scheduled').lte('scheduled_at', now).order('scheduled_at').limit(5),
    adminClient.from('newsletters').select('*').eq('status', 'sending').order('created_at').limit(5),
  ])
  const report = []
  for (const nl of [...(due || []), ...(unfinished || [])]) {
    const senderId = nl.scheduled_by || nl.created_by
    const { data: profile } = senderId
      ? await adminClient.from('user_profiles').select('id, org_id, role, status, full_name, email, first_name').eq('id', senderId).maybeSingle()
      : { data: null }
    let problem = null
    if (!profile || profile.org_id !== nl.org_id) problem = 'Not sent: the person who scheduled it is no longer in your organisation.'
    else if (!SENDER_ROLES.includes(profile.role) || (profile.status && profile.status !== 'active')) problem = 'Not sent: the person who scheduled it can no longer send newsletters.'
    else {
      try {
        if (await orgIsReadOnly(adminClient, nl.org_id, senderId)) problem = 'Not sent: your plan has ended, so the organisation is read-only.'
      } catch {
        report.push({ id: nl.id, skipped: 'plan check failed' }); continue
      }
    }
    if (problem) {
      if (nl.status === 'scheduled') {
        await adminClient.from('newsletters').update({ status: 'draft', last_error: problem }).eq('id', nl.id).eq('status', 'scheduled')
      }
      report.push({ id: nl.id, problem }); continue
    }

    // Only one run moves a newsletter out of "scheduled", so two overlapping
    // runs cannot both start it.
    if (nl.status === 'scheduled') {
      const { data: moved } = await adminClient.from('newsletters')
        .update({ status: 'sending', last_error: null }).eq('id', nl.id).eq('status', 'scheduled').select('id')
      if (!moved || !moved.length) continue
      nl.status = 'sending'
    }

    const out = await sendNewsletter(adminClient, nl, profile, {})
    if (out.status >= 400) {
      const t = await recipientTotals(adminClient, nl.id)
      if (!t.sent && !t.failed) {
        await adminClient.from('newsletters').update({ status: 'draft', last_error: `Not sent: ${out.body?.error || 'something went wrong'}` }).eq('id', nl.id)
      }
    }
    report.push({ id: nl.id, status: out.status, ...out.body })
  }
  return { success: true, handled: report.length, report }
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

    const { REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, REACT_APP_SUPABASE_SERVICE_KEY } = process.env
    if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_ANON_KEY || !REACT_APP_SUPABASE_SERVICE_KEY) {
      console.error('send-volunteer-broadcast: missing required env vars')
      return res.status(500).json({ error: 'Server misconfiguration' })
    }

    // The scheduled sender has no user: it proves itself with the shared
    // secret instead, so it is dispatched before the token check.
    if ((req.body || {}).type === 'scheduled_newsletters') {
      const { DB_EVENT_SECRET } = process.env
      if (!DB_EVENT_SECRET || !secretEquals(req.headers['x-db-event-secret'], DB_EVENT_SECRET)) return res.status(401).json({ error: 'Unauthorized' })
      const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)
      return res.status(200).json(await handleScheduled(adminClient))
    }

    const authHeader = req.headers.authorization
    if (!authHeader) return res.status(401).json({ error: 'Unauthorized' })

    const anonClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY)
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userErr } = await anonClient.auth.getUser(token)
    if (userErr || !user) return res.status(401).json({ error: 'Invalid session' })
    if (!await memberAccessOk(token)) return res.status(403).json(MEMBER_ACCESS_REFUSED)

    // Newsletter branch. Auth is resolved below in exactly the same way, so
    // this is dispatched after the profile lookup rather than here.
    const isNewsletter = !!(req.body || {}).newsletterId
    // Session broadcasts branch in here too, for the same function-cap
    // reason: POST { type: 'session_broadcast', sessionId, audience,
    // addedKeys, subject, body, channel }.
    const isSessionBroadcast = (req.body || {}).type === 'session_broadcast'
    // Retrying a session broadcast's failed recipients branches in here
    // too: POST { type: 'session_broadcast_retry', broadcastId }.
    const isSessionBroadcastRetry = (req.body || {}).type === 'session_broadcast_retry'

    // Website → Enquiries → "Send full application" branches in here too:
    // POST { type: 'volunteer_application', enquiryId }. Who may send is the
    // enquiry's own RLS (website managers), checked below, not messaging.
    const isVolunteerApplication = (req.body || {}).type === 'volunteer_application'

    const { org_id, channel, subject, body_html, audience, audience_label } = req.body || {}
    if (!isNewsletter && !isSessionBroadcast && !isSessionBroadcastRetry && !isVolunteerApplication) {
      if (!org_id || !body_html) return res.status(400).json({ error: 'Missing org_id or message body' })
      if (channel && !['email', 'portal', 'notes'].includes(channel)) {
        return res.status(400).json({ error: `Unsupported channel: ${channel}` })
      }
    }

    const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)

    const { data: profile, error: profileErr } = await adminClient
      .from('user_profiles').select('org_id, role, status, full_name, email, first_name').eq('id', user.id).single()
    if (profileErr || !profile) return res.status(403).json({ error: 'No profile found for this user' })
    // A pending or suspended profile can still hold a valid JWT (invites
    // create the auth row early); role alone must not let it send mail.
    if (!isActiveProfile(profile)) return res.status(403).json({ error: 'Your account is not active yet' })
    if (isVolunteerApplication) {
      if (!['owner', 'admin', 'manager', 'staff'].includes(profile.role)) return res.status(403).json({ error: 'Only your team can send the application' })
      if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return
      const userClient = userScopedClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, authHeader)
      const out = await sendVolunteerApplication(adminClient, userClient, profile, user.id, req.body || {})
      return res.status(out.status).json(out.body)
    }
    // Owners and managers rank above staff, who could already send; leaving
    // them out meant an owner adding volunteers to a session could not email them.
    if (!['owner', 'admin', 'manager', 'staff'].includes(profile.role)) return res.status(403).json({ error: 'Only staff, managers, admins or owners can send broadcasts' })
    // The messaging module + edit level the UI enforces, checked with the
    // caller's own JWT through the same predicate RLS uses. This route
    // runs with the service key, so without this a view-only staff
    // account could broadcast by calling the API directly.
    const userClient = userScopedClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_ANON_KEY, authHeader)
    if (!await moduleCanEdit(userClient, 'messaging')) return res.status(403).json({ error: 'You do not have permission to send messages for this organisation' })
    // Broadcasts and newsletters are sent and logged with the service key,
    // which skips the database's read-only lock, so it is checked here.
    if (await refuseIfReadOnly(res, adminClient, profile.org_id, user.id)) return

    if (isNewsletter) return await handleNewsletter(req, res, { adminClient, profile })

    if (isSessionBroadcast) {
      const out = await sendSessionBroadcast(adminClient, profile, user.id, req.body || {})
      return res.status(out.status).json(out.body)
    }

    if (isSessionBroadcastRetry) {
      const out = await retrySessionBroadcast(adminClient, profile, user.id, req.body || {})
      return res.status(out.status).json(out.body)
    }

    if (profile.org_id !== org_id) return res.status(403).json({ error: 'You do not have access to this organisation' })

    // Resolve audience — a filter object built by the client (status/tags/group/session)
    let query = adminClient.from('user_profiles').select('id, email, first_name, full_name').eq('org_id', org_id).eq('role', 'volunteer')
    const filter = audience || {}
    if (filter.status === 'active') query = query.eq('status', 'active')
    if (filter.status === 'pending') query = query.eq('status', 'pending')
    if (filter.tag) query = query.contains('tags', [filter.tag])
    if (Array.isArray(filter.volunteer_ids) && filter.volunteer_ids.length) query = query.in('id', filter.volunteer_ids)

    const { data: recipients, error: recErr } = await query
    if (recErr) return safeError(res, 500, 'Failed to resolve audience', recErr, 'send-volunteer-broadcast')
    if (!recipients || recipients.length === 0) return res.status(400).json({ error: 'No volunteers match this audience' })

    // Log the broadcast up front (portal/notes channels don't need external delivery)
    const { data: broadcastRow, error: insertErr } = await adminClient.from('volunteer_broadcasts').insert({
      org_id,
      sender_id: user.id,
      channel: channel || 'email',
      subject: subject || null,
      body: body_html,
      audience_label: audience_label || 'All Volunteers',
      recipient_count: recipients.length,
      sent_count: 0,
      failed_count: 0,
    }).select().single()
    if (insertErr) return safeError(res, 500, 'Failed to log broadcast', insertErr, 'send-volunteer-broadcast')

    if (channel === 'portal' || channel === 'notes') {
      // No external delivery — the row itself is the record volunteers/staff will see
      await adminClient.from('volunteer_broadcasts').update({ sent_count: recipients.length }).eq('id', broadcastRow.id)
      return res.status(200).json({ success: true, recipient_count: recipients.length, sent: recipients.length, failed: 0 })
    }

    const { data: org } = await adminClient.from('organisations').select(ORG_EMAIL_COLUMNS).eq('id', org_id).single()

    let sent = 0, failed = 0
    try {
      const { data: fnResult, error: fnError } = await adminClient.functions.invoke('send-volunteer-broadcast', {
        body: {
          recipients: recipients.map(r => ({ email: r.email, first_name: r.first_name || r.full_name?.split(' ')[0] })),
          subject: subject || 'Update from ' + (org?.name || 'your organisation'),
          body_html,
          org_name: org?.name || 'Your organisation',
          org_color: org?.primary_color,
          org_logo: org?.email_logo_url || org?.logo_url,
          sender_name: profile.full_name,
          ...orgEmailIdentity(org),
        }
      })
      if (fnError) throw fnError
      sent = fnResult?.sent || 0
      failed = fnResult?.failed || 0
    } catch (sendErr) {
      console.error('send-volunteer-broadcast: edge function invoke failed', sendErr)
      failed = recipients.length
    }

    await adminClient.from('volunteer_broadcasts').update({ sent_count: sent, failed_count: failed }).eq('id', broadcastRow.id)

    return res.status(200).json({ success: true, recipient_count: recipients.length, sent, failed })
  } catch (err) {
    console.error('send-volunteer-broadcast: unhandled exception', err)
    return safeError(res, 500, 'Internal server error', err, 'send-volunteer-broadcast')
  }
}
