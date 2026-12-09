import { countRegister, countsBySession, countsFor, dayTotals, isExpectedStatus, loadRegisterRows, registerStates } from './sessionCounts'
import { youngTile } from './sessionPeople'

const rows = [
  { session_id: 'a', child_id: 'p', status: 'signed_in' },
  { session_id: 'a', child_id: 'q', status: 'signed_out' },
  { session_id: 'a', child_id: 'r', status: 'absent' },
  { session_id: 'a', child_id: 's', status: 'expected' },
  { session_id: 'a', child_id: 't', status: null },
  { session_id: 'b', child_id: 'p', status: 'signed_in' },
]

test('one register is counted the way the register lists it', () => {
  expect(countRegister(rows.filter(r => r.session_id === 'a'))).toEqual({
    total: 5, onSite: 1, signedOut: 1, attended: 2, signedIn: 2, absent: 1, expected: 2,
  })
  expect(isExpectedStatus(null)).toBe(true)
  expect(isExpectedStatus('signed_out')).toBe(false)
})

test('counts per session, and zeros for a session with nobody on it', () => {
  const c = countsBySession(rows)
  expect(c.a.total).toBe(5)
  expect(c.b).toMatchObject({ total: 1, attended: 1, onSite: 1 })
  expect(countsFor(c, 'nobody')).toMatchObject({ total: 0, attended: 0 })
})

test('Home hero and the Sessions card read the same number for a live session', () => {
  // The 9 Dec case: 20 signed in on the register.
  const live = Array.from({ length: 20 }, (_, i) => ({ session_id: 'm', child_id: `c${i}`, status: 'signed_in' }))
  const c = countsBySession(live).m
  // Sessions card
  expect(youngTile({ count: c, walkIn: true, phase: 'live', terms: { people: 'young people' } })).toEqual({ value: 20, label: 'of 20 signed in' })
  // Home hero: SIGNED IN = on site + gone home
  expect(c.onSite + c.signedOut).toBe(20)
  expect(c.absent).toBe(0)
})

test('the day totals are the sum of the day\'s sessions', () => {
  const sessions = [
    { id: 'a', session_date: '2026-12-09' },
    { id: 'b', session_date: '2026-12-09' },
    { id: 'c', session_date: '2026-12-09', cancelled_at: 'x' },
    { id: 'd', session_date: '2026-12-10' },
  ]
  const counts = countsBySession([...rows, { session_id: 'c', status: 'signed_in' }, { session_id: 'd', status: 'signed_in' }])
  const staff = { a: [{ id: 'u' }], b: [{ id: 'u' }, { id: 'v' }], c: [{ id: 'w' }] }
  const t = dayTotals(sessions, counts, staff, '2026-12-09')
  expect(t).toEqual({ sessions: 2, booked: 6, attended: 3, onSite: 2, absent: 1, expected: 2, staff: 2 })
  const cards = ['a', 'b'].map(id => counts[id])
  expect(t.booked).toBe(cards.reduce((n, c) => n + c.total, 0))
  expect(t.attended).toBe(cards.reduce((n, c) => n + c.attended, 0))
  expect(t.absent).toBe(cards.reduce((n, c) => n + c.absent, 0))
})

test('a running register is live, not closed', () => {
  const at = (h, m = 0) => new Date(Date.UTC(2026, 11, 9, h, m))
  const sessions = [
    { id: 'live', start: at(16), end: at(18) },
    { id: 'opened-early', start: at(17), end: at(19), opened_at: at(15, 50).toISOString() },
    { id: 'later', start: at(19), end: at(20) },
    { id: 'ended', start: at(10), end: at(12) },
    { id: 'closed', start: at(10), end: at(12), closed_at: 'x' },
    { id: 'cancelled', start: at(16), end: at(18), cancelled_at: 'x' },
  ]
  const st = registerStates(sessions, at(16, 33), {
    startsAt: s => s.opened_at ? new Date(s.opened_at) : s.start,
    endsAt: s => s.end,
  })
  const ids = list => list.map(s => s.id)
  expect(ids(st.live)).toEqual(['live', 'opened-early'])
  expect(ids(st.overdue)).toEqual(['ended'])
  expect(ids(st.closed)).toEqual(['closed'])
  expect(ids(st.upcoming)).toEqual(['later'])
})

test('the loader reads past the 1,000-row cap, in pages', async () => {
  const all = Array.from({ length: 2300 }, (_, i) => ({ id: i, session_id: i < 2290 ? 'old' : 'today', status: 'signed_in' }))
  const calls = []
  const supabase = {
    from: () => {
      const f = {}
      const q = {
        select: () => q,
        eq: (k, v) => { f[k] = v; return q },
        in: (k, v) => { f.ids = v; return q },
        order: () => q,
        range: (a, b) => { calls.push([a, b]); const hit = all.filter(r => f.ids.includes(r.session_id)); return Promise.resolve({ data: hit.slice(a, b + 1), error: null }) },
      }
      return q
    },
  }
  const { data, error } = await loadRegisterRows(supabase, 'org', ['old', 'today'])
  expect(error).toBeNull()
  expect(data).toHaveLength(2300)
  expect(data.filter(r => r.session_id === 'today')).toHaveLength(10)
  expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
})
