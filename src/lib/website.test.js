import {
  filterEnquiries, noticeState, currentNotice, validateNotice, addDays, shortTime, replyLink, ukToday,
  blankEntry, validateTimetableEntry, entryPayload, entryToDraft, isoWeekday, nextEntryDate, entryState,
  entriesOnSoon, groupEntries, entryWhen, agesLabel, timetableSource, publicTypeLabel,
  isVolunteerEnquiry, applicationLink, volunteerApplicationUrl,
} from './website'
import { isItemVisible, NAV_SECTIONS } from '../components/dashboard/sidebar/navConfig'

const website = NAV_SECTIONS.flatMap(s => s.items).find(i => i.id === 'website')
const ctx = (on, role) => ({
  hasModule: k => (k === 'website' ? on : true),
  isAdmin: role === 'admin', isManager: role === 'manager' || role === 'admin',
  moduleLevel: () => 'edit', hiddenItems: [],
})

test('Website row: admins always (to request it), managers once on, staff never', () => {
  expect(isItemVisible(website, ctx(false, 'admin'))).toBe(true)
  expect(isItemVisible(website, ctx(false, 'manager'))).toBe(false)
  expect(isItemVisible(website, ctx(true, 'manager'))).toBe(true)
  expect(isItemVisible(website, ctx(true, 'staff'))).toBe(false)
  expect(isItemVisible(website, { ...ctx(true, 'admin'), hiddenItems: ['website'] })).toBe(false)
})

test('enquiry filters', () => {
  const rows = [{ status: 'new' }, { status: 'in_progress' }, { status: 'done' }]
  expect(filterEnquiries(rows, 'open')).toHaveLength(2)
  expect(filterEnquiries(rows, 'done')).toHaveLength(1)
  expect(filterEnquiries(rows, 'all')).toHaveLength(3)
  expect(filterEnquiries(null, 'open')).toEqual([])
})

test('notice states and the one the site shows', () => {
  const today = '2026-12-14'
  expect(noticeState({ starts_on: '2026-12-15' }, today)).toBe('scheduled')
  expect(noticeState({ starts_on: '2026-12-01', ends_on: '2026-12-13' }, today)).toBe('ended')
  expect(noticeState({ starts_on: '2026-12-14', ends_on: '2026-12-14' }, today)).toBe('live')
  const a = { id: 'a', starts_on: '2026-12-01' }
  const b = { id: 'b', starts_on: '2026-12-10' }
  expect(currentNotice([a, b, { id: 'c', starts_on: '2026-12-20' }], today).id).toBe('b')
  expect(currentNotice([], today)).toBe(null)
})

test('notice validation', () => {
  const ok = { message: 'Closed', starts_on: '2026-12-14' }
  expect(validateNotice(ok)).toBe('')
  expect(validateNotice({ ...ok, message: '  ' })).toMatch(/Write/)
  expect(validateNotice({ ...ok, message: 'x'.repeat(241) })).toMatch(/240/)
  expect(validateNotice({ ...ok, link_url: 'javascript:alert(1)' })).toMatch(/Links/)
  expect(validateNotice({ ...ok, link_url: '/sessions' })).toBe('')
  expect(validateNotice({ ...ok, link_url: 'https://example.org/a?b=1' })).toBe('')
  expect(validateNotice({ ...ok, ends_on: '2026-12-13' })).toMatch(/before/)
})

test('dates and times', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addDays('2026-03-29', 42)).toBe('2026-05-10')
  expect(shortTime('9:00:00')).toBe('09:00')
  expect(shortTime(null)).toBe('')
  expect(ukToday(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01')
})

test('reply link is addressed and titled', () => {
  const link = replyLink({ email: 'sam@example.com', name: 'Sam Lee', topic: 'Volunteering' }, 'Livity')
  expect(link.startsWith('mailto:sam@example.com?subject=Re%3A%20Volunteering')).toBe(true)
  expect(decodeURIComponent(link)).toContain('Hi Sam,')
})

test('custom timetable: what an entry needs', () => {
  const today = '2026-12-17'
  const ok = { ...blankEntry(), title: 'Youth Club', weekday: '1', start_time: '17:00' }
  expect(validateTimetableEntry(ok, today)).toBe('')
  expect(validateTimetableEntry({ ...ok, title: ' ' }, today)).toMatch(/Say what/)
  expect(validateTimetableEntry({ ...ok, title: 'x'.repeat(121) }, today)).toMatch(/120/)
  expect(validateTimetableEntry({ ...ok, weekday: '' }, today)).toMatch(/day/)
  expect(validateTimetableEntry({ ...ok, starts_on: '2027-01-10', ends_on: '2027-01-01' }, today)).toMatch(/before/)
  expect(validateTimetableEntry({ ...ok, start_time: '' }, today)).toMatch(/starts/)
  expect(validateTimetableEntry({ ...ok, end_time: '17:00' }, today)).toMatch(/end after/)
  expect(validateTimetableEntry({ ...ok, end_time: '19:00' }, today)).toBe('')
  expect(validateTimetableEntry({ ...ok, note: 'x'.repeat(201) }, today)).toMatch(/200/)
  expect(validateTimetableEntry({ ...ok, session_type: 'trip' }, today)).toMatch(/kind/)
  const once = { ...ok, repeat: 'once', weekday: '' }
  expect(validateTimetableEntry(once, today)).toMatch(/date/)
  expect(validateTimetableEntry({ ...once, on_date: '2026-12-16' }, today)).toMatch(/passed/)
  // An old one-off can still be corrected.
  expect(validateTimetableEntry({ ...once, on_date: '2026-12-16', id: 'e1' }, today)).toBe('')
  expect(validateTimetableEntry({ ...once, on_date: '2026-12-17' }, today)).toBe('')
})

test('custom timetable: what is saved, and back again', () => {
  const draft = {
    ...blankEntry(), title: ' Fair ', repeat: 'once', weekday: '3', on_date: '2027-06-01',
    starts_on: '2027-01-01', ends_on: '2027-07-01', start_time: '12:00', location: '  ', note: ' Bring a hat ',
  }
  expect(entryPayload(draft)).toEqual({
    title: 'Fair', weekday: null, on_date: '2027-06-01', starts_on: null, ends_on: null, start_time: '12:00',
    end_time: null, location: null, age_range: null, session_type: 'activity', note: 'Bring a hat',
  })
  expect(entryPayload({ ...draft, repeat: 'weekly' })).toMatchObject({ weekday: 3, on_date: null, starts_on: '2027-01-01', ends_on: '2027-07-01' })
  const saved = {
    id: 'e1', title: 'Fair', weekday: 3, on_date: null, starts_on: null, ends_on: null, start_time: '12:00:00',
    end_time: '13:30:00', location: null, age_range: '8+', session_type: 'community', note: null, hidden: false,
  }
  expect(entryToDraft(saved)).toMatchObject({
    id: 'e1', repeat: 'weekly', weekday: '3', start_time: '12:00', end_time: '13:30', location: '', age_range: '8+', session_type: 'community',
  })
})

test('custom timetable: next dates, states and grouping', () => {
  const today = '2026-12-17' // a Thursday
  expect(isoWeekday(today)).toBe(4)
  expect(isoWeekday('2026-12-20')).toBe(7)
  expect(nextEntryDate({ weekday: 4 }, today)).toBe('2026-12-17')
  expect(nextEntryDate({ weekday: 1 }, today)).toBe('2026-12-21')
  expect(nextEntryDate({ weekday: 1, starts_on: '2027-01-06' }, today)).toBe('2027-01-11')
  expect(nextEntryDate({ weekday: 1, ends_on: '2026-12-20' }, today)).toBe(null)
  expect(nextEntryDate({ on_date: '2026-12-16' }, today)).toBe(null)
  expect(nextEntryDate({ on_date: '2027-02-01' }, today)).toBe('2027-02-01')
  expect(entryState({ weekday: 1, hidden: true }, today)).toBe('paused')
  expect(entryState({ on_date: '2026-12-01' }, today)).toBe('over')
  expect(entryState({ weekday: 1 }, today)).toBe('on')
  // The website looks 7 days ahead: 17 to 23 Dec here.
  expect(entriesOnSoon([{ weekday: 1 }, { weekday: 2, hidden: true }, { on_date: '2026-12-24' }, { on_date: '2026-12-23' }], today)).toBe(2)
  expect(entriesOnSoon([{ weekday: 1, starts_on: '2026-12-28' }], today)).toBe(0)
  const g = groupEntries([
    { id: 'a', weekday: 3, start_time: '18:00:00', title: 'B' },
    { id: 'b', weekday: 1, start_time: '17:00:00', title: 'A' },
    { id: 'c', weekday: 3, start_time: '09:00:00', title: 'C' },
    { id: 'd', on_date: '2027-01-05', start_time: '10:00:00', title: 'D' },
    { id: 'e', on_date: '2026-12-24', start_time: '10:00:00', title: 'E' },
    { id: 'f', on_date: '2026-12-01', start_time: '10:00:00', title: 'F' },
    { id: 'g', on_date: '2026-12-10', start_time: '10:00:00', title: 'G' },
  ], today)
  expect(g.weekly.map(x => [x.name, x.entries.map(e => e.id)])).toEqual([['Monday', ['b']], ['Wednesday', ['c', 'a']]])
  expect(g.coming.map(e => e.id)).toEqual(['e', 'd'])
  expect(g.past.map(e => e.id)).toEqual(['g', 'f'])
  expect(entryWhen({ weekday: 6 })).toBe('Saturdays')
  expect(entryWhen({ on_date: '2026-12-24' })).toMatch(/^Thu,? 24 Dec$/)
  expect(agesLabel('11–18')).toBe('Ages 11–18')
  expect(agesLabel('Ages 8+')).toBe('Ages 8+')
  expect(agesLabel(' ')).toBe('')
  expect(timetableSource({ public_timetable_source: 'both' })).toBe('both')
  expect(timetableSource({ public_timetable_source: 'nonsense' })).toBe('sessions')
  expect(timetableSource(null)).toBe('sessions')
  expect(publicTypeLabel('community')).toBe('Community event')
})

test('volunteer enquiry: send the full application', () => {
  expect(isVolunteerEnquiry({ topic: 'Volunteering' })).toBe(true)
  expect(isVolunteerEnquiry({ topic: 'Donating' })).toBe(false)
  expect(volunteerApplicationUrl('livity-youth-edinburgh', 'https://x.test')).toBe('https://x.test/register-volunteer/livity-youth-edinburgh')
  const link = applicationLink({ email: 'sam@example.com', name: 'Sam Lee', topic: 'Volunteering' }, { name: 'Livity', slug: 'livity-youth-edinburgh' }, 'https://x.test')
  expect(link.startsWith('mailto:sam@example.com?subject=')).toBe(true)
  const text = decodeURIComponent(link)
  expect(text).toContain('Your volunteer application for Livity')
  expect(text).toContain('Hi Sam,')
  expect(text).toContain('https://x.test/register-volunteer/livity-youth-edinburgh')
})
