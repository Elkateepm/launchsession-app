import { supabase } from './supabase'

// Asks the server to email details checks. The server reads each address
// from the record; the browser only names who.
export async function requestDetailsCheck(childIds) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/send-form-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ type: 'details_check', child_ids: childIds }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'The email could not be sent. Please try again in a minute.')
  return body
}
