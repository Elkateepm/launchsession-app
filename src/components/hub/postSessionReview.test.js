import { postSessionReviewItems, countBySession, filterReviewItems, reviewAgeDays, reviewAgeTone, reviewAgeLabel, reviewAgeHeader, reviewAgeShort, reviewBucket, reviewAgeText, reviewCounts, groupReviewItems, catchUpQueue, nextInQueue, snoozeOptions, snoozeLabel, liveReviewSession, liveReviewSessions } from './postSessionReview'

const now = new Date('2026-12-03T15:00:00Z')
const today = '2026-12-03'
const s = (id, date, extra = {}) => ({ id, title: id, session_date: date, start_time: '18:00', end_time: '20:00', status: 'scheduled', ...extra })

test('lists finished sessions from the last two weeks, waiting first, freshest first', () => {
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
  // Freshest waiting first, then the done one, even though it ran later.
  expect(items.map(i => i.session.id)).toEqual(['newer', 'due', 'done'])
  expect(items[1]).toMatchObject({ hasReflection: false, reflectionDue: true, waiting: true, sent: 0, todo: 1 })
  expect(items[2]).toMatchObject({ hasReflection: true, sent: 1, replies: 3, todo: 0 })
})

test('a session that needs no reflection is done, questionnaire or not', () => {
  const [item] = postSessionReviewItems([s('a', '2026-12-02', { reflection_required: false })], { today, now })
  expect(item).toMatchObject({ reflectionDue: false, waiting: false, done: true, todo: 0 })
})

test('waiting means ended and unreflected only: counts reconcile', () => {
  const sessions = [
    s('fresh', '2026-12-03', { start_time: '12:00', end_time: '14:00' }),
    s('reflected', '2026-12-01'),
    s('no-quest', '2026-12-02'),
    s('live', '2026-12-03', { start_time: '14:00', end_time: '16:00' }),
  ]
  const items = postSessionReviewItems(sessions, { reflections: [{ session_id: 'reflected' }], today, now })
  // The live session is not counted anywhere; the reflected one is done
  // even with no questionnaire sent.
  expect(items.map(i => i.session.id)).not.toContain('live')
  expect(reviewCounts(items)).toEqual({ waiting: 2, snoozed: 0, done: 1, total: 3 })
  expect(items.find(i => i.session.id === 'reflected')).toMatchObject({ waiting: false, done: true })
})

test('buckets and plain-English ages follow the clock', () => {
  const sat = new Date('2026-12-12T16:36:00Z') // Saturday 16:36 London
  const party = s('party', '2026-12-12', { start_time: '14:00', end_time: '16:00' })
  const morning = s('run', '2026-12-12', { start_time: '09:00', end_time: '10:00' })
  const yesterday = s('yday', '2026-12-11', { start_time: '14:00', end_time: '16:00' })
  const older = s('old', '2026-12-05', { start_time: '14:00', end_time: '16:00' })
  expect(reviewBucket(party, sat)).toBe('justFinished')
  expect(reviewAgeText(party, sat)).toBe('Ended 36 min ago')
  expect(reviewBucket(morning, sat)).toBe('earlierToday')
  expect(reviewAgeText(morning, sat)).toBe('Ended 7 hrs ago')
  expect(reviewBucket(yesterday, sat)).toBe('yesterday')
  expect(reviewAgeText(yesterday, sat)).toBe('Yesterday afternoon')
  expect(reviewBucket(older, sat)).toBe('older')
  expect(reviewAgeText(older, sat)).toBe('7 days ago')
  // BST: a July session ending 20:00 London is 19:00 UTC.
  const july = s('july', '2026-07-01', { start_time: '18:00', end_time: '20:00' })
  expect(reviewAgeText(july, new Date('2026-07-01T19:30:00Z'))).toBe('Ended 30 min ago')
})

test('grouping, catch-up queue and next-in-queue walk freshest first', () => {
  const sat = new Date('2026-12-12T16:36:00Z')
  const sessions = [
    s('party', '2026-12-12', { start_time: '14:00', end_time: '16:00' }),
    s('y1', '2026-12-11', { start_time: '14:00', end_time: '16:00' }),
    s('y2', '2026-12-11', { start_time: '09:00', end_time: '10:00' }),
    s('done', '2026-12-10'),
  ]
  const items = postSessionReviewItems(sessions, { reflections: [{ session_id: 'done' }], today: '2026-12-12', now: sat })
  expect(groupReviewItems(items).map(g => [g.key, g.items.map(i => i.session.id)]))
    .toEqual([['justFinished', ['party']], ['yesterday', ['y1', 'y2']]])
  expect(catchUpQueue(items).map(i => i.session.id)).toEqual(['y1', 'y2'])
  expect(nextInQueue(items, 'party').session.id).toBe('y1')
  expect(nextInQueue(items, 'y2')).toBeNull()
})

test('snooze hides from waiting until its time, then returns', () => {
  const sat = new Date('2026-12-12T16:36:00Z')
  const sessions = [s('party', '2026-12-12', { start_time: '14:00', end_time: '16:00' })]
  const snoozed = postSessionReviewItems(sessions, { today: '2026-12-12', now: sat, snoozes: { party: '2026-12-12T20:00:00Z' } })
  expect(snoozed[0]).toMatchObject({ waiting: false, snoozed: true, done: false })
  expect(reviewCounts(snoozed)).toEqual({ waiting: 0, snoozed: 1, done: 0, total: 1 })
  const back = postSessionReviewItems(sessions, { today: '2026-12-12', now: new Date('2026-12-12T20:01:00Z'), snoozes: { party: '2026-12-12T20:00:00Z' } })
  expect(back[0]).toMatchObject({ waiting: true, snoozed: false })
})

test('snooze options are real London times; tonight drops once passed', () => {
  const sat = new Date('2026-12-12T16:36:00Z')
  expect(snoozeOptions(sat).map(o => [o.key, o.until.toISOString()])).toEqual([
    ['tonight', '2026-12-12T20:00:00.000Z'],
    ['tomorrow', '2026-12-13T09:00:00.000Z'],
    ['nextWeek', '2026-12-19T09:00:00.000Z'],
  ])
  expect(snoozeOptions(new Date('2026-12-12T21:30:00Z')).map(o => o.key)).toEqual(['tomorrow', 'nextWeek'])
  expect(snoozeLabel('2026-12-12T20:00:00Z', sat)).toBe('Snoozed until tonight at 20:00')
  expect(snoozeLabel('2026-12-13T09:00:00Z', sat)).toBe('Snoozed until tomorrow at 09:00')
})

test('stale sessions can close out; at 14 days waiting archives off Home', () => {
  const sessions = [s('stale', '2026-11-29'), s('ancient', '2026-11-19'), s('fresh', '2026-12-03', { start_time: '12:00', end_time: '14:00' })]
  const items = postSessionReviewItems(sessions, { today, now })
  expect(items.find(i => i.session.id === 'stale')).toMatchObject({ waiting: true, canCloseOut: true, ageDays: 4 })
  expect(items.find(i => i.session.id === 'fresh')).toMatchObject({ canCloseOut: false })
  const archived = postSessionReviewItems([s('a', '2026-11-19')], { today, now })
  expect(archived).toEqual([])
})

test('live session is reported locked with minutes left, counted nowhere', () => {
  const sat = new Date('2026-12-12T15:20:00Z')
  const live = liveReviewSession([s('party', '2026-12-12', { start_time: '14:00', end_time: '16:00' })], sat)
  expect(live.session.id).toBe('party')
  expect(live.minutesLeft).toBe(40)
  expect(liveReviewSession([s('done', '2026-12-12', { start_time: '09:00', end_time: '10:00' })], sat)).toBeNull()
})

test('caps the list and needs a date', () => {
  const many = Array.from({ length: 9 }, (_, i) => s(`s${i}`, `2026-11-2${i}`))
  expect(postSessionReviewItems(many, { today, now, limit: 5 })).toHaveLength(5)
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

test('reviewAgeTone fades with age and never turns red', () => {
  expect(reviewAgeTone(0)).toBe('today')
  expect(reviewAgeTone(1)).toBe('yesterday')
  expect(reviewAgeTone(7)).toBe('older')
  expect(reviewAgeTone(15)).toBe('older')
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


test('concurrent sessions: one running stays locked while another just finished', () => {
  const sat = new Date('2026-12-12T16:36:00Z')
  const sessions = [
    s('party', '2026-12-12', { start_time: '14:00', end_time: '16:00' }),
    s('evening', '2026-12-12', { start_time: '16:00', end_time: '18:00' }),
    s('backtoback', '2026-12-12', { start_time: '16:00', end_time: '17:00' }),
  ]
  const items = postSessionReviewItems(sessions, { today: '2026-12-12', now: sat })
  expect(items.map(i => i.session.id)).toEqual(['party'])
  expect(items[0]).toMatchObject({ waiting: true, bucket: 'justFinished' })
  const live = liveReviewSessions(sessions, sat)
  expect(live.map(l => l.session.id)).toEqual(['backtoback', 'evening']) // soonest ending first
  expect(reviewCounts(items)).toEqual({ waiting: 1, snoozed: 0, done: 0, total: 1 })
})

test('two ended the same evening queue by end time, snooze and close-out stay per-session', () => {
  const sat = new Date('2026-12-12T21:00:00Z')
  const sessions = [
    s('early', '2026-12-12', { start_time: '16:00', end_time: '17:30' }),
    s('late', '2026-12-12', { start_time: '18:00', end_time: '20:00' }),
  ]
  const items = postSessionReviewItems(sessions, { today: '2026-12-12', now: sat, snoozes: { late: '2026-12-13T09:00:00Z' } })
  expect(items.map(i => [i.session.id, i.waiting, i.snoozed])).toEqual([['early', true, false], ['late', false, true]])
  expect(nextInQueue(items, 'early')).toBeNull() // snoozed session is not in the queue
})

test('ten overlapping sessions reconcile and stay ordered', () => {
  const sat = new Date('2026-12-12T16:36:00Z')
  const ended = Array.from({ length: 5 }, (_, i) => s(`ended${i}`, '2026-12-12', { start_time: '13:00', end_time: `15:${String(i * 10).padStart(2, '0')}` }))
  const running = Array.from({ length: 5 }, (_, i) => s(`live${i}`, '2026-12-12', { start_time: '16:00', end_time: `1${7 + (i % 3)}:00` }))
  const items = postSessionReviewItems([...ended, ...running], { today: '2026-12-12', now: sat })
  expect(items).toHaveLength(5)
  expect(items[0].session.id).toBe('ended4') // latest end first
  expect(reviewCounts(items)).toEqual({ waiting: 5, snoozed: 0, done: 0, total: 5 })
  expect(groupReviewItems(items)[0].items).toHaveLength(5)
  expect(liveReviewSessions([...ended, ...running], sat)).toHaveLength(5)
})
