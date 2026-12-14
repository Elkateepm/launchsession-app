// Home's "Post session review": session- and time-aware.
//
// One rule drives every count on the card, so the headline, the ring and
// the list can never disagree (the old card said "5 waiting" beside
// "Needs reflection · 0" because questionnaire-pending counted as waiting
// while reflected sessions were listed as waiting too):
//
//   waiting = the session has ended AND its reflection is still due
//             AND this person has not snoozed it.
//
// Reflected, closed-out and no-reflection-needed sessions are Done.
// A live session is shown locked and counted nowhere until it ends.
// Waiting sessions sort freshest first and group by how long ago they
// ended; age colour fades with age instead of turning red. At 14 days a
// waiting session leaves Home (quietly archived, still in All reviews).
//
// Rules here, the card in HomeWidgets.jsx.

import { sessionPhase, londonDate } from '../../lib/sessionPhase'
import { sessionEndsAt, londonInstant } from '../../lib/volunteerHours'
import { displayTitle } from '../../lib/sessionForm'
import { reflectionMarkedDone } from '../../lib/reflectionsDone'

export const REVIEW_WINDOW_DAYS = 14
export const REVIEW_LIMIT = 50
export const JUST_FINISHED_MINUTES = 120
export const CLOSE_OUT_DAYS = 3

const minusDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

const endMs = s => {
  const ends = sessionEndsAt(s)
  return ends ? ends.getTime() : null
}

/** Which recency group an ended session sits in, by London calendar day. */
export function reviewBucket(session, now = new Date()) {
  const ends = endMs(session)
  if (ends == null) return 'older'
  const minutes = Math.floor((now.getTime() - ends) / 60000)
  if (minutes < JUST_FINISHED_MINUTES) return 'justFinished'
  const today = londonDate(now)
  const endDay = londonDate(new Date(ends))
  if (endDay === today) return 'earlierToday'
  if (endDay === minusDays(today, 1)) return 'yesterday'
  return 'older'
}

export const REVIEW_GROUPS = [
  { key: 'justFinished', label: 'Just finished', hint: "while it's fresh" },
  { key: 'earlierToday', label: 'Earlier today', hint: 'still same-day' },
  { key: 'yesterday', label: 'Yesterday', hint: 'freshest first' },
  { key: 'older', label: 'Older sessions', hint: 'faded, not flagged' },
]

/**
 * Plain-English age for an ended session: "Ended 36 min ago", "Ended
 * 6 hrs ago", "Yesterday afternoon", "7 days ago". Never a red badge.
 */
export function reviewAgeText(session, now = new Date()) {
  const ends = endMs(session)
  if (ends == null) return ''
  const minutes = Math.max(0, Math.floor((now.getTime() - ends) / 60000))
  if (minutes < 2) return 'Just ended'
  if (minutes < 60) return `Ended ${minutes} min ago`
  const bucket = reviewBucket(session, now)
  if (bucket === 'justFinished' || bucket === 'earlierToday') {
    const hrs = Math.round(minutes / 60)
    return `Ended ${hrs} ${hrs === 1 ? 'hr' : 'hrs'} ago`
  }
  if (bucket === 'yesterday') {
    const hour = Number(String(session.end_time || '12:00').slice(0, 2))
    const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
    return `Yesterday ${part}`
  }
  const days = reviewAgeDays(session.session_date, londonDate(now))
  return days <= 1 ? 'Yesterday' : `${days} days ago`
}

/**
 * Ended sessions from the last two weeks, each classified once:
 * waiting / snoozed / done. `snoozes` maps session id to this person's
 * snoozed-until instant (ISO string or Date); a snooze in the past has
 * expired and the session is waiting again. `attendance` maps session id
 * to { attended, total, stillIn }; `leadNames` maps session id to the
 * lead's display name. Both are context for the card, never counts.
 */
export function postSessionReviewItems(sessions = [], { reflections = [], asked = {}, replies = {}, snoozes = {}, attendance = {}, leadNames = {}, today, now = new Date(), days = REVIEW_WINDOW_DAYS, limit = REVIEW_LIMIT } = {}) {
  if (!today) return []
  const from = minusDays(today, days)
  const reflected = new Set(reflections.map(r => r.session_id))
  const items = sessions
    .filter(s => s.session_date && s.session_date >= from && s.session_date <= today && sessionPhase(s, now) === 'completed')
    .map(s => {
      const hasReflection = reflected.has(s.id)
      const closedOut = !hasReflection && reflectionMarkedDone(s)
      const reflectionDue = !hasReflection && s.reflection_required !== false && !closedOut
      const snoozeRaw = snoozes[s.id]
      const snoozedUntil = snoozeRaw ? new Date(snoozeRaw) : null
      const snoozed = reflectionDue && snoozedUntil && snoozedUntil.getTime() > now.getTime()
      const ageDays = reviewAgeDays(s.session_date, today)
      // At 14 days a still-waiting session archives itself off Home.
      const archived = reflectionDue && ageDays >= REVIEW_WINDOW_DAYS
      const waiting = reflectionDue && !snoozed && !archived
      const done = !reflectionDue
      return {
        session: s, hasReflection, closedOut, reflectionDue,
        sent: asked[s.id] || 0, replies: replies[s.id] || 0,
        waiting, snoozed: !!snoozed, snoozedUntil: snoozed ? snoozedUntil : null,
        done, archived, ageDays,
        bucket: reviewBucket(s, now),
        ageText: reviewAgeText(s, now),
        endedAt: endMs(s),
        canCloseOut: waiting && ageDays >= CLOSE_OUT_DAYS,
        attendance: attendance[s.id] || null,
        leadName: leadNames[s.id] || null,
        // Kept for older callers: 1 while the reflection is owed, else 0.
        // The questionnaire no longer makes a session "waiting".
        todo: waiting ? 1 : 0,
      }
    })
    .filter(i => !i.archived)
  const freshest = (a, b) => (b.endedAt || 0) - (a.endedAt || 0)
  const rank = i => (i.waiting ? 0 : i.snoozed ? 1 : 2)
  return items.sort((a, b) => rank(a) - rank(b) || freshest(a, b)).slice(0, limit)
}

/**
 * Every session running right now (orgs run up to ten at once), soonest
 * ending first, for the locked "review opens at" strip. None of them is
 * counted waiting until it ends, however many have just finished beside it.
 */
export function liveReviewSessions(sessions = [], now = new Date()) {
  return sessions
    .filter(s => sessionPhase(s, now) === 'live')
    .sort((a, b) => (endMs(a) || 0) - (endMs(b) || 0))
    .map(s => {
      const ends = endMs(s)
      return { session: s, endsAt: ends, minutesLeft: ends ? Math.max(0, Math.ceil((ends - now.getTime()) / 60000)) : null }
    })
}

/** The next live session to end, or null. */
export function liveReviewSession(sessions = [], now = new Date()) {
  return liveReviewSessions(sessions, now)[0] || null
}

/**
 * Headline counts that reconcile by construction: total is exactly
 * done + waiting + snoozed, and the ring reads done/total.
 */
export function reviewCounts(items = []) {
  const waiting = items.filter(i => i.waiting).length
  const snoozed = items.filter(i => i.snoozed).length
  const done = items.filter(i => i.done).length
  return { waiting, snoozed, done, total: waiting + snoozed + done }
}

/** Waiting items grouped freshest-first, empty groups dropped. */
export function groupReviewItems(items = []) {
  return REVIEW_GROUPS
    .map(g => ({ ...g, items: items.filter(i => i.waiting && i.bucket === g.key) }))
    .filter(g => g.items.length)
}

/**
 * Yesterday's waiting sessions as one catch-up queue, freshest first.
 * The card offers it as a single short job next morning instead of
 * separate nags; Save & next walks this list in order.
 */
export function catchUpQueue(items = []) {
  return items.filter(i => i.waiting && i.bucket === 'yesterday')
}

/** The next waiting session after `sessionId` in queue order, or null. */
export function nextInQueue(items = [], sessionId) {
  const queue = items.filter(i => i.waiting)
  const at = queue.findIndex(i => i.session.id === sessionId)
  return at >= 0 && at + 1 < queue.length ? queue[at + 1] : null
}

/**
 * Snooze choices as real London times: tonight 20:00 (only while that is
 * still ahead), tomorrow 09:00, and next week (same weekday 09:00).
 * Returns [{ key, label, until: Date }].
 */
export function snoozeOptions(now = new Date()) {
  const today = londonDate(now)
  const options = []
  const tonight = londonInstant(today, '20:00:00')
  if (tonight && tonight.getTime() > now.getTime()) options.push({ key: 'tonight', label: 'Tonight 20:00', until: tonight })
  const tomorrow = londonInstant(minusDays(today, -1), '09:00:00')
  if (tomorrow) options.push({ key: 'tomorrow', label: 'Tomorrow 09:00', until: tomorrow })
  const nextWeek = londonInstant(minusDays(today, -7), '09:00:00')
  if (nextWeek) options.push({ key: 'nextWeek', label: 'Next week', until: nextWeek })
  return options
}

/** "Snoozed until tonight at 20:00" / "…tomorrow at 09:00" / "…Mon 09:00". */
export function snoozeLabel(until, now = new Date()) {
  if (!until) return ''
  const d = new Date(until)
  const day = londonDate(d)
  const today = londonDate(now)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
  if (day === today) return `Snoozed until tonight at ${time}`
  if (day === minusDays(today, -1)) return `Snoozed until tomorrow at ${time}`
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short' }).format(d)
  return `Snoozed until ${weekday} at ${time}`
}

/** Reasons a stale session can be closed out without a reflection. */
export const CLOSE_OUT_REASONS = [
  'Went as planned',
  'Nothing to note',
  "Can't recall the details",
  'Covered in team debrief',
]

/** Counts per session from session_forms / form_submissions rows. */
export const countBySession = rows => (rows || []).reduce((m, r) => {
  if (r.session_id) m[r.session_id] = (m[r.session_id] || 0) + 1
  return m
}, {})

/**
 * Search over the Done history (title and venue). The old filter row is
 * gone: waiting is the list, Done collapses and is searched here.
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
 * Age colour fades with age — green while fresh, sky same-day, amber
 * yesterday, grey when older. Never red: a stale reflection is a
 * close-out, not a failure.
 */
export function reviewAgeTone(days) {
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return 'older'
}

/** Full age wording kept for older callers. */
export function reviewAgeLabel(days) {
  if (days <= 0) return 'Today'
  return days === 1 ? '1 day waiting' : `${days} days waiting`
}

/** Header age wording kept for older callers. */
export function reviewAgeHeader(days) {
  if (days <= 0) return 'today'
  return days === 1 ? '1 day' : `${days} days`
}

/** Shortest age wording kept for older callers. */
export function reviewAgeShort(days) {
  if (days <= 0) return 'today'
  return `${days}d`
}
