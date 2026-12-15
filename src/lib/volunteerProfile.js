import { inviteStatus } from './inviteStatus'
import { summariseHours } from './volunteerHours'
import { todayInLondon } from './today'

// What the volunteer profile window shows about one person: who they are,
// where their account stands, when they last volunteered, what they are
// booked on next, and their hours.
//
// Hours use summariseHours (lib/volunteerHours.js), the same rule as the
// volunteer's own Hours tab and the Volunteers hub: time on the register,
// from signed in to signed out. Being booked counts nothing.

/**
 * One shape for both kinds of volunteer: a user_profiles row (they have an
 * account) or a volunteer_applications row (on the org's records, no account).
 */
export function volunteerPerson(record, kind = 'profile') {
  if (!record) return null
  if (kind === 'application') {
    const name = `${record.first_name || ''} ${record.last_name || ''}`.trim()
    return {
      kind: 'application',
      id: record.id,
      name: name || record.email || 'Volunteer',
      email: record.email || null,
      phone: record.phone || null,
      photo_url: null,
      date_of_birth: record.dob || null,
      address: record.address || null,
      postcode: record.postcode || null,
      skills: record.skills || [],
      interests: [],
      availability: record.availability || null,
      emergency_contact_name: record.emergency_contact_name || null,
      emergency_contact_phone: record.emergency_contact_phone || null,
      emergency_contact_relationship: null,
      dbs_number: record.dbs_number || null,
      dbs_expiry: record.dbs_expiry || null,
      notes: record.notes || null,
      submitted_at: record.submitted_at || null,
      application_status: record.status || null,
      raw: record,
    }
  }
  return {
    kind: 'profile',
    id: record.id,
    name: record.full_name || `${record.first_name || ''} ${record.last_name || ''}`.trim() || record.email || 'Volunteer',
    email: record.email || null,
    phone: record.phone || null,
    photo_url: record.photo_url || null,
    date_of_birth: record.date_of_birth || null,
    address: [record.address, record.city].filter(Boolean).join(', ') || null,
    postcode: record.postcode || null,
    skills: record.skills || [],
    interests: record.interests || [],
    availability: record.availability || null,
    emergency_contact_name: record.emergency_contact_name || null,
    emergency_contact_phone: record.emergency_contact_phone || null,
    emergency_contact_relationship: record.emergency_contact_relationship || null,
    dbs_number: record.dbs_number || null,
    dbs_expiry: record.dbs_expiry || null,
    notes: record.application_notes || null,
    submitted_at: null,
    status: record.status || null,
    raw: record,
  }
}

/** Where their LaunchSession account stands, in words a manager would use. */
export function accountStatus(person) {
  if (!person) return { key: 'unknown', label: 'Unknown', tone: 'neutral' }
  if (person.kind === 'application') {
    if (person.application_status === 'pending') return { key: 'applied', label: 'Applied, not reviewed', tone: 'warn' }
    return { key: 'not_invited', label: 'Not invited yet', tone: 'neutral' }
  }
  const status = person.raw?.status
  if (status === 'pending_invite') return { key: 'invited', label: inviteStatus(person.raw), tone: 'warn' }
  if (status === 'active') return { key: 'signed_up', label: 'Signed up', tone: 'ok' }
  return { key: 'pending', label: 'Waiting for approval', tone: 'warn' }
}

/**
 * This person's session_staff rows. Newer rows carry user_id; older ones
 * volunteer_id. Where both exist for one session it is one visit, so keep a
 * single row: the one with a sign-in (the earliest), else the first.
 */
export function rowsForVolunteer(sessionStaff = [], personId) {
  if (!personId) return []
  const bySession = new Map()
  for (const row of sessionStaff) {
    if (row.user_id !== personId && row.volunteer_id !== personId) continue
    const kept = bySession.get(row.session_id)
    if (!kept) { bySession.set(row.session_id, row); continue }
    if (!kept.signed_in_at && row.signed_in_at) bySession.set(row.session_id, row)
    else if (kept.signed_in_at && row.signed_in_at && new Date(row.signed_in_at) < new Date(kept.signed_in_at)) bySession.set(row.session_id, row)
  }
  return [...bySession.values()]
}

const sortKey = s => `${s.session_date || ''}T${s.start_time || '00:00:00'}`

/** The next session they are booked on that has not finished for them. */
export function nextBookedSession(rows = [], sessionsById = {}, today = todayInLondon()) {
  return rows
    .filter(row => !row.signed_out_at)
    .map(row => sessionsById[row.session_id])
    .filter(s => s && s.session_date >= today && !s.closed_at && !s.cancelled_at && s.status !== 'cancelled')
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))[0] || null
}

/**
 * Everything the window's numbers need. `rows` are this person's session_staff
 * rows; `sessionsById` must hold every session they appear on.
 */
export function volunteerActivity(rows = [], sessionsById = {}, now = new Date(), recentCount = 5) {
  const summary = summariseHours(rows, sessionsById, now)
  const last = summary.entries[0] || null
  return {
    totalMinutes: summary.totalMinutes,
    monthMinutes: summary.monthMinutes,
    yearMinutes: summary.yearMinutes,
    sessionCount: summary.sessionCount,
    live: summary.live,
    lastVolunteered: last ? { session: last.session, day: last.day, minutes: last.minutes, live: last.live } : null,
    nextBooked: nextBookedSession(rows, sessionsById, todayInLondon(now)),
    recent: summary.entries.slice(0, recentCount).map(e => ({ id: e.row.id || e.row.session_id, session: e.session, day: e.day, minutes: e.minutes, live: e.live })),
    bookedCount: rows.length,
  }
}

/** "Mon morning, Tue evening", "Weekends", or null. Handles every shape stored. */
export function availabilityText(availability) {
  if (!availability) return null
  if (Array.isArray(availability)) return availability.length ? availability.join(', ') : null
  if (typeof availability === 'string') return availability || null
  if (typeof availability !== 'object') return null
  const grid = availability.grid
  if (grid && typeof grid === 'object') {
    const parts = Object.entries(grid)
      .filter(([, slots]) => Array.isArray(slots) && slots.length)
      .map(([day, slots]) => `${day} ${slots.join(' & ')}`)
    return parts.length ? parts.join(', ') : null
  }
  const days = Object.entries(availability).filter(([, on]) => on === true).map(([day]) => day)
  return days.length ? days.join(', ') : null
}

/** "Tue 3 Dec 2026". */
export function shortDate(day) {
  if (!day) return null
  const date = new Date(`${String(day).slice(0, 10)}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' }).replace(',', '')
}

/** "today", "yesterday", "5 days ago", "3 weeks ago", "4 months ago". */
export function howLongAgo(day, today = todayInLondon()) {
  if (!day) return null
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${String(day).slice(0, 10)}T12:00:00Z`)) / 86400000)
  if (Number.isNaN(days)) return null
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  if (days < 730) return `${Math.floor(days / 30)} months ago`
  return `${Math.floor(days / 365)} years ago`
}
