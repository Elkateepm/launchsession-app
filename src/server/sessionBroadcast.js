// Sending a session broadcast, server-side.
//
// The browser names a session, an audience and any people added from the
// register. Everything else is recomputed here: the audience comes from
// resolve_session_broadcast_audience (never a client-supplied address
// list), suppression is applied from newsletter_unsubscribes, recipient
// rows are seeded before anything is sent so a retry cannot mail anyone
// twice, and each email goes out individually through the same edge
// function the newsletters use -- no family ever sees another's address.

import { MAX_RECIPIENTS, broadcastBodyHtml } from '../lib/sessionBroadcast.js'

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

const skippedSummary = rows => ({
  skippedNoEmail: rows.filter(r => r.status === 'skipped_no_email')
    .map(r => ({ person_key: r.person_key, child_name: r.child_name, parent_name: r.parent_name, parent_phone: r.parent_phone, source: r.source })),
  skippedOptedOut: rows.filter(r => r.status === 'skipped_opted_out').length,
})

async function recipientTotals(adminClient, broadcastId) {
  const count = async (status) => {
    const { count: n } = await adminClient.from('session_broadcast_recipients')
      .select('id', { count: 'exact', head: true }).eq('broadcast_id', broadcastId).eq('status', status)
    return n || 0
  }
  const [sent, failed, pending, shared] = await Promise.all([count('sent'), count('failed'), count('pending'), count('shared')])
  return { sent, failed, pending, shared }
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
  // broadcast, so hand its result back instead of starting another.
  const since = new Date(Date.now() - 2 * 60 * 1000).toISOString()
  const { data: recent } = await adminClient.from('session_broadcasts')
    .select('id, status, emailed_count, failed_count, skipped_count, recipient_count')
    .eq('session_id', sessionId).eq('sender_id', userId).eq('channel', channel)
    .eq('subject', subject).eq('body', body).gte('created_at', since)
    .order('created_at', { ascending: false }).limit(1)
  if (recent?.length) {
    const b = recent[0]
    const { data: recips } = await adminClient.from('session_broadcast_recipients')
      .select('person_key, child_name, parent_name, parent_phone, source, status').eq('broadcast_id', b.id)
    return {
      status: 200,
      body: {
        success: true, already: true, broadcastId: b.id,
        sent: b.emailed_count, failed: b.failed_count, recipientCount: b.recipient_count,
        ...skippedSummary(recips || []),
      },
    }
  }

  const { data: people, error: resolveErr } = await adminClient
    .rpc('resolve_session_broadcast_audience', {
      p_session_id: sessionId, p_audience: audience, p_added_keys: addedKeys,
    })
  if (resolveErr) return { status: 500, body: { error: 'Could not work out the audience: ' + resolveErr.message } }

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
  if (insertErr) return { status: 500, body: { error: 'Could not record the broadcast: ' + insertErr.message } }

  const rows = buildRecipientRows(people, { broadcastId: broadcast.id, orgId: profile.org_id, channel })
  if (rows.length) {
    const { error: seedErr } = await adminClient.from('session_broadcast_recipients').insert(rows)
    if (seedErr) {
      await adminClient.from('session_broadcasts').update({ status: 'failed' }).eq('id', broadcast.id)
      return { status: 500, body: { error: 'Could not prepare recipients: ' + seedErr.message } }
    }
  }
  const skipped = skippedSummary(rows)
  const skippedCount = rows.filter(r => r.status.startsWith('skipped')).length

  if (channel !== 'email') {
    // WhatsApp link / copy: the sender shares from their own WhatsApp. The
    // broadcast and its audience are recorded so the session's history is
    // complete; LaunchSession sends nothing itself.
    await adminClient.from('session_broadcasts').update({
      recipient_count: rows.length, skipped_count: skippedCount, sent_at: new Date().toISOString(),
    }).eq('id', broadcast.id)
    return { status: 200, body: { success: true, broadcastId: broadcast.id, sent: 0, failed: 0, recipientCount: rows.length, ...skipped } }
  }

  const { data: org } = await adminClient
    .from('organisations').select(ORG_EMAIL_COLUMNS).eq('id', profile.org_id).single()

  const { data: claimed, error: claimErr } = await adminClient
    .rpc('claim_session_broadcast_recipients', { p_broadcast_id: broadcast.id, p_limit: MAX_RECIPIENTS })
  if (claimErr) return { status: 500, body: { error: 'Could not claim recipients: ' + claimErr.message } }

  let results = []
  try {
    const { data: fnResult, error: fnError } = await adminClient.functions.invoke('send-volunteer-broadcast', {
      body: {
        // The recipient id travels through so the edge function builds a
        // per-person unsubscribe link; unsubscribe_newsletter understands
        // session broadcast recipients as well as newsletter ones.
        recipients: (claimed || []).map(c => ({ id: c.id, email: c.email, first_name: c.first_name })),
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
    await adminClient.from('session_broadcast_recipients')
      .update({ claimed_at: null, status: 'pending' })
      .in('id', (claimed || []).map(c => c.id))
    await adminClient.from('session_broadcasts')
      .update({ status: 'failed', recipient_count: rows.length, skipped_count: skippedCount })
      .eq('id', broadcast.id)
    return { status: 502, body: { error: 'Could not reach the mail service. Nothing was sent — try again.' } }
  }

  const byEmail = new Map(results.map(r => [String(r.email).toLowerCase(), r]))
  let sent = 0, failed = 0
  await Promise.all((claimed || []).map(async (c) => {
    const r = byEmail.get(String(c.email).toLowerCase())
    const ok = !!r?.ok
    if (ok) sent++; else failed++
    await adminClient.from('session_broadcast_recipients').update({
      status: ok ? 'sent' : 'failed',
      error: ok ? null : (r?.error || 'No result returned'),
      sent_at: ok ? new Date().toISOString() : null,
      claimed_at: ok ? new Date().toISOString() : null,
    }).eq('id', c.id)
  }))

  const t = await recipientTotals(adminClient, broadcast.id)
  await adminClient.from('session_broadcasts').update({
    status: t.pending ? 'sending' : (t.sent === 0 && t.failed > 0 ? 'failed' : 'sent'),
    recipient_count: rows.length,
    emailed_count: t.sent,
    failed_count: t.failed,
    skipped_count: skippedCount,
    sent_at: new Date().toISOString(),
  }).eq('id', broadcast.id)

  return { status: 200, body: { success: true, broadcastId: broadcast.id, sent, failed, recipientCount: rows.length, ...skipped } }
}
