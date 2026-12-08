import {
  buildSessionMessage, countdown, daysUntil, defaultGreeting, expectedLine, isReminder, isSessionToday, leadLine,
  reminderBlocks, reminderGroups, reminderProblem, reminderRow, reminderSubject, reminderTimes, startInstant,
} from './shareSession'
import { renderBlocks } from './newsletterRender'

const org = { id: 'org-1', name: 'Solidarity Sports', primary_color: '#0e7490' }
const terms = { session: 'session', person: 'young person', people: 'young people', Staff: 'Staff' }
const football = { id: 's1', title: 'After-School Football', session_date: '2026-12-10', start_time: '16:00:00', end_time: '17:30:00', location: 'Fulham Hub' }
const at = iso => new Date(iso)

describe('countdown', () => {
  test('days, tomorrow, hours, minutes, on now, finished', () => {
    expect(countdown(football, at('2026-12-01T10:00:00Z')).label).toBe('In 9 days')
    expect(countdown(football, at('2026-12-08T15:00:00Z')).label).toBe('In 2 days')
    expect(countdown(football, at('2026-12-09T20:00:00Z')).label).toBe('Tomorrow at 16:00')
    expect(countdown(football, at('2026-12-10T13:00:00Z'))).toMatchObject({ label: 'Starts in 3 hours', tone: 'soon' })
    expect(countdown(football, at('2026-12-10T15:35:00Z'))).toMatchObject({ label: 'Starts in 25 min', pulse: true })
    expect(countdown(football, at('2026-12-10T16:30:00Z'))).toMatchObject({ label: 'On now', tone: 'live' })
    expect(countdown(football, at('2026-12-10T18:00:00Z')).label).toBe('Finished')
    expect(countdown({ ...football, session_date: '2027-01-20' }, at('2026-12-08T12:00:00Z')).label).toBe('In 6 weeks')
  })

  test('cancelled and drafts never count down', () => {
    expect(countdown({ ...football, cancelled_at: '2026-12-05T00:00:00Z' }, at('2026-12-08T12:00:00Z')).label).toBe('Cancelled')
    expect(countdown({ ...football, status: 'draft' }, at('2026-12-08T12:00:00Z')).label).toBe('Still a draft')
  })

  test('counts London days, so just after midnight in summer is already the next day', () => {
    const summer = { ...football, session_date: '2027-06-10', start_time: '10:00:00' }
    // 23:30 UTC on the 9th is 00:30 BST on the 10th: the session is today.
    expect(daysUntil(summer, at('2027-06-09T23:30:00Z'))).toBe(0)
    expect(isSessionToday(summer, at('2027-06-09T23:30:00Z'))).toBe(true)
    // 10:00 BST is 09:00 UTC.
    expect(new Date(startInstant(summer)).toISOString()).toBe('2027-06-10T09:00:00.000Z')
  })
})

test('leadLine and expectedLine use first names and the org\'s own nouns', () => {
  expect(leadLine([])).toBe('')
  expect(leadLine(['Sarah Donnelly'])).toBe('Led by Sarah')
  expect(leadLine(['Sarah Donnelly', 'Tom Baker'])).toBe('Led by Sarah & Tom')
  expect(leadLine(['Sarah Donnelly', 'Tom Baker', 'Priya Shah'])).toBe('Led by Sarah + 2')
  expect(expectedLine(football, 7, terms)).toBe('7 young people expected')
  expect(expectedLine(football, 1, { person: 'player', people: 'players' })).toBe('1 player expected')
  expect(expectedLine({ ...football, allow_walk_ins: true }, 0, terms)).toBe('Walk-ins welcome')
  expect(expectedLine(football, 0, terms)).toBe('')
})

describe('buildSessionMessage', () => {
  const base = { org, terms, session: { ...football, meeting_point: 'Main gate' }, staffNames: ['Mohammed Elkateep'], expected: 7, now: at('2026-12-08T12:00:00Z') }
  test('friendly says when, where, who and how many', () => {
    const m = buildSessionMessage({ ...base, greeting: 'See you there!' })
    expect(m).toContain('After-School Football at Solidarity Sports is on Thursday 10 December, 16:00–17:30 at Fulham Hub.')
    expect(m).toContain('Led by Mohammed · 7 young people expected')
    expect(m).toContain('Meet at Main gate.')
    expect(m.endsWith('See you there!')).toBe(true)
  })
  test('toggles leave things out; short is one line', () => {
    const m = buildSessionMessage({ ...base, showStaff: false, showNumbers: false, showVenue: false })
    expect(m).not.toContain('Led by')
    expect(m).not.toContain('Fulham Hub')
    expect(buildSessionMessage({ ...base, tone: 'short' })).toBe('After-School Football · Thu 10 Dec · 16:00–17:30 · Fulham Hub')
  })
  test('today and tomorrow read naturally', () => {
    expect(buildSessionMessage({ ...base, now: at('2026-12-10T09:00:00Z') })).toContain('is today, 16:00–17:30')
    expect(buildSessionMessage({ ...base, now: at('2026-12-09T09:00:00Z') })).toContain('is tomorrow, 16:00–17:30')
    expect(defaultGreeting(football, at('2026-12-10T09:00:00Z'))).toBe('See you there today!')
  })
})

describe('reminder times', () => {
  test('evening before, morning of and two hours before, in London time', () => {
    const t = reminderTimes(football, at('2026-12-08T15:00:00Z'))
    expect(t.map(x => [x.key, x.iso])).toEqual([
      ['day-before', '2026-12-09T17:00:00.000Z'],
      ['morning', '2026-12-10T09:00:00.000Z'],
      ['two-hours', '2026-12-10T14:00:00.000Z'],
    ])
  })
  test('in summer 5pm London is 4pm UTC', () => {
    const t = reminderTimes({ ...football, session_date: '2027-06-10' }, at('2027-06-01T12:00:00Z'))
    expect(t[0].iso).toBe('2027-06-09T16:00:00.000Z')
  })
  test('only times still ahead (10 minutes or more) and before the start', () => {
    expect(reminderTimes(football, at('2026-12-10T10:00:00Z')).map(x => x.key)).toEqual(['two-hours'])
    expect(reminderTimes(football, at('2026-12-10T15:00:00Z'))).toEqual([])
    expect(reminderTimes({ ...football, session_date: null })).toEqual([])
  })
  test('a custom time after the start is refused', () => {
    const now = at('2026-12-08T15:00:00Z')
    expect(reminderProblem(football, '2026-12-10T16:30:00.000Z', now)).toMatch(/after it starts/)
    expect(reminderProblem(football, '2026-12-08T15:05:00.000Z', now)).toMatch(/10 minutes/)
    expect(reminderProblem(football, '2026-12-09T09:00:00.000Z', now)).toBeNull()
  })
})

describe('reminder email', () => {
  test('subject and groups', () => {
    expect(reminderSubject(football, org)).toBe('Reminder: After-School Football — Thu 10 Dec at 16:00')
    expect(reminderGroups({ people: 'players', Staff: 'Coaches' }).map(g => g.label)).toEqual(['Parents & carers', 'Coaches', 'Volunteers'])
  })

  test('blocks render through the newsletter renderer with only what the session says', () => {
    const blocks = reminderBlocks({ session: { ...football, packed_lunch: true }, org, terms, note: 'Wear trainers.', staffNames: ['Priya Shah'] })
    expect(blocks.map(b => b.type)).toEqual(['hero', 'events', 'callout', 'text', 'text'])
    const html = renderBlocks(blocks, { primary: org.primary_color })
    expect(html).toContain('After-School Football')
    expect(html).toContain('Fulham Hub')
    expect(html).toContain('packed lunch')
    expect(html).toContain('Wear trainers.')
    expect(html).toContain('Led by Priya.')
    expect(html).toContain('{{first_name}}')
    // Nothing the session does not say.
    expect(reminderBlocks({ session: football, org, terms }).some(b => b.type === 'callout')).toBe(false)
  })

  test('the stored row is a newsletter with a session audience', () => {
    const row = reminderRow({ org, session: football, userId: 'u1', groups: ['parent', 'staff'], subject: 'S', blocks: [], scheduledIso: '2026-12-09T17:00:00.000Z' })
    expect(row).toMatchObject({ org_id: 'org-1', template_key: 'session_reminder', audience: { session_id: 's1' }, audience_roles: ['parent', 'staff'], status: 'scheduled', scheduled_by: 'u1', created_by: 'u1' })
    expect(reminderRow({ org, session: football, userId: 'u1', groups: ['parent'], subject: 'S', blocks: [] })).toMatchObject({ status: 'draft', scheduled_at: null, scheduled_by: null })
    expect(isReminder(row)).toBe(true)
    expect(isReminder({ template_key: 'monthly' })).toBe(false)
  })
})
