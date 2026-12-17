import {
  templates, blankBlock, summariseBlock, sessionsToEventItems, londonToday, addDays,
  londonLocalToIso, isoToLondonLocal, scheduleProblem, quickTimes, countBySource,
  deliverySummary, overallStats, newsletterIssues,
} from './newsletterShared'
import { renderBlocks, blockHasContent } from '../../lib/newsletterRender'

describe('templates', () => {
  const sports = { people: 'players', sessions: 'training sessions', Sessions: 'Training' }
  test('every template builds fresh blocks with unique ids', () => {
    templates().forEach(t => {
      const a = t.blocks(), b = t.blocks()
      const ids = a.map(x => x.id)
      expect(new Set(ids).size).toBe(ids.length)
      if (a.length) expect(a[0].id).not.toBe(b[0].id)
    })
  })
  test('templates render without throwing and have something to show', () => {
    templates().filter(t => t.key !== 'blank').forEach(t => {
      expect(t.blocks().some(blockHasContent)).toBe(true)
      expect(typeof renderBlocks(t.blocks(), { primary: '#0E7C86' })).toBe('string')
    })
  })
  test('each template suggests who it is for', () => {
    const byKey = Object.fromEntries(templates().map(t => [t.key, t.roles]))
    expect(byKey.thanks).toEqual(['volunteer', 'staff'])
    expect(byKey.whatson).toEqual(['parent', 'subscriber'])
    // News goes to people who signed up for it; a thank-you to the team does not.
    expect(byKey.monthly).toContain('subscriber')
    expect(byKey.thanks).not.toContain('subscriber')
    templates().forEach(t => expect(t.roles.length).toBeGreaterThan(0))
  })
  test('wording follows the organisation\'s terms', () => {
    const list = templates(sports)
    const text = JSON.stringify(list.map(t => [t.blurb, t.blocks()]))
    expect(text).toContain('players')
    expect(text).toContain('training sessions')
    expect(text).not.toContain('young people')
  })
})

test('blank blocks and summaries', () => {
  expect(blankBlock('stats').items).toHaveLength(3)
  expect(summariseBlock(blankBlock('events'))).toBe('No dates chosen')
  expect(summariseBlock({ type: 'stats', items: [{ value: '4' }, { value: '' }], title: 'Year' })).toBe('1 number · Year')
})

test('sessions become dated items, without cancelled or draft ones', () => {
  const items = sessionsToEventItems([
    { id: 'a', title: 'Football', session_date: '2026-12-10', start_time: '17:00:00', end_time: '18:30:00', location: 'Park', status: 'scheduled' },
    { id: 'b', title: 'Off', session_date: '2026-12-11', status: 'cancelled' },
    { id: 'c', title: 'Gone', session_date: '2026-12-12', cancelled_at: '2026-12-01T00:00:00Z' },
    { id: 'd', title: 'Planning', session_date: '2026-12-13', status: 'draft' },
  ])
  expect(items).toEqual([{ ref: 'a', title: 'Football', date: '2026-12-10', start: '17:00', end: '18:30', location: 'Park' }])
})

test('event items are in date order and leave out the past', () => {
  const items = sessionsToEventItems([
    { id: 'late', title: 'B', session_date: '2026-12-12', start_time: '10:00:00' },
    { id: 'past', title: 'Old', session_date: '2026-12-01' },
    { id: 'early', title: 'A', session_date: '2026-12-09', start_time: '18:00:00' },
    { id: 'early2', title: 'A0', session_date: '2026-12-09', start_time: '09:00:00' },
  ], '2026-12-08')
  expect(items.map(i => i.ref)).toEqual(['early2', 'early', 'late'])
})

describe('London time', () => {
  test('today in London, even just after midnight in summer', () => {
    // 23:30 UTC on 30 June is 00:30 on 1 July in London.
    expect(londonToday(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01')
  })
  test('addDays across a month end', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })
  test('a winter time is UTC', () => {
    expect(londonLocalToIso('2026-12-10T09:00')).toBe('2026-12-10T09:00:00.000Z')
  })
  test('a summer time is an hour ahead of UTC', () => {
    expect(londonLocalToIso('2026-07-01T09:00')).toBe('2026-07-01T08:00:00.000Z')
  })
  test('round trips either side of the clocks going forward', () => {
    ;['2026-03-28T09:00', '2026-03-29T09:00', '2026-10-24T18:30', '2026-10-25T18:30'].forEach(t => {
      expect(isoToLondonLocal(londonLocalToIso(t))).toBe(t)
    })
  })
  test('junk in, nothing out', () => {
    expect(londonLocalToIso('tomorrow')).toBeNull()
    expect(isoToLondonLocal(null)).toBe('')
  })
  test('quick times are in the future and on the hour', () => {
    const now = new Date('2026-12-08T10:00:00Z')
    const q = quickTimes(now)
    expect(q.map(x => x.key)).toEqual(['evening', 'tomorrow', 'monday'])
    expect(q[0].local).toBe('2026-12-08T18:00')
    expect(q[1].local).toBe('2026-12-09T09:00')
    expect(q[2].local).toBe('2026-12-14T08:00')
    q.forEach(x => expect(scheduleProblem(londonLocalToIso(x.local), now)).toBeNull())
  })
  test('no "this evening" after 5pm', () => {
    expect(quickTimes(new Date('2026-12-08T18:00:00Z')).map(x => x.key)).toEqual(['tomorrow', 'monday'])
  })
  test('schedule limits', () => {
    const now = new Date('2026-12-08T10:00:00Z')
    expect(scheduleProblem(null, now)).toMatch(/Pick/)
    expect(scheduleProblem('2026-12-08T10:05:00Z', now)).toMatch(/10 minutes/)
    expect(scheduleProblem('2027-12-08T10:00:00Z', now)).toMatch(/six months/)
    expect(scheduleProblem('2026-12-09T10:00:00Z', now)).toBeNull()
  })
})

test('audience counts add up and skip the unsubscribed', () => {
  const c = countBySource([
    { email: 'a', source: 'parent' }, { email: 'b', source: 'parent' }, { email: 'c', source: 'volunteer' },
    { email: 'd', source: 'staff' }, { email: 'e', source: 'admin' }, { email: 'f', source: 'parent', suppressed: true },
    { email: 'g', source: 'subscriber' }, { email: 'h', source: 'subscriber', suppressed: true },
  ])
  expect(c).toMatchObject({ parent: 2, volunteer: 1, staff: 1, admin: 1, subscriber: 1, unsubscribed: 2, total: 6 })
})

describe('delivery numbers', () => {
  test('from recipient rows when there are some', () => {
    const s = deliverySummary({ sent_count: 99 }, [{ status: 'sent' }, { status: 'sent' }, { status: 'failed' }, { status: 'pending' }])
    expect(s).toEqual({ total: 4, sent: 2, failed: 1, pending: 1, rate: 50 })
  })
  test('from the newsletter row otherwise', () => {
    expect(deliverySummary({ recipient_count: 10, sent_count: 9, failed_count: 1 })).toEqual({ total: 10, sent: 9, failed: 1, pending: 0, rate: 90 })
    expect(deliverySummary({}).rate).toBe(0)
  })
  test('overall stats count the last year only', () => {
    const now = new Date('2026-12-08T10:00:00Z')
    const s = overallStats([
      { status: 'sent', sent_count: 10, sent_at: '2026-11-01T00:00:00Z' },
      { status: 'sent', sent_count: 50, sent_at: '2025-01-01T00:00:00Z' },
      { status: 'scheduled' }, { status: 'draft' }, { status: 'draft' },
    ], now)
    expect(s).toEqual({ sentCount: 1, reached: 10, scheduled: 1, drafts: 2 })
  })
})

describe('checklist', () => {
  test('blocks a send with no subject, content or audience', () => {
    const i = newsletterIssues({ subject: '', blocks: [{ type: 'divider' }], audienceCount: 0 })
    expect(i.filter(x => x.level === 'block')).toHaveLength(3)
  })
  test('warns about a button with no link, an undescribed image and empty dates', () => {
    const i = newsletterIssues({
      subject: 'Hi', audienceCount: 3,
      blocks: [{ type: 'text', text: 'x' }, { type: 'button', label: 'Go', url: '' }, { type: 'image', url: 'https://x.test/a.jpg' }, { type: 'events', items: [] }],
    })
    expect(i.every(x => x.level === 'warn')).toBe(true)
    expect(i).toHaveLength(3)
  })
  test('a ready newsletter has nothing to say', () => {
    expect(newsletterIssues({ subject: 'Hi', blocks: [{ type: 'text', text: 'x' }], audienceCount: 1 })).toEqual([])
  })
})
