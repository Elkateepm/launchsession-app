// Share one session: the words, the countdown and the reminder email.
//
// The Share session card (components/share/ShareSessionCard.jsx) is the
// one-session sibling of Home's Share today card, and on the day itself it
// hands over to Share today, so both read the countdown and the line about
// who is leading from here. Email reminders are newsletters with a session
// audience: they go out through /api/send-volunteer-broadcast and its pg_cron
// scheduler like every other newsletter, so this file only decides what they
// say and when they may go.
//
// All dates are London dates. A session's date and times are London wall
// clock; the instant is worked out with londonLocalToIso so a phone abroad
// still counts down to the right moment.

import { displayTitle } from './sessionForm'
import { londonDate, sessionPhase } from './sessionPhase'
import { addDays, londonLocalToIso, scheduleProblem } from '../components/messaging/newsletterShared'

export const REMINDER_TEMPLATE_KEY = 'session_reminder'

const hhmm = t => String(t || '').slice(0, 5)
export const whenOf = s => (hhmm(s?.start_time) ? `${hhmm(s.start_time)}${hhmm(s.end_time) ? `–${hhmm(s.end_time)}` : ''}` : '')

// Bare dates are built at noon UTC so no zone can move them a day.
const dateAt = iso => new Date(`${iso}T12:00:00Z`)
export const longDay = iso => (iso ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dateAt(iso)) : '')
export const shortDay = iso => (iso ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dateAt(iso)) : '')

/** The UTC instant a session starts, or null without a date. */
export function startInstant(session) {
  if (!session?.session_date) return null
  const iso = londonLocalToIso(`${session.session_date}T${hhmm(session.start_time) || '00:00'}`)
  return iso ? new Date(iso).getTime() : null
}

/** Whole London calendar days from today to the session's date. */
export function daysUntil(session, now = new Date()) {
  if (!session?.session_date) return null
  return Math.round((dateAt(session.session_date) - dateAt(londonDate(now))) / 86400000)
}

export const isSessionToday = (session, now = new Date()) => !!session?.session_date && session.session_date === londonDate(now)

/**
 * The countdown on the card: "Starts in 3 hours", "Tomorrow at 16:00",
 * "In 2 days", "On now". `tone` picks the chip colour; `pulse` says whether
 * the live dot should beat.
 */
export function countdown(session, now = new Date()) {
  const phase = sessionPhase(session || {}, now)
  if (phase === 'cancelled') return { phase, label: 'Cancelled', tone: 'muted' }
  if (phase === 'draft') return { phase, label: 'Still a draft', tone: 'muted' }
  if (phase === 'completed') return { phase, label: 'Finished', tone: 'muted' }
  if (phase === 'live') return { phase, label: 'On now', tone: 'live', pulse: true }
  const start = startInstant(session)
  if (!start) return { phase, label: 'Date to be confirmed', tone: 'muted' }
  const mins = Math.max(0, Math.round((start - now.getTime()) / 60000))
  const days = daysUntil(session, now)
  if (days === 0) {
    if (mins < 1) return { phase, label: 'Starting now', tone: 'soon', pulse: true }
    if (mins < 60) return { phase, label: `Starts in ${mins} min`, tone: 'soon', pulse: true }
    const h = Math.round(mins / 60)
    return { phase, label: `Starts in ${h} ${h === 1 ? 'hour' : 'hours'}`, tone: 'soon' }
  }
  if (days === 1) return { phase, label: hhmm(session.start_time) ? `Tomorrow at ${hhmm(session.start_time)}` : 'Tomorrow', tone: 'next' }
  if (days < 14) return { phase, label: `In ${days} days`, tone: 'next' }
  const w = Math.round(days / 7)
  return { phase, label: `In ${w} weeks`, tone: 'next' }
}

const firstName = name => String(name || '').trim().split(/\s+/)[0] || ''

// First names only: this card is meant to travel beyond the team.
export function leadLine(names) {
  const n = (names || []).map(firstName).filter(Boolean)
  if (!n.length) return ''
  if (n.length === 1) return `Led by ${n[0]}`
  if (n.length === 2) return `Led by ${n[0]} & ${n[1]}`
  return `Led by ${n[0]} + ${n.length - 1}`
}

// Same rule as Share today: a walk-in session with no list says so rather
// than "0 expected".
export function expectedLine(session, expected, terms) {
  if (expected > 0) return `${expected} ${expected === 1 ? (terms?.person || 'young person') : (terms?.people || 'young people')} expected`
  if (session?.allow_walk_ins) return 'Walk-ins welcome'
  return ''
}

/** The text that goes into WhatsApp, the share sheet and the clipboard. */
export function buildSessionMessage({ org, terms, session, staffNames = [], expected = 0, greeting = '', tone = 'friendly', showStaff = true, showNumbers = true, showVenue = true, now = new Date() }) {
  if (!session) return ''
  const title = displayTitle(session)
  const day = isSessionToday(session, now) ? 'today' : daysUntil(session, now) === 1 ? 'tomorrow' : `on ${longDay(session.session_date)}`
  const time = whenOf(session)
  const where = showVenue && session.location ? session.location : ''
  if (tone === 'short') {
    return [`${title}`, session.session_date ? shortDay(session.session_date) : '', time, where].filter(Boolean).join(' · ')
  }
  const lines = [`Hi everyone — ${title} at ${org?.name || 'ours'} is ${day}${time ? `, ${time}` : ''}${where ? ` at ${where}` : ''}.`]
  const meta = [showStaff ? leadLine(staffNames) : '', showNumbers ? expectedLine(session, expected, terms) : ''].filter(Boolean)
  if (meta.length) lines.push(meta.join(' · '))
  if (session.meeting_point) lines.push(`Meet at ${session.meeting_point}.`)
  if (session.packed_lunch) lines.push('Bring a packed lunch.')
  const signOff = String(greeting || '').trim()
  if (signOff) lines.push('', signOff)
  return lines.join('\n')
}

export const defaultGreeting = (session, now = new Date()) =>
  isSessionToday(session, now) ? 'See you there today!' : daysUntil(session, now) === 1 ? 'See you tomorrow!' : 'Save the date — see you there!'

// ─── Email reminders ───────────────────────────────────────────────────────

/** Who a reminder can go to. Keys match resolve_session_reminder_audience. */
export function reminderGroups(terms = {}) {
  return [
    { key: 'parent', label: 'Parents & carers', hint: `of the ${terms.people || 'young people'} booked on` },
    { key: 'staff', label: terms.Staff || 'Staff', hint: 'leading or helping' },
    { key: 'volunteer', label: 'Volunteers', hint: 'booked to help' },
  ]
}

/**
 * When a reminder can sensibly go: the evening before, the morning of, two
 * hours before. Only times the scheduler will honour (scheduleProblem) and
 * that are still before the start are offered.
 */
export function reminderTimes(session, now = new Date()) {
  const start = startInstant(session)
  if (!start || !session?.session_date) return []
  const day = session.session_date
  const options = [
    { key: 'day-before', label: 'Day before, 5pm', local: `${addDays(day, -1)}T17:00` },
    { key: 'morning', label: 'Morning of, 9am', local: `${day}T09:00` },
    { key: 'two-hours', label: '2 hours before', iso: new Date(start - 2 * 3600000).toISOString() },
  ]
  return options
    .map(o => ({ ...o, iso: o.iso || londonLocalToIso(o.local) }))
    .filter(o => o.iso && new Date(o.iso).getTime() < start && !scheduleProblem(o.iso, now))
}

/** A schedule the reminder route will accept, or the reason it will not. */
export function reminderProblem(session, iso, now = new Date()) {
  const p = scheduleProblem(iso, now)
  if (p) return p
  const start = startInstant(session)
  if (start && new Date(iso).getTime() >= start) return 'That is after it starts. Pick a time before it begins.'
  return null
}

export function reminderSubject(session, org) {
  if (!session) return ''
  const bits = [session.session_date ? shortDay(session.session_date) : '', hhmm(session.start_time) ? `at ${hhmm(session.start_time)}` : ''].filter(Boolean).join(' ')
  return `Reminder: ${displayTitle(session)}${bits ? ` — ${bits}` : ''}`
}

/**
 * The email, as newsletter blocks, so the shared renderer draws it exactly
 * as the newsletter preview does. Only things the session already says go
 * in: nothing is invented about kit or pick-up.
 */
export function reminderBlocks({ session, org, terms = {}, note = '', staffNames = [], showStaff = true }) {
  if (!session) return []
  const t = { session: 'session', ...terms }
  const when = [session.session_date ? longDay(session.session_date) : '', whenOf(session)].filter(Boolean).join(', ')
  const blocks = [
    { id: 'hero', type: 'hero', kicker: `${t.session.charAt(0).toUpperCase()}${t.session.slice(1)} reminder`, title: displayTitle(session), subtitle: `Hi {{first_name}}, just a reminder — ${when}${session.location ? ` at ${session.location}` : ''}.`, accent: 'main' },
    { id: 'when', type: 'events', title: 'When and where', items: [{ title: displayTitle(session), date: session.session_date, start: session.start_time, end: session.end_time, location: session.location || '' }], accent: 'main' },
  ]
  const bring = [
    session.meeting_point ? `Meet at **${session.meeting_point}**.` : '',
    session.packed_lunch ? 'Please bring a **packed lunch**.' : '',
    session.consent_required ? 'A **consent form** is needed for this one — get in touch if you have not filled it in.' : '',
  ].filter(Boolean)
  if (bring.length) blocks.push({ id: 'bring', type: 'callout', emoji: '🎒', title: 'Good to know', text: bring.join('\n'), accent: 'second' })
  const lead = showStaff ? leadLine(staffNames) : ''
  const body = [String(note || '').trim(), lead ? `${lead}.` : ''].filter(Boolean).join('\n\n')
  if (body) blocks.push({ id: 'note', type: 'text', text: body })
  blocks.push({ id: 'end', type: 'text', text: `See you there!\n${org?.name || ''}`.trim() })
  return blocks
}

/** The inbox preview line under the subject. */
export const reminderPreheader = session => `${displayTitle(session)} · ${[shortDay(session.session_date), whenOf(session)].filter(Boolean).join(' · ')}`

/** The newsletter row a reminder is stored as. */
export function reminderRow({ org, session, userId, groups, subject, blocks, scheduledIso = null }) {
  return {
    org_id: org.id,
    subject,
    preheader: reminderPreheader(session),
    blocks,
    audience_roles: groups,
    audience: { session_id: session.id },
    template_key: REMINDER_TEMPLATE_KEY,
    created_by: userId || null,
    status: scheduledIso ? 'scheduled' : 'draft',
    scheduled_at: scheduledIso,
    scheduled_by: scheduledIso ? userId || null : null,
  }
}

export const isReminder = n => n?.template_key === REMINDER_TEMPLATE_KEY && !!n?.audience?.session_id
