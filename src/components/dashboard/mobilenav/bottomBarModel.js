// The bottom bar's state, worked out in one place.
//
// The bar used to look identical on a quiet day, mid-session and just after
// one ended, so it carried no signal at all. This model turns today's
// sessions into the three moments the bar and the Launch sheet actually
// have — quiet, live, just ended — plus the badge contract:
//
//   red   = a job needing you (Home attention, registers not taken,
//           people still signed in after the end)
//   green = live state only, summarised ("LIVE", then the count), never
//           a list
//
// Sessions arrive enriched from Dashboard's poll: venueName, signedIn
// (still on site), attended, expected, marked, registerTaken, mine
// (staffed on it or leading it), lastOpened. Everything here is pure so
// the ten-sessions-at-once cases can be tested without a phone.

import { sessionPhase, londonNow } from '../../../lib/sessionPhase'

const hhmm = t => (t ? String(t).slice(0, 5) : '')
const minutesBetween = (from, to) => Math.round((Date.parse(`${to}Z`) - Date.parse(`${from}Z`)) / 60000)

const isReal = s => s && s.status !== 'draft' && s.status !== 'cancelled' && !s.cancelled_at

/**
 * Today's sessions sorted into what the bar needs to say about them.
 * `moment` is the sheet's ordering key: live beats just-ended beats quiet,
 * because a register running now outranks wrapping up the last one.
 */
export function classifySessions(sessions = [], now = new Date()) {
  const clock = londonNow(now)
  const today = clock.slice(0, 10)
  const live = []
  const finish = []
  const soon = []
  const endedToday = []

  for (const s of sessions) {
    if (!isReal(s)) continue
    const phase = sessionPhase(s, now)
    if (phase === 'live' && !s.closed_at) {
      live.push(s)
    } else if (phase === 'completed' && s.session_date === today) {
      endedToday.push(s)
      // Ended by the clock, register still open: somebody still has to
      // close it. Only today's — a register left open for days belongs to
      // Follow-up, not to the bar.
      if (!s.closed_at && s.status !== 'completed') finish.push(s)
    } else if (phase === 'upcoming' && s.session_date === today && s.start_time) {
      const until = minutesBetween(clock, `${s.session_date}T${hhmm(s.start_time)}:00`)
      if (until >= 0 && until <= 60) soon.push({ ...s, startsInMinutes: until })
    }
  }

  const byEnd = (a, b) => hhmm(a.end_time).localeCompare(hhmm(b.end_time))
  live.sort(byEnd)
  finish.sort(byEnd)
  soon.sort((a, b) => a.startsInMinutes - b.startsInMinutes)
  endedToday.sort((a, b) => byEnd(b, a))

  // Just ended means the wrap-up is still the job: a register left open, or
  // a session that finished in the last three hours. A session that ended
  // at nine this morning does not make the whole evening "just ended".
  const recentlyEnded = endedToday.find(s => {
    if (!s.end_time) return false
    const ago = minutesBetween(`${s.session_date}T${hhmm(s.end_time)}:00`, clock)
    return ago >= 0 && ago <= 180
  })
  const moment = live.length > 0 ? 'live'
    : (finish.length > 0 || recentlyEnded) ? 'ended'
      : 'quiet'

  return { live, finish, soon, endedToday, recentlyEnded: recentlyEnded || null, moment }
}

/**
 * The badges, per the contract above. Counts cap at 9+ in the renderer,
 * except the green live count, which is a summary and reads as itself
 * ("10" is the point; "9+" would hide exactly what it summarises).
 */
export function badgeState({ attention = 0, live = [], stillSignedIn = 0 } = {}) {
  const notTaken = live.filter(s => !s.registerTaken).length
  return {
    home: attention > 0 ? { tone: 'red', label: String(attention) } : null,
    sessions: live.length > 0
      ? { tone: 'green', label: live.length === 1 ? 'LIVE' : String(live.length) }
      : null,
    registers: (notTaken + stillSignedIn) > 0
      ? { tone: 'red', label: String(notTaken + stillSignedIn) }
      : null,
    registersNotTaken: notTaken,
  }
}

/**
 * Which session the sheet leads with when several are live: one you are
 * staffed on first (the last one you opened among those), then the last
 * one you opened, then the one ending soonest. It is only ever a marked
 * default — at two or more live, writing actions still ask.
 */
export function defaultSession(sessions = []) {
  if (!sessions.length) return null
  const mine = sessions.filter(s => s.mine)
  const pool = mine.length ? mine : sessions
  return pool.find(s => s.lastOpened) || pool[0]
}

/**
 * The picker's groups: your sessions first, the rest grouped by venue so
 * ten live sessions read as three places, not a wall of names. Search
 * matches title and venue.
 */
export function pickerGroups(sessions = [], query = '') {
  const q = query.trim().toLowerCase()
  const matches = sessions.filter(s => !q
    || (s.title || '').toLowerCase().includes(q)
    || (s.venueName || s.location || '').toLowerCase().includes(q))
  const groups = []
  const mine = matches.filter(s => s.mine)
  if (mine.length) groups.push({ label: 'Your sessions', items: mine })
  const byVenue = new Map()
  for (const s of matches) {
    if (s.mine) continue
    const venue = s.venueName || s.location || 'No venue set'
    if (!byVenue.has(venue)) byVenue.set(venue, [])
    byVenue.get(venue).push(s)
  }
  for (const [label, items] of [...byVenue.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    groups.push({ label, items })
  }
  return groups
}

export function venueCount(sessions = []) {
  return new Set(sessions.map(s => s.venueName || s.location || 'No venue set')).size
}

export function signedInTotal(sessions = []) {
  return sessions.reduce((n, s) => n + (s.signedIn || 0), 0)
}

/** "12 min ago" / "2 hours ago" for a session that ended today. */
export function endedAgoLabel(session, now = new Date()) {
  if (!session?.end_time) return 'earlier today'
  const ago = minutesBetween(
    `${session.session_date}T${hhmm(session.end_time)}:00`,
    londonNow(now),
  )
  if (ago <= 1) return 'just now'
  if (ago < 60) return `${ago} min ago`
  const hours = Math.floor(ago / 60)
  return hours === 1 ? 'an hour ago' : `${hours} hours ago`
}

/**
 * The sheet's context strip: names the session(s) the actions below belong
 * to, so nothing writes to a session that was never named on screen.
 */
export function contextStrip({ moment, live = [], context = null, next = null, ended = null, stillSignedIn = 0, terms = {} }, now = new Date()) {
  const word = terms.session || 'session'
  if (moment === 'live') {
    if (live.length === 1 && context) {
      const counts = context.total
        ? `${context.signedIn || 0} of ${context.total} signed in`
        : `${context.signedIn || 0} signed in`
      return {
        title: `Live now: ${context.title || `Untitled ${word}`}`,
        sub: [context.venueName || context.location, counts].filter(Boolean).join(' · '),
        canChange: false,
      }
    }
    const venues = venueCount(live)
    const mine = live.filter(s => s.mine)
    return {
      title: `${live.length} ${terms.sessions || 'sessions'} live · ${signedInTotal(live)} signed in`,
      sub: [
        `${venues} venue${venues === 1 ? '' : 's'}`,
        mine.length === 1 ? `you're staffed on ${mine[0].title}` : mine.length > 1 ? `you're staffed on ${mine.length}` : null,
      ].filter(Boolean).join(' · '),
      canChange: true,
    }
  }
  if (moment === 'ended' && ended) {
    return {
      title: `${ended.title || `Untitled ${word}`} ended ${endedAgoLabel(ended, now)}`,
      sub: stillSignedIn > 0
        ? `${stillSignedIn} still signed in · review not done yet`
        : 'Review not done yet',
      canChange: false,
    }
  }
  return {
    title: `No ${word} live`,
    sub: next
      ? `Next: ${next.title || `Untitled ${word}`}${next.start_time ? ` ${hhmm(next.start_time)}` : ''}${(next.venueName || next.location) ? ` · ${next.venueName || next.location}` : ''}`
      : `Nothing else on today`,
    canChange: false,
  }
}
