import { postSessionReviewItems, countBySession } from './postSessionReview'

const now = new Date('2026-12-03T15:00:00Z')
const today = '2026-12-03'
const s = (id, date, extra = {}) => ({ id, title: id, session_date: date, start_time: '18:00', end_time: '20:00', status: 'scheduled', ...extra })

test('lists finished sessions from the last two weeks, unreviewed first, newest first', () => {
  const sessions = [
    s('old', '2026-11-10'),
    s('done', '2026-12-01'),
    s('due', '2026-11-28'),
    s('later', '2026-12-03'), // today 18:00, not finished at 15:00
    s('cancelled', '2026-12-02', { cancelled_at: '2026-12-01T10:00:00Z' }),
    s('draft', '2026-12-02', { status: 'draft' }),
  ]
  const items = postSessionReviewItems(sessions, {
    reflections: [{ session_id: 'done' }], asked: { done: 1 }, replies: { done: 3 }, today, now,
  })
  expect(items.map(i => i.session.id)).toEqual(['due', 'done'])
  expect(items[0]).toMatchObject({ hasReflection: false, reflectionDue: true, sent: 0, todo: 2 })
  expect(items[1]).toMatchObject({ hasReflection: true, sent: 1, replies: 3, todo: 0 })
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
