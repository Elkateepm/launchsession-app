// An account or token must exist before we can email its link. Neither is
// evidence that the mail service accepted the message.
export async function sendInviteEmail(client, body) {
  try {
    const { data, error } = await client.functions.invoke('send-invite-email', { body })
    return !error && !data?.error && data?.success === true
  } catch {
    return false
  }
}

export class InviteReceiptError extends Error {}

export async function deliverInvite(client, orgId, table, id, body) {
  const sent = await sendInviteEmail(client, body)
  const patch = sent
    ? { invite_email_status: 'sent', invite_sent_at: new Date().toISOString() }
    : { invite_email_status: 'failed' }
  const pending = table === 'user_profiles' ? 'pending_invite' : 'pending'
  try {
    const { error } = await client.from(table).update(patch)
      .eq('org_id', orgId).eq('id', id).eq('status', pending)
    if (error) throw error
  } catch {
    throw new InviteReceiptError(sent
      ? 'Email sent, but the status could not be saved. Check before resending.'
      : 'The email failed and its status could not be saved.')
  }
  return sent
}
