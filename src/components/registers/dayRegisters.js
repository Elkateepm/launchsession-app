import { countsBySession, countsFor } from '../../lib/sessionCounts'
import { londonNow } from '../../lib/sessionPhase'

// One card for every session that runs today, 00:00 to 00:00 in London, on
// the Registers page. The page used to show only the session it guessed you
// wanted (pickActiveSession), with the rest behind a drop-down, so an
// organisation running three sessions saw one.
//
// Each card says honestly where its register is:
//   closed    register closed (or the session marked completed)
//   overdue   the session has ended and nobody closed the register
//   open      the register was opened or someone has signed in
//   ready     the session has started, nobody has signed in yet
//   upcoming  the session has not started
// Counts are the register's own rows, counted the one way Home and Sessions
// count them (lib/sessionCounts).

const hhmm = time => (time ? String(time).slice(0, 5) : '')

// Wall-clock London times compared as if UTC, as pickActiveSession does, so
// the device's timezone never moves a session.
function times(session) {
  const start = session.start_time ? new Date(`${session.session_date}T${hhmm(session.start_time)}:00Z`) : null
  let end = session.end_time ? new Date(`${session.session_date}T${hhmm(session.end_time)}:00Z`) : null
  const ok = date => date && !isNaN(date)
  // An end earlier than the start means the session runs past midnight.
  if (ok(start) && ok(end) && end < start) end = new Date(end.getTime() + 24 * 60 * 60 * 1000)
  return { start: ok(start) ? start : null, end: ok(end) ? end : null }
}

/** Where one session's register stands at `now`, with the words a card shows. */
export function registerPhase(session, counts, now = new Date()) {
  const at = new Date(`${londonNow(now)}Z`)
  const { start, end } = times(session)
  if (session.closed_at || session.status === 'completed') return { key: 'closed', label: session.auto_closed_at ? 'Closed automatically' : 'Register closed', action: 'View register' }
  if (end && end <= at) return { key: 'overdue', label: `Ended ${hhmm(session.end_time)} · not closed`, action: 'Close register' }
  if (session.opened_at || (counts && counts.attended > 0)) return { key: 'open', label: 'Register open', action: 'Take attendance' }
  if (!start || start <= at) return { key: 'ready', label: 'Ready to take attendance', action: 'Take attendance' }
  return { key: 'upcoming', label: `Starts ${hhmm(session.start_time)}`, action: 'Open register' }
}

const usable = session => session && !session.archived_at && !session.cancelled_at && !['cancelled', 'draft'].includes(session.status)

/**
 * The day's cards, in running order: earliest start first, sessions with no
 * start time last. `rows` are attendance rows for any of the sessions.
 */
export function dayRegisterCards(sessions, rows, now = new Date()) {
  const counts = countsBySession(rows)
  return (sessions || []).filter(usable)
    .slice()
    .sort((a, b) => (hhmm(a.start_time) || '99:99').localeCompare(hhmm(b.start_time) || '99:99') || String(a.title || '').localeCompare(String(b.title || '')))
    .map(session => {
      const c = countsFor(counts, session.id)
      return { session, counts: c, phase: registerPhase(session, c, now) }
    })
}
