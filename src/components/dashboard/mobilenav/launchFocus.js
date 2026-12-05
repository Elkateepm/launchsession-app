// What today's sessions ask of whoever opens Launch on a phone, most urgent
// first: a register running now, then one whose session has ended but is
// still open, then one about to start. The menu puts these above "New
// session", because mid-session the register is what people reach for, and on
// a phone it was otherwise a scroll down Home away.
//
// `sessions` are today's rows (the dock already reads them for its badge).
// `now` is passed in so a test can stand at any time of day.

import { sessionPhase, londonNow } from '../../../lib/sessionPhase'

const hhmm = t => (t ? String(t).slice(0, 5) : '')
// Minutes between two London wall-clock strings ("2026-12-04T17:30:00"). Both
// are read as UTC so the difference is the wall-clock one, clock change or not.
const minutesBetween = (from, to) => Math.round((Date.parse(`${to}Z`) - Date.parse(`${from}Z`)) / 60000)

export const FOCUS_KINDS = ['live', 'finish', 'soon']

/**
 * Up to `limit` sessions to put first in Launch, each as { kind, session }:
 * - 'live'   started and not over (by the clock), register not closed
 * - 'finish' over by the clock today, register still open
 * - 'soon'   starts within `soonMinutes`, so its register can be opened early
 */
export function launchFocus(sessions = [], now = new Date(), { soonMinutes = 60, limit = 2 } = {}) {
  const clock = londonNow(now)
  const today = clock.slice(0, 10)
  const found = []
  for (const s of sessions) {
    if (!s || s.status === 'draft' || s.status === 'cancelled' || s.cancelled_at) continue
    const phase = sessionPhase(s, now)
    const start = `${s.session_date}T${(hhmm(s.start_time) || '00:00')}:00`
    if (phase === 'live' && !s.closed_at) {
      found.push({ kind: 'live', session: s })
    } else if (phase === 'completed' && !s.closed_at && s.status !== 'completed' && (s.session_date === today || (s.end_date && s.end_date >= today))) {
      // Only today's: a register left open for days belongs to Follow-up.
      found.push({ kind: 'finish', session: s })
    } else if (phase === 'upcoming' && s.session_date === today && s.start_time) {
      const until = minutesBetween(clock, start)
      if (until >= 0 && until <= soonMinutes) found.push({ kind: 'soon', session: s, minutes: until })
    }
  }
  return found
    .sort((a, b) => FOCUS_KINDS.indexOf(a.kind) - FOCUS_KINDS.indexOf(b.kind) || hhmm(a.session.start_time).localeCompare(hhmm(b.session.start_time)))
    .slice(0, limit)
}

/**
 * Where "Take a register" goes, given today's sessions:
 * - 'open'  the one register on now (live, ended but open, or about to start)
 * - 'pick'  several are on: Registers, to choose
 * - 'today' something is on today, just not now: Registers shows it
 * - 'plan'  nothing today: a new session for today, since every register
 *           belongs to a session
 */
export function registerTarget(sessions = [], now = new Date()) {
  const on = launchFocus(sessions, now, { limit: Infinity })
  if (on.length === 1) return { kind: 'open', sessionId: on[0].session.id }
  if (on.length > 1) return { kind: 'pick' }
  const today = londonNow(now).slice(0, 10)
  const any = sessions.some(s => s && s.session_date === today && s.status !== 'draft' && s.status !== 'cancelled' && !s.cancelled_at)
  return any ? { kind: 'today' } : { kind: 'plan', date: today }
}

/**
 * The rows Launch shows: the `show` most urgent, whether several are on at
 * once, and how many did not fit. Several clubs running side by side is
 * normal on a Saturday, so the menu has to tell them apart and must not
 * quietly drop the rest.
 */
export function focusRows(sessions = [], now = new Date(), { show = 3 } = {}) {
  const all = launchFocus(sessions, now, { limit: Infinity })
  return { items: all.slice(0, show), many: all.length > 1, hidden: Math.max(0, all.length - show), total: all.length }
}

/**
 * The row's words: label, hint and a short tag, using the organisation's own
 * term for a session. With one session on, the label is what the row does;
 * with several, it is the session's name, so three "Open live register" rows
 * cannot be mistaken for one another.
 */
export function focusWords({ kind, session: s, minutes }, terms = {}, { many = false } = {}) {
  const word = terms.session || 'session'
  const title = s.title || `Untitled ${word}`
  if (many) {
    if (kind === 'live') return { label: title, hint: `Open live register${s.end_time ? ` · until ${hhmm(s.end_time)}` : ''}`, tag: 'Live now' }
    if (kind === 'finish') return { label: title, hint: `Ended${s.end_time ? ` at ${hhmm(s.end_time)}` : ''} · close the register, then review it`, tag: 'Ended' }
    return { label: title, hint: `Starts at ${hhmm(s.start_time)}${minutes != null ? ` (in ${minutes} min)` : ''} · open the register early`, tag: 'Soon' }
  }
  if (kind === 'live') {
    return { label: 'Open live register', hint: `${title}${s.end_time ? ` · until ${hhmm(s.end_time)}` : ''}`, tag: 'Live now' }
  }
  if (kind === 'finish') {
    return { label: `Finish the ${word}`, hint: `${title} ended${s.end_time ? ` at ${hhmm(s.end_time)}` : ''}. Close the register, then review it.`, tag: 'Ended' }
  }
  return { label: 'Open the register early', hint: `${title} starts at ${hhmm(s.start_time)}${minutes != null ? ` (in ${minutes} min)` : ''}`, tag: 'Soon' }
}
