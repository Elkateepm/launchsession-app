// The bell's brain: which stored notifications still matter, which ones are
// the same thing said twice, and which need someone to act now. Pure
// functions so the rules are testable without Supabase or React.
//
// A `notifications` row is a snapshot of the moment it was written. The
// live record it is about (a session, its register, its reflection) keeps
// moving, so relevance is judged against that live state, not the row.

import { parseDeepLink } from './deepLink'

const PRIORITY_RANK = { critical: 0, high: 1, normal: 2, low: 3 }

// Events that ask someone to do something. Everything else is news: it
// shows in the list but never inflates the badge.
export const ACTIONABLE_EVENTS = new Set([
  'SAFEGUARDING_ACTION_REQUIRED',
  'SECURITY_ALERT',
  'REGISTER_LEFT_OPEN',
  'REGISTER_INCOMPLETE',
  'SESSION_STARTING_SOON',
  'CHILD_REGISTRATION_SUBMITTED',
  'VOLUNTEER_APPLICATION_SUBMITTED',
  'VOLUNTEER_COVER_REQUIRED',
  'RISK_ASSESSMENT_DUE',
  'CONSENT_EXPIRING',
  'REFLECTION_DUE',
  'NEW_MESSAGE',
])

// Where an event sits in the "needs you" ordering, ahead of its stored
// priority: safeguarding first, then what is happening right now.
const EVENT_RANK = {
  SAFEGUARDING_ACTION_REQUIRED: 0,
  SECURITY_ALERT: 0,
  SESSION_STARTING_SOON: 1,
  REGISTER_LEFT_OPEN: 1,
  REGISTER_INCOMPLETE: 2,
  CHILD_REGISTRATION_SUBMITTED: 2,
  VOLUNTEER_COVER_REQUIRED: 2,
  VOLUNTEER_APPLICATION_SUBMITTED: 3,
  RISK_ASSESSMENT_DUE: 3,
  CONSENT_EXPIRING: 3,
  NEW_MESSAGE: 3,
  REFLECTION_DUE: 4,
}

// News about a session (created, edited, you were added) stops being news
// once the session is over.
const SESSION_NEWS = new Set(['SESSION_CREATED', 'SESSION_EDITED', 'STAFF_ADDED_TO_SESSION'])

export function isActionable(n) {
  if (!n) return false
  if (n.priority === 'critical') return true
  return ACTIONABLE_EVENTS.has(n.event_type)
}

export function sessionIdOf(n) {
  return parseDeepLink(n?.target_url).sessionId
}

// Session ids worth looking up live, from the rows the bell loaded.
export function sessionIdsToCheck(rows) {
  return [...new Set((rows || []).map(sessionIdOf).filter(Boolean))]
}

function sessionMoment(s, timeKey) {
  if (!s?.session_date) return null
  const t = String(s[timeKey] || '').slice(0, 5)
  if (!/^\d{2}:\d{2}$/.test(t)) return null
  const d = new Date(`${s.session_date}T${t}:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

// Has this notification's moment passed? `live` carries what was fetched:
//   { sessions: Map(id -> row), reflected: Set(sessionId) }
// A session we could not see (not fetched, RLS, deleted) is "don't know",
// never stale: hiding a live alert is worse than showing an old one.
export function staleReason(n, live, now = new Date()) {
  const sessionId = sessionIdOf(n)
  if (!sessionId || !live?.sessions) return null
  const s = live.sessions.get(sessionId)
  if (!s) return null
  const type = n.event_type

  if (s.cancelled_at && type !== 'SESSION_CANCELLED') return 'cancelled'

  if (type === 'SESSION_STARTING_SOON') {
    if (s.closed_at) return 'finished'
    const start = sessionMoment(s, 'start_time')
    if (start && now >= start) return 'started'
    return null
  }
  if (type === 'REGISTER_LEFT_OPEN') return s.closed_at ? 'register_closed' : null
  if (type === 'REFLECTION_DUE') {
    if (live.reflected?.has(sessionId)) return 'reflection_written'
    if (s.reflection_marked_done_at) return 'reflection_done'
    if (s.reflection_required === false) return 'reflection_not_needed'
    return null
  }
  if (SESSION_NEWS.has(type)) {
    const end = sessionMoment(s, 'end_time')
    if (s.closed_at || (end && now >= end)) return 'session_over'
  }
  return null
}

// One subject = one thing to deal with. Session-linked events key on the
// session; others on what they say.
export function subjectKey(n) {
  const sessionId = sessionIdOf(n)
  const type = n.event_type || n.category || ''
  if (sessionId) return `${type}|s:${sessionId}`
  return `${type}|${n.title || ''}|${n.body || ''}`
}

export function priorityRank(n) {
  if (n.priority === 'critical') return 0
  const ev = EVENT_RANK[n.event_type]
  return ev !== undefined ? ev : 5 + (PRIORITY_RANK[n.priority] ?? 2)
}

// A row written without its session link (the database trigger's twin of
// the API's row) borrows the link of a row that says exactly the same
// thing, so it is judged, grouped and opened like its partner.
export function linkTwins(rows) {
  const list = rows || []
  const linkByText = new Map()
  list.forEach(n => { if (sessionIdOf(n)) linkByText.set(`${n.event_type}|${n.title}|${n.body}`, n.target_url) })
  return list.map(n => {
    if (sessionIdOf(n)) return n
    const link = linkByText.get(`${n.event_type}|${n.title}|${n.body}`)
    return link ? { ...n, target_url: link } : n
  })
}

// Rows → subjects. Each subject is the newest row about it (whose link is
// upgraded to the best one any of its rows carried), plus every row it
// stands for, so opening it can mark them all read.
export function collapseNotifications(rows) {
  const order = []
  const byKey = new Map()
  linkTwins(rows).forEach(n => {
    const key = subjectKey(n)
    let subject = byKey.get(key)
    if (!subject) {
      subject = { ...n, key, rows: [] }
      byKey.set(key, subject)
      order.push(subject)
    }
    subject.rows.push(n)
    if (new Date(n.created_at) > new Date(subject.created_at)) Object.assign(subject, { ...n, key, rows: subject.rows })
  })
  order.forEach(s => { s.unread = s.rows.some(r => !r.read_at); s.repeats = countOccasions(s.rows) })
  return order
}

// How many separate times it was said. Rows written within a few minutes
// of each other are one event written twice (trigger + API), not a repeat.
const SAME_EVENT_MS = 5 * 60 * 1000
export function countOccasions(rows) {
  const times = (rows || []).map(r => new Date(r.created_at).getTime()).filter(t => !Number.isNaN(t)).sort((a, b) => a - b)
  let count = 0
  let last = -Infinity
  times.forEach(t => { if (t - last > SAME_EVENT_MS) count += 1; last = t })
  return Math.max(count, rows && rows.length ? 1 : 0)
}

// The link a subject should open: the place to act, not just the tab.
export function actionUrl(n) {
  const sessionId = sessionIdOf(n)
  if (n.event_type === 'REFLECTION_DUE' && sessionId) return `/?tab=planner&sub=reflect&session=${sessionId}`
  return n.target_url || null
}

// Everything the bell renders, from raw rows plus live state.
//   needsYou  — unread, actionable subjects, most urgent first
//   days      — the rest, under Today / Yesterday / weekday headings
//   staleRowIds — unread rows whose moment has passed (to auto-dismiss)
//   badge     — distinct actionable things waiting, not raw rows
export function buildNotificationView(rows, live, { now = new Date(), filter = 'all', dayLabel } = {}) {
  const staleRowIds = []
  const fresh = []
  let tidied = 0
  linkTwins(rows).forEach(n => {
    if (staleReason(n, live, now)) {
      if (!n.read_at) staleRowIds.push(n.id)
      tidied += 1
    } else fresh.push(n)
  })

  const subjects = collapseNotifications(fresh)
  const needsYou = subjects
    .filter(s => s.unread && isActionable(s))
    .sort((a, b) => priorityRank(a) - priorityRank(b) || new Date(b.created_at) - new Date(a.created_at))
  const needsKeys = new Set(needsYou.map(s => s.key))
  const rest = subjects.filter(s => !needsKeys.has(s.key) && (filter !== 'unread' || s.unread))

  const label = dayLabel || defaultDayLabel(now)
  const days = []
  rest.forEach(s => {
    const l = label(s.created_at)
    const last = days[days.length - 1]
    if (last && last.label === l) last.items.push(s)
    else days.push({ label: l, items: [s] })
  })

  return {
    needsYou,
    days,
    staleRowIds,
    tidied,
    badge: needsYou.length,
    unreadSubjects: subjects.filter(s => s.unread).length,
  }
}

function defaultDayLabel(now) {
  return (iso) => {
    const d = new Date(iso)
    const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate())
    const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
    if (diffDays <= 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' })
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  }
}
