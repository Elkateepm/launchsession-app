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
import { equipmentList, fit, normalisePlan, nowInPlan, toMinutes, withTimes } from '../../lib/sessionPlan'
import { isCancelled, isOnDay, isSignedIn, isSignedOut, isStaffOnSite, sessionEndDate } from './todayModel'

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

const broadcastReached = b => (b.emailed_count || 0) > 0 || ['sent', 'completed'].includes(b.status)

/**
 * The prep checklist for one session. Each item: { key, label, detail,
 * state: 'done' | 'todo' | 'unknown', manual, action } where action names
 * the hub route that fixes it ('team' | 'register' | 'message' | 'plan').
 */
export function prepChecklist(s, { attendance, staff, broadcasts, staffNames = {}, terms } = {}) {
  const rows = attendance?.filter(a => a.session_id === s.id)
  const team = staff?.filter(a => a.session_id === s.id)
  const sent = broadcasts?.filter(b => b.session_id === s.id && broadcastReached(b))
  const ticks = s.prep_ticks && typeof s.prep_ticks === 'object' ? s.prep_ticks : {}
  const plan = normalisePlan(s.plan)
  const kit = equipmentList(plan).map(e => e.item)
  const names = (team || []).map(r => staffNames[r.user_id || r.volunteer_id]).filter(Boolean)
  const items = []

  if (!team) {
    items.push({ key: 'team', label: "Confirm who's leading", detail: 'Team check unavailable right now.', state: 'unknown', action: 'team' })
  } else if (team.length === 0) {
    items.push({ key: 'team', label: "Confirm who's leading", detail: 'Nobody is on the team yet — add who is running it.', state: 'todo', action: 'team' })
  } else if (s.min_staff && team.length < s.min_staff) {
    items.push({ key: 'team', label: "Confirm who's leading", detail: `${team.length} of ${s.min_staff} team members assigned${names.length ? ` — ${names.join(', ')}` : ''}.`, state: 'todo', action: 'team' })
  } else {
    items.push({ key: 'team', label: "Confirm who's leading", detail: names.length ? `${names.join(', ')} on the team.` : `${team.length} on the team.`, state: 'done', action: 'team' })
  }

  if (!broadcasts) {
    items.push({ key: 'families', label: 'Message families', detail: 'Messaging check unavailable right now.', state: 'unknown', action: 'message' })
  } else if (sent.length) {
    const last = sent[sent.length - 1]
    const when = last.sent_at || last.created_at
    const reached = sent.reduce((n, b) => n + (b.emailed_count || 0), 0)
    items.push({ key: 'families', label: 'Message families', detail: `Messaged${when ? ` ${dateShort(String(when).slice(0, 10))}` : ''}${reached ? ` · ${reached} reached` : ''}.`, state: 'done', action: 'message' })
  } else {
    items.push({ key: 'families', label: 'Message families', detail: 'Time, place, and what to bring — a draft is ready below.', state: 'todo', action: 'message' })
  }

  if (!rows) {
    items.push({ key: 'expected', label: 'Expected list started', detail: 'Register check unavailable right now.', state: 'unknown', action: 'register' })
  } else if (rows.length) {
    items.push({ key: 'expected', label: 'Expected list started', detail: `${rows.length} ${terms?.people || 'young people'} on the list, so the register is one tap on the day.`, state: 'done', action: 'register' })
  } else {
    items.push({ key: 'expected', label: 'Expected list started', detail: 'Nobody on the list yet — add who is expected.', state: 'todo', action: 'register' })
  }

  items.push({
    key: 'kit',
    label: 'Kit & space ready',
    detail: kit.length ? `${kit.join(', ')} — in the building and ready.` : 'Everything the session needs, in the building.',
    state: ticks.kit ? 'done' : 'todo',
    manual: true,
  })

  if (s.venue_confirmation_required) {
    items.push({
      key: 'venue',
      label: 'Venue confirmed',
      detail: s.location ? `${s.location} booked and confirmed.` : 'The venue is booked and confirmed.',
      state: ticks.venue ? 'done' : 'todo',
      manual: true,
    })
  }

  const known = items.filter(i => i.state !== 'unknown')
  const done = known.filter(i => i.state === 'done').length
  return {
    items,
    done,
    total: known.length,
    unknown: items.length - known.length,
    ready: known.length > 0 && done === known.length,
    label: !known.length ? 'Readiness unavailable' : done === known.length ? 'All ready. See you there' : done === 0 ? 'Not started yet — tap to get ready' : `${done} of ${known.length} prep steps done`,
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
  const parts = [`Hi everyone! ${s.title || 'Our session'} is on ${when}${time ? ` at ${time}` : ''}${s.location ? ` at ${s.location}` : ''}.`]
  if (!s.location) parts.push('We will confirm the venue shortly.')
  if (!time) parts.push('We will confirm the start time shortly.')
  const description = typeof s.description === 'string' ? s.description.trim() : ''
  if (description) parts.push(description.length > 220 ? `${description.slice(0, 217).trim()}…` : description)
  parts.push('See you there!')
  if (orgName) parts.push(`— ${orgName}`)
  return parts.join(' ')
}

const PLAN_GROUPS = [
  { key: 'start', label: 'Start', kinds: ['welcome', 'warmup', 'icebreaker'], empty: 'How it opens — a warm-up everyone knows.' },
  { key: 'main', label: 'Main event', kinds: ['skill', 'game', 'activity', 'discussion'], empty: 'The heart of the session.' },
  { key: 'finish', label: 'Finish', kinds: ['break', 'cooldown', 'reflection', 'admin'], empty: 'How it lands — shout-outs and a calm close.' },
]

/** The four prompts, filled from the session's real plan blocks. */
export function planPrompts(s) {
  const blocks = withTimes(normalisePlan(s.plan), s.start_time)
  const groups = PLAN_GROUPS.map(g => ({
    ...g,
    lines: blocks.filter(b => g.kinds.includes(b.kind)).map(b => ({ title: b.title || b.kind, minutes: b.minutes, start: b.start })),
  }))
  const kit = equipmentList(blocks)
  groups.splice(2, 0, {
    key: 'kit',
    label: 'Kit & bits',
    lines: kit.map(e => ({ title: e.item, detail: e.uses.join(', ') })),
    empty: 'What to bring — it builds itself from the plan.',
  })
  return { groups, fit: fit(blocks, s), count: blocks.length }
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
  const { attendance, staff, broadcasts, staffNames, currentUserId, now, terms } = ctx
  const rows = attendance?.filter(a => a.session_id === s.id)
  const team = staff?.filter(a => a.session_id === s.id)
  const phase0 = sessionPhase(s, now)
  const phase = !s.start_time && !['completed', 'draft'].includes(phase0) ? 'scheduled' : phase0
  const marked = rows?.filter(a => isSignedIn(a) || isSignedOut(a) || a.status === 'absent').length
  const present = rows ? rows.filter(isSignedIn).length : null
  const checklist = prepChecklist(s, { attendance, staff, broadcasts, staffNames, terms })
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
    youreOnIt: !!currentUserId && (s.lead_staff_id === currentUserId || (team || []).some(r => (r.user_id || r.volunteer_id) === currentUserId)),
    checklist,
    countdown: countdownLabel(s, now),
  }
}

/**
 * Seven days from today (Europe/London). A session sits on its start day;
 * one that started earlier and is still running today also sits on today,
 * so a trip mid-way never vanishes from the page.
 */
export function buildWeek(sessions, attendance, staff, broadcasts, { now = new Date(), currentUserId = null, staffNames = {}, terms } = {}) {
  const today = londonDate(now)
  const live = (sessions || []).filter(s => !isCancelled(s))
  const enriched = live.map(s => enrich(s, { attendance, staff, broadcasts, staffNames, currentUserId, now, terms }))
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
