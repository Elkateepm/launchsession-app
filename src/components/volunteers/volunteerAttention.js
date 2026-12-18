// What the Volunteers hub puts in front of staff: who is on which session,
// which sessions are short, and the list of things that need someone today.
// Pure functions, so the rules are tested and every tab counts the same way.
import { dbsInfo } from './volunteerDbs'
import { isVolunteerRow } from '../../lib/volunteerHours'

const DAY = 86400000

/** YYYY-MM-DD plus n days (calendar dates, no time zone drift). */
export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Whole days from one YYYY-MM-DD (or timestamp) to another. */
export function daysBetween(from, to) {
  if (!from || !to) return null
  const a = Date.parse(String(from).slice(0, 10) + 'T12:00:00Z')
  const b = Date.parse(String(to).slice(0, 10) + 'T12:00:00Z')
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((b - a) / DAY)
}

export const isCancelled = s => !!s?.cancelled_at || s?.status === 'cancelled'

/**
 * The volunteer a session_staff row is for, or null for a staff row. Uses the
 * same test as volunteer hours (lib/volunteerHours), so the hub and the Hours
 * tabs agree on who was a volunteer.
 */
export const volunteerIdOf = row =>
  isVolunteerRow(row) ? (row.user_id || row.volunteer_id || null) : null

/**
 * How a session is covered by volunteers.
 *
 * Only volunteer rows count. The old cards counted every row on the session,
 * so the admin running it showed as "1 confirmed" volunteer, and a session
 * with no volunteer target was given a made-up target of 2 -- which is how
 * an organisation with no volunteers saw "Need 1" on tonight's session.
 *
 *   state 'covered'   target set and met
 *   state 'short'     target set, `short` more needed
 *   state 'booked'    no target, but volunteers are on it
 *   state 'no_target' no target and nobody booked
 */
export function sessionCover(session, staffRows = []) {
  const ids = new Set(staffRows
    .filter(r => r.session_id === session?.id)
    .map(volunteerIdOf).filter(Boolean))
  const booked = ids.size
  const target = Number(session?.volunteer_limit) > 0 ? Number(session.volunteer_limit) : null
  if (target) {
    const short = Math.max(0, target - booked)
    return { booked, target, short, state: short > 0 ? 'short' : 'covered', ids }
  }
  return { booked, target: null, short: 0, state: booked > 0 ? 'booked' : 'no_target', ids }
}

/** Sessions on or after `from` and before `from + days`, not cancelled, in date order. */
export function sessionsBetween(sessions = [], from, days) {
  const to = addDays(from, days)
  return sessions
    .filter(s => s.session_date >= from && s.session_date < to && !isCancelled(s))
    .sort((a, b) => `${a.session_date} ${a.start_time || ''}`.localeCompare(`${b.session_date} ${b.start_time || ''}`))
}

/** One line for the banner: how today looks for volunteers. */
export function todayLine(todaySessions, staffRows) {
  if (!todaySessions.length) return 'No sessions today'
  const covers = todaySessions.map(s => sessionCover(s, staffRows))
  const short = covers.filter(c => c.state === 'short').length
  const n = todaySessions.length
  const sessionsWord = `${n} session${n === 1 ? '' : 's'}`
  if (short) return `${short} of ${sessionsWord} short of volunteers`
  const booked = covers.reduce((sum, c) => sum + c.booked, 0)
  if (!booked) return `${sessionsWord}, no volunteers booked`
  return `${sessionsWord}, ${booked} volunteer${booked === 1 ? '' : 's'} on`
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const firstName = p => (p?.preferred_name || '').trim() || (p?.full_name || p?.first_name || '').trim().split(/\s+/)[0] || 'Someone'
export const when = (date, today) => {
  const d = daysBetween(today, date)
  if (d === 0) return 'Today'
  if (d === 1) return 'Tomorrow'
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
const time = s => (s.start_time ? String(s.start_time).slice(0, 5) : '')

const RANK = { urgent: 0, soon: 1, info: 2 }

/**
 * The hub's to-do list, most urgent first. Every item says where it gets
 * fixed (`go`), one of:
 *   { view }                    a Volunteers sub-tab ({ view: 'directory', filter })
 *   { addTo: session }          the add-volunteers picker for that session
 *   { compose: { ids } }        the message window, to those volunteers
 *   { app, payload }            another part of LaunchSession
 */
export function volunteerToDo({
  today, sessions = [], sessionStaff = [], volunteers = [], invited = [], toInvite = [],
  signUps = [], training = [], enquiries = [], scheme = 'DBS', personalLocked = false,
}) {
  const items = []
  const push = item => items.push(item)

  // 1. Tonight's gaps, one row each: the most time-critical thing on the page.
  for (const s of sessionsBetween(sessions, today, 1)) {
    const c = sessionCover(s, sessionStaff)
    if (c.state !== 'short') continue
    push({
      key: `cover-${s.id}`, tone: 'urgent', icon: '⚠️',
      title: `${s.title} needs ${plural(c.short, 'more volunteer')}`,
      detail: `Today${time(s) ? ` ${time(s)}` : ''}${s.location ? ` · ${s.location}` : ''} · ${c.booked} of ${c.target} booked`,
      action: 'Add volunteers', go: { addTo: s },
    })
  }

  // 2. New sign-ups, flagging the ones that gave no vetting details.
  if (signUps.length) {
    const noDbs = signUps.filter(a => dbsInfo(a) === 'none').length
    const oldest = Math.max(0, ...signUps.map(a => daysBetween(a.submitted_at || a.created_at, today) || 0))
    push({
      key: 'signups', tone: oldest >= 3 ? 'urgent' : 'soon', icon: '📮',
      title: `${plural(signUps.length, 'new sign-up')} to review`,
      detail: [
        oldest >= 1 ? `Oldest waiting ${plural(oldest, 'day')}` : 'Arrived today',
        noDbs ? `${noDbs} with no ${scheme} info` : null,
      ].filter(Boolean).join(' · '),
      action: 'Review', go: { view: 'signups' },
    })
  }

  // 3. People who asked about volunteering through the website.
  if (enquiries.length) {
    push({
      key: 'enquiries', tone: 'soon', icon: '🌐',
      title: `${plural(enquiries.length, 'volunteer enquiry', 'volunteer enquiries')} from your website`,
      detail: enquiries.length === 1
        ? `${(enquiries[0].name || 'Someone').trim()} asked about volunteering. Send them the full application.`
        : 'Send each of them the full application.',
      action: 'Open enquiries', go: { app: 'website', view: 'enquiries' },
    })
  }

  // 4. Gaps over the rest of the week, as one row.
  const week = sessionsBetween(sessions, addDays(today, 1), 6)
  const shortWeek = week.filter(s => sessionCover(s, sessionStaff).state === 'short')
  if (shortWeek.length) {
    const places = shortWeek.reduce((n, s) => n + sessionCover(s, sessionStaff).short, 0)
    push({
      key: 'cover-week', tone: 'soon', icon: '📅',
      title: `${plural(shortWeek.length, 'session')} this week ${shortWeek.length === 1 ? 'is' : 'are'} short`,
      detail: `${plural(places, 'place')} to fill · ${shortWeek.slice(0, 2).map(s => `${s.title} (${when(s.session_date, today)})`).join(', ')}${shortWeek.length > 2 ? '…' : ''}`,
      action: 'See coverage', go: { view: 'coverage' },
    })
  }

  // 5. Vetting expired or running out (only for people allowed to see it).
  if (!personalLocked) {
    const vet = volunteers
      .map(v => ({ v, d: daysBetween(today, v.dbs_expiry) }))
      .filter(x => x.d !== null && x.d <= 30)
      .sort((a, b) => a.d - b.d)
    const expired = vet.filter(x => x.d < 0)
    if (vet.length) {
      push({
        key: 'vetting', tone: expired.length ? 'urgent' : 'soon', icon: '🛡️',
        title: expired.length
          ? (expired.length === 1 ? `${firstName(expired[0].v)}'s ${scheme} check has expired` : `${expired.length} ${scheme} checks have expired`)
          : `${plural(vet.length, `${scheme} check`)} ${vet.length === 1 ? 'expires' : 'expire'} within 30 days`,
        detail: vet.slice(0, 3).map(x => `${firstName(x.v)} (${x.d < 0 ? 'expired' : x.d === 0 ? 'today' : `${x.d}d`})`).join(', '),
        action: 'See who', go: { view: 'directory', filter: 'dbs_expiring' },
      })
    }
  }

  // 6. Training certificates expired or due.
  const activeIds = new Set(volunteers.map(v => v.id))
  const due = training
    .filter(t => activeIds.has(t.volunteer_id))
    .map(t => ({ t, d: daysBetween(today, t.expiry_date) }))
    .filter(x => x.d !== null && x.d <= 30)
  if (due.length) {
    const lapsed = due.filter(x => x.d < 0).length
    push({
      key: 'training', tone: lapsed ? 'urgent' : 'soon', icon: '🎓',
      title: lapsed ? `${plural(lapsed, 'training record')} out of date` : `${plural(due.length, 'training record')} due within 30 days`,
      detail: [...new Set(due.map(x => x.t.training_type).filter(Boolean))].slice(0, 3).join(', '),
      action: 'Open training', go: { view: 'training' },
    })
  }

  // 7. On the directory without a login. Often deliberate (added without an
  //    invite), so it is a reminder, not a job.
  if (toInvite.length) {
    push({
      key: 'to-invite', tone: 'info', icon: '✉️',
      title: `${plural(toInvite.length, 'volunteer')} on your directory without a login`,
      detail: 'They can\'t use the volunteer portal or be added to sessions until you invite them.',
      action: 'See them', go: { view: 'directory', filter: 'no_login' },
    })
  }

  // 8. Invites sent a while ago and still not accepted.
  const stale = invited.filter(p => (daysBetween(p.invited_at || p.created_at, today) ?? 0) >= 7)
  if (stale.length) {
    push({
      key: 'invited', tone: 'info', icon: '⏳',
      title: `${plural(stale.length, 'invite')} not accepted after a week`,
      detail: `${stale.slice(0, 3).map(firstName).join(', ')}${stale.length > 3 ? '…' : ''}. Resend, or check the email address.`,
      action: 'Resend', go: { view: 'signups' },
    })
  }

  // 9. Volunteers who have gone quiet: on the team over a month and on no
  //    session in the last six weeks, with nothing booked.
  const recentOrNext = new Set()
  const sessionsById = Object.fromEntries(sessions.map(s => [s.id, s]))
  const since = addDays(today, -42)
  for (const r of sessionStaff) {
    const s = sessionsById[r.session_id]
    const id = volunteerIdOf(r)
    if (id && s && s.session_date >= since && !isCancelled(s)) recentOrNext.add(id)
  }
  const quiet = volunteers.filter(v => !recentOrNext.has(v.id) && (daysBetween(v.created_at, today) ?? 0) > 30)
  if (quiet.length) {
    push({
      key: 'quiet', tone: 'info', icon: '💤',
      title: `${plural(quiet.length, 'volunteer')} gone quiet`,
      detail: `No session in six weeks and none booked: ${quiet.slice(0, 3).map(firstName).join(', ')}${quiet.length > 3 ? '…' : ''}`,
      action: 'Check in', go: { compose: { ids: quiet.map(v => v.id) } },
    })
  }

  // 10. Sessions this week that never said how many volunteers they need, so
  //     nobody can tell whether they are covered.
  const untargeted = sessionsBetween(sessions, today, 7).filter(s => sessionCover(s, sessionStaff).state === 'no_target')
  if (untargeted.length) {
    const s = untargeted[0]
    push({
      key: 'no-target', tone: 'info', icon: '🎯',
      title: untargeted.length === 1 ? `${s.title} has no volunteer target` : `${untargeted.length} sessions this week have no volunteer target`,
      detail: `Set how many volunteers ${untargeted.length === 1 ? 'it needs' : 'each needs'} and the hub will track the gaps.`,
      action: untargeted.length === 1 ? 'Set target' : 'See sessions',
      go: untargeted.length === 1 ? { app: 'planner', payload: { editSessionId: s.id } } : { view: 'coverage' },
    })
  }

  return items
    .map((item, i) => ({ ...item, i }))
    .sort((a, b) => RANK[a.tone] - RANK[b.tone] || a.i - b.i)
    .map(({ i, ...item }) => item)
}

/** Badge counts for the sub-tabs, so each tab says whether it needs a look. */
export function tabCounts({ today, sessions = [], sessionStaff = [], signUps = [], toInvite = [], invited = [], training = [], volunteers = [] }) {
  const ids = new Set(volunteers.map(v => v.id))
  return {
    // Applications waiting for a decision. People added without an invite
    // are a choice already made, and live in the Directory.
    signups: signUps.length,
    coverage: sessionsBetween(sessions, today, 7).filter(s => sessionCover(s, sessionStaff).state === 'short').length,
    training: training.filter(t => ids.has(t.volunteer_id)).filter(t => { const d = daysBetween(today, t.expiry_date); return d !== null && d <= 30 }).length,
  }
}
