// Session broadcasts: the pure logic shared by the composer, the send
// route and the tests.
//
// The database (resolve_session_broadcast_audience) is the authority on who
// receives a broadcast; the functions here mirror its audience rules over
// the rows it returns so the composer can show live counts without a round
// trip per tap. If the two ever disagree, the send route's recomputation
// wins -- the composer counts are a preview, never the send list.

import { esc, inline } from './newsletterRender.js'

export const SENDER_ROLES = ['owner', 'admin', 'manager', 'staff']
export const MAX_RECIPIENTS = 500

export const AUDIENCES = [
  { key: 'everyone', label: 'Everyone involved', hint: 'Families on the register, plus the team' },
  { key: 'expected', label: 'Expected families', hint: 'Parents and carers of everyone on the register' },
  { key: 'signed_in', label: 'Signed in only', hint: 'Families of those who have arrived' },
  { key: 'staff', label: 'Staff & volunteers', hint: 'The team on this session' },
]

/** Who may broadcast: a sender role, the messaging module, edit level. */
export function canSendBroadcast({ role, hasMessagingModule, messagingLevel } = {}) {
  return SENDER_ROLES.includes(role) && !!hasMessagingModule && (messagingLevel || 'edit') === 'edit'
}

const hhmm = t => (t ? String(t).slice(0, 5) : '')

/** "Thursday 10 December 2026" from a YYYY-MM-DD date, built from the parts
 * so a UTC-midnight parse cannot show the day before. */
export function sessionDateLabel(session) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(session?.session_date || ''))
  if (!m) return 'Date to be confirmed'
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(d)
}

export function sessionFacts(session) {
  const title = session?.title || 'Session'
  const date = sessionDateLabel(session)
  const time = session?.start_time
    ? `${hhmm(session.start_time)}${session.end_time ? `–${hhmm(session.end_time)}` : ''}`
    : 'Time to be confirmed'
  const venue = session?.location || ''
  return { title, date, time, venue }
}

// Templates prefill an editable subject and body with the session's facts.
// The words stay plain and factual: a broadcast is session logistics, and
// the composer reminds senders not to put safeguarding or medical detail in.
export const TEMPLATES = [
  {
    key: 'cancelled', label: 'Session cancelled',
    subject: f => `${f.title} cancelled — ${f.date}`,
    body: f => `We're sorry, but ${f.title} on ${f.date} (${f.time}) has been cancelled.\n\nWe'll let you know about the next session as soon as we can. Thank you for understanding.`,
  },
  {
    key: 'running_late', label: 'Running late',
    subject: f => `${f.title} running late today`,
    body: f => `${f.title} today (${f.date}) is running a little late. We expect to start at ${f.time.split('–')[0]}${f.venue ? ` at ${f.venue}` : ''} as planned, but please bear with us if things start a few minutes behind.\n\nThank you for your patience.`,
  },
  {
    key: 'venue_change', label: 'Venue change',
    subject: f => `${f.title} — venue change`,
    body: f => `${f.title} on ${f.date} (${f.time}) will now take place at a different venue.\n\nNew venue: \n\nEverything else stays the same. See you there.`,
  },
  {
    key: 'reminder', label: 'Reminder',
    subject: f => `Reminder: ${f.title} — ${f.date}`,
    body: f => `A quick reminder that ${f.title} is on ${f.date}, ${f.time}${f.venue ? ` at ${f.venue}` : ''}.\n\nWe look forward to seeing you there.`,
  },
  {
    key: 'custom', label: 'Custom',
    subject: () => '',
    body: () => '',
  },
]

export function templatePrefill(key, session) {
  const t = TEMPLATES.find(x => x.key === key) || TEMPLATES[TEMPLATES.length - 1]
  const f = sessionFacts(session)
  return { subject: t.subject(f), body: t.body(f) }
}

/** The plain-text message WhatsApp and Copy carry: subject, then body. */
export function buildShareMessage({ subject, body }) {
  const s = String(subject || '').trim()
  const b = String(body || '').trim()
  return [s, b].filter(Boolean).join('\n\n')
}

export const whatsappShareLink = text => `https://wa.me/?text=${encodeURIComponent(text)}`

/**
 * A UK phone number as wa.me wants it: country code, no plus, no leading
 * zero. Returns null for anything that is not plausibly a UK number, so a
 * mistyped record never becomes a link to a stranger.
 */
export function normaliseUkPhone(phone) {
  let d = String(phone || '').replace(/\D/g, '')
  if (!d) return null
  if (d.startsWith('0044')) d = d.slice(2)
  if (d.startsWith('44') && d.length === 12) return d
  if (d.startsWith('0') && d.length === 11) return `44${d.slice(1)}`
  return null
}

export function whatsappPersonLink(phone, text) {
  const n = normaliseUkPhone(phone)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}

/**
 * Whether one resolved person is covered by the chosen audience. Mirrors
 * resolve_session_broadcast_audience: families are on the register, the
 * team is staff/volunteers, and anyone added from the register is always in.
 */
export function isIncluded(person, audience, addedKeys = []) {
  if (!person) return false
  if (addedKeys.includes(person.person_key)) return true
  if (person.source === 'parent') {
    if (audience === 'everyone' || audience === 'expected') return true
    if (audience === 'signed_in') return person.register_status === 'signed_in'
    return false
  }
  return audience === 'everyone' || audience === 'staff'
}

const emailKey = p => (p.email ? String(p.email).toLowerCase() : null)

/**
 * Live counts for the composer, from the resolved people. Emails are
 * deduplicated (siblings share a parent's inbox); people with no email and
 * people who have unsubscribed are counted separately so the sender sees
 * exactly who will not be emailed, and why.
 */
export function audienceCounts(people, audience, addedKeys = []) {
  const included = (people || []).filter(p => isIncluded(p, audience, addedKeys))
  const families = included.filter(p => p.source === 'parent')
  const team = included.filter(p => p.source !== 'parent')
  const emailable = new Map()
  const optedOut = new Map()
  const noEmail = []
  for (const p of included) {
    const k = emailKey(p)
    if (!k) { noEmail.push(p); continue }
    if (p.suppressed) { if (!optedOut.has(k)) optedOut.set(k, p) }
    else if (!emailable.has(k)) emailable.set(k, p)
  }
  return {
    included,
    familyCount: families.length,
    staffCount: team.filter(p => p.source === 'staff').length,
    volunteerCount: team.filter(p => p.source === 'volunteer').length,
    teamCount: team.length,
    emailRecipients: [...emailable.values()],
    willReceive: emailable.size,
    optedOut: [...optedOut.values()],
    optedOutCount: optedOut.size,
    noEmail,
    noEmailCount: noEmail.length,
    // Everyone the message is for, counting a shared inbox once.
    totalPeople: emailable.size + optedOut.size + noEmail.length,
    addedCount: included.filter(p => addedKeys.includes(p.person_key)).length,
  }
}

/** The register picker rows: everyone involved, annotated for the picker. */
export function pickerRows(people, audience, addedKeys = []) {
  return (people || []).map(p => ({
    ...p,
    added: addedKeys.includes(p.person_key),
    alreadyIncluded: !addedKeys.includes(p.person_key) && isIncluded(p, audience, []),
  }))
}

export function recipientLine(person) {
  if (person.source === 'parent') {
    if (!person.has_email) return 'No email on file'
    return person.parent_name ? `Parent/carer: ${person.parent_name}` : 'Parent/carer'
  }
  return person.source === 'volunteer' ? 'Volunteer' : 'Staff'
}

export const REGISTER_STATUS_LABEL = {
  signed_in: 'Signed in',
  expected: 'Expected',
  absent: 'Absent',
  team: 'Team',
}

/** Why a broadcast cannot send yet, or null when it can. */
export function validateBroadcast({ channel, subject, body, counts }) {
  if (!String(body || '').trim()) return 'Write a message first.'
  if (channel === 'email') {
    if (!String(subject || '').trim()) return 'Add a subject for the email.'
    if (!counts || counts.willReceive === 0) {
      return counts?.optedOutCount
        ? 'Everyone in this audience has unsubscribed from email.'
        : 'Nobody in this audience has an email address on file.'
    }
    if (counts.willReceive > MAX_RECIPIENTS) {
      return `That audience has ${counts.willReceive} email addresses — broadcasts are capped at ${MAX_RECIPIENTS} at a time. Narrow the audience and send again.`
    }
  }
  return null
}

/**
 * The email body HTML. The edge function wraps this with the organisation's
 * header, the "From … at …" line, the subject heading and the footer, so
 * this is only the sender's words -- escaped, with **bold** and bare links
 * honoured the same way newsletters honour them.
 */
export function broadcastBodyHtml(body) {
  return String(body || '')
    .split(/\n{2,}/)
    .filter(t => t.trim())
    .map(t => `<p style="margin:0 0 14px;">${inline(t.trim()).replace(/\n/g, '<br />')}</p>`)
    .join('')
}

/**
 * A delivery failure in words a session leader can act on. The raw error
 * ("429: {\"message\":\"Too many requests…\"}") stays in the database for
 * diagnosis; the log shows this instead.
 */
export function plainFailureReason(error) {
  const e = String(error || '')
  if (/^429\b|too many requests|rate limit/i.test(e)) {
    return 'The mail service was busy and turned it away — Retry failed usually fixes this.'
  }
  if (/^5\d\d\b/.test(e)) {
    return 'The mail service had a problem — Retry failed usually fixes this.'
  }
  if (/invalid|not a valid|unprocessable|422/i.test(e)) {
    return 'This email address looks invalid — check it on their record, then retry.'
  }
  if (/no result returned/i.test(e)) {
    return 'The mail service did not confirm this one — Retry failed is safe; anyone already emailed is skipped.'
  }
  return 'It could not be delivered — Retry failed is safe to try.'
}

/**
 * The one-line delivery summary, from the broadcast row's counts. Every
 * recipient is accounted for: emailed + failed + skipped + pending always
 * adds up to recipient_count, so the history line can never quietly drop
 * the failures the way "10 emailed · 12 skipped" dropped 52.
 */
export function broadcastCountsLine(b) {
  if (!b) return ''
  if (b.channel && b.channel !== 'email') return `${b.recipient_count || 0} people`
  const emailed = b.emailed_count || 0
  const failed = b.failed_count || 0
  const skipped = b.skipped_count || 0
  const pending = Math.max(0, (b.recipient_count || 0) - emailed - failed - skipped)
  const parts = [`${emailed} emailed`]
  if (failed) parts.push(`${failed} failed`)
  if (skipped) parts.push(`${skipped} skipped`)
  if (pending) parts.push(`${pending} still to send`)
  return parts.join(' · ')
}

/** How far back the confirm sheet looks for an identical send. The server
 * separately refuses an identical send inside 2 minutes; this wider
 * window is the human-facing "you just sent this" warning. */
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000

/**
 * When a broadcast last actually went out: the latest send activity, so a
 * Retry failed refreshes the duplicate window just like the first send
 * does. last_sent_at is stamped on every dispatch; sent_at is the
 * original send; created_at covers a broadcast still in flight (or one
 * recorded before last_sent_at existed). History keeps showing the
 * original send time -- this is only for "did this just go out?".
 */
export function broadcastLastActivity(r) {
  return r?.last_sent_at || r?.sent_at || r?.created_at || null
}

/**
 * The most recent broadcast identical to the one being confirmed (same
 * audience, channel, subject and body) whose last send activity is
 * inside the warning window, or null. `rows` are recent
 * session_broadcasts for the session.
 */
export function findDuplicateBroadcast(rows, { audience, channel, subject, body }, now = Date.now()) {
  const s = String(subject || '').trim()
  const b = String(body || '').trim()
  return (rows || []).find(r => {
    if (r.audience !== audience || r.channel !== channel) return false
    if (String(r.subject || '').trim() !== s || String(r.body || '').trim() !== b) return false
    const last = broadcastLastActivity(r)
    if (!last) return false
    const age = now - new Date(last).getTime()
    return age >= 0 && age <= DUPLICATE_WINDOW_MS
  }) || null
}

/**
 * The name a delivery-log row shows for one recipient. display_name is
 * resolved when the broadcast is recorded (the child's name for a
 * family, the person's full name for staff and volunteers); the older
 * fields cover rows recorded before it existed. The email address is
 * the last resort, never the first choice for a team member.
 */
export function recipientName(r, fallback = 'Recipient') {
  return r?.display_name || r?.child_name || r?.parent_name || r?.first_name || r?.email || fallback
}

/** "20:33" in Europe/London, for the duplicate warning. */
export function broadcastTimeLabel(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso))
}

/** A faithful preview of the wrapped email, for the composer's Preview tab. */
export function broadcastPreviewHtml({ org, senderName, subject, body }) {
  const primary = org?.primary_color || '#1B9AAA'
  const orgName = esc(org?.name || 'Your organisation')
  const logo = org?.email_logo_url || org?.logo_url
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:24px 0;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
<tr><td style="background:#0F172A;padding:28px 32px;text-align:center;border-top:4px solid ${esc(primary)};">${logo ? `<img src="${esc(logo)}" alt="${orgName}" style="max-height:48px;max-width:160px;object-fit:contain;margin-bottom:8px;" />` : `<div style="font-size:22px;font-weight:900;color:#ffffff;">${orgName}</div>`}<div style="font-size:11px;color:rgba(255,255,255,0.4);margin-top:6px;letter-spacing:1px;text-transform:uppercase;">Powered by LaunchSession</div></td></tr>
<tr><td style="padding:36px 32px;">
<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:0.6px;">${senderName ? `From ${esc(senderName)} at ` : ''}${orgName}</p>
<h1 style="margin:0 0 18px;font-size:21px;font-weight:900;color:#0F172A;">${esc(subject || '')}</h1>
<div style="font-size:15px;color:#334155;line-height:1.7;">${broadcastBodyHtml(body)}</div>
</td></tr>
<tr><td style="padding:0 32px;"><div style="border-top:1px solid #E2E8F0;"></div></td></tr>
<tr><td style="padding:20px 32px 32px;text-align:center;"><p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#0F172A;">Launch<span style="color:${esc(primary)};">Session</span></p><p style="margin:0;font-size:12px;color:#94A3B8;line-height:1.6;">Organisation OS for charities &amp; youth organisations</p><p style="margin:8px 0 0;font-size:11px;color:#94A3B8;">Don't want these? <span style="text-decoration:underline;">Unsubscribe</span>.</p></td></tr>
</table></td></tr></table></body></html>`
}
