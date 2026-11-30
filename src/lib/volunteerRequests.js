// Volunteers asking to help at a session (session_volunteer_requests, status
// 'requested'), for every place staff should notice them: Volunteers, Home and
// the side bar. Before this the only sign was a strip on the session's own
// card in Sessions, which nobody saw unless they scrolled to that session.
//
// Only requests for sessions still to come count. An unanswered ask for last
// Saturday is not something anyone can act on, and leaving it in would keep a
// badge lit for ever.

const timeOf = s => String(s?.start_time || '')

/** Open requests with their session attached, soonest session first. */
export function openRequests(requests = [], sessionsById = {}, today) {
  return (requests || [])
    .map(r => ({ ...r, session: sessionsById[r.session_id] }))
    .filter(r => r.session && r.session.session_date >= today
      && !r.session.cancelled_at && r.session.status !== 'cancelled' && !r.session.archived_at)
    .sort((a, b) => a.session.session_date.localeCompare(b.session.session_date)
      || timeOf(a.session).localeCompare(timeOf(b.session))
      || String(a.created_at || '').localeCompare(String(b.created_at || '')))
}

/** Whole days from today (Europe/London date string) to a session date. */
export function daysUntil(date, today) {
  const ms = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)
  return Math.round(ms / 86400000)
}

/** 'soon' when someone is waiting on a session in the next two days. */
export function requestUrgency(open, today) {
  if (!open.length) return null
  return open.some(r => daysUntil(r.session.session_date, today) <= 2) ? 'soon' : 'later'
}

export const volunteerName = (names, userId) => names?.[userId] || 'A volunteer'

/** One line for Home: who, or how many. */
export function requestHeadline(open, names = {}) {
  if (!open.length) return ''
  if (open.length === 1) return `${volunteerName(names, open[0].user_id)} wants to help`
  const people = new Set(open.map(r => r.user_id)).size
  return people === 1
    ? `${volunteerName(names, open[0].user_id)} wants to help at ${open.length} sessions`
    : `${open.length} requests from volunteers to help`
}

/** Short session label: "Sat 5 Dec, 3pm". */
export function sessionWhen(session) {
  if (!session?.session_date) return ''
  const d = new Date(`${session.session_date}T12:00:00Z`)
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' })
  const [h, m] = timeOf(session).split(':').map(Number)
  if (!Number.isFinite(h)) return day
  const hour = h % 12 || 12
  return `${day}, ${hour}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`
}

/** The detail line for Home: the soonest one, and how many more. */
export function requestDetail(open) {
  if (!open.length) return ''
  const first = open[0]
  const more = open.length - 1
  return `First: "${first.session.title || 'a session'}" on ${sessionWhen(first.session)}.${more ? ` ${more} more after that.` : ''} Accept or decline so they know.`
}
