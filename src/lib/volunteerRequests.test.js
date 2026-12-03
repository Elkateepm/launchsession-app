import { openRequests, requestUrgency, requestHeadline, requestDetail, sessionWhen, daysUntil } from './volunteerRequests'

const sessions = {
  past: { id: 'past', title: 'Old', session_date: '2026-11-28', start_time: '15:00:00' },
  sat: { id: 'sat', title: 'Youth Club', session_date: '2026-12-05', start_time: '15:00:00' },
  satEarly: { id: 'satEarly', title: 'Running Group', session_date: '2026-12-05', start_time: '07:30:00' },
  tue: { id: 'tue', title: 'Tuesday Session', session_date: '2026-12-01', start_time: '16:00:00' },
  off: { id: 'off', title: 'Off', session_date: '2026-12-02', start_time: '16:00', cancelled_at: '2026-11-29T10:00:00Z' },
}
const today = '2026-11-30'

test('only requests for sessions still to come, soonest first', () => {
  const open = openRequests([
    { id: 1, session_id: 'sat', user_id: 'a', created_at: '2026-11-29T10:00:00Z' },
    { id: 2, session_id: 'past', user_id: 'a' },
    { id: 3, session_id: 'off', user_id: 'b' },
    { id: 4, session_id: 'gone', user_id: 'b' },
    { id: 5, session_id: 'satEarly', user_id: 'b' },
    { id: 6, session_id: 'tue', user_id: 'c' },
  ], sessions, today)
  expect(open.map(r => r.id)).toEqual([6, 5, 1])
  expect(open[0].session.title).toBe('Tuesday Session')
})

test('a session today still counts', () => {
  expect(openRequests([{ id: 1, session_id: 'tue' }], sessions, '2026-12-01')).toHaveLength(1)
})

test('urgent enough for "this week" only when a session is within two days', () => {
  expect(requestUrgency([], today)).toBe(null)
  expect(requestUrgency([{ session: sessions.tue }], today)).toBe('soon')
  expect(requestUrgency([{ session: sessions.sat }], today)).toBe('later')
  expect(daysUntil('2026-12-05', today)).toBe(5)
})

test('headline names the person, or counts', () => {
  const names = { a: 'Maria Correia', b: 'Will Golding' }
  expect(requestHeadline([{ user_id: 'a' }], names)).toBe('Maria Correia wants to help')
  expect(requestHeadline([{ user_id: 'a' }, { user_id: 'a' }], names)).toBe('Maria Correia wants to help at 2 sessions')
  expect(requestHeadline([{ user_id: 'a' }, { user_id: 'b' }], names)).toBe('2 requests from volunteers to help')
  expect(requestHeadline([{ user_id: 'zz' }], names)).toBe('A volunteer wants to help')
})

test('detail says the soonest session and how many more', () => {
  const open = openRequests([{ id: 1, session_id: 'sat' }, { id: 2, session_id: 'tue' }], sessions, today)
  expect(requestDetail(open)).toBe('First: "Tuesday Session" on Tue 1 Dec, 4pm. 1 more after that. Accept or decline so they know.')
  expect(sessionWhen(sessions.satEarly)).toBe('Sat 5 Dec, 7:30am')
})
