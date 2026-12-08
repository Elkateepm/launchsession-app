import { supabase } from '../../lib/supabase'

// The newsletter branch of /api/send-volunteer-broadcast. It lives there
// because the project is at Vercel's function limit (see AGENTS.md).
export async function callNewsletterRoute(body) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/send-volunteer-broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify(body),
  })
  let payload = {}
  try { payload = await res.json() } catch { /* empty body */ }
  if (!res.ok) throw new Error(payload?.error || 'Something went wrong. Nothing was sent.')
  return payload
}

// A big list goes out 500 at a time, one call per batch. Keep calling while
// the route says some are left, with a ceiling so a stuck send cannot loop.
export async function sendAll(newsletterId, { retryFailed = false, onProgress } = {}) {
  let sent = 0, failed = 0, suppressed = 0, remaining = 0
  for (let i = 0; i < 40; i++) {
    const r = await callNewsletterRoute({ newsletterId, ...(retryFailed && i === 0 ? { retryFailed: true } : {}) })
    sent += r.sent || 0
    failed += r.failed || 0
    if (i === 0) suppressed = r.suppressed || 0
    remaining = r.remaining || 0
    if (onProgress) onProgress({ sent, failed, remaining })
    if (!remaining || r.already) break
  }
  return { sent, failed, suppressed, remaining }
}
