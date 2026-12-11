// Sending a session broadcast, server-side.
//
// The browser names a session, an audience and any people added from the
// register. Everything else is recomputed here: the audience comes from
// resolve_session_broadcast_audience (never a client-supplied address
// list), suppression is applied from newsletter_unsubscribes, recipient
// rows are seeded before anything is sent so a retry cannot mail anyone
// twice, and each email goes out individually through the same edge
// function the newsletters use -- no family ever sees another's address.

import { MAX_RECIPIENTS, broadcastBodyHtml, broadcastLastActivity } from '../lib/sessionBroadcast.js'
import { attachUnsubscribeTokens } from './unsubscribeTokens.js'

const ORG_EMAIL_COLUMNS = 'name, primary_color, secondary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email'
const isEmail = v => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)

// Mirrors orgEmailIdentity in api/send-volunteer-broadcast.js: what an
// organisation's emails carry is decided from its own row, never the browser.
function orgEmailIdentity(org) {
  return {
    branded: org?.branding_enabled === true,
    org_sender_name: org?.email_sender_name || '',
    org_footer_text: org?.email_footer_text || '',
    ...(isEmail(org?.contact_email) ? { reply_to: org.contact_email } : {}),
  }
}

/**
 * Recipient rows for one broadcast, from the resolved people. One row per
 * unique emailable address (siblings share a parent's inbox), one per
 * opted-out address, and one per person with no email -- those rows are the
 * delivery log's follow-up list, so they are recorded, not dropped.
 */
export function buildRecipientRows(people, { broadcastId, orgId, channel }) {
  const rows = []
  const seenEmails = new Set()
  for (const p of people || []) {
    if (!p.included) continue
    const base = {
      broadcast_id: broadcastId,
      org_id: orgId,
      person_key: p.person_key,
      first_name: p.first_name || null,
      // The name the delivery log shows. The audience RPC resolves it for
      // everyone (child's name for a family, full name for staff and
      // volunteers); without storing it, team members reached the log as
      // bare email addresses.
      display_name: p.display_name || p.child_name || p.parent_name || p.first_name || null,
      child_id: p.child_id || null,
      child_name: p.child_name || null,
      parent_name: p.parent_name || null,
      parent_phone: p.parent_phone || null,
      source: p.source,
    }
    const email = p.email ? String(p.email).toLowerCase() : null
    if (!email) {
      rows.push({ ...base, email: null, status: 'skipped_no_email' })
      continue
    }
    if (seenEmails.has(email)) continue
    seenEmails.add(email)
    if (p.suppressed) rows.push({ ...base, email, status: 'skipped_opted_out' })
    else rows.push({ ...base, email, status: channel === 'email' ? 'pending' : 'shared' })
  }
  return rows
}

const recipientSummary = r => ({
  person_key: r.person_key, display_name: r.display_name || null, first_name: r.first_name || null,
  child_name: r.child_name, parent_name: r.parent_name,
  parent_phone: r.parent_phone, source: r.source, email: r.email || null,
})

/**
 * The delivery log's lists, from recipient rows: who failed (with the
 * recorded reason), who has no email, and who unsubscribed. Every row is
 * in exactly one list or counted as sent, so the log always reconciles.
 */
export function summariseRecipients(rows) {
  const list = rows || []
  return {
    failedRecipients: list.filter(r => r.status === 'failed')
      .map(r => ({ ...recipientSummary(r), error: r.error || null })),
    skippedNoEmail: list.filter(r => r.status === 'skipped_no_email').map(recipientSummary),
    skippedOptedOut: list.filter(r => r.status === 'skipped_opted_out').map(recipientSummary),
  }
}

/**
 * Rows a retry may send to: failures, and pendings nobody is holding
 * (never claimed, or a claim gone stale because the invocation that held
 * it died). A freshly claimed pending is an in-flight send and is left
 * alone — mailing it again is exactly what the claim exists to prevent.
 */
export const STALE_CLAIM_MS = 10 * 60 * 1000
export function selectRetryable(rows, now = Date.now()) {
  return (rows || []).filter(r => {
    if (r.status === 'failed') return true
    if (r.status !== 'pending') return false
    if (!r.claimed_at) return true
    return now - new Date(r.claimed_at).getTime() > STALE_CLAIM_MS
  })
}

/**
 * The identical-send guard's window, and the pick from candidate rows
 * (already matched on session, sender, channel, subject and body by the
 * query): the first whose last send activity -- a retry counts, not
 * just the original send -- is inside the window.
 */
export const IDENTICAL_SEND_WINDOW_MS = 2 * 60 * 1000
export function recentIdenticalSend(rows, now = Date.now()) {
  return (rows || []).find(r => {
    const last = broadcastLastActivity(r)
    if (!last) return false
    const age = now - new Date(last).getTime()
    return age >= 0 && age <= IDENTICAL_SEND_WINDOW_MS
  }) || null
}

async function recipientTotals(adminClient, broadcastId) {
  const count = async (status) => {
    const { count: n } = await adminClient.from('session_broadcast_recipients')
      .select('id', { count: 'exact', head: true }).eq('broadcast_id', broadcastId).eq('status', status)
    return n || 0
  }
  const [sent, failed, pending, shared, skippedNoEmail, skippedOptedOut] = await Promise.all([
    count('sent'), count('failed'), count('pending'), count('shared'),
    count('skipped_no_email'), count('skipped_opted_out'),
  ])
  return { sent, failed, pending, shared, skippedNoEmail, skippedOptedOut, skipped: skippedNoEmail + skippedOptedOut }
}

/** Broadcast counts always come from the recipient rows, never from a
 * running tally: a chunked or retried send would otherwise report only
 * its last chunk. last_sent_at is stamped only when this call follows a
 * real dispatch that recorded outcomes -- it is the duplicate-warning
 * clock, so a guard hit or a no-op retry must not refresh it. */
async function applyTotals(adminClient, broadcast, totals, dispatched = false) {
  await adminClient.from('session_broadcasts').update({
    status: totals.pending ? 'sending' : (totals.sent === 0 && totals.failed > 0 ? 'failed' : 'sent'),
    recipient_count: totals.sent + totals.failed + totals.pending + totals.shared + totals.skipped,
    emailed_count: totals.sent,
    failed_count: totals.failed,
    skipped_count: totals.skipped,
    sent_at: broadcast.sent_at || new Date().toISOString(),
    ...(dispatched && totals.sent + totals.failed > 0
      ? { last_sent_at: new Date().toISOString() }
      : {}),
  }).eq('id', broadcast.id)
}

const SEND_CHUNK = 100

/**
 * Send to claimed recipients through the edge function, in chunks, writing
 * each chunk's outcomes before starting the next. Chunking bounds every
 * edge invocation (a 500-person broadcast is five ~8-second calls, not one
 * 40-second one) and means a dead invocation leaves truthful rows behind:
 * sent stays sent, the rest stay pending for Retry failed.
 */
async function dispatchClaimed(adminClient, { broadcast, claimed, org, profile, subject, body }) {
  let dispatchError = null
  for (let i = 0; i < claimed.length; i += SEND_CHUNK) {
    const chunk = await attachUnsubscribeTokens(adminClient, 'session_broadcast_recipients', claimed.slice(i, i + SEND_CHUNK))
    let results = []
    try {
      const { data: fnResult, error: fnError } = await adminClient.functions.invoke('send-volunteer-broadcast', {
        body: {
          // Each recipient carries an opaque unsubscribe token (only its
          // hash is stored); unsubscribe_by_token resolves it.
          recipients: chunk.map(c => ({ unsub_token: c.unsub_token, email: c.email, first_name: c.first_name })),
          app_url: process.env.PUBLIC_APP_URL || 'https://app.launchsession.co.uk',
          subject,
          body_html: broadcastBodyHtml(body),
          org_name: org?.name || 'Your organisation',
          org_color: org?.primary_color,
          org_logo: org?.email_logo_url || org?.logo_url,
          sender_name: profile.full_name,
          ...orgEmailIdentity(org),
        },
      })
      if (fnError) throw fnError
      results = fnResult?.results || []
    } catch (sendErr) {
      console.error('session broadcast: edge function invoke failed', sendErr)
      // Release this chunk's claims so Retry failed can pick them up
      // rather than stranding them as claimed-but-never-sent.
      await adminClient.from('session_broadcast_recipients')
        .update({ claimed_at: null, status: 'pending' })
        .in('id', chunk.map(c => c.id))
      dispatchError = sendErr
      break
    }

    const byEmail = new Map(results.map(r => [String(r.email).toLowerCase(), r]))
    await Promise.all(chunk.map(async (c) => {
      const r = byEmail.get(String(c.email).toLowerCase())
      const ok = !!r?.ok
      await adminClient.from('session_broadcast_recipients').update({
        status: ok ? 'sent' : 'failed',
        error: ok ? null : (r?.error || 'No result returned'),
        sent_at: ok ? new Date().toISOString() : null,
        claimed_at: ok ? new Date().toISOString() : null,
      }).eq('id', c.id)
    }))
  }
  return { dispatchError }
}

async function deliveryResult(adminClient, broadcast, extra = {}, dispatched = false) {
  const [{ data: recips }, totals] = await Promise.all([
    adminClient.from('session_broadcast_recipients')
      .select('person_key, display_name, first_name, child_name, parent_name, parent_phone, source, email, status, error')
      .eq('broadcast_id', broadcast.id),
    recipientTotals(adminClient, broadcast.id),
  ])
  await applyTotals(adminClient, broadcast, totals, dispatched)
  return {
    success: true,
    broadcastId: broadcast.id,
    sent: totals.sent,
    failed: totals.failed,
    pending: totals.pending,
    recipientCount: totals.sent + totals.failed + totals.pending + totals.shared + totals.skipped,
    ...summariseRecipients(recips || []),
    ...extra,
  }
}

/**
 * One session broadcast. Returns { status, body } like sendNewsletter does,
 * so the route handler stays a thin shell. `profile` is the sender's
 * user_profiles row (org and role already checked by the route).
 */
export async function sendSessionBroadcast(adminClient, profile, userId, input = {}) {
  const sessionId = input.sessionId
  const audience = input.audience || 'everyone'
  const channel = input.channel || 'email'
  const subject = String(input.subject || '').trim().slice(0, 200)
  const body = String(input.body || '').trim().slice(0, 5000)
  const addedKeys = Array.isArray(input.addedKeys)
    ? [...new Set(input.addedKeys.filter(k => typeof k === 'string'))].slice(0, MAX_RECIPIENTS)
    : []

  if (!sessionId) return { status: 400, body: { error: 'Missing session' } }
  if (!['everyone', 'expected', 'signed_in', 'staff'].includes(audience)) {
    return { status: 400, body: { error: `Unknown audience: ${audience}` } }
  }
  if (!['email', 'whatsapp', 'copy'].includes(channel)) {
    return { status: 400, body: { error: `Unsupported channel: ${channel}` } }
  }
  if (!body) return { status: 400, body: { error: 'Write a message first.' } }
  if (channel === 'email' && !subject) return { status: 400, body: { error: 'Add a subject for the email.' } }

  const { data: sessionRow, error: sessErr } = await adminClient
    .from('sessions').select('id, org_id, title').eq('id', sessionId).single()
  if (sessErr || !sessionRow) return { status: 404, body: { error: 'Session not found' } }
  if (sessionRow.org_id !== profile.org_id) return { status: 403, body: { error: 'You do not have access to this session' } }

  // A double-tap or a retried request must not send the same broadcast
  // twice: an identical send from the same person moments ago is the same
  // broadcast, so hand its result back instead of starting another. The
  // window runs from the last send activity, so a Retry failed moments
  // ago counts too -- keying it to creation let an identical re-send
  // slip past whenever the original broadcast was older than 2 minutes.
  const { data: recent } = await adminClient.from('session_broadcasts')
    .select('id, status, emailed_count, failed_count, skipped_count, recipient_count, sent_at, last_sent_at, created_at')
    .eq('session_id', sessionId).eq('sender_id', userId).eq('channel', channel)
    .eq('subject', subject).eq('body', body)
    .order('created_at', { ascending: false }).limit(5)
  const dupe = recentIdenticalSend(recent || [])
  if (dupe) {
    const body = await deliveryResult(adminClient, dupe, { already: true })
    return { status: 200, body }
  }

  const { data: people, error: resolveErr } = await adminClient
    .rpc('resolve_session_broadcast_audience', {
      p_session_id: sessionId, p_audience: audience, p_added_keys: addedKeys,
    })
  if (resolveErr) { console.error('session broadcast: audience resolve failed', resolveErr); return { status: 500, body: { error: 'Could not work out the audience' } } }

  const included = (people || []).filter(p => p.included)
  const emailable = new Set(included.filter(p => p.email && !p.suppressed).map(p => String(p.email).toLowerCase()))
  if (channel === 'email') {
    if (emailable.size === 0) {
      return {
        status: 400,
        body: {
          error: included.some(p => p.suppressed)
            ? 'Everyone in this audience has unsubscribed from email.'
            : 'Nobody in this audience has an email address on file.',
        },
      }
    }
    if (emailable.size > MAX_RECIPIENTS) {
      return { status: 400, body: { error: `That audience has ${emailable.size} email addresses — broadcasts are capped at ${MAX_RECIPIENTS} at a time. Narrow the audience and send again.` } }
    }
  }
  if (included.length === 0) return { status: 400, body: { error: 'Nobody is involved in this session yet.' } }

  const { data: broadcast, error: insertErr } = await adminClient.from('session_broadcasts').insert({
    org_id: profile.org_id,
    session_id: sessionId,
    sender_id: userId,
    audience,
    added_keys: addedKeys,
    template_key: input.templateKey || null,
    subject,
    body,
    channel,
    status: channel === 'email' ? 'sending' : 'shared',
  }).select().single()
  if (insertErr) { console.error('session broadcast: insert failed', insertErr); return { status: 500, body: { error: 'Could not record the broadcast' } } }

  const rows = buildRecipientRows(people, { broadcastId: broadcast.id, orgId: profile.org_id, channel })
  if (rows.length) {
    const { error: seedErr } = await adminClient.from('session_broadcast_recipients').insert(rows)
    if (seedErr) {
      await adminClient.from('session_broadcasts').update({ status: 'failed' }).eq('id', broadcast.id)
      console.error('session broadcast: recipient seed failed', seedErr); return { status: 500, body: { error: 'Could not prepare recipients' } }
    }
  }
  const skippedCount = rows.filter(r => r.status.startsWith('skipped')).length

  if (channel !== 'email') {
    // WhatsApp link / copy: the sender shares from their own WhatsApp. The
    // broadcast and its audience are recorded so the session's history is
    // complete; LaunchSession sends nothing itself.
    const sharedAt = new Date().toISOString()
    await adminClient.from('session_broadcasts').update({
      recipient_count: rows.length, skipped_count: skippedCount, sent_at: sharedAt, last_sent_at: sharedAt,
    }).eq('id', broadcast.id)
    return { status: 200, body: { success: true, broadcastId: broadcast.id, sent: 0, failed: 0, pending: 0, recipientCount: rows.length, ...summariseRecipients(rows) } }
  }

  const { data: org } = await adminClient
    .from('organisations').select(ORG_EMAIL_COLUMNS).eq('id', profile.org_id).single()

  const { data: claimed, error: claimErr } = await adminClient
    .rpc('claim_session_broadcast_recipients', { p_broadcast_id: broadcast.id, p_limit: MAX_RECIPIENTS })
  if (claimErr) { console.error('session broadcast: recipient claim failed', claimErr); return { status: 500, body: { error: 'Could not claim recipients' } } }

  const { dispatchError } = await dispatchClaimed(adminClient, {
    broadcast, claimed: claimed || [], org, profile, subject, body,
  })

  const result = await deliveryResult(adminClient, broadcast, {}, (claimed || []).length > 0)
  if (dispatchError && result.sent === 0 && result.failed === 0) {
    await adminClient.from('session_broadcasts').update({ status: 'failed' }).eq('id', broadcast.id)
    return { status: 502, body: { error: 'Could not reach the mail service. Nothing was sent — try again.' } }
  }
  return { status: 200, body: result }
}

/**
 * Retry the failed (and never-attempted) recipients of one email
 * broadcast. Only those rows go round again: anyone already emailed is
 * never touched, so a retry cannot double-mail. Counts are recomputed
 * from the rows afterwards, so the log reconciles after every attempt.
 */
export async function retrySessionBroadcast(adminClient, profile, userId, input = {}) {
  const broadcastId = input.broadcastId
  if (!broadcastId) return { status: 400, body: { error: 'Missing broadcast' } }

  const { data: broadcast, error: bErr } = await adminClient
    .from('session_broadcasts').select('*').eq('id', broadcastId).single()
  if (bErr || !broadcast) return { status: 404, body: { error: 'Broadcast not found' } }
  if (broadcast.org_id !== profile.org_id) return { status: 403, body: { error: 'You do not have access to this broadcast' } }
  if (broadcast.channel !== 'email') {
    return { status: 400, body: { error: 'Only email broadcasts can be retried — WhatsApp and copied messages are sent from your own phone.' } }
  }

  const { data: recips, error: rErr } = await adminClient
    .from('session_broadcast_recipients')
    .select('id, status, claimed_at')
    .eq('broadcast_id', broadcast.id)
  if (rErr) { console.error('session broadcast: recipient load failed', rErr); return { status: 500, body: { error: 'Could not load recipients' } } }

  const retryable = selectRetryable(recips || [])
  if (!retryable.length) {
    const inFlight = (recips || []).some(r => r.status === 'pending' && r.claimed_at)
    if (inFlight) return { status: 409, body: { error: 'This broadcast is still sending — give it a moment, then check the log again.' } }
    const body = await deliveryResult(adminClient, broadcast, { already: true, retried: 0 })
    return { status: 200, body }
  }

  await adminClient.from('session_broadcast_recipients')
    .update({ status: 'pending', claimed_at: null, error: null })
    .in('id', retryable.map(r => r.id))
  await adminClient.from('session_broadcasts').update({ status: 'sending' }).eq('id', broadcast.id)

  const { data: claimed, error: claimErr } = await adminClient
    .rpc('claim_session_broadcast_recipients', { p_broadcast_id: broadcast.id, p_limit: MAX_RECIPIENTS })
  if (claimErr) { console.error('session broadcast: recipient claim failed', claimErr); return { status: 500, body: { error: 'Could not claim recipients' } } }

  const { data: org } = await adminClient
    .from('organisations').select(ORG_EMAIL_COLUMNS).eq('id', profile.org_id).single()

  const { dispatchError } = await dispatchClaimed(adminClient, {
    broadcast, claimed: claimed || [], org, profile,
    subject: broadcast.subject || '', body: broadcast.body || '',
  })

  const result = await deliveryResult(adminClient, broadcast, { retried: (claimed || []).length }, (claimed || []).length > 0)
  if (dispatchError) {
    result.incomplete = true
    result.error = 'The mail service could not be reached part-way through. Anyone already emailed is safe — press Retry failed again to finish the rest.'
  }
  return { status: 200, body: result }
}
