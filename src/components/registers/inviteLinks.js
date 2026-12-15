// Invite to a session: the public young-person sign-up form, linked to one
// session. The link carries the organisation's slug and the session's id and
// nothing else, so no one's details ever travel in a URL.
//
// Used by the register's Invite sheet (InviteSheet.jsx) and the public form
// (children/PublicChildRegistration.jsx).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The sign-up form for one session. `self` makes it the 18-and-over version,
 * filled in by the person themselves rather than a parent (&self=1).
 */
export function signupInviteUrl(origin, slug, sessionId, { self = false } = {}) {
  const base = `${String(origin || '').replace(/\/$/, '')}/register-child/${encodeURIComponent(slug || '')}`
  const params = []
  if (sessionId && UUID.test(sessionId)) params.push(`s=${sessionId}`)
  if (self) params.push('self=1')
  return params.length ? `${base}?${params.join('&')}` : base
}

/** True when the link is the 18-and-over version. */
export function inviteIsSelf(search) {
  try {
    return new URLSearchParams(search || '').get('self') === '1'
  } catch {
    return false
  }
}

/** The session id an invite link carries, or null. */
export function inviteSessionId(search) {
  try {
    const id = new URLSearchParams(search || '').get('s')
    return id && UUID.test(id) ? id.toLowerCase() : null
  } catch {
    return null
  }
}

/** "Thu 10 Dec · 12:00–14:00 · Fulham Hub" */
export function sessionWhen(session) {
  if (!session) return ''
  const day = session.session_date
    ? new Date(`${session.session_date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    : ''
  const start = session.start_time ? String(session.start_time).slice(0, 5) : ''
  const end = session.end_time ? String(session.end_time).slice(0, 5) : ''
  const time = start ? `${start}${end ? `–${end}` : ''}` : ''
  return [day, time, session.location].filter(Boolean).join(' · ')
}

/** What lands in a text, WhatsApp or the device's share sheet. */
export function inviteMessage({ orgName, session, url, self = false }) {
  const when = sessionWhen(session)
  const about = session?.title ? ` for ${session.title}${when ? ` (${when})` : ''}` : ''
  return self
    ? `Hello from ${orgName || 'us'}! Please sign yourself up${about} here: ${url}`
    : `Hello from ${orgName || 'us'}! Please sign your young person up${about} here: ${url}`
}

/**
 * A text message with the invite written. `sms:<number>?&body=` is the form
 * both iPhone and Android read. Null when the number has no digits.
 */
export function smsLink(number, text) {
  const raw = String(number || '').trim()
  const digits = raw.replace(/[^\d+]/g, '')
  if (digits.replace(/\D/g, '').length < 7) return null
  return `sms:${digits}?&body=${encodeURIComponent(text)}`
}

/** Email addresses typed one per line, or with commas or spaces. */
export function parseEmails(text) {
  const all = String(text || '').split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean)
  const valid = [...new Set(all.filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))]
  return { valid, invalid: all.filter(e => !valid.includes(e)) }
}
