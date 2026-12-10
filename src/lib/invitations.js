import { supabase } from './supabase'
import { SENT } from './inviteStatus'

export function confirmInvite(org, person, resend = false) {
  const email = person.email.trim()
  const name = (person.full_name || person.name || '').trim()
  const to = name && name !== email ? name + ' (' + email + ')' : email
  const action = resend ? 'Resend' : 'Send'
  const role = person.role || 'registration'
  return window.confirm(`${action} the ${role} invite to ${to} for ${org.name || org.slug || 'your organisation'}?`)
}

export function inviteReceipt(result, email) {
  if (result.existing_user) {
    return email + (result.email_sent ? ' · Account active · Notification sent' : ' · Account active · Notification email failed')
  }
  return email + ' · ' + SENT
}

export async function callInviteApi(body) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/invite-volunteer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session?.access_token },
    body: JSON.stringify(body),
  })
  const result = await res.json().catch(() => ({}))
  if (!res.ok || result.error || !result.success) throw new Error(result.error || 'Could not confirm the result. Check the invite before trying again.')
  if (!result.cancelled && !result.existing_user && result.email_sent !== true) {
    throw new Error('Email unconfirmed. Check the invite before trying again.')
  }
  return result
}
