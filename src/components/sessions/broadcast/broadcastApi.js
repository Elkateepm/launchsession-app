import { supabase } from '../../../lib/supabase'

// The session-broadcast branch of /api/send-volunteer-broadcast. It lives
// there because the project is at Vercel's function limit (see AGENTS.md).
async function postBroadcast(payload) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/send-volunteer-broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify(payload),
  })
  let out = {}
  try { out = await res.json() } catch { /* empty body */ }
  if (!res.ok) throw new Error(out?.error || 'Something went wrong. Nothing was sent.')
  return out
}

export async function sendSessionBroadcast(payload) {
  return postBroadcast({ type: 'session_broadcast', ...payload })
}

/** Re-send to a broadcast's failed recipients only. Anyone already
 * emailed is never mailed again. */
export async function retrySessionBroadcast(broadcastId) {
  return postBroadcast({ type: 'session_broadcast_retry', broadcastId })
}
