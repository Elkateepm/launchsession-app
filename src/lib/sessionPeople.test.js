import { afterEntries, afterInstants, afterTimesProblem, childMarkable, teamMarkable, available, buildRoster, childRemovable, isVolunteerRow, matches, teamCounts, teamRemovable } from './sessionPeople'

jest.mock('./supabase', () => ({ supabase: {} }))

const session = { id: 's1', lead_staff_id: 'lead' }

test('volunteer rows: role volunteer, or an old row with only volunteer_id', () => {
  expect(isVolunteerRow({ user_id: 'u', role: 'volunteer' })).toBe(true)
  expect(isVolunteerRow({ volunteer_id: 'v', role: 'lead' })).toBe(true)
  expect(isVolunteerRow({ user_id: 'u', role: 'support' })).toBe(false)
})

test('counts staff and volunteers apart, per session', () => {
  const c = teamCounts([
    { session_id: 'a', user_id: 'lead', role: 'lead' },
    { session_id: 'a', user_id: 'v1', role: 'volunteer' },
    { session_id: 'a', volunteer_id: 'v2', role: 'volunteer' },
    { session_id: 'b', user_id: 's2', role: 'support' },
  ])
  expect(c.a).toMatchObject({ staff: 1, volunteers: 2, staffIds: ['lead'], volunteerIds: ['v1', 'v2'] })
  expect(c.b).toMatchObject({ staff: 1, volunteers: 0 })
})

test('only people still just expected can come off the register', () => {
  expect(childRemovable({ status: 'expected' })).toBe(true)
  expect(childRemovable({ status: null })).toBe(true)
  expect(childRemovable({ status: 'signed_in' })).toBe(false)
  expect(childRemovable({ status: 'absent' })).toBe(false)
})

test('the lead and anyone signed in stay on the team', () => {
  expect(teamRemovable({ user_id: 'lead', role: 'lead' }, session)).toBe(false)
  expect(teamRemovable({ user_id: 's2', role: 'support', signed_in_at: '2026-12-08T10:00:00Z' }, session)).toBe(false)
  expect(teamRemovable({ user_id: 's2', role: 'support', attended: true }, session)).toBe(false)
  expect(teamRemovable({ user_id: 's2', role: 'support' }, session)).toBe(true)
  expect(teamRemovable({ user_id: 'v1', role: 'volunteer' }, session)).toBe(true)
})

test('builds the roster by kind, lead first, with names from the records', () => {
  const r = buildRoster({
    session,
    register: [{ id: 'a1', child_id: 'c1', status: 'expected' }, { id: 'a2', child_id: 'c2', status: 'signed_in' }],
    team: [{ id: 't1', user_id: 's2', role: 'support' }, { id: 't2', user_id: 'lead', role: 'lead' }, { id: 't3', user_id: 'v1', role: 'volunteer' }],
    children: { c1: { first_name: 'Mia', last_name: 'Ogundimu', group_name: 'Scouts' }, c2: { first_name: 'Kai', last_name: 'Nakamura' } },
    people: { lead: { full_name: 'Sam Taylor' }, s2: { full_name: 'Aisha Rahman' }, v1: { full_name: 'Priya Shah' } },
  })
  expect(r.young.map(p => [p.name, p.removable])).toEqual([['Kai Nakamura', false], ['Mia Ogundimu', true]])
  expect(r.staff.map(p => [p.name, p.sub, p.removable])).toEqual([['Sam Taylor', 'Lead', false], ['Aisha Rahman', '', true]])
  expect(r.volunteers.map(p => p.name)).toEqual(['Priya Shah'])
})

test('search and what is left to add', () => {
  expect(matches({ name: 'Mia Ogundimu', sub: 'Scouts' }, 'scout')).toBe(true)
  expect(matches({ name: 'Mia Ogundimu' }, 'kai')).toBe(false)
  expect(available([{ id: 'a' }, { id: 'b' }], [{ id: 'a' }]).map(o => o.id)).toEqual(['b'])
})

test('the volunteer email escapes what staff typed', () => {
  const { volunteerAddedEmail } = require('./sessionPeople')
  const m = volunteerAddedEmail({ title: 'Art <b>& craft</b>', session_date: '2026-12-09', start_time: '10:00:00', location: 'Hall "B"' })
  expect(m.subject).toBe("You've been added to Art <b>& craft</b>")
  expect(m.body_html).toContain('Art &lt;b&gt;&amp; craft&lt;/b&gt;')
  expect(m.body_html).toContain('Wednesday 9 December at 10:00 at Hall &quot;B&quot;')
})

test('the card says Walk-in instead of 0 expected', () => {
  const { youngTile } = require('./sessionPeople')
  const terms = { people: 'young people' }
  expect(youngTile({ count: { total: 0, signedIn: 0 }, walkIn: true, phase: 'upcoming', terms })).toEqual({ value: 'Walk-in', label: 'no list needed' })
  expect(youngTile({ count: { total: 3, signedIn: 0 }, walkIn: true, phase: 'upcoming', terms })).toEqual({ value: 3, label: 'expected + walk-ins' })
  expect(youngTile({ count: { total: 3, signedIn: 0 }, walkIn: false, phase: 'upcoming', terms })).toEqual({ value: 3, label: 'young people expected' })
  expect(youngTile({ count: { total: 0, signedIn: 4 }, walkIn: true, phase: 'live', terms })).toEqual({ value: 4, label: 'signed in · walk-in' })
  expect(youngTile({ count: { total: 5, signedIn: 4 }, walkIn: true, phase: 'past', terms })).toEqual({ value: 4, label: 'attended' })
})

describe('correcting after the session', () => {
  const winter = { session_date: '2026-12-08', start_time: '17:15:00', end_time: '19:15:00' }
  const summer = { session_date: '2026-07-08', start_time: '17:15:00', end_time: '19:15:00' }
  const overnight = { session_date: '2026-12-08', start_time: '22:00:00', end_time: '02:00:00' }

  test('times are London wall-clock times on the session day, across GMT and BST', () => {
    expect(afterInstants({ in: '17:15', out: '19:15' }, winter)).toEqual({ arrived: '2026-12-08T17:15:00.000Z', departed: '2026-12-08T19:15:00.000Z' })
    expect(afterInstants({ in: '17:15', out: '19:15' }, summer)).toEqual({ arrived: '2026-07-08T16:15:00.000Z', departed: '2026-07-08T18:15:00.000Z' })
  })

  test('an overnight session takes its departure on the next day', () => {
    expect(afterInstants({ in: '22:00', out: '02:00' }, overnight)).toEqual({ arrived: '2026-12-08T22:00:00.000Z', departed: '2026-12-09T02:00:00.000Z' })
  })

  test('missing or backwards times are refused', () => {
    expect(afterTimesProblem({ in: '', out: '19:15' }, winter)).toBe('Add the time they arrived.')
    expect(afterTimesProblem({ in: '17:15', out: '' }, winter)).toBe('Add the time they left.')
    expect(afterTimesProblem({ in: '19:00', out: '18:00' }, winter)).toBe('They left before they arrived.')
    expect(afterInstants({ in: '19:00', out: '18:00' }, winter)).toBeNull()
  })

  test('only unmarked people can be marked as there; a sign-in on the register is never overwritten', () => {
    expect(childMarkable({ status: 'expected' })).toBe(true)
    expect(childMarkable({ status: 'absent' })).toBe(true)
    expect(childMarkable({})).toBe(true)
    expect(childMarkable({ status: 'signed_in' })).toBe(false)
    expect(childMarkable({ status: 'signed_out' })).toBe(false)
    expect(teamMarkable({ signed_in_at: null })).toBe(true)
    expect(teamMarkable({ signed_in_at: '2026-12-08T17:00:00Z' })).toBe(false)
    expect(teamMarkable({ attended: true })).toBe(false)
  })

  test('entries carry the previous marks so a change elsewhere refuses the batch', () => {
    const at = { arrived: 'A', departed: 'D' }
    expect(afterEntries([
      { id: 'c1', att: { id: 'a1', status: 'absent', signed_in_at: null, signed_out_at: null } },
      { id: 'c2', att: null },
    ], at)).toEqual([
      { child_id: 'c1', attendance_id: 'a1', previous_status: 'absent', previous_in: null, previous_out: null, status: 'signed_out', arrived: 'A', departed: 'D' },
      { child_id: 'c2', attendance_id: null, previous_status: null, previous_in: null, previous_out: null, status: 'signed_out', arrived: 'A', departed: 'D' },
    ])
  })
})

test('people counted at the door add to the young people tile', () => {
  const { youngTile } = require('./sessionPeople')
  const terms = { people: 'young people' }
  expect(youngTile({ count: { total: 0, signedIn: 0, counted: 42 }, walkIn: true, phase: 'past', terms })).toEqual({ value: 42, label: 'attended · 42 counted' })
  expect(youngTile({ count: { total: 3, signedIn: 3, counted: 10 }, walkIn: true, phase: 'past', terms })).toEqual({ value: 13, label: 'attended · 10 counted' })
  expect(youngTile({ count: { total: 0, signedIn: 0, counted: 7 }, walkIn: true, phase: 'live', terms })).toEqual({ value: 7, label: 'counted at the door' })
  expect(youngTile({ count: { total: 2, signedIn: 2, counted: 7 }, walkIn: true, phase: 'live', terms })).toEqual({ value: 9, label: 'here · 7 counted at the door' })
  expect(youngTile({ count: { total: 3, signedIn: 2 }, walkIn: false, phase: 'past', terms })).toEqual({ value: 2, label: 'attended' })
})
