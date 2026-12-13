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
  shared: 4,
  sent: 5,
}

/**
 * A problem is a failure and nothing else (Moe's call, 13 Dec 2026).
 * Skipped means we never sent it -- usually no email on file -- and
 * counting it as a problem is what put "2 Problems needing attention"
 * over two delivered emails in his screenshot. Skipped stays visible
 * with its reason; it just never wears the problem label.
 */
export function isProblemStatus(status) {
  return status === 'failed'
}

export function isSkippedStatus(status) {
  return status === 'skipped_no_email' || status === 'skipped_opted_out'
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
    case 'sent': return 'Delivered'
    // A WhatsApp share only proves the link was opened on a staff device --
    // calling it delivered would overstate what the log knows.
    case 'shared': return channel === 'copy' ? 'Copied' : 'Shared on WhatsApp'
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
export function buildRecipientsCsv(recipients, { channel, canSeeContacts, nameOf, orgName = '', message = '', session = '', sentAt = '' } = {}) {
  const header = ['Organisation', 'Message', 'Session', 'Sent', 'Recipient', 'Channel', 'Status', 'Reason', 'Time', 'Contact']
  const lines = [header.join(',')]
  for (const r of sortRecipientsProblemsFirst(recipients)) {
    lines.push([
      csvCell(orgName),
      csvCell(message),
      csvCell(session),
      csvCell(sentAt),
      csvCell(nameOf ? nameOf(r) : (r.display_name || r.child_name || r.parent_name || '')),
      csvCell(channel === 'whatsapp' ? 'WhatsApp' : channel === 'copy' ? 'Copied' : 'Email'),
      csvCell(recipientStatusLabel(r, channel)),
      csvCell(recipientProblemReason(r)),
      csvCell(r.sent_at || ''),
      csvCell(contactLine(r, canSeeContacts)),
    ].join(','))
  }
  return lines.join('\n')
}

/** One row per message in the filtered log, counts reconciling per row. */
export function buildLogCsv(entries, { orgName = '' } = {}) {
  const header = ['Organisation', 'Message', 'Kind', 'Session or person', 'Channel', 'Sent', 'Sent by', 'Recipients', 'Delivered', 'Failed', 'Skipped', 'Shared', 'Still to send']
  const lines = [header.join(',')]
  for (const e of entries || []) {
    lines.push([
      csvCell(orgName), csvCell(e.subject), csvCell(e.kind), csvCell(e.context || ''),
      csvCell(e.channel === 'whatsapp' ? 'WhatsApp' : e.channel === 'copy' ? 'Copied' : 'Email'),
      csvCell(e.at || ''), csvCell(e.senderName || ''),
      e.recipientCount || 0, e.deliveredCount || 0, e.failedCount || 0,
      e.skippedCount || 0, e.sharedCount || 0, e.pendingCount || 0,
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

/**
 * The five buckets every recipient lands in exactly once. This is the
 * reconciliation invariant the whole screen is built on:
 * recipients = delivered + failed + skipped + shared + still to send,
 * in the summary, the row line, the detail and the CSV alike.
 */
export function emptyCounts() {
  return { recipients: 0, delivered: 0, failed: 0, skipped: 0, shared: 0, pending: 0 }
}

export function countsOf(entry) {
  if (!entry) return emptyCounts()
  return {
    recipients: entry.recipientCount || 0,
    delivered: entry.deliveredCount || 0,
    failed: entry.failedCount || 0,
    skipped: entry.skippedCount || 0,
    shared: entry.sharedCount || 0,
    pending: entry.pendingCount || 0,
  }
}

export function sumCounts(entries) {
  const total = emptyCounts()
  for (const e of entries || []) {
    const c = countsOf(e)
    for (const k of Object.keys(total)) total[k] += c[k]
  }
  return total
}

/** Counts straight from recipient rows, for the detail sheet. */
export function recipientCounts(recipients) {
  const counts = emptyCounts()
  for (const r of recipients || []) {
    counts.recipients += 1
    if (r.status === 'sent') counts.delivered += 1
    else if (r.status === 'failed') counts.failed += 1
    else if (isSkippedStatus(r.status)) counts.skipped += 1
    else if (r.status === 'shared') counts.shared += 1
    else counts.pending += 1
  }
  return counts
}

/** "4 recipients = 2 delivered + 0 failed + 2 skipped" (+ shared/pending when present). */
export function countsEquation(counts) {
  const parts = [
    `${counts.delivered} delivered`,
    `${counts.failed} failed`,
    `${counts.skipped} skipped`,
  ]
  if (counts.shared) parts.push(`${counts.shared} shared`)
  if (counts.pending) parts.push(`${counts.pending} still to send`)
  return `${counts.recipients} ${counts.recipients === 1 ? 'recipient' : 'recipients'} = ${parts.join(' + ')}`
}

/**
 * The commonest failure reason among rows, in plain English, plus whether
 * it smells like a sending-domain rejection -- the one cause where a
 * blind resend just fails again, so the confirm asks for the fix first.
 */
export function dominantFailure(recipients) {
  const failed = (recipients || []).filter(r => r.status === 'failed')
  if (!failed.length) return null
  const byReason = new Map()
  for (const r of failed) {
    const reason = plainFailureReason(r.error)
    byReason.set(reason, (byReason.get(reason) || 0) + 1)
  }
  const [reason, count] = [...byReason.entries()].sort((a, b) => b[1] - a[1])[0]
  const domain = failed.some(r => /domain|dkim|spf|dmarc|not verified|unverified/i.test(String(r.error || '')))
  const mailbox = failed.some(r => /mailbox|quota|full|550|bounce/i.test(String(r.error || '')))
  return { reason, count, total: failed.length, domain, mailbox }
}

/** The commonest skip reason, short form for the row line. */
export function dominantSkipReason(recipients) {
  const skipped = (recipients || []).filter(r => isSkippedStatus(r.status))
  if (!skipped.length) return ''
  const noEmail = skipped.filter(r => r.status === 'skipped_no_email').length
  if (noEmail === skipped.length) return 'no email on file'
  if (noEmail === 0) return 'unsubscribed'
  return noEmail >= skipped.length - noEmail ? 'mostly no email on file' : 'mostly unsubscribed'
}

/**
 * Per-broadcast delivery facts from the recipient rows already loaded for
 * search: exact bucket counts and the dominant reasons, so a row can say
 * "2 skipped — no email on file" without opening the detail.
 */
export function buildRecipientFactsById(recipients) {
  const byId = new Map()
  for (const r of recipients || []) {
    if (!r?.broadcast_id) continue
    if (!byId.has(r.broadcast_id)) byId.set(r.broadcast_id, [])
    byId.get(r.broadcast_id).push(r)
  }
  const facts = new Map()
  for (const [id, rows] of byId) {
    facts.set(id, {
      counts: recipientCounts(rows),
      failure: dominantFailure(rows),
      skipReason: dominantSkipReason(rows),
    })
  }
  return facts
}

/** One list entry per sent message, whichever table it came from. */
export function toLogEntries({ broadcasts = [], birthdays = [], sessionsById = {}, childrenById = {}, senderNames = {}, orgName = '', primaryColor = '', recipientSearchById = null, recipientFactsById = null }) {
  const entries = []
  for (const b of broadcasts) {
    const session = sessionsById[b.session_id] || {}
    const recipientSearch = recipientSearchById?.get(b.id) || {}
    const facts = recipientFactsById?.get(b.id) || null
    const channel = b.channel || 'email'
    // Counts come from the recipient rows when they are loaded (exact,
    // with reasons); otherwise from the broadcast row's own totals,
    // which the server recomputes from those same rows after every send.
    let delivered = 0, failed = 0, skipped = 0, shared = 0, pending = 0
    const recipients = b.recipient_count || 0
    if (facts && facts.counts.recipients === recipients && recipients > 0) {
      ;({ delivered, failed, skipped, shared, pending } = facts.counts)
    } else if (channel === 'email') {
      delivered = b.emailed_count || 0
      failed = b.failed_count || 0
      skipped = b.skipped_count || 0
      pending = Math.max(0, recipients - delivered - failed - skipped)
    } else {
      skipped = b.skipped_count || 0
      shared = Math.max(0, recipients - skipped)
    }
    entries.push({
      id: `broadcast:${b.id}`,
      kind: 'broadcast',
      broadcastId: b.id,
      subject: b.subject || 'Broadcast',
      context: session.title || '',
      sessionTitle: session.title || '',
      sessionDate: session.session_date || '',
      channel,
      audience: b.audience || '',
      status: b.status || '',
      at: b.last_sent_at || b.sent_at || b.created_at,
      senderName: senderNames[b.sender_id] || '',
      body: b.body || '',
      recipientCount: recipients,
      deliveredCount: delivered,
      emailedCount: delivered,
      failedCount: failed,
      skippedCount: skipped,
      sharedCount: shared,
      pendingCount: pending,
      // Problems are failures only. Skipped is explained, never counted.
      problems: failed,
      failure: facts?.failure || null,
      skipReason: facts?.skipReason || '',
      searchText: [b.subject, session.title, senderNames[b.sender_id]].filter(Boolean).join(' ').toLowerCase(),
      recipientNamesText: recipientSearch.names || '',
      recipientEmailsText: recipientSearch.emails || '',
    })
  }
  for (const row of birthdays) {
    const child = childrenById[row.child_id] || {}
    const childName = [child.first_name, child.last_name].filter(Boolean).join(' ')
    const contents = birthdayContents({ row, child, orgName, primaryColor })
    const channel = row.channel || 'email'
    const delivered = row.status === 'sent' ? 1 : 0
    const shared = row.status === 'shared' ? 1 : 0
    const pending = row.status === 'sending' || row.status === 'pending' ? 1 : 0
    const failed = delivered || shared || pending ? 0 : 1
    entries.push({
      id: `birthday:${row.id}`,
      kind: 'birthday',
      birthdayId: row.id,
      subject: contents.subject || `Birthday wish for ${childName || 'a young person'}`,
      context: childName,
      childName,
      channel,
      recipientKind: row.recipient || 'parent',
      status: row.status || '',
      at: row.sent_at || row.created_at,
      senderName: row.sent_by_name || '',
      body: contents.body,
      rebuilt: true,
      recipientCount: 1,
      deliveredCount: delivered,
      emailedCount: channel === 'email' ? delivered : 0,
      failedCount: failed,
      skippedCount: 0,
      sharedCount: shared,
      pendingCount: pending,
      problems: failed,
      failure: null,
      skipReason: '',
      child,
      row,
      searchText: [contents.subject, childName, child.parent_name, row.sent_by_name].filter(Boolean).join(' ').toLowerCase(),
      recipientNamesText: [childName, child.parent_name].filter(Boolean).join(' ').toLowerCase(),
      recipientEmailsText: [child.parent_email, child.young_person_email].filter(Boolean).join(' ').toLowerCase(),
    })
  }
  return entries.sort((a, b) => new Date(b.at) - new Date(a.at))
}

export function filterEntries(entries, { kind = 'all', status = 'all', channel = 'all', days = null, search = '', recipientMatchIds = null, canSeeContacts = false, now = new Date() } = {}) {
  const q = String(search || '').trim().toLowerCase()
  const cutoff = days ? new Date(now).getTime() - days * 86400000 : null
  return (entries || []).filter(entry => {
    if (kind !== 'all' && entry.kind !== kind) return false
    if (channel !== 'all' && entry.channel !== channel) return false
    if (cutoff !== null && new Date(entry.at).getTime() < cutoff) return false
    if (status === 'needs_action' || status === 'problems') { if (!(entry.failedCount > 0)) return false }
    else if (status === 'delivered') { if (!(entry.deliveredCount > 0 && entry.failedCount === 0)) return false }
    else if (status === 'skipped') { if (!(entry.skippedCount > 0)) return false }
    else if (status === 'shared') { if (!(entry.sharedCount > 0)) return false }
    if (!q) return true
    if (entry.searchText.includes(q)) return true
    // Recipient names come from the search index built at load time, so a
    // parent's name finds their broadcast without opening its delivery log.
    if ((entry.recipientNamesText || '').includes(q)) return true
    // Email matching follows the same permission as seeing the address: a
    // viewer who only ever sees "j•••@example.org" must not be able to
    // confirm a full address by searching for it.
    if (canSeeContacts && (entry.recipientEmailsText || '').includes(q)) return true
    return !!(recipientMatchIds && entry.broadcastId && recipientMatchIds.has(entry.broadcastId))
  })
}

/**
 * Header numbers for a set of entries. The caller decides the window;
 * counts are sums of the same buckets the rows show, so the summary can
 * never disagree with the list beneath it.
 */
export function summariseEntries(entries) {
  const counts = sumCounts(entries)
  return {
    messages: (entries || []).length,
    ...counts,
    emailsDelivered: counts.delivered,
    whatsappShares: counts.shared,
    problems: counts.failed,
  }
}

/**
 * The row's status chip. Green is reserved for "everyone got it": any
 * failure turns the chip amber or red with the count in it, so a mass
 * failure can never hide behind a delivered-looking row again.
 */
export function entryChip(entry) {
  if (!entry) return { label: '', tone: 'grey' }
  const { delivered, failed, skipped, shared, pending, recipients } = countsOf(entry)
  if (failed > 0) {
    return {
      label: `${failed} failed`,
      tone: failed >= delivered ? 'red' : 'amber',
    }
  }
  if (pending > 0) return { label: 'Still sending', tone: 'amber' }
  if (delivered > 0 && shared > 0) return { label: 'Both channels', tone: 'blue' }
  if (delivered > 0 && skipped === 0) return { label: 'Delivered', tone: 'green' }
  if (shared > 0 && skipped === 0) return { label: entry.channel === 'copy' ? 'Copied' : 'Shared', tone: 'blue' }
  if (skipped > 0) return { label: `${skipped} skipped`, tone: 'grey' }
  if (recipients === 0) return { label: 'No recipients', tone: 'grey' }
  return { label: 'Sent', tone: 'grey' }
}

/** Colour-coded delivery line segments for a row: [{ text, tone }]. */
export function deliverySegments(entry) {
  if (!entry) return []
  const { delivered, failed, skipped, shared, pending } = countsOf(entry)
  const segments = []
  if (delivered) segments.push({ text: `${delivered} delivered`, tone: 'green' })
  if (failed) segments.push({ text: `${failed} failed`, tone: 'red' })
  if (shared) segments.push({ text: entry.channel === 'copy' ? `${shared} copied` : `${shared} shared on WhatsApp`, tone: 'blue' })
  if (skipped) {
    segments.push({
      text: `${skipped} skipped${entry.skipReason ? ` — ${entry.skipReason}` : ''}`,
      tone: 'grey',
    })
  }
  if (pending) segments.push({ text: `${pending} still to send`, tone: 'amber' })
  if (!segments.length) segments.push({ text: 'No recipients recorded', tone: 'grey' })
  return segments
}

export function deliverySummary(entry) {
  return deliverySegments(entry).map(s => s.text).join(' · ')
}

/**
 * Detail-sheet recipient filtering: status pill plus search. Email search
 * follows the same contact-visibility rule as the list.
 */
export function filterRecipients(recipients, { status = 'all', search = '', canSeeContacts = false, nameOf = null } = {}) {
  const q = String(search || '').trim().toLowerCase()
  return sortRecipientsProblemsFirst(recipients || []).filter(r => {
    if (status === 'failed' && r.status !== 'failed') return false
    if (status === 'skipped' && !isSkippedStatus(r.status)) return false
    if (status === 'shared' && r.status !== 'shared') return false
    if (status === 'delivered' && r.status !== 'sent') return false
    if (status === 'pending' && r.status !== 'pending') return false
    if (!q) return true
    const name = nameOf ? nameOf(r) : (r.display_name || r.child_name || r.parent_name || '')
    if (String(name).toLowerCase().includes(q)) return true
    if ([r.parent_name, r.child_name, r.first_name].some(n => n && String(n).toLowerCase().includes(q))) return true
    if (canSeeContacts && r.email && String(r.email).toLowerCase().includes(q)) return true
    return false
  })
}

/**
 * Who a resend may touch: failed, and pending nobody has claimed (the
 * server re-checks claims itself; this is only for naming the count in
 * the confirm). Delivered, skipped and shared are never re-contacted.
 */
export function resendTargets(recipients) {
  return (recipients || []).filter(r => r.status === 'failed' || r.status === 'pending')
}
