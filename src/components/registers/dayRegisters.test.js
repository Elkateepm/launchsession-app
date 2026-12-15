import { dayRegisterCards, registerPhase } from './dayRegisters'

// 9 Dec 2026 is GMT, so London wall-clock = UTC.
const at = time => new Date(`2026-12-09T${time}:00Z`)
const base = { session_date: '2026-12-09', start_time: '16:00:00', end_time: '18:00:00' }

test('each register says honestly where it stands', () => {
  expect(registerPhase(base, null, at('10:00'))).toMatchObject({ key: 'upcoming', label: 'Starts 16:00', action: 'Open register' })
  expect(registerPhase(base, null, at('16:10'))).toMatchObject({ key: 'ready', label: 'Ready to take attendance' })
  expect(registerPhase(base, { attended: 1 }, at('15:50'))).toMatchObject({ key: 'open', label: 'Register open', action: 'Take attendance' })
  expect(registerPhase({ ...base, opened_at: 'x' }, null, at('15:40'))).toMatchObject({ key: 'open' })
  expect(registerPhase(base, { attended: 3 }, at('18:30'))).toMatchObject({ key: 'overdue', label: 'Ended 18:00 · not closed', action: 'Close register' })
  expect(registerPhase({ ...base, closed_at: 'x' }, null, at('17:00'))).toMatchObject({ key: 'closed', label: 'Register closed', action: 'View register' })
  expect(registerPhase({ ...base, status: 'completed' }, null, at('12:00'))).toMatchObject({ key: 'closed' })
})

test('a session running past midnight is not over at 23:00', () => {
  expect(registerPhase({ ...base, start_time: '22:00', end_time: '01:00' }, null, at('23:00')).key).toBe('ready')
})

test('the day reads in running order with counts from every row, not a capped slice', () => {
  const sessions = [
    { ...base, id: 'late', title: 'Late', start_time: '19:00' },
    { ...base, id: 'none', title: 'Any time', start_time: null },
    { ...base, id: 'early', title: 'Early', start_time: '09:00', end_time: '10:00' },
    { ...base, id: 'gone', title: 'Cancelled', cancelled_at: 'x' },
  ]
  // More than 1,000 rows for one session: all of them count.
  const rows = Array.from({ length: 1200 }, (_, i) => ({ session_id: 'early', status: i < 1100 ? 'signed_out' : 'absent' }))
    .concat([{ session_id: 'late', status: 'signed_in' }, { session_id: 'late', status: null }])
  const cards = dayRegisterCards(sessions, rows, at('12:00'))
  expect(cards.map(card => card.session.id)).toEqual(['early', 'late', 'none'])
  expect(cards[0].counts).toMatchObject({ total: 1200, signedOut: 1100, absent: 100, onSite: 0 })
  expect(cards[0].phase.key).toBe('overdue')
  expect(cards[1].counts).toMatchObject({ total: 2, onSite: 1, expected: 1 })
  expect(cards[1].phase.key).toBe('open')
  expect(cards[2].counts.total).toBe(0)
})
