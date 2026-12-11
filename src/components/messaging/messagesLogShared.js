// Pure helpers for the Messages log: turning broadcast and birthday rows
// into one list of sent messages, filtering it, sorting delivery logs
// problems-first, masking contact details, and building the CSV export.
// Kept free of React and Supabase so the rules are testable on their own.

import { birthdayEmail, birthdayWhatsApp, ordinal, nextBirthday, londonToday } from '../../lib/birthdayEmail'
import { plainFailureReason } from '../../lib/sessionBroadcast'

export const PAGE_SIZE = 25

// Recipient statuses as stored. Anything not listed sorts with the problems:
// an unknown state must never sink below a confirmed delivery.
export const RECIPIENT_STATUS_ORDER = {
  failed: 0,
  skipped_no_email: 1,
  skipped_opted_out: 2,
  pending: 3,
  sent: 4,
  shared: 4,
}

export function isProblemStatus(status) {
  return status === 'failed' || status === 'skipped_no_email'
}

/** Problems first, then the rest; stable within a band by name. */
export function sortRecipientsProblemsFirst(recipients) {
  return [...(recipients || [])].sort((a, b) => {
    const bandA = RECIPIENT_STATUS_ORDER[a.status] ?? 3
    const bandB = RECIPIENT_STATUS_ORDER[b.status] ?? 3
    if (bandA !== bandB) return bandA - bandB
    return String(a.display_name || a.parent_name || a.child_name || '').localeCompare(
      String(b.display_name || b.parent_name || b.child_name || ''))
  })
}

export function recipientStatusLabel(recipient, channel) {
  switch (recipient?.status) {
    case 'sent': return 'Sent'
    // A WhatsApp share only proves the link was opened on a staff device --
    // calling it delivered would overstate what the log knows.
    case 'shared': return channel === 'copy' ? 'Copied' : 'WhatsApp opened'
    case 'failed': return 'Failed'
    case 'skipped_no_email': return 'No email on file'
    case 'skipped_opted_out': return 'Unsubscribed'
    case 'pending': return 'Still to send'
    default: return recipient?.status || 'Unknown'
  }
}

export function recipientProblemReason(recipient) {
  if (!recipient) return ''
  if (recipient.status === 'failed') return plainFailureReason(recipient.error)
  if (recipient.status === 'skipped_no_email') {
    return recipient.parent_phone
      ? 'No email on file — a phone number is recorded, so WhatsApp may reach them.'
      : 'No email or phone on file — add contact details on their record.'
  }
  if (recipient.status === 'skipped_opted_out') return 'Has unsubscribed from email — reach them another way if it matters.'
  if (recipient.status === 'pending') return 'Still to send — Retry failed on the session broadcast will finish it.'
  return ''
}

/** "j•••@example.org" -- enough to recognise, not enough to copy out. */
export function maskEmail(email) {
  const value = String(email || '').trim()
  const at = value.indexOf('@')
  if (at <= 0) return value ? '•••' : ''
  return `${value[0]}•••${value.slice(at)}`
}

/** "•••321" -- the last three digits only. */
export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  return `•••${digits.slice(-3)}`
}

export function contactLine(recipient, canSeeContacts) {
  const email = recipient?.email || ''
  const phone = recipient?.parent_phone || ''
  const parts = []
  if (email) parts.push(canSeeContacts ? email : maskEmail(email))
  if (phone) parts.push(canSeeContacts ? phone : maskPhone(phone))
  return parts.join(' · ')
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * The recipient log as CSV. Contact details follow the viewer's permission:
 * an export must not become a side door around the masking on screen.
 */
export function buildRecipientsCsv(recipients, { channel, canSeeContacts, nameOf }) {
  const header = ['Name', 'Channel', 'Status', 'Sent at', 'Contact', 'Problem']
  const lines = [header.join(',')]
  for (const r of sortRecipientsProblemsFirst(recipients)) {
    lines.push([
      csvCell(nameOf ? nameOf(r) : (r.display_name || r.child_name || r.parent_name || '')),
      csvCell(channel === 'whatsapp' ? 'WhatsApp' : channel === 'copy' ? 'Copied' : 'Email'),
      csvCell(recipientStatusLabel(r, channel)),
      csvCell(r.sent_at || ''),
      csvCell(contactLine(r, canSeeContacts)),
      csvCell(recipientProblemReason(r)),
    ].join(','))
  }
  return lines.join('\n')
}

/** Strip the birthday email's HTML to the words the family read. */
export function htmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * The words a birthday send carried, rebuilt with the same builders the send
 * used, dated to the send day so "turns 13 on Saturday" reads as it did.
 * Two honest limits, both labelled by the caller: a personal line added at
 * send time is not stored, and without the young person's date of birth
 * (hidden by the database for viewers without personal-details access) the
 * age wording falls back to the template's generic form.
 */
export function birthdayContents({ row, child, orgName, primaryColor }) {
  const sentDay = londonToday(new Date(row.sent_at || row.created_at || Date.now()))
  const direct = row.recipient === 'young_person'
  if (row.channel === 'whatsapp') {
    if (direct) {
      const b = nextBirthday(child?.date_of_birth, sentDay)
      const name = String(child?.first_name || '').trim().split(/\s+/)[0] || 'there'
      const org = String(orgName || '').trim() || 'us'
      const body = b
        ? `Hi ${name}! 🎂 Happy ${ordinal(b.age)} birthday from all of us at ${org} — we hope you have a brilliant day!`
        : `Hi ${name}! 🎂 Happy birthday from all of us at ${org} — we hope you have a brilliant day!`
      return { subject: '', body, rebuilt: true }
    }
    return { subject: '', body: birthdayWhatsApp({ child, orgName, today: sentDay }), rebuilt: true }
  }
  if (direct) {
    const b = nextBirthday(child?.date_of_birth, sentDay)
    const name = String(child?.first_name || '').trim().split(/\s+/)[0] || 'there'
    const org = String(orgName || '').trim() || 'us'
    const subject = `Happy birthday, ${name}! 🎂`
    const body = [
      `Hi ${name},`,
      b
        ? `Happy ${ordinal(b.age)} birthday from all of us at ${org} — we hope you have a brilliant day!`
        : `Happy birthday from all of us at ${org} — we hope you have a brilliant day!`,
      `With best wishes,\nEveryone at ${org}`,
    ].join('\n\n')
    return { subject, body, rebuilt: true }
  }
  const built = birthdayEmail({
    child, orgName, primaryColor, senderName: row.sent_by_name || '', note: '', today: sentDay,
  })
  return { subject: built.subject, body: htmlToText(built.html), rebuilt: true }
}

/**
 * Per-broadcast recipient search text, built once from the recipient rows
 * of the broadcasts currently loaded. Names and emails stay apart because
 * they follow different visibility rules: names are searchable by anyone
 * who can open the log, emails only by viewers who can see personal
 * details. filterEntries enforces that split, so the index stays dumb.
 */
export function buildRecipientSearchIndex(recipients) {
  const slots = new Map()
  for (const r of recipients || []) {
    if (!r?.broadcast_id) continue
    let slot = slots.get(r.broadcast_id)
    if (!slot) { slot = { names: [], emails: [] }; slots.set(r.broadcast_id, slot) }
    for (const name of [r.display_name, r.parent_name, r.child_name, r.first_name]) {
      if (name) slot.names.push(String(name).toLowerCase())
    }
    if (r.email) slot.emails.push(String(r.email).toLowerCase())
  }
  const index = new Map()
  for (const [id, slot] of slots) {
    index.set(id, { names: slot.names.join(' '), emails: slot.emails.join(' ') })
  }
  return index
}

/** One list entry per sent message, whichever table it came from. */
export function toLogEntries({ broadcasts = [], birthdays = [], sessionsById = {}, childrenById = {}, senderNames = {}, orgName = '', primaryColor = '', recipientSearchById = null }) {
  const entries = []
  for (const b of broadcasts) {
    const session = sessionsById[b.session_id] || {}
    const problems = (b.failed_count || 0) + (b.skipped_count || 0)
    const recipientSearch = recipientSearchById?.get(b.id) || {}
    entries.push({
      id: `broadcast:${b.id}`,
      kind: 'broadcast',
      broadcastId: b.id,
      subject: b.subject || 'Broadcast',
      context: session.title || '',
      sessionTitle: session.title || '',
      sessionDate: session.session_date || '',
      channel: b.channel || 'email',
      audience: b.audience || '',
      status: b.status || '',
      at: b.last_sent_at || b.sent_at || b.created_at,
      senderName: senderNames[b.sender_id] || '',
      body: b.body || '',
      recipientCount: b.recipient_count || 0,
      emailedCount: b.emailed_count || 0,
      failedCount: b.failed_count || 0,
      skippedCount: b.skipped_count || 0,
      problems,
      searchText: [b.subject, session.title, senderNames[b.sender_id]].filter(Boolean).join(' ').toLowerCase(),
      recipientNamesText: recipientSearch.names || '',
      recipientEmailsText: recipientSearch.emails || '',
    })
  }
  for (const row of birthdays) {
    const child = childrenById[row.child_id] || {}
    const childName = [child.first_name, child.last_name].filter(Boolean).join(' ')
    const contents = birthdayContents({ row, child, orgName, primaryColor })
    const problem = row.status !== 'sent' && row.status !== 'shared'
    entries.push({
      id: `birthday:${row.id}`,
      kind: 'birthday',
      birthdayId: row.id,
      subject: contents.subject || `Birthday wish for ${childName || 'a young person'}`,
      context: childName,
      childName,
      channel: row.channel || 'email',
      recipientKind: row.recipient || 'parent',
      status: row.status || '',
      at: row.sent_at || row.created_at,
      senderName: row.sent_by_name || '',
      body: contents.body,
      rebuilt: true,
      recipientCount: 1,
      emailedCount: row.channel === 'email' && row.status === 'sent' ? 1 : 0,
      failedCount: problem ? 1 : 0,
      skippedCount: 0,
      problems: problem ? 1 : 0,
      child,
      row,
      searchText: [contents.subject, childName, child.parent_name, row.sent_by_name].filter(Boolean).join(' ').toLowerCase(),
      recipientNamesText: [childName, child.parent_name].filter(Boolean).join(' ').toLowerCase(),
      recipientEmailsText: [child.parent_email, child.young_person_email].filter(Boolean).join(' ').toLowerCase(),
    })
  }
  return entries.sort((a, b) => new Date(b.at) - new Date(a.at))
}

export function filterEntries(entries, { kind = 'all', status = 'all', search = '', recipientMatchIds = null, canSeeContacts = false } = {}) {
  const q = String(search || '').trim().toLowerCase()
  return (entries || []).filter(entry => {
    if (kind !== 'all' && entry.kind !== kind) return false
    if (status === 'problems' && !(entry.problems > 0)) return false
    if (status === 'delivered' && entry.problems > 0) return false
    if (!q) return true
    if (entry.searchText.includes(q)) return true
    // Recipient names come from the search index built at load time, so a
    // parent's name finds their broadcast without opening its delivery log.
    if ((entry.recipientNamesText || '').includes(q)) return true
    // Email matching follows the same permission as seeing the address: a
    // viewer who only ever sees "j•••@example.org" must not be able to
    // confirm a full address by searching for it.
    if (canSeeContacts && (entry.recipientEmailsText || '').includes(q)) return true
    // Legacy path: ids resolved by the caller. The screen now builds the
    // index above instead, but the parameter stays harmless if passed.
    return !!(recipientMatchIds && entry.broadcastId && recipientMatchIds.has(entry.broadcastId))
  })
}

/** Header numbers for the last 30 days, from the same rows the list shows. */
export function summariseEntries(entries, now = new Date()) {
  const cutoff = new Date(now).getTime() - 30 * 86400000
  const recent = (entries || []).filter(e => new Date(e.at).getTime() >= cutoff)
  return {
    messages: recent.length,
    emailsDelivered: recent.reduce((sum, e) => sum + (e.emailedCount || 0), 0),
    whatsappShares: recent.filter(e => e.channel === 'whatsapp').length,
    problems: recent.reduce((sum, e) => sum + (e.problems || 0), 0),
  }
}

export function deliverySummary(entry) {
  if (!entry) return ''
  if (entry.kind === 'birthday') {
    if (entry.channel === 'whatsapp') return entry.status === 'shared' ? 'WhatsApp opened' : 'WhatsApp'
    return entry.status === 'sent' ? 'Emailed' : 'Email'
  }
  if (entry.channel !== 'email') {
    const n = entry.recipientCount || 0
    return entry.channel === 'whatsapp' ? `WhatsApp opened · ${n} ${n === 1 ? 'person' : 'people'}` : `Copied · ${n} ${n === 1 ? 'person' : 'people'}`
  }
  const parts = [`${entry.emailedCount || 0} delivered`]
  if (entry.failedCount) parts.push(`${entry.failedCount} failed`)
  if (entry.skippedCount) parts.push(`${entry.skippedCount} skipped`)
  const pending = Math.max(0, (entry.recipientCount || 0) - (entry.emailedCount || 0) - (entry.failedCount || 0) - (entry.skippedCount || 0))
  if (pending) parts.push(`${pending} still to send`)
  return parts.join(' · ')
}
