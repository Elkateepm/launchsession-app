import {
  filterEnquiries, noticeState, currentNotice, validateNotice, addDays, shortTime, replyLink, ukToday,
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
