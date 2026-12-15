// Who is booked on one session, and the edits the session card makes to it.
//
// The card writes to the same rows as the session form (lib/sessionSave.js)
// and the volunteer portal, so the register sees the same people:
//   young people → attendance, status 'expected'
//   staff        → session_staff, role 'support' (the lead is set on the form)
//   volunteers   → session_staff, user_id + role 'volunteer', as the portal books them
// Older volunteer rows carry volunteer_id instead of user_id; they are read
// and removed, never written.
//
// The same rule as the form: anyone signed in, signed out or marked absent is
// a record of what happened, so only people who are still just "expected"
// come off.

import { supabase } from './supabase'
import { defaultTimes, entryProblem, londonIso, sheetDates } from './paperRegister'

export const KINDS = ['young', 'staff', 'volunteers']

export const isVolunteerRow = row => row.role === 'volunteer' || (!row.user_id && !!row.volunteer_id)
export const personId = row => row.user_id || row.volunteer_id || null

/** Can this register row come off without losing a record? */
export const childRemovable = row => !row.status || row.status === 'expected'
/** Can this team row come off? Not once they have been signed in, and not the lead. */
export const teamRemovable = (row, session) =>
  !row.signed_in_at && row.attended !== true && !(row.user_id && row.user_id === session?.lead_staff_id && !isVolunteerRow(row))

/** Per-session staff and volunteer counts from bare session_staff rows. */
export function teamCounts(rows) {
  const out = {}
  for (const r of rows || []) {
    const c = out[r.session_id] || (out[r.session_id] = { staff: 0, volunteers: 0, staffIds: [], volunteerIds: [] })
    if (isVolunteerRow(r)) { c.volunteers += 1; if (personId(r)) c.volunteerIds.push(personId(r)) }
    else { c.staff += 1; if (personId(r)) c.staffIds.push(personId(r)) }
  }
  return out
}

const fullName = c => [c.first_name, c.last_name].filter(Boolean).join(' ').trim()

/**
 * The roster in display shape. `register` is attendance rows with child_id;
 * `team` is session_staff rows; `children` and `people` are id → record maps.
 */
export function buildRoster({ session, register = [], team = [], children = {}, people = {} }) {
  const young = register.map(r => {
    const c = children[r.child_id]
    return { rowId: r.id, id: r.child_id, name: c ? fullName(c) || 'Unnamed' : 'Not found', sub: c?.group_name || '', status: r.status || 'expected', removable: childRemovable(r), att: r }
  }).sort((a, b) => a.name.localeCompare(b.name))
  const teamRows = kind => team.filter(r => (kind === 'volunteers') === isVolunteerRow(r)).map(r => {
    const id = personId(r), p = people[id]
    const lead = !isVolunteerRow(r) && !!r.user_id && r.user_id === session?.lead_staff_id
    return { rowId: r.id, id, name: p?.full_name || (kind === 'volunteers' ? 'Volunteer' : 'Team member'), sub: lead ? 'Lead' : p?.job_title || '', lead, signedIn: !!r.signed_in_at, attended: !!r.signed_in_at || r.attended === true, removable: teamRemovable(r, session) }
  }).sort((a, b) => (b.lead - a.lead) || a.name.localeCompare(b.name))
  return { young, staff: teamRows('staff'), volunteers: teamRows('volunteers') }
}

/** Search across names and the extra line. */
export function matches(person, query) {
  const q = (query || '').trim().toLowerCase()
  if (!q) return true
  return `${person.name} ${person.sub || ''}`.toLowerCase().includes(q)
}

/** Everyone who can still be added: not already booked. */
export function available(options, roster) {
  const on = new Set(roster.map(p => p.id))
  return options.filter(o => !on.has(o.id))
}

// ─── Reading ─────────────────────────────────────────────────────

/** Who is on the session now. Throws if either part cannot be read. */
export async function loadRoster(org, session) {
  const [reg, team] = await Promise.all([
    supabase.from('attendance').select('id, child_id, status, signed_in_at, signed_out_at').eq('org_id', org.id).eq('session_id', session.id),
    supabase.from('session_staff').select('id, user_id, volunteer_id, role, attended, signed_in_at').eq('org_id', org.id).eq('session_id', session.id),
  ])
  if (reg.error) throw reg.error
  if (team.error) throw team.error
  return { register: reg.data || [], team: team.data || [] }
}

/**
 * The people who can be picked, from the org's own records: active young
 * people (with their group), assignable staff (the same list the session form
 * offers), and active volunteers with an account.
 */
export async function loadOptions(org) {
  const [kids, staff, vols] = await Promise.all([
    supabase.from('children').select('id, first_name, last_name, group_name').eq('org_id', org.id).eq('active', true).order('first_name'),
    supabase.rpc('session_assignable_staff'),
    supabase.from('user_profiles').select('id, full_name, status').eq('org_id', org.id).eq('role', 'volunteer').order('full_name'),
  ])
  if (kids.error) throw kids.error
  let staffList
  if (staff.error) {
    // Managers are not allowed the HR-backed list; fall back to the logins.
    const { data, error } = await supabase.from('user_profiles').select('id, full_name, role, status').eq('org_id', org.id).in('role', ['owner', 'admin', 'manager', 'staff']).order('full_name')
    if (error) throw error
    staffList = (data || []).filter(p => p.status !== 'inactive' && p.status !== 'suspended').map(p => ({ id: p.id, name: p.full_name || 'Unnamed', sub: '' }))
  } else {
    staffList = (staff.data || []).filter(s => s.is_active && s.user_id).map(s => ({ id: s.user_id, name: s.full_name || 'Unnamed', sub: [s.job_title, s.on_leave_today ? 'On leave today' : ''].filter(Boolean).join(' · '), compliance: s.compliance }))
  }
  return {
    young: (kids.data || []).map(c => ({ id: c.id, name: fullName(c) || 'Unnamed', sub: c.group_name || '', group: c.group_name || '' })),
    staff: staffList.sort((a, b) => a.name.localeCompare(b.name)),
    volunteers: (vols.data || []).filter(v => !v.status || v.status === 'active').map(v => ({ id: v.id, name: v.full_name || 'Unnamed volunteer', sub: '' })),
  }
}

// ─── Writing ─────────────────────────────────────────────────────

const noRows = 'That did not save. You may not have permission to change who is on this session.'

/** Book people of one kind. Returns { error } on failure. */
export async function addPeople(org, session, kind, ids) {
  if (!ids.length) return {}
  const base = { org_id: org.id, session_id: session.id }
  const query = kind === 'young'
    ? supabase.from('attendance').insert(ids.map(child_id => ({ ...base, child_id, status: 'expected' })))
    : supabase.from('session_staff').insert(ids.map(user_id => ({ ...base, user_id, role: kind === 'volunteers' ? 'volunteer' : 'support' })))
  const { data, error } = await query.select('id')
  if (error) return { error }
  if (!data?.length) return { error: { message: noRows } }
  return {}
}

/** Take one person off. Refuses anyone who has a record on the register. */
export async function removePerson(org, session, kind, person) {
  if (!person.removable) return { error: { message: kind === 'young' ? 'They are already marked on the register, so they stay as a record.' : 'They have already been signed in, so they stay as a record.' } }
  const table = kind === 'young' ? 'attendance' : 'session_staff'
  let query = supabase.from(table).delete().eq('org_id', org.id).eq('session_id', session.id).eq('id', person.rowId)
  // Checked again in the delete itself, in case they were signed in meanwhile.
  query = kind === 'young' ? query.or('status.is.null,status.eq.expected') : query.is('signed_in_at', null)
  const { data, error } = await query.select('id')
  if (error) return { error }
  if (!data?.length) return { error: { message: noRows } }
  return {}
}

/**
 * Mark the session as walk-in (or not): the same allow_walk_ins flag as the
 * Walk-ins chip on the session form. It does not touch the list; anyone
 * already expected stays expected.
 */
export async function setWalkIn(org, session, on) {
  const { data, error } = await supabase.from('sessions').update({ allow_walk_ins: !!on }).eq('org_id', org.id).eq('id', session.id).select('id')
  if (error) return { error }
  if (!data?.length) return { error: { message: 'That did not save. You may not have permission to change this session.' } }
  return {}
}

/** The young people button on the card: what number and words to show. */
export function youngTile({ count, walkIn, phase, terms }) {
  // People counted at the door without names (headcounts) are there too.
  const counted = count.counted || 0
  if (phase === 'live') {
    if (counted) return { value: count.signedIn + counted, label: count.signedIn ? `here · ${counted} counted at the door` : 'counted at the door' }
    return { value: count.signedIn, label: walkIn && !count.total ? 'signed in · walk-in' : `of ${count.total} signed in` }
  }
  if (phase === 'past') return { value: count.signedIn + counted, label: counted ? `attended · ${counted} counted` : 'attended' }
  if (walkIn && !count.total) return { value: 'Walk-in', label: 'no list needed' }
  return { value: count.total, label: walkIn ? `expected + walk-ins` : `${terms.people} expected` }
}

// ─── Telling people they have been added ────────────────────────

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** The email the volunteers added to a session are sent. */
export function volunteerAddedEmail(session) {
  const date = session.session_date ? new Date(`${session.session_date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }) : ''
  const time = session.start_time ? ` at ${session.start_time.slice(0, 5)}` : ''
  const where = session.location ? ` at ${esc(session.location)}` : ''
  return {
    subject: `You've been added to ${session.title}`,
    body_html: `<p>Hi {{FirstName}},</p><p>You've been added as a volunteer for <strong>${esc(session.title)}</strong>${date ? ` on ${esc(date)}${time}` : ''}${where}.</p><p>See you there!</p>`,
  }
}

/**
 * Tell the people just added: a STAFF_ADDED_TO_SESSION push (which also
 * writes the in-app notification) for staff and volunteers alike, plus the
 * volunteer-worded email when `volunteerEmail` is set — staff do not get
 * that email. Best effort: the booking has already saved, so a failed
 * notice is reported back rather than undoing anything. Both endpoints
 * check the sender's role and re-filter the ids by organisation, and the
 * push endpoint applies each recipient's own notification preferences, so
 * nobody is excluded here — adding yourself notifies you, as it does for
 * volunteers.
 */
export async function notifyAddedToSession(org, session, ids, { volunteerEmail = false } = {}) {
  if (!ids.length) return { sent: false, pushed: false, emailed: false }
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  if (!token) return { sent: false, pushed: false, emailed: false }
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    .then(r => r.ok).catch(() => false)
  const push = post('/api/send-form-email', { type: 'push', event_type: 'STAFF_ADDED_TO_SESSION', target_user_ids: ids, session_id: session.id })
  if (!volunteerEmail) {
    const pushed = await push
    return { sent: pushed, pushed, emailed: false }
  }
  const [pushed, emailed] = await Promise.all([
    push,
    post('/api/send-volunteer-broadcast', { org_id: org.id, channel: 'email', ...volunteerAddedEmail(session), audience: { volunteer_ids: ids }, audience_label: `${session.title} volunteers` }),
  ])
  return { sent: pushed || emailed, pushed, emailed }
}

/** Email and push the volunteers just added, as the Volunteers page does. */
export async function notifyVolunteersAdded(org, session, ids) {
  return notifyAddedToSession(org, session, ids, { volunteerEmail: true })
}

// ─── Correcting after the session ────────────────────────────────
//
// Once a session has finished, who came is a record. An admin may still put
// it right afterwards: someone who came but was never signed in, or a member
// of the team who helped but was never booked. Being added afterwards means
// being THERE, so the people added are recorded as attended, from the
// session's start to its end unless other times are given:
//   young people → attendance signed in and out, through save_paper_register:
//                  the same path as typing up a paper register, so a closed
//                  register also logs it as a correction (attendance_corrections
//                  and attendance_audit_log) in one transaction
//   staff and volunteers → session_staff with attended and signed in/out at
//                  those times, so volunteer hours count them
// Only owners, admins and staff: save_paper_register refuses anyone else on a
// closed register, and the same line is used for the team.

export const AFTER_ROLES = ['owner', 'admin', 'staff']

/** The times to record people at, from the session itself. */
export const afterDefaults = session => defaultTimes(session)

/** A problem with the times to record, or null. */
export function afterTimesProblem(times, session) {
  return entryProblem({ kind: 'in_out', in: times?.in, out: times?.out }, session)
}

/** The two instants for "there from in to out" on this session's own day(s). */
export function afterInstants(times, session) {
  if (afterTimesProblem(times, session)) return null
  const { inDate, outDate, crosses } = sheetDates(session)
  const endTime = (session?.end_time || '').slice(0, 5)
  const arrivalDay = crosses && times.in <= endTime ? outDate : inDate
  const departureDay = crosses && times.out < times.in ? outDate : arrivalDay
  const arrived = londonIso(arrivalDay, times.in)
  const departed = londonIso(departureDay, times.out)
  if (!arrived || !departed || Date.parse(departed) < Date.parse(arrived)) return null
  return { arrived, departed }
}

/** Is this register row still waiting to be marked (so it can be marked as there)? */
export const childMarkable = row => !row.status || row.status === 'expected' || row.status === 'absent'
/** Is this team row booked but never signed in? */
export const teamMarkable = row => !row.signed_in_at && row.attended !== true

/**
 * The paper-register entries that record these young people as there.
 * `people` is [{ id, att }] where att is their attendance row or null.
 * The previous marks go too, so a change on another device refuses the batch.
 */
export function afterEntries(people, instants) {
  return people.map(({ id, att }) => ({
    child_id: id, attendance_id: att?.id || null, previous_status: att?.status ?? null,
    previous_in: att?.signed_in_at || null, previous_out: att?.signed_out_at || null,
    status: 'signed_out', arrived: instants.arrived, departed: instants.departed,
  }))
}

const afterError = e => ({
  message: e?.code === '40001' ? 'The register changed on another device. Nothing was saved. Close this, reopen it and try again.'
    : e?.code === '42501' ? 'That did not save. Your access does not let you correct this register, or your organisation is read-only.'
    : e?.message || 'That did not save. Try again.',
})

/**
 * Record people as having been there after the session. `people` is
 * [{ id, att? , rowId? }]: young people use `att` (their current row or
 * none), team members use `rowId` when they were already booked.
 */
export async function addAfter(org, session, kind, people, times) {
  if (!people.length) return {}
  const instants = afterInstants(times, session)
  if (!instants) return { error: { message: afterTimesProblem(times, session) || 'Check the times.' } }
  if (kind === 'young') {
    const { data, error } = await supabase.rpc('save_paper_register', {
      p_org: org.id, p_session: session.id, p_date: session.session_date, p_closed: !!session.closed_at,
      p_entries: afterEntries(people, instants),
    })
    if (error) return { error: afterError(error) }
    if (data?.rows?.length !== people.length) return { error: { message: 'Could not confirm the save. Check the register before trying again.' } }
    return {}
  }
  const there = { attended: true, signed_in_at: instants.arrived, signed_out_at: instants.departed }
  const booked = people.filter(p => p.rowId)
  const fresh = people.filter(p => !p.rowId)
  if (fresh.length) {
    const base = { org_id: org.id, session_id: session.id }
    const { data, error } = await supabase.from('session_staff')
      .insert(fresh.map(p => ({ ...base, user_id: p.id, role: kind === 'volunteers' ? 'volunteer' : 'support', ...there }))).select('id')
    if (error) return { error: afterError(error) }
    if (!data?.length) return { error: { message: noRows } }
  }
  for (const p of booked) {
    // Only someone still not signed in: a real sign-in is never overwritten.
    const { data, error } = await supabase.from('session_staff').update(there)
      .eq('org_id', org.id).eq('session_id', session.id).eq('id', p.rowId).is('signed_in_at', null).select('id')
    if (error) return { error: afterError(error) }
    if (!data?.length) return { error: { message: 'They were signed in on another device meanwhile. Close this and check.' } }
  }
  return {}
}
