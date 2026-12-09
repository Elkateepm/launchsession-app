// The rules behind Home's day snapshot: tap a day in "This week" and a card
// opens with every session that day, its status, its people and one next step.
//
// Everything here is pure so it can be tested without a browser. The numbers
// are the same ones the Sessions cards show: young people through youngTile
// (people counted at the door included), staff and volunteers through
// teamCounts.

import { sessionEntries } from '../../lib/calendarItems'
import { sessionPhase } from '../../lib/sessionPhase'
import { sessionIcon } from '../../lib/sessionIcon'
import { teamCounts, youngTile } from '../../lib/sessionPeople'
import { headcountTotal } from '../../lib/headcount'
import { dayLanes } from './dayLanes'

export const PHASES = {
  upcoming: { label: 'Upcoming', tone: 'org' },
  live: { label: 'Live now', tone: 'live' },
  completed: { label: 'Completed', tone: 'done' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
}

/** sessionPhase, folded into the four the snapshot shows. */
export function snapshotPhase(session, now = new Date()) {
  const p = sessionPhase(session, now)
  return PHASES[p] ? p : 'upcoming'
}

/**
 * The sessions on one day, in time order, cancelled ones last. Drafts are
 * left out, as on the week strip; a trip covering the day is on it ("Day 2
 * of 3"). Cancelled sessions stay so the day reads true.
 */
export function daySessions(sessions, iso) {
  const order = e => (e.session.cancelled_at || e.session.status === 'cancelled' ? 1 : 0)
  return sessionEntries((sessions || []).filter(s => s.status !== 'draft'), { from: iso, to: iso })
    .sort((a, b) => order(a) - order(b) || a.sortTime.localeCompare(b.sortTime) || a.title.localeCompare(b.title))
}

/** Register counts per session from bare attendance rows, plus door headcounts. */
export function attendanceCounts(rows, heads = {}) {
  const out = {}
  const at = id => out[id] || (out[id] = { total: 0, signedIn: 0, absent: 0, expected: 0, counted: 0 })
  for (const a of rows || []) {
    const c = at(a.session_id)
    c.total += 1
    if (a.status === 'signed_in' || a.status === 'signed_out') c.signedIn += 1
    else if (a.status === 'absent') c.absent += 1
    else c.expected += 1
  }
  for (const [id, h] of Object.entries(heads || {})) at(id).counted = headcountTotal(h)
  return out
}

/**
 * The next step for one session. Before and during it: the register (or
 * Who's coming, without the registers module). After it: the session report,
 * with Who's coming beside it. A cancelled session has none.
 */
export function snapshotActions(phase, { registers = true, report = true, people = true } = {}) {
  if (phase === 'cancelled') return []
  const whosComing = people ? [{ kind: 'people', label: 'Who’s coming' }] : []
  if (phase === 'completed') {
    return report ? [{ kind: 'report', label: 'Session report' }, ...whosComing] : whosComing
  }
  const register = registers ? [{ kind: 'register', label: phase === 'live' ? 'Open live register' : 'Open register' }] : []
  return [...register, ...whosComing]
}

const fmtHm = t => (t ? String(t).slice(0, 5) : '')

/** One row of the snapshot, ready to draw. */
export function snapshotRow(entry, { counts = {}, team = {}, now = new Date(), terms = { people: 'young people' }, can } = {}) {
  const s = entry.session
  const phase = snapshotPhase(s, now)
  const c = counts[s.id] || { total: 0, signedIn: 0, counted: 0 }
  const t = team[s.id] || { staff: 0, volunteers: 0 }
  const young = youngTile({
    count: { total: c.total || 0, signedIn: c.signedIn || 0, counted: c.counted || 0 },
    walkIn: !!s.allow_walk_ins,
    phase: phase === 'live' ? 'live' : phase === 'completed' ? 'past' : 'upcoming',
    terms,
  })
  return {
    id: s.id,
    session: s,
    title: entry.title,
    icon: sessionIcon(s),
    time: entry.time || (s.start_time ? fmtHm(s.start_time) : 'Time to be confirmed'),
    location: s.location || '',
    dayNote: entry.dayCount > 1 ? `Day ${entry.dayIndex} of ${entry.dayCount}` : '',
    phase,
    phaseLabel: PHASES[phase].label,
    young,
    staff: t.staff || 0,
    volunteers: t.volunteers || 0,
    actions: snapshotActions(phase, can),
  }
}

/** All the rows for a day, given the rows read for its sessions. */
export function snapshotRows(entries, { attendance = [], heads = {}, staff = [], now, terms, can } = {}) {
  const counts = attendanceCounts(attendance, heads)
  const team = teamCounts(staff)
  return entries.map(e => snapshotRow(e, { counts, team, now, terms, can }))
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/**
 * The line under the date: how many sessions, how many live or done, and
 * whether any overlap (two clubs at the same time need two teams).
 */
export function daySummary(rows, terms = { session: 'session', sessions: 'sessions' }) {
  const on = rows.filter(r => r.phase !== 'cancelled')
  if (!rows.length) return 'Nothing planned'
  const parts = [plural(on.length, terms.session, terms.sessions)]
  const live = on.filter(r => r.phase === 'live').length
  const done = on.filter(r => r.phase === 'completed').length
  const cancelled = rows.length - on.length
  if (live) parts.push(`${live} live now`)
  if (done) parts.push(`${done} done`)
  if (cancelled) parts.push(`${cancelled} cancelled`)
  if (dayLanes(on.filter(r => !r.dayNote).map(r => r.session)).lanes > 1) parts.push('times overlap')
  return parts.join(' · ')
}

/** The day after (or before) an ISO date. */
export function shiftDay(iso, by) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

/** "Tuesday 8 December" (London calendar day). */
export function longDay(iso) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' })
}

/** "Today", "Tomorrow", "Yesterday" or nothing. */
export function relativeDay(iso, today) {
  if (iso === today) return 'Today'
  if (iso === shiftDay(today, 1)) return 'Tomorrow'
  if (iso === shiftDay(today, -1)) return 'Yesterday'
  return ''
}
