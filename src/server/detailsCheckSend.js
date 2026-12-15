// Sends details-check emails: "Request updated details" from a record, the
// bulk sheet, and the yearly sweep. Called by api/send-form-email.js with the
// service-role client, only after it has checked who is asking.
//
// For each person: a fresh token (32 random bytes, sent only in the email,
// stored as its sha256), any older link of theirs closed, one request row
// claimed, then the email. The address is read from the record here, never
// taken from the request. If the email fails the row is marked 'failed', so
// the link it would have carried never works.

import crypto from 'node:crypto'
import { canEmailCheck, detailsCheckEmail, detailsCheckUrl, isAdult, LINK_DAYS } from '../lib/detailsCheck.js'

export const newToken = () => crypto.randomBytes(32).toString('base64url')
export const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex')

const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())

async function sendOne(admin, { org, child, reason, sentBy, sentByName, invoke }) {
  if (!child.active) return { id: child.id, outcome: 'skipped', why: 'inactive' }
  if (!canEmailCheck(child)) return { id: child.id, outcome: 'skipped', why: 'no_email' }

  // A newer link replaces an unanswered one, so only one ever works.
  await admin.from('details_check_requests').update({ status: 'replaced' })
    .eq('child_id', child.id).eq('status', 'sent')

  const token = newToken()
  const expires = new Date(Date.now() + LINK_DAYS * 86400000).toISOString()
  const { data: claim, error: claimErr } = await admin.from('details_check_requests').insert({
    org_id: org.id, child_id: child.id, token_hash: tokenHash(token), reason,
    status: 'sending', sent_by: sentBy || null, sent_by_name: sentByName || null, expires_at: expires,
  }).select('id').single()
  if (claimErr) {
    // details_check_one_open: someone else is sending to them right now.
    if (claimErr.code === '23505') return { id: child.id, outcome: 'skipped', why: 'already_sending' }
    return { id: child.id, outcome: 'failed', why: claimErr.message }
  }

  const email = detailsCheckEmail({
    child, orgName: org.name, primaryColor: org.primary_color, senderName: sentByName,
    url: detailsCheckUrl(token), adult: isAdult(child, londonToday()), yearly: reason === 'yearly',
  })
  let ok = false
  try {
    const { data: r, error: fnErr } = await invoke('send-volunteer-broadcast', {
      body: {
        recipients: [{ email: String(child.parent_email).trim() }],
        subject: email.subject,
        preheader: 'Please check the details we hold. It takes about two minutes.',
        body_html: email.html,
        prerendered: true,
        org_name: org.name || 'Your organisation',
        org_color: org.primary_color,
        org_logo: org.email_logo_url || org.logo_url,
        branded: org.branding_enabled === true,
        org_sender_name: org.email_sender_name || '',
        org_footer_text: org.email_footer_text || '',
        ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(org.contact_email || '') ? { reply_to: org.contact_email } : {}),
      },
    })
    ok = !fnErr && (r?.results || [])[0]?.ok === true
  } catch {
    ok = false
  }

  await admin.from('details_check_requests')
    .update(ok ? { status: 'sent', sent_at: new Date().toISOString() } : { status: 'failed' })
    .eq('id', claim.id)
  return { id: child.id, outcome: ok ? 'sent' : 'failed' }
}

/**
 * Sends to each of childIds in orgId (others are ignored). Returns counts and
 * per-person outcomes. Five at a time, so a batch of 50 stays well inside a
 * serverless function's time.
 */
export async function sendDetailsChecks(admin, { orgId, childIds, reason, sentBy = null, sentByName = null }) {
  const ids = [...new Set((childIds || []).map(String).filter(id => /^[0-9a-f-]{36}$/i.test(id)))]
  const empty = { sent: 0, failed: 0, skipped: 0, results: [] }
  if (!orgId || !ids.length) return empty

  const { data: org } = await admin.from('organisations')
    .select('id, name, primary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email')
    .eq('id', orgId).maybeSingle()
  if (!org) return empty

  const { data: children } = await admin.from('children')
    .select('id, org_id, first_name, last_name, date_of_birth, parent_name, parent_email, active')
    .eq('org_id', orgId).in('id', ids)

  const invoke = (name, opts) => admin.functions.invoke(name, opts)
  const results = []
  const list = children || []
  for (let i = 0; i < list.length; i += 5) {
    const batch = await Promise.all(list.slice(i, i + 5).map(child =>
      sendOne(admin, { org, child, reason, sentBy, sentByName, invoke })
        .catch(err => ({ id: child.id, outcome: 'failed', why: err?.message || 'error' }))))
    results.push(...batch)
  }
  return {
    sent: results.filter(r => r.outcome === 'sent').length,
    failed: results.filter(r => r.outcome === 'failed').length,
    skipped: results.filter(r => r.outcome === 'skipped').length,
    results,
  }
}
