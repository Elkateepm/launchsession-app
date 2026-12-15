import { onSiteAttendanceByChild, onSiteChildIds, sessionTakesPlaceOn } from './onSiteToday'

const TODAY = '2026-12-10'

const row = (child_id, status, session_date, extra = {}) => ({
  id: `${child_id}-${session_date}-${status}`,
  child_id,
  status,
  created_at: `${session_date}T18:05:00Z`,
  sessions: { session_date, end_date: extra.end_date || null },
  ...extra,
})

test('a stuck signed_in mark from yesterday does not put a child on site', () => {
  const attendance = [row('a', 'signed_in', '2026-12-09')]
  expect(onSiteChildIds(attendance, TODAY).has('a')).toBe(false)
})

test('signed in to a session today means on site', () => {
  const attendance = [row('a', 'signed_in', TODAY)]
  expect(onSiteChildIds(attendance, TODAY).has('a')).toBe(true)
  expect(onSiteAttendanceByChild(attendance, TODAY).a.status).toBe('signed_in')
})

test('a pre-marked signed_in on a future session does not count yet', () => {
  const attendance = [row('a', 'signed_in', '2026-12-12')]
  expect(onSiteChildIds(attendance, TODAY).has('a')).toBe(false)
})

test('signed in yesterday and signed out today is not on site', () => {
  const attendance = [
    row('a', 'signed_in', '2026-12-09'),
    row('a', 'signed_out', TODAY),
  ]
  expect(onSiteChildIds(attendance, TODAY).has('a')).toBe(false)
})

test('signed out of a morning session and signed in to an afternoon one is on site', () => {
  const attendance = [
    row('a', 'signed_out', TODAY, { id: 'am' }),
    row('a', 'signed_in', TODAY, { id: 'pm', created_at: `${TODAY}T16:05:00Z` }),
  ]
  expect(onSiteChildIds(attendance, TODAY).has('a')).toBe(true)
})

test('a multi-day session spanning today counts; one that ended yesterday does not', () => {
  const spanning = [row('a', 'signed_in', '2026-12-09', { end_date: '2026-12-11' })]
  expect(onSiteChildIds(spanning, TODAY).has('a')).toBe(true)
  const ended = [row('a', 'signed_in', '2026-12-08', { end_date: '2026-12-09' })]
  expect(onSiteChildIds(ended, TODAY).has('a')).toBe(false)
})

test('a row without session dates cannot prove it is today, so it never counts', () => {
  const attendance = [{ id: 'x', child_id: 'a', status: 'signed_in', created_at: `${TODAY}T18:05:00Z` }]
  expect(onSiteChildIds(attendance, TODAY).has('a')).toBe(false)
})

test('with two of today\'s signed_in rows, the most recent is the on-site row', () => {
  const attendance = [
    row('a', 'signed_in', TODAY, { id: 'early', created_at: `${TODAY}T09:05:00Z` }),
    row('a', 'signed_in', TODAY, { id: 'late', created_at: `${TODAY}T18:05:00Z` }),
  ]
  expect(onSiteAttendanceByChild(attendance, TODAY).a.id).toBe('late')
})

test('sessionTakesPlaceOn covers single-day and multi-day boundaries', () => {
  expect(sessionTakesPlaceOn({ session_date: TODAY }, TODAY)).toBe(true)
  expect(sessionTakesPlaceOn({ session_date: '2026-12-09' }, TODAY)).toBe(false)
  expect(sessionTakesPlaceOn({ session_date: '2026-12-09', end_date: TODAY }, TODAY)).toBe(true)
  expect(sessionTakesPlaceOn({ session_date: '2026-12-11', end_date: '2026-12-12' }, TODAY)).toBe(false)
  expect(sessionTakesPlaceOn(null, TODAY)).toBe(false)
  expect(sessionTakesPlaceOn({ session_date: TODAY }, '')).toBe(false)
})

test('counts from one source agree: ids, rows and per-child lookups match', () => {
  const attendance = [
    row('a', 'signed_in', TODAY),
    row('b', 'signed_in', '2026-12-09'),
    row('c', 'signed_in', TODAY),
    row('c', 'signed_out', TODAY, { id: 'c-out' }),
    row('d', 'expected', TODAY),
  ]
  // c has a signed_out row for today alongside a signed_in row: the rows are
  // separate sessions, so c is still on site via the signed_in one.
  const ids = onSiteChildIds(attendance, TODAY)
  const byChild = onSiteAttendanceByChild(attendance, TODAY)
  expect([...ids].sort()).toEqual(['a', 'c'])
  expect(Object.keys(byChild).sort()).toEqual([...ids].sort())
})
