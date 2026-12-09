import { countsBySession, dayTotals } from '../../lib/sessionCounts'

// Home's "today" numbers: the sum of today's sessions, counted the way the
// Sessions page counts them. Booked = places on registers, arrived = signed
// in or gone home, staff = people on the team, each once.
export function todayOverview(sessions, attendance, staff, today) {
  const t = dayTotals(sessions, countsBySession(attendance), staff, today)
  return { sessions: t.sessions, people: t.booked, arrived: t.attended, absent: t.absent, staff: t.staff }
}

export function monthReflectionCount(sessions, reflections, today) {
  const ids = new Set(sessions.filter(s => !s.cancelled_at && s.session_date >= `${today.slice(0, 7)}-01` && s.session_date <= today && (s.closed_at || s.session_date < today)).map(s => s.id))
  return new Set(reflections.filter(r => ids.has(r.session_id)).map(r => r.session_id)).size
}
