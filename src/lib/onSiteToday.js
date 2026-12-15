// "On site" means signed in to a session taking place today — not merely
// "the last mark anyone made was signed_in".
//
// Register auto-close deliberately leaves attendance marks unchanged, so a
// child signed in on Tuesday and never signed out kept a signed_in mark for
// ever, and every screen that read "latest mark = signed_in" showed them as
// on site days later (Livity showed 110 on site with nobody signed in).
// Scoping to today's sessions (Europe/London) keeps the count honest while
// the stuck marks stay visible in their own registers for staff to correct.
import { londonDate } from './sessionPhase'

export function sessionTakesPlaceOn(session, day) {
  if (!session?.session_date || !day) return false
  const end = session.end_date || session.session_date
  return session.session_date <= day && day <= end
}

// The attendance row that puts each child on site today: a signed_in row on
// a session taking place today. Rows carry their session via the PostgREST
// embed (`sessions(session_date, end_date)`); a row without session dates
// cannot prove it is today's, so it never counts. When a child is signed in
// to more than one of today's sessions, the most recent row wins (it is the
// one the On site tab displays and signs out).
export function onSiteAttendanceByChild(attendance = [], day = londonDate()) {
  const map = {}
  for (const a of attendance) {
    if (a?.status !== 'signed_in' || !a.child_id) continue
    if (!sessionTakesPlaceOn(a.sessions, day)) continue
    const prev = map[a.child_id]
    if (!prev || new Date(a.created_at) > new Date(prev.created_at)) map[a.child_id] = a
  }
  return map
}

export function onSiteChildIds(attendance = [], day = londonDate()) {
  return new Set(Object.keys(onSiteAttendanceByChild(attendance, day)))
}
