export const SENT = 'Sent · Awaiting response'

export function inviteStatus(row) {
  if (row?.invite_email_status === 'failed') return 'Last email failed · Try again'
  if (row?.invite_email_status !== 'sent') return 'Pending · Email unconfirmed'
  const date = row.invite_sent_at && new Date(row.invite_sent_at)
  return date ? SENT + ' · ' + date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }) : SENT
}
