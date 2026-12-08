import { available, buildRoster, childRemovable, isVolunteerRow, matches, teamCounts, teamRemovable } from './sessionPeople'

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
