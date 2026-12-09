import {
  volunteerPerson, accountStatus, rowsForVolunteer, nextBookedSession, volunteerActivity,
  availabilityText, howLongAgo, shortDate,
} from './volunteerProfile'
import { summariseHours } from './volunteerHours'

// Winter: London time is UTC, so 18:00-20:00 is 18:00-20:00Z.
const sessions = {
  a: { id: 'a', title: 'Youth club', session_date: '2026-11-10', start_time: '18:00:00', end_time: '20:00:00' },
  b: { id: 'b', title: 'Football', session_date: '2026-12-02', start_time: '17:00:00', end_time: '19:00:00' },
  c: { id: 'c', title: 'Art night', session_date: '2026-12-15', start_time: '18:00:00', end_time: '20:00:00' },
  d: { id: 'd', title: 'Trip', session_date: '2026-12-20', start_time: '09:00:00', end_time: '17:00:00' },
  x: { id: 'x', title: 'Cancelled', session_date: '2026-12-12', start_time: '09:00:00', end_time: '10:00:00', cancelled_at: '2026-12-01T10:00:00Z' },
}
const now = new Date('2026-12-09T12:00:00Z')

const rows = [
  { id: 'r1', session_id: 'a', user_id: 'v1', signed_in_at: '2026-11-10T18:00:00Z', signed_out_at: '2026-11-10T20:00:00Z' },
  { id: 'r2', session_id: 'b', user_id: 'v1', signed_in_at: '2026-12-02T17:00:00Z', signed_out_at: '2026-12-02T18:30:00Z' },
  { id: 'r3', session_id: 'c', user_id: 'v1' },
  { id: 'r4', session_id: 'd', volunteer_id: 'v1' },
  { id: 'r5', session_id: 'x', user_id: 'v1' },
  { id: 'other', session_id: 'a', user_id: 'v2', signed_in_at: '2026-11-10T18:00:00Z', signed_out_at: '2026-11-10T20:00:00Z' },
]

test('a volunteer’s rows come from user_id and older volunteer_id rows, not other people’s', () => {
  const mine = rowsForVolunteer(rows, 'v1')
  expect(mine.map(r => r.id).sort()).toEqual(['r1', 'r2', 'r3', 'r4', 'r5'])
  expect(rowsForVolunteer(rows, null)).toEqual([])
})

test('the same session on both a user_id and a volunteer_id row counts once, keeping the sign-in', () => {
  const doubled = [
    { id: 'old', session_id: 'a', volunteer_id: 'v1' },
    { id: 'new', session_id: 'a', user_id: 'v1', signed_in_at: '2026-11-10T18:00:00Z', signed_out_at: '2026-11-10T20:00:00Z' },
  ]
  const mine = rowsForVolunteer(doubled, 'v1')
  expect(mine.map(r => r.id)).toEqual(['new'])
  expect(volunteerActivity(mine, sessions, now).totalMinutes).toBe(120)
})

test('hours match summariseHours exactly: total, this month, sessions', () => {
  const mine = rowsForVolunteer(rows, 'v1')
  const activity = volunteerActivity(mine, sessions, now)
  const hub = summariseHours(mine, sessions, now)
  expect(activity.totalMinutes).toBe(hub.totalMinutes)
  expect(activity.totalMinutes).toBe(210)
  expect(activity.monthMinutes).toBe(90)
  expect(activity.sessionCount).toBe(2)
})

test('booked but never signed in counts no time and is not "last volunteered"', () => {
  const activity = volunteerActivity([{ session_id: 'b', user_id: 'v1' }], sessions, now)
  expect(activity.totalMinutes).toBe(0)
  expect(activity.lastVolunteered).toBeNull()
  expect(activity.recent).toEqual([])
})

test('last volunteered is the most recent session they were signed in on', () => {
  const activity = volunteerActivity(rowsForVolunteer(rows, 'v1'), sessions, now)
  expect(activity.lastVolunteered.session.title).toBe('Football')
  expect(activity.lastVolunteered.day).toBe('2026-12-02')
  expect(activity.lastVolunteered.minutes).toBe(90)
  expect(activity.recent.map(r => r.session.title)).toEqual(['Football', 'Youth club'])
})

test('next booked is the earliest upcoming session, skipping cancelled and finished ones', () => {
  const mine = rowsForVolunteer(rows, 'v1')
  expect(nextBookedSession(mine, sessions, '2026-12-09').title).toBe('Art night')
  expect(nextBookedSession(mine, sessions, '2026-12-16').title).toBe('Trip')
  expect(nextBookedSession(mine, sessions, '2026-12-21')).toBeNull()
  const closed = { ...sessions, c: { ...sessions.c, closed_at: '2026-12-15T21:00:00Z' } }
  expect(nextBookedSession(mine, closed, '2026-12-15').title).toBe('Trip')
})

test('a session today they are already signed out of is not "next"', () => {
  const today = { t: { id: 't', title: 'Today', session_date: '2026-12-09', start_time: '10:00:00', end_time: '11:00:00' } }
  expect(nextBookedSession([{ session_id: 't', signed_in_at: '2026-12-09T10:00:00Z', signed_out_at: '2026-12-09T11:00:00Z' }], today, '2026-12-09')).toBeNull()
  expect(nextBookedSession([{ session_id: 't' }], today, '2026-12-09').title).toBe('Today')
})

test('account status reads plainly for every kind of record', () => {
  expect(accountStatus(volunteerPerson({ id: 'a1', status: 'approved', first_name: 'Amina' }, 'application')).key).toBe('not_invited')
  expect(accountStatus(volunteerPerson({ id: 'a2', status: 'pending' }, 'application')).key).toBe('applied')
  expect(accountStatus(volunteerPerson({ id: 'p1', status: 'pending_invite' })).key).toBe('invited')
  expect(accountStatus(volunteerPerson({ id: 'p2', status: 'active' })).label).toBe('Signed up')
  expect(accountStatus(volunteerPerson({ id: 'p3', status: 'pending' })).key).toBe('pending')
})

test('an application becomes the same shape as a profile', () => {
  const person = volunteerPerson({ id: 'a1', first_name: 'Finnan', last_name: 'Grant', dob: '1990-01-02', availability: ['Weekends'], skills: ['Sports Coaching'] }, 'application')
  expect(person).toMatchObject({ kind: 'application', name: 'Finnan Grant', date_of_birth: '1990-01-02', skills: ['Sports Coaching'] })
  expect(volunteerPerson({ id: 'p', full_name: 'Lee M', application_notes: 'Keen' })).toMatchObject({ kind: 'profile', name: 'Lee M', notes: 'Keen' })
})

test('availability reads the same whatever shape it was saved in', () => {
  expect(availabilityText(['Weekdays', 'Evenings'])).toBe('Weekdays, Evenings')
  expect(availabilityText({ grid: { Mon: ['morning'], Tue: [], Wed: ['evening', 'afternoon'] } })).toBe('Mon morning, Wed evening & afternoon')
  expect(availabilityText({ monday: true, tuesday: false })).toBe('monday')
  expect(availabilityText({})).toBeNull()
  expect(availabilityText(null)).toBeNull()
})

test('how long ago and dates read plainly', () => {
  expect(howLongAgo('2026-12-09', '2026-12-09')).toBe('today')
  expect(howLongAgo('2026-12-08', '2026-12-09')).toBe('yesterday')
  expect(howLongAgo('2026-12-02', '2026-12-09')).toBe('7 days ago')
  expect(howLongAgo('2026-11-10', '2026-12-09')).toBe('4 weeks ago')
  expect(howLongAgo('2026-06-01', '2026-12-09')).toBe('6 months ago')
  expect(shortDate('2026-12-02')).toBe('Wed 2 Dec 2026')
  expect(shortDate(null)).toBeNull()
})
