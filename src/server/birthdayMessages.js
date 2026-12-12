// Birthday claims are per recipient and per channel. The parent or carer
// and — for a young person turning 13 or older — the young person directly
// may each be wished by email, by WhatsApp, or both, while the database
// unique key still prevents any one of those four being claimed twice by
// two members of staff.

import {
  BIRTHDAY_RECIPIENTS,
  birthdayRecipientContacts,
  canWishNow,
  canMessageYoungPersonDirectly,
  nextBirthday,
} from '../lib/birthdayEmail.js'

/** The recipient a request asked for: 'parent' unless it named a valid kind. */
export function parseBirthdayRecipient(value) {
  if (value === undefined || value === null || value === '') return 'parent'
  return BIRTHDAY_RECIPIENTS.includes(value) ? value : null
}

/**
 * Resolve one birthday send from the child's own record: which birthday,
 * whether it may be wished today, whether a direct wish is allowed, and
 * the contact detail for the chosen channel. The request never carries an
 * address or number, so this is the only place they come from.
 */
export function resolveBirthdayRecipient(child, { recipient = 'parent', channel, today } = {}) {
  const kind = parseBirthdayRecipient(recipient)
  if (!kind) return { ok: false, status: 400, error: 'Unknown birthday recipient.' }
  if (!['email', 'whatsapp'].includes(channel)) {
    return { ok: false, status: 400, error: 'Unknown birthday channel.' }
  }

  const birthday = nextBirthday(child?.date_of_birth, today)
  if (!birthday || !canWishNow(child?.date_of_birth, today)) {
    return {
      ok: false,
      status: 400,
      error: channel === 'email'
        ? 'Birthday emails can be sent in the week of the birthday.'
        : 'Birthday messages can be sent in the week of the birthday.',
    }
  }

  if (kind === 'young_person' && !canMessageYoungPersonDirectly(child, today)) {
    return {
      ok: false,
      status: 400,
      error: 'Direct birthday messages are for young people turning 13 or older.',
    }
  }

  const contacts = birthdayRecipientContacts(child, kind)
  if (channel === 'email' && !contacts.email) {
    return {
      ok: false,
      status: 400,
      error: kind === 'young_person'
        ? 'There is no email address on file for this young person.'
        : 'There is no parent or carer email on file.',
    }
  }
  if (channel === 'whatsapp' && !contacts.whatsapp) {
    return {
      ok: false,
      status: 400,
      error: kind === 'young_person'
        ? 'There is no mobile on file for this young person for WhatsApp.'
        : 'There is no parent or carer mobile on file for WhatsApp.',
    }
  }

  return { ok: true, recipient: kind, channel, birthday, contacts }
}

/** The row that claims one (recipient, channel) pair for one birthday. */
export function birthdayClaimRow({ orgId, childId, birthday, channel, recipient = 'parent', status, sentAt = null, sentBy, sentByName }) {
  return {
    org_id: orgId,
    child_id: childId,
    birthday_year: birthday.year,
    birthday_date: birthday.date,
    channel,
    recipient,
    status,
    sent_at: sentAt,
    sent_by: sentBy,
    sent_by_name: sentByName || null,
  }
}

export async function claimBirthdayChannel(adminClient, claim) {
  const { data: row, error } = await adminClient
    .from('birthday_emails')
    .insert(birthdayClaimRow(claim))
    .select('id')
    .single()

  if (!error) return { claim: row }
  if (error.code !== '23505') return { error }

  const { data: prior } = await adminClient.from('birthday_emails')
    .select('channel, recipient, status, sent_at, sent_by_name')
    .eq('child_id', claim.childId)
    .eq('birthday_year', claim.birthday.year)
    .eq('channel', claim.channel)
    .eq('recipient', claim.recipient || 'parent')
    .maybeSingle()

  return { already: true, prior: prior || null }
}

export function birthdayAlreadyError(channel, recipient = 'parent') {
  if (recipient === 'young_person') {
    return channel === 'whatsapp'
      ? 'A birthday WhatsApp has already been opened for this young person.'
      : 'A birthday email has already gone directly to this young person.'
  }
  return channel === 'whatsapp'
    ? 'A birthday WhatsApp has already been opened for this family.'
    : 'A birthday email has already gone to this family.'
}
