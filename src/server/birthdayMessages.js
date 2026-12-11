// Birthday claims are per channel. Email and WhatsApp may both be used for
// the same birthday, while the database unique key still prevents either
// channel being claimed twice by two members of staff.

export async function claimBirthdayChannel(adminClient, {
  orgId,
  childId,
  birthday,
  channel,
  status,
  sentAt = null,
  sentBy,
  sentByName,
}) {
  const { data: claim, error } = await adminClient.from('birthday_emails').insert({
    org_id: orgId,
    child_id: childId,
    birthday_year: birthday.year,
    birthday_date: birthday.date,
    channel,
    status,
    sent_at: sentAt,
    sent_by: sentBy,
    sent_by_name: sentByName || null,
  }).select('id').single()

  if (!error) return { claim }
  if (error.code !== '23505') return { error }

  const { data: prior } = await adminClient.from('birthday_emails')
    .select('channel, status, sent_at, sent_by_name')
    .eq('child_id', childId)
    .eq('birthday_year', birthday.year)
    .eq('channel', channel)
    .maybeSingle()

  return { already: true, prior: prior || null }
}

export function birthdayAlreadyError(channel) {
  return channel === 'whatsapp'
    ? 'A birthday WhatsApp has already been opened for this family.'
    : 'A birthday email has already gone to this family.'
}
