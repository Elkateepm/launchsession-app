import { sessionCover, todayLine, volunteerToDo, tabCounts, addDays, volunteerIdOf } from './volunteerAttention'

const today = '2026-12-18'
const s = (id, date, extra = {}) => ({ id, title: `Session ${id}`, session_date: date, start_time: '17:30:00', ...extra })

describe('sessionCover', () => {
  test('counts volunteers only, never the staff running it', () => {
    const rows = [
      { session_id: 'a', user_id: 'admin', role: 'support' },
      { session_id: 'a', volunteer_id: 'v1', role: 'volunteer' },
      { session_id: 'a', user_id: 'v2', role: 'volunteer' },
      { session_id: 'b', volunteer_id: 'v3' },
    ]
    expect(sessionCover(s('a', today, { volunteer_limit: 3 }), rows)).toMatchObject({ booked: 2, target: 3, short: 1, state: 'short' })
  })

  test('a session with no target is not invented a target of 2', () => {
    // Solidarity Sports' Friday Youth Night: no limit, only the admin on it.
    const rows = [{ session_id: 'a', user_id: 'admin', role: 'support' }]
    expect(sessionCover(s('a', today), rows)).toMatchObject({ booked: 0, target: null, short: 0, state: 'no_target' })
    expect(sessionCover(s('a', today), [{ session_id: 'a', volunteer_id: 'v1' }]).state).toBe('booked')
  })

  test('the same volunteer twice counts once', () => {
    const rows = [{ session_id: 'a', volunteer_id: 'v1' }, { session_id: 'a', user_id: 'v1', role: 'volunteer' }]
    expect(sessionCover(s('a', today, { volunteer_limit: 1 }), rows)).toMatchObject({ booked: 1, state: 'covered' })
  })

  test('volunteerIdOf', () => {
    expect(volunteerIdOf({ user_id: 'x', role: 'lead' })).toBe(null)
    expect(volunteerIdOf({ user_id: 'x', role: 'volunteer' })).toBe('x')
  })
})

test('todayLine is honest about what it knows', () => {
  expect(todayLine([], [])).toBe('No sessions today')
  expect(todayLine([s('a', today)], [{ session_id: 'a', user_id: 'admin', role: 'support' }])).toBe('1 session, no volunteers booked')
  expect(todayLine([s('a', today, { volunteer_limit: 2 })], [])).toBe('1 of 1 session short of volunteers')
})

test('addDays crosses months', () => {
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
})

describe('volunteerToDo', () => {
  test('nothing to do gives an empty list', () => {
    expect(volunteerToDo({ today })).toEqual([])
  })

  test('puts tonight first and links each item to where it is fixed', () => {
    const tonight = s('t', today, { volunteer_limit: 2, title: 'Youth Night', location: 'Fulham Hub' })
    const items = volunteerToDo({
      today,
      sessions: [tonight, s('w', addDays(today, 3), { volunteer_limit: 1 })],
      sessionStaff: [{ session_id: 't', volunteer_id: 'v1' }],
      signUps: [{ id: 'a1', submitted_at: '2026-12-17T10:00:00Z' }, { id: 'a2', submitted_at: today, dbs_number: '0012' }],
      enquiries: [{ id: 'e1', name: 'Ali Khan', topic: 'Volunteering' }],
      scheme: 'PVG',
    })
    expect(items[0]).toMatchObject({ key: 'cover-t', tone: 'urgent', title: 'Youth Night needs 1 more volunteer' })
    expect(items[0].go.addTo).toBe(tonight)
    const signups = items.find(i => i.key === 'signups')
    expect(signups.detail).toContain('1 with no PVG info')
    expect(signups.go).toEqual({ view: 'signups' })
    expect(items.find(i => i.key === 'enquiries').go).toEqual({ app: 'website', view: 'enquiries' })
    expect(items.find(i => i.key === 'cover-week').title).toBe('1 session this week is short')
  })

  test('expired vetting is urgent; hidden when personal details are locked', () => {
    const volunteers = [{ id: 'v1', full_name: 'Sam Jones', dbs_expiry: '2026-12-01', created_at: '2026-01-01' }]
    const items = volunteerToDo({ today, volunteers })
    expect(items.find(i => i.key === 'vetting')).toMatchObject({ tone: 'urgent', title: "Sam's DBS check has expired", go: { view: 'directory', filter: 'dbs_expiring' } })
    expect(volunteerToDo({ today, volunteers, personalLocked: true }).find(i => i.key === 'vetting')).toBeUndefined()
  })

  test('finds volunteers who have gone quiet, but not new ones or busy ones', () => {
    const volunteers = [
      { id: 'old', full_name: 'Old Timer', created_at: '2026-01-01' },
      { id: 'new', full_name: 'New Person', created_at: '2026-12-10' },
      { id: 'busy', full_name: 'Busy Bee', created_at: '2026-01-01' },
    ]
    const sessions = [s('n', addDays(today, 2))]
    const items = volunteerToDo({ today, volunteers, sessions, sessionStaff: [{ session_id: 'n', volunteer_id: 'busy' }] })
    const quiet = items.find(i => i.key === 'quiet')
    expect(quiet.go.compose.ids).toEqual(['old'])
  })

  test('stale invites and untargeted sessions are info, after the urgent things', () => {
    const items = volunteerToDo({
      today,
      sessions: [s('x', today)],
      invited: [{ id: 'p', full_name: 'Pat Lee', created_at: '2026-12-01' }, { id: 'q', full_name: 'Quinn', created_at: '2026-12-17' }],
    })
    expect(items.map(i => i.key)).toEqual(['invited', 'no-target'])
    expect(items[0].title).toBe('1 invite not accepted after a week')
    expect(items[1].go).toEqual({ app: 'planner', payload: { editSessionId: 'x' } })
  })

  test('cancelled sessions are ignored', () => {
    expect(volunteerToDo({ today, sessions: [s('c', today, { volunteer_limit: 3, cancelled_at: '2026-12-17' })] })).toEqual([])
  })
})

test('tabCounts', () => {
  expect(tabCounts({
    today,
    sessions: [s('a', today, { volunteer_limit: 1 }), s('b', addDays(today, 10), { volunteer_limit: 1 })],
    signUps: [{}], toInvite: [{}], invited: [],
    volunteers: [{ id: 'v' }], training: [{ volunteer_id: 'v', expiry_date: '2026-12-20' }, { volunteer_id: 'gone', expiry_date: '2026-12-20' }],
  })).toEqual({ signups: 1, coverage: 1, training: 1 })
})
