// Is a session ready to run? Orbit's pre-launch check on the Calendar.
//
// A light version of the planner's stillToDo() (lib/sessionForm.js) for
// screens that only have the session row and a few counts. Same rules and the
// same words, so the Calendar never calls a session ready that the planner
// says is missing something, and the other way round. It leaves out what
// needs the full form: staff checks expiring, leave, and consent forms. The
// planner still shows those.
//
// Each check says what is done, or what to do, and which part of the planner
// fixes it (FIX_STEP is the planner's editStep; see SessionWizard's
// SECTION_FOR_STEP).
import { riskStateLabel } from './riskMatch'
import { addDaysIso } from './calendarItems'

export const FIX_STEP = { lead: 'details', team: 'people', people: 'details', risk: 'risk', place: 'details', capacity: 'notes' }

const int = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0)

/**
 * @param session   a sessions row (lead_staff_id, min_staff, max_capacity,
 *                  bubbles, allow_walk_ins, location, risk_assessment_required)
 * @param staffRows its session_staff rows ({ user_id }); the leader may or may
 *                  not have a row of their own, so theirs is not counted twice
 * @param expected  young people expected (attendance rows)
 * @param assessment the linked risk assessment: an object, `true` when one is
 *                  linked but not loaded yet, null when none is linked
 * @param leadName  shown as "Led by …" when known
 * @param people    the organisation's word for young people, plural
 */
export function launchChecks(session, { staffRows = [], expected = 0, assessment = null, leadName = '', people = 'young people' } = {}) {
  const s = session || {}
  const lead = s.lead_staff_id || null
  const team = (lead ? 1 : 0) + staffRows.filter(r => !lead || r.user_id !== lead).length
  // The planner's "Staff needed". Not volunteer_limit: the planner no longer
  // sets it, so a gap counted from it could not be fixed where Orbit sends you.
  const needed = int(s.min_staff)
  // Invited groups count as coming, as in the planner, even before their
  // names are on the register.
  const groups = (Array.isArray(s.bubbles) ? s.bubbles : []).filter(Boolean)
  const capacity = int(s.max_capacity)
  const checks = []

  checks.push({ key: 'lead', ok: !!lead, urgent: true, label: lead ? (leadName ? `Led by ${leadName}` : 'Leader chosen') : 'Choose who’s leading' })

  if (s.risk_assessment_required || assessment) {
    if (!assessment) checks.push({ key: 'risk', ok: false, urgent: true, label: 'Add a risk assessment' })
    else if (assessment === true) checks.push({ key: 'risk', ok: true, label: 'Risk assessment linked' })
    else {
      const { state } = riskStateLabel(assessment)
      checks.push(state === 'ready'
        ? { key: 'risk', ok: true, label: 'Risk assessment ready' }
        : { key: 'risk', ok: false, label: state === 'draft' ? 'Finish the risk assessment' : 'Review the risk assessment' })
    }
  }

  checks.push(expected > 0
    ? { key: 'people', ok: true, label: `${expected} ${expected === 1 ? singular(people) : people} expected` }
    : groups.length
      ? { key: 'people', ok: true, label: groups.length > 2 ? `${groups.length} groups invited` : `${groups.join(' and ')} invited` }
      : s.allow_walk_ins
      ? { key: 'people', ok: true, label: 'Walk-ins welcome' }
      : { key: 'people', ok: false, label: 'Say who’s coming' })

  if (capacity && expected > capacity) checks.push({ key: 'capacity', ok: false, label: `${expected} expected, but the limit is ${capacity}` })

  if (needed) checks.push(team >= needed
    ? { key: 'team', ok: true, label: `${team} of ${needed} staff` }
    : { key: 'team', ok: false, label: `${needed - team} more staff needed` })

  checks.push(s.location?.trim()
    ? { key: 'place', ok: true, label: s.location.trim() }
    : { key: 'place', ok: false, label: 'Add the place' })

  return checks
}

const singular = word => (word === 'young people' ? 'young person' : word === 'people' ? 'person' : word.replace(/s$/, ''))

/** Ready, or how much is left, and which Orbit says so. */
export function launchSummary(checks) {
  const open = checks.filter(c => !c.ok)
  const urgent = open.filter(c => c.urgent).length
  if (!open.length) return { ready: true, open: 0, urgent: 0, mood: 'excited' }
  return { ready: false, open: open.length, urgent, mood: urgent ? 'focused' : 'helpful' }
}

/** "Your next session is ready for launch!" or "2 things to sort before launch". */
export function launchTitle(summary, { first = true, session = 'session' } = {}) {
  if (summary.ready) return first ? `Your next ${session} is ready for launch!` : 'Ready for launch!'
  return summary.open === 1 ? 'One thing to sort before launch' : `${summary.open} things to sort before launch`
}

const weekdayDate = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00Z`))

/** "Today at 16:00", "Tomorrow at 16:00", "Tue 15 Dec at 16:00". */
export function whenLabel(session, today) {
  const d = session?.session_date
  if (!d) return ''
  const day = d === today ? 'Today' : d === addDaysIso(today, 1) ? 'Tomorrow' : weekdayDate(d)
  return `${day}${session.start_time ? ` at ${session.start_time.slice(0, 5)}` : ''}`
}

/** The next few sessions that have not started, soonest first. */
export function upcomingSessions(sessions, { today, isOpen, phaseOf, limit = 5 }) {
  return sessions
    .filter(s => s.session_date && s.session_date >= today && isOpen(s) && phaseOf(s) === 'upcoming')
    .sort((a, b) => `${a.session_date} ${a.start_time || '99'}`.localeCompare(`${b.session_date} ${b.start_time || '99'}`))
    .slice(0, limit)
}
