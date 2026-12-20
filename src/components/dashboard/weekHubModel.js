// The Next 7 days hub's rules: how a week of sessions becomes seven days,
// what "ready" means for each session, and the words the hub offers. Pure,
// so the page, its cards and its tests all agree.
//
// Readiness is derived from real signals wherever the product already knows
// the answer (team assigned, expected list started, families messaged).
// Only the things no record can prove — kit in the building, venue
// confirmed — are manual ticks, stored on the session (sessions.prep_ticks).
// A derived item is never tickable by hand: ticking "families messaged"
// when nothing was sent would make the page lie, which is the one thing
// this hub must not do.

import { londonDate, londonNow, sessionPhase } from '../../lib/sessionPhase'
import { equipmentList, fit, kindOf, normalisePlan, nowInPlan, toMinutes, withTimes } from '../../lib/sessionPlan'
import { dayInLondon } from '../../lib/today'
import { broadcastCountsLine, broadcastLastActivity, sessionFacts } from '../../lib/sessionBroadcast'
import { riskStateLabel } from '../../lib/riskMatch'
import { assignedTeam, isCancelled, isOnDay, isSignedIn, isSignedOut, isStaffOnSite, sessionEndDate } from './todayModel'

export const WEEK_DAYS = 7

const fmt = (value, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...options }).format(new Date(`${value}T12:00:00Z`))
export const dayShort = value => fmt(value, { weekday: 'short' })
export const dayLong = value => fmt(value, { weekday: 'long' })
export const dateShort = value => fmt(value, { weekday: 'short', day: 'numeric', month: 'short' })
export const dateLong = value => fmt(value, { weekday: 'long', day: 'numeric', month: 'long' })

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const hhmm = value => (value ? String(value).slice(0, 5) : null)

/** "4pm", "3:45pm", "12:30pm" — how a person says a time in a message. */
export function friendlyTime(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(value || '')
  if (!m) return null
  const h24 = Number(m[1])
  const suffix = h24 >= 12 ? 'pm' : 'am'
  const h = h24 % 12 === 0 ? 12 : h24 % 12
  return m[2] === '00' ? `${h}${suffix}` : `${h}:${m[2]}${suffix}`
}

/** Before / during / after, keyed off the session's own timing. */
export function sessionMode(s, now = new Date()) {
  const phase = sessionPhase(s, now)
  if (!s.start_time && phase === 'live') return 'before'
  if (phase === 'live') return 'during'
  if (phase === 'completed') return 'after'
  return 'before'
}

/** "In 3 days — plenty of time to get ready", "Starts in 25 minutes", "On now". */
export function countdownLabel(s, now = new Date()) {
  const today = londonDate(now)
  if (sessionMode(s, now) === 'during') return 'On now'
  if (s.session_date === today) {
    const start = toMinutes(s.start_time)
    const clock = londonNow(now)
    const nowMin = Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16))
    if (start == null) return 'Today — start time to confirm'
    const diff = start - nowMin
    if (diff <= 0) return 'Starting now'
    if (diff < 60) return `Starts in ${diff} minute${diff === 1 ? '' : 's'}`
    const hours = Math.floor(diff / 60)
    return `Today — starts in ${hours} hour${hours === 1 ? '' : 's'}`
  }
  const days = Math.round((new Date(`${s.session_date}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000)
  if (days === 1) return 'Tomorrow — nearly there'
  if (days > 1) return `In ${days} days — plenty of time to get ready`
  return 'Coming up'
}

// A staff update or a copy-to-clipboard event isn't a family email.
// Keep the most recent attempt visible even if it needs a retry.
export function latestFamilyEmail(broadcasts, id) {
  return broadcasts?.filter(b => b.session_id === id && b.audience !== 'staff' && (!b.channel || b.channel === 'email'))
    .sort((a, b) => String(broadcastLastActivity(b) || '').localeCompare(String(broadcastLastActivity(a) || '')))[0]
}

function riskChecks(s, risks) {
  const links = risks?.filter(r => r.session_id === s.id)
  const assessments = links?.map(r => r.risk_assessments).filter(a => a && !a.archived && a.status !== 'archived') || []
  const items = assessments.map(assessment => {
    const { state, label } = riskStateLabel(assessment)
    return { key: 'risk-' + assessment.id, label: 'Risk assessment', detail: [assessment.name, label].filter(Boolean).join(' · '), state: state === 'ready' ? 'done' : 'todo', action: 'risk', assessment }
  })
  if ((!links && s.risk_assessment_required) || links?.some(r => !r.risk_assessments)) {
    items.push({ key: 'risk', label: 'Risk assessment', detail: 'Assessment status unavailable.', state: 'unknown' })
  } else if (s.risk_assessment_required && !items.length) {
    items.push({ key: 'risk', label: 'Risk assessment', detail: 'Required, but none is linked.', state: 'todo', action: 'risk' })
  }
  return items
}

export function prepChecklist(s, { attendance, staff, broadcasts, risks, staffNames = {}, terms } = {}) {
  const rows = attendance?.filter(a => a.session_id === s.id)
  const team = assignedTeam(s, staff)
  const last = latestFamilyEmail(broadcasts, s.id)
  const ticks = s.prep_ticks || {}
  const { timing, kit } = planOverview(s)
  const names = (team || []).map(r => staffNames[r.user_id || r.volunteer_id]).filter(Boolean)
  const items = []

  const missing = [!s.start_time && 'start time', !s.end_time && 'finish time', !s.location?.trim() && 'location'].filter(Boolean)
  if (missing.length) items.push({ key: 'details', label: 'Time and place', detail: 'Add the ' + missing.join(' and ') + '.', state: 'todo', action: 'details' })
  items.push(...riskChecks(s, risks))

  if (timing.over) items.push({ key: 'plan', label: 'Plan runs late', detail: timing.over + ' min past the finish time.', state: 'todo', action: 'plan' })

  const short = team && team.length < (s.min_staff || 1)
  const needsLead = team && !s.lead_staff_id
  items.push({
    key: 'team', label: 'Staffing', action: needsLead ? 'details' : 'team',
    state: !team ? 'unknown' : short || needsLead ? 'todo' : 'done',
    detail: !team ? 'Team check unavailable.' : needsLead ? 'Choose who will lead.' :
      short ? team.length + ' of ' + (s.min_staff || 1) + ' team members assigned.' :
      names.length === team.length && team.length <= 2 ? names.join(' and ') : team.length + ' on the team.',
  })

  const over = rows && s.max_capacity > 0 && rows.length > s.max_capacity
  const invited = s.bubbles?.length || s.allow_walk_ins
  items.push({
    key: 'expected', label: over ? 'Over capacity' : 'Expected list', action: over ? 'capacity' : 'register',
    state: !rows ? 'unknown' : over || (!rows.length && !invited) ? 'todo' : 'done',
    detail: !rows ? 'Register check unavailable.' : over ? rows.length + ' expected for ' + s.max_capacity + ' places.' :
      rows.length ? rows.length + ' on the register.' : s.bubbles?.length ? 'Groups invited.' :
      s.allow_walk_ins ? 'Walk-ins welcome.' : 'Add the ' + (terms?.people || 'people') + ' you expect.',
  })

  const when = dayInLondon(broadcastLastActivity(last))
  const delivered = last?.emailed_count > 0 && !last.failed_count && !last.skipped_count &&
    last.emailed_count >= (last.recipient_count || 0) && !['failed', 'sending'].includes(last.status)
  items.push({
    key: 'families', label: 'Message families', action: 'message',
    state: !broadcasts ? 'unknown' : delivered ? 'done' : 'todo',
    detail: !broadcasts ? 'Email history unavailable.' : last ? [when && dateShort(when), broadcastCountsLine(last)].filter(Boolean).join(' · ') :
      'Review the draft with the time and place.',
  })

  items.push({
    key: 'kit', label: 'Kit & space ready', state: ticks.kit ? 'done' : 'todo', manual: true,
    detail: kit.length ? kit.slice(0, 4).map(e => e.item).join(', ') + (kit.length > 4 ? ' + ' + (kit.length - 4) + ' more' : '') :
      ticks.kit ? 'Confirmed by the team.' : 'Check the equipment and set up the space.',
  })
  if (s.venue_confirmation_required) {
    items.push({
      key: 'venue', label: 'Venue confirmed', state: ticks.venue ? 'done' : 'todo', manual: true,
      detail: s.location || 'Check the venue booking.',
    })
  }

  return summarisePrep(items)
}

function summarisePrep(items) {
  const known = items.filter(i => i.state !== 'unknown')
  const done = known.filter(i => i.state === 'done').length
  const unknown = items.length - known.length
  return {
    items, done, total: known.length, unknown, ready: done === items.length,
    label: unknown ? done + ' of ' + items.length + ' checked · ' + unknown + ' unavailable'
      : done === items.length ? 'All ready. See you there' : done === 0 ? 'Not started yet — tap to get ready' : done + ' of ' + known.length + ' prep steps done',
  }
}

/** A family message written from the session's real details. */
export function familyMessage(s, { orgName, now = new Date() } = {}) {
  const today = londonDate(now)
  const when = s.session_date === today
    ? 'today'
    : s.session_date === addDays(today, 1)
      ? `tomorrow (${dayLong(s.session_date)})`
      : `on ${dateLong(s.session_date)}`
  const time = friendlyTime(s.start_time)
  const parts = [`Hi everyone! ${s.title || 'Our session'} is ${when}${time ? ` at ${time}` : ''}${s.location ? ` at ${s.location}` : ''}.`]
  if (!s.location) parts.push('We will confirm the venue shortly.')
  if (!time) parts.push('We will confirm the start time shortly.')
  const description = typeof s.description === 'string' ? s.description.trim() : ''
  if (description) parts.push(description.length > 220 ? `${description.slice(0, 217).trim()}…` : description)
  parts.push('See you there!')
  if (orgName) parts.push(`— ${orgName}`)
  return parts.join(' ')
}

// Preserve the actual order, including breaks between activities. A
// residential spans calendar days, so a single day's clock gap isn't its budget.
export function planOverview(s) {
  const blocks = withTimes(normalisePlan(s.plan), s.start_time)
  const multiDay = sessionEndDate(s) > s.session_date
  const timing = fit(blocks, multiDay ? {} : s)
  return { blocks, kit: equipmentList(blocks), timing }
}

// A deliberate allowlist for handover. Leave out attendee names, contact
// details, free-text notes and assessment contents.
export function teamBrief(s, { blocks, kit }, terms) {
  const { date, time, venue } = sessionFacts(s)
  const end = sessionEndDate(s)
  const team = s.team.filter(p => p.name).map(p => p.name + (p.lead ? ' (lead)' : ''))
  const left = s.checklist.items.filter(item => item.state !== 'done')
  return [
    s.title || terms.Session,
    [end === s.session_date ? date : dateShort(s.session_date) + ' – ' + dateShort(end), time, venue].filter(Boolean).join(' · '),
    s.meeting_point && 'Meet at ' + s.meeting_point,
    s.expectedCount != null && s.expectedCount + ' on the register',
    team.length && 'Team · ' + team.join(', '),
    blocks.length && '\nRunning order',
    ...blocks.map(b => [b.start, b.title || kindOf(b.kind).label, b.minutes + ' min', s.team.find(p => p.id === b.lead_id)?.name].filter(Boolean).join(' · ')),
    kit.length && '\nKit · ' + kit.map(k => k.item).join(', '),
    s.mode === 'before' && left.length && '\nStill to check · ' + left.map(item => item.label).join(', '),
  ].filter(Boolean).join('\n')
}

/** What is on right now inside a live session's plan, if it has one. */
export function livePlanNow(s, now = new Date()) {
  const blocks = withTimes(normalisePlan(s.plan), s.start_time)
  if (!blocks.length) return null
  const clock = londonNow(now)
  const nowMin = Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16))
  return nowInPlan(blocks, s, londonDate(now), nowMin)
}

function enrich(s, ctx) {
  const { attendance, staff, broadcasts, risks, staffNames, currentUserId, now, terms } = ctx
  const rows = attendance?.filter(a => a.session_id === s.id)
  const team = assignedTeam(s, staff)
  const phase0 = sessionPhase(s, now)
  const phase = !s.start_time && !['completed', 'draft'].includes(phase0) ? 'scheduled' : phase0
  const marked = rows?.filter(a => isSignedIn(a) || isSignedOut(a) || a.status === 'absent').length
  const present = rows ? rows.filter(isSignedIn).length : null
  const checklist = prepChecklist(s, { attendance, staff, broadcasts, risks, staffNames, terms })
  return {
    ...s,
    phase,
    mode: sessionMode(s, now),
    present,
    signedOut: rows ? rows.filter(isSignedOut).length : null,
    waiting: rows ? rows.filter(a => a.status === 'expected' || (!a.status && !a.signed_in_at && !a.signed_out_at)).length : null,
    absent: rows ? rows.filter(a => a.status === 'absent').length : null,
    expectedCount: rows ? rows.length : null,
    registerStarted: !!(s.opened_at || s.closed_at || marked > 0),
    leftOpen: phase === 'completed' && present > 0,
    staffAssigned: team ? team.length : null,
    staffOnSite: team ? team.filter(isStaffOnSite).length : null,
    staffNames: (team || []).map(r => staffNames[r.user_id || r.volunteer_id]).filter(Boolean),
    team: (team || []).map(r => {
      const id = r.user_id || r.volunteer_id
      return { id, name: staffNames[id], lead: !!id && id === s.lead_staff_id, me: !!id && id === currentUserId, onSite: isStaffOnSite(r) }
    }).sort((a, b) => Number(b.lead) - Number(a.lead)),
    youreOnIt: !!currentUserId && (s.lead_staff_id === currentUserId || (team || []).some(r => (r.user_id || r.volunteer_id) === currentUserId)),
    checklist,
    countdown: countdownLabel(s, now),
  }
}

// Compare London wall-clock intervals only when both ends are known.
// Two back-to-back assignments are fine. A lead may not have a staff row.
function checkTeamClashes(sessions, terms) {
  const assignments = new Map()
  const conflicts = new Map()
  for (const s of sessions) {
    if (s.phase === 'draft' || s.mode === 'after' || !s.start_time || !s.end_time) continue
    const start = s.session_date + 'T' + hhmm(s.start_time)
    const end = sessionEndDate(s) + 'T' + hhmm(s.end_time)
    if (end <= start) continue
    for (const { id, name } of s.team) {
      if (!id) continue
      const previous = assignments.get(id) || []
      for (const other of previous) {
        if (s.id === other.session.id || start >= other.end || end <= other.start) continue
        for (const [current, target] of [[s, other.session], [other.session, s]]) {
          if (current.mode !== 'before') continue
          if (!conflicts.has(current)) conflicts.set(current, new Map())
          const matches = conflicts.get(current)
          if (!matches.has(target)) matches.set(target, new Set())
          matches.get(target).add(name || 'Team member')
        }
      }
      previous.push({ session: s, start, end })
      assignments.set(id, previous)
    }
  }
  for (const [s, matches] of conflicts) {
    const items = [...matches].map(([target, names]) => ({
      key: 'clash-' + target.id, state: 'todo', action: 'clash', targetId: target.id, label: 'Staff clash',
      detail: [...names].join(', ') + ' · ' + (target.title || terms?.Session || 'Another booking') + ' · ' + dateShort(target.session_date) + ' at ' + hhmm(target.start_time),
    }))
    s.checklist = summarisePrep([...items, ...s.checklist.items])
  }
}

/**
 * Seven days from today (Europe/London). A session sits on its start day;
 * one that started earlier and is still running today also sits on today,
 * so a trip mid-way never vanishes from the page.
 */
export function buildWeek(sessions, attendance, staff, broadcasts, { now = new Date(), currentUserId = null, staffNames = {}, risks, terms } = {}) {
  const today = londonDate(now)
  const live = (sessions || []).filter(s => !isCancelled(s))
  const enriched = live.map(s => enrich(s, { attendance, staff, broadcasts, risks, staffNames, currentUserId, now, terms }))
  const byId = new Map(enriched.map(s => [s.id, s]))
  const days = Array.from({ length: WEEK_DAYS }, (_, i) => {
    const date = addDays(today, i)
    const daySessions = enriched
      .filter(s => s.session_date === date || (date === today && s.session_date < today && isOnDay(s, today)))
      .sort((a, b) => (a.start_time || '99').localeCompare(b.start_time || '99'))
    return {
      date,
      isToday: i === 0,
      weekday: dayShort(date),
      weekdayLong: dayLong(date),
      dayNum: Number(date.slice(8, 10)),
      sessions: daySessions,
      quiet: daySessions.length === 0,
      endDate: daySessions[0] ? sessionEndDate(daySessions[0]) : date,
    }
  })
  const weekSessions = [...new Map(days.flatMap(d => d.sessions).map(s => [s.id, s])).values()]
  checkTeamClashes(weekSessions, terms)
  const upcoming = weekSessions.filter(s => s.mode !== 'after' && s.phase !== 'draft')
  const next = upcoming.find(s => s.mode === 'during') || upcoming[0] || null
  const mine = weekSessions.filter(s => s.youreOnIt && s.mode !== 'after')
  return { today, days, sessions: weekSessions, next, mine, byId }
}

/** Where the detail panel opens: live first, then today, then next up. */
export function defaultSelection(week) {
  const liveDay = week.days.find(d => d.sessions.some(s => s.mode === 'during'))
  if (liveDay) return { date: liveDay.date, sessionId: liveDay.sessions.find(s => s.mode === 'during').id }
  const today = week.days[0]
  if (today?.sessions.length) return { date: today.date, sessionId: today.sessions[0].id }
  if (week.next) return { date: week.next.session_date < week.today ? week.today : week.next.session_date, sessionId: week.next.id }
  return { date: week.today, sessionId: null }
}

/** The small honest chips under the headline. */
export function weekChips(week, terms) {
  const chips = []
  const planned = week.sessions.filter(s => s.phase !== 'draft')
  if (planned.length) chips.push(`${planned.length} ${planned.length === 1 ? terms?.session || 'session' : terms?.sessions || 'sessions'} planned`)
  const live = week.sessions.find(s => s.mode === 'during')
  if (live) chips.push(`${live.title || terms?.Session || 'Session'} is on now`)
  else if (week.mine.length) chips.push(`You're on ${week.mine[0].title || terms?.session || 'a session'}`)
  const venues = [...new Set(planned.map(s => s.location).filter(Boolean))]
  if (venues.length === 1 && planned.length > 1) chips.push(`All at ${venues[0]}`)
  const leftOpen = week.sessions.filter(s => s.leftOpen)
  if (leftOpen.length) chips.push(`${leftOpen.length} register${leftOpen.length === 1 ? '' : 's'} to close`)
  return chips
}

/**
 * Gentle options for a quiet day. Every suggestion points at something
 * real — the next session, an open register — or honestly offers rest.
 * Nothing here invents a job.
 */
export function quietSuggestions(day, week, { leftOpen = [] } = {}) {
  const out = []
  if (leftOpen.length) {
    out.push({ key: 'close', icon: 'registers', title: `Close ${leftOpen[0].title || 'the last register'}`, detail: `${leftOpen[0].present} still signed in from a finished session — two minutes to tidy.`, sessionId: leftOpen[0].id, action: 'register' })
  }
  const next = week.sessions.find(s => s.session_date > day.date && s.mode !== 'after' && s.phase !== 'draft')
  if (next) {
    const tomorrow = next.session_date === addDays(day.date, 1)
    out.push({
      key: 'ahead',
      icon: 'sessions',
      title: tomorrow ? `Get ${dayLong(next.session_date)} ready` : `Look ahead to ${next.title || 'the next session'}`,
      detail: `${next.title || 'Next session'} · ${dateShort(next.session_date)}${hhmm(next.start_time) ? ` at ${hhmm(next.start_time)}` : ''}${next.location ? ` · ${next.location}` : ''}. A two-minute glance now saves a scramble on the day.`,
      sessionId: next.id,
      action: 'ready',
    })
    out.push({
      key: 'hello',
      icon: 'messaging',
      title: 'Say hello to families',
      detail: `A friendly heads-up about ${next.title || 'the week ahead'}, while there's no rush.`,
      sessionId: next.id,
      action: 'message',
    })
  }
  out.push({ key: 'rest', icon: 'weather', title: 'Actually take the day', detail: 'Quiet days count too. The hub will not invent jobs for you.', action: 'rest' })
  return out.slice(0, 3)
}

/** The one-line sub-label under a day stone. */
export function daySubLabel(day, week) {
  if (day.sessions.length) {
    const s = day.sessions[0]
    const more = day.sessions.length > 1 ? ` +${day.sessions.length - 1} more` : ''
    return `${hhmm(s.start_time) || 'Time to confirm'}${s.location ? ` · ${s.location}` : ''}${more}`
  }
  const next = week.sessions.find(s => s.session_date > day.date && s.phase !== 'draft')
  if (!next) return day.isToday ? 'Rest, or get ahead' : 'Breathing space'
  return next.session_date === addDays(day.date, 1) ? `Get ${dayLong(next.session_date)} ready` : `Next: ${next.title || 'session'} ${dayShort(next.session_date)}`
}
