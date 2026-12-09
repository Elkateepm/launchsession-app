// Home's "Post session review": sessions that have just finished and what is
// still to do for each. The lead reflects, participants get a questionnaire,
// and the session report pulls it together.
//
// Rules here, the card in HomeWidgets.jsx.

import { sessionPhase } from '../../lib/sessionPhase'
import { displayTitle } from '../../lib/sessionForm'
import { reflectionMarkedDone } from '../../lib/reflectionsDone'

export const REVIEW_WINDOW_DAYS = 14
export const REVIEW_LIMIT = 5

const minusDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

/**
 * Finished sessions from the last two weeks, unfinished first, then oldest
 * first: the review is worked through in the order sessions ran, so the
 * longest-waiting one is the one to start on.
 */
export function postSessionReviewItems(sessions = [], { reflections = [], asked = {}, replies = {}, today, now = new Date(), days = REVIEW_WINDOW_DAYS, limit = REVIEW_LIMIT } = {}) {
  if (!today) return []
  const from = minusDays(today, days)
  const reflected = new Set(reflections.map(r => r.session_id))
  return sessions
    .filter(s => s.session_date && s.session_date >= from && s.session_date <= today && sessionPhase(s, now) === 'completed')
    .map(s => {
      const hasReflection = reflected.has(s.id)
      const sent = asked[s.id] || 0
      const answers = replies[s.id] || 0
      const reflectionDue = !hasReflection && s.reflection_required !== false && !reflectionMarkedDone(s)
      return { session: s, hasReflection, reflectionDue, sent, replies: answers, todo: (reflectionDue ? 1 : 0) + (sent ? 0 : 1) }
    })
    .sort((a, b) => (b.todo > 0) - (a.todo > 0)
      || String(a.session.session_date).localeCompare(String(b.session.session_date))
      || String(a.session.start_time || '').localeCompare(String(b.session.start_time || '')))
    .slice(0, limit)
}

/** Counts per session from session_forms / form_submissions rows. */
export const countBySession = rows => (rows || []).reduce((m, r) => {
  if (r.session_id) m[r.session_id] = (m[r.session_id] || 0) + 1
  return m
}, {})

/**
 * The card's filters and search, kept pure so they are tested here. Search
 * matches what the card shows: the displayed title (without a trailing
 * " — Day N" on a recurring session) and the venue.
 */
export function filterReviewItems(items = [], { filter = 'all', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  return items.filter(({ session: s, hasReflection, reflectionDue, sent }) => {
    if (filter === 'reflection' && !reflectionDue) return false
    if (filter === 'reflected' && !hasReflection) return false
    if (filter === 'questionnaire' && sent > 0) return false
    if (!q) return true
    return `${displayTitle(s)} ${(s.location || '')}`.toLowerCase().includes(q)
  })
}

/**
 * Whole days a session has been waiting for its review. Session dates are
 * plain Y-M-D calendar dates, so both ends are read as UTC midnights and
 * the difference is exact — no timezone drift, no daylight-saving wobble.
 * A future date reads as 0: a session cannot have been waiting before it ran.
 */
export function reviewAgeDays(sessionDate, today) {
  const start = dayNumber(sessionDate)
  const end = dayNumber(today)
  if (start == null || end == null) return 0
  return Math.max(0, end - start)
}

function dayNumber(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number)
  if (!y || !m || !d) return null
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}

/**
 * How loudly a waiting age should read on the card: over a week is overdue,
 * three days to a week is drifting, anything fresher is quiet, and a session
 * from today is simply today.
 */
export function reviewAgeTone(days) {
  if (days <= 0) return 'today'
  if (days > 7) return 'overdue'
  if (days >= 3) return 'drifting'
  return 'fresh'
}

/** Full age wording for the hero strip ("15 days waiting"). */
export function reviewAgeLabel(days) {
  if (days <= 0) return 'Today'
  return days === 1 ? '1 day waiting' : `${days} days waiting`
}

/** Header age wording, beside "oldest" ("15 days"). */
export function reviewAgeHeader(days) {
  if (days <= 0) return 'today'
  return days === 1 ? '1 day' : `${days} days`
}

/** Shortest age wording for the compact rows, where width is tight ("15d"). */
export function reviewAgeShort(days) {
  if (days <= 0) return 'today'
  return `${days}d`
}
