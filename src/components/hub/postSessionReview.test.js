import { postSessionReviewItems, countBySession, filterReviewItems, reviewAgeDays, reviewAgeTone, reviewAgeLabel, reviewAgeHeader, reviewAgeShort } from './postSessionReview'

const now = new Date('2026-12-03T15:00:00Z')
const today = '2026-12-03'
const s = (id, date, extra = {}) => ({ id, title: id, session_date: date, start_time: '18:00', end_time: '20:00', status: 'scheduled', ...extra })

test('lists finished sessions from the last two weeks, unreviewed first, oldest first', () => {
  const sessions = [
    s('old', '2026-11-10'),
    s('done', '2026-12-01'),
    s('due', '2026-11-28'),
    s('newer', '2026-12-02'),
    s('later', '2026-12-03'), // today 18:00, not finished at 15:00
    s('cancelled', '2026-12-02', { cancelled_at: '2026-12-01T10:00:00Z' }),
    s('draft', '2026-12-02', { status: 'draft' }),
  ]
  const items = postSessionReviewItems(sessions, {
    reflections: [{ session_id: 'done' }], asked: { done: 1 }, replies: { done: 3 }, today, now,
  })
  // Oldest unfinished first, then the finished one, even though it ran later.
  expect(items.map(i => i.session.id)).toEqual(['due', 'newer', 'done'])
  expect(items[0]).toMatchObject({ hasReflection: false, reflectionDue: true, sent: 0, todo: 2 })
  expect(items[2]).toMatchObject({ hasReflection: true, sent: 1, replies: 3, todo: 0 })
})

test('a session that needs no reflection only waits on its questionnaire', () => {
  const [item] = postSessionReviewItems([s('a', '2026-12-02', { reflection_required: false })], { today, now })
  expect(item).toMatchObject({ reflectionDue: false, todo: 1 })
})

test('caps the list and needs a date', () => {
  const many = Array.from({ length: 9 }, (_, i) => s(`s${i}`, `2026-11-2${i}`))
  expect(postSessionReviewItems(many, { today, now })).toHaveLength(5)
  expect(postSessionReviewItems(many, { now })).toEqual([])
})

test('countBySession', () => {
  expect(countBySession([{ session_id: 'a' }, { session_id: 'a' }, { session_id: 'b' }, { session_id: null }])).toEqual({ a: 2, b: 1 })
})

const item = (id, extra = {}) => {
  const { session: sessionExtra, ...rest } = extra
  return {
    session: s(id, '2026-12-01', { title: id, ...sessionExtra }),
    hasReflection: false, reflectionDue: true, sent: 0, replies: 0, todo: 2, ...rest,
  }
}

test('filterReviewItems: each filter keeps only its sessions', () => {
  const items = [
    item('due', { reflectionDue: true, sent: 0, todo: 2 }),
    item('reflected', { hasReflection: true, reflectionDue: false, sent: 1, replies: 2, todo: 0 }),
    item('no-reflection', { reflectionDue: false, sent: 0, todo: 1, session: { reflection_required: false } }),
  ]
  expect(filterReviewItems(items, { filter: 'all' }).map(i => i.session.id)).toEqual(['due', 'reflected', 'no-reflection'])
  expect(filterReviewItems(items, { filter: 'reflection' }).map(i => i.session.id)).toEqual(['due'])
  expect(filterReviewItems(items, { filter: 'reflected' }).map(i => i.session.id)).toEqual(['reflected'])
  expect(filterReviewItems(items, { filter: 'questionnaire' }).map(i => i.session.id)).toEqual(['due', 'no-reflection'])
})

test('filterReviewItems: search matches the displayed title and the venue', () => {
  const items = [
    item('venchie', { session: { title: 'Venchie Youth Sessions — Day 46', location: 'Hays Business Centre' } }),
    item('running', { session: { title: 'Running Group', location: 'Lidl, Niddrie Mains Road' } }),
  ]
  expect(filterReviewItems(items, { query: 'venchie' }).map(i => i.session.id)).toEqual(['venchie'])
  expect(filterReviewItems(items, { query: 'niddrie' }).map(i => i.session.id)).toEqual(['running'])
  expect(filterReviewItems(items, { query: 'HAYS' }).map(i => i.session.id)).toEqual(['venchie'])
  // The search sees the title as shown, without the Day number.
  expect(filterReviewItems(items, { query: 'day 46' })).toEqual([])
})

test('reviewAgeDays counts whole calendar days, with no timezone drift', () => {
  expect(reviewAgeDays('2026-12-03', '2026-12-03')).toBe(0)
  expect(reviewAgeDays('2026-12-02', '2026-12-03')).toBe(1)
  expect(reviewAgeDays('2026-11-21', '2026-12-06')).toBe(15)
  // Across a month end and a leap February.
  expect(reviewAgeDays('2026-11-30', '2026-12-01')).toBe(1)
  expect(reviewAgeDays('2028-02-28', '2028-03-01')).toBe(2)
  // A session cannot have been waiting before it ran; bad input reads as 0.
  expect(reviewAgeDays('2026-12-04', '2026-12-03')).toBe(0)
  expect(reviewAgeDays('', '2026-12-03')).toBe(0)
  expect(reviewAgeDays('2026-12-03', null)).toBe(0)
})

test('reviewAgeTone: today, fresh under three days, drifting to a week, overdue beyond', () => {
  expect(reviewAgeTone(0)).toBe('today')
  expect(reviewAgeTone(1)).toBe('fresh')
  expect(reviewAgeTone(2)).toBe('fresh')
  expect(reviewAgeTone(3)).toBe('drifting')
  expect(reviewAgeTone(7)).toBe('drifting')
  expect(reviewAgeTone(8)).toBe('overdue')
  expect(reviewAgeTone(15)).toBe('overdue')
})

test('age labels: full for the hero, header beside "oldest", short for rows', () => {
  expect(reviewAgeLabel(0)).toBe('Today')
  expect(reviewAgeLabel(1)).toBe('1 day waiting')
  expect(reviewAgeLabel(15)).toBe('15 days waiting')
  expect(reviewAgeHeader(0)).toBe('today')
  expect(reviewAgeHeader(1)).toBe('1 day')
  expect(reviewAgeHeader(15)).toBe('15 days')
  expect(reviewAgeShort(0)).toBe('today')
  expect(reviewAgeShort(1)).toBe('1d')
  expect(reviewAgeShort(15)).toBe('15d')
})

test('a reflection marked done is no longer due, and is not shown as written', () => {
  const [item] = postSessionReviewItems([s('marked', '2026-12-01', { reflection_marked_done_at: '2026-12-02T09:00:00Z' })], { today, now })
  expect(item).toMatchObject({ reflectionDue: false, hasReflection: false })
})
