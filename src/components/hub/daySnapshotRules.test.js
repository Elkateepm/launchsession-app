import { snapshotPhase, daySessions, attendanceCounts, snapshotActions, snapshotRow, snapshotRows, daySummary, shiftDay, longDay, relativeDay } from './daySnapshotRules'

jest.mock('../../lib/supabase', () => ({ supabase: {} }))

const terms = { session: 'session', sessions: 'sessions', people: 'young people' }
// 8 Dec 2026, 16:00 in London (GMT in December).
const now = new Date('2026-12-08T16:00:00Z')
const s = (id, extra = {}) => ({ id, title: `Club ${id}`, session_date: '2026-12-08', start_time: '10:00:00', end_time: '12:00:00', session_type: 'activity', ...extra })

describe('snapshotPhase', () => {
  it('is upcoming, live, completed or cancelled', () => {
    expect(snapshotPhase(s('a', { start_time: '17:00:00', end_time: '19:00:00' }), now)).toBe('upcoming')
    expect(snapshotPhase(s('b', { start_time: '15:00:00', end_time: '17:00:00' }), now)).toBe('live')
    expect(snapshotPhase(s('c'), now)).toBe('completed')
    expect(snapshotPhase(s('d', { status: 'cancelled' }), now)).toBe('cancelled')
    expect(snapshotPhase(s('e', { cancelled_at: '2026-12-01T00:00:00Z' }), now)).toBe('cancelled')
  })
  it('treats a closed register as completed even before its end time', () => {
    expect(snapshotPhase(s('a', { start_time: '15:00:00', end_time: '17:00:00', closed_at: '2026-12-08T15:50:00Z' }), now)).toBe('completed')
  })
})

describe('daySessions', () => {
  it('keeps only that day, in time order, cancelled last, drafts out', () => {
    const list = [
      s('late', { start_time: '18:00:00' }),
      s('cancelled', { start_time: '08:00:00', status: 'cancelled' }),
      s('early', { start_time: '09:00:00' }),
      s('draft', { status: 'draft' }),
      s('other-day', { session_date: '2026-12-09' }),
    ]
    expect(daySessions(list, '2026-12-08').map(e => e.id)).toEqual(['early', 'late', 'cancelled'])
  })
  it('puts a trip on every day it covers', () => {
    const trip = s('trip', { session_type: 'trip', session_date: '2026-12-07', end_date: '2026-12-09' })
    const [entry] = daySessions([trip], '2026-12-08')
    expect(entry.dayIndex).toBe(2)
    expect(entry.dayCount).toBe(3)
  })
})

describe('attendanceCounts', () => {
  it('counts the register and adds people counted at the door', () => {
    const rows = [
      { session_id: 'a', status: 'signed_in' }, { session_id: 'a', status: 'signed_out' },
      { session_id: 'a', status: 'absent' }, { session_id: 'a', status: 'expected' }, { session_id: 'a' },
    ]
    const c = attendanceCounts(rows, { a: { new: 2, returning: 3 }, b: { new: 1, returning: 0 } })
    expect(c.a).toMatchObject({ total: 5, signedIn: 2, absent: 1, expected: 2, counted: 5 })
    expect(c.b).toMatchObject({ total: 0, signedIn: 0, absent: 0, expected: 0, counted: 1 })
  })
})

describe('snapshotActions', () => {
  it('offers the register before and during a session', () => {
    expect(snapshotActions('upcoming').map(a => a.kind)).toEqual(['register', 'people'])
    expect(snapshotActions('live')[0].label).toBe('Open live register')
  })
  it('offers the report, then Who’s coming, once it is over', () => {
    expect(snapshotActions('completed').map(a => a.kind)).toEqual(['report', 'people'])
    expect(snapshotActions('completed', { report: false }).map(a => a.kind)).toEqual(['people'])
  })
  it('falls back to Who’s coming without the registers module', () => {
    expect(snapshotActions('upcoming', { registers: false }).map(a => a.kind)).toEqual(['people'])
  })
  it('offers nothing for a cancelled session', () => {
    expect(snapshotActions('cancelled')).toEqual([])
  })
})

describe('snapshotRow', () => {
  const [entry] = daySessions([s('a', { location: 'Main hall' })], '2026-12-08')
  it('shows attended people, door counts included, once it is past', () => {
    const row = snapshotRow(entry, {
      counts: { a: { total: 6, signedIn: 4, counted: 3 } },
      team: { a: { staff: 2, volunteers: 1 } },
      now, terms,
    })
    expect(row).toMatchObject({ phase: 'completed', phaseLabel: 'Completed', time: '10:00–12:00', location: 'Main hall', staff: 2, volunteers: 1 })
    expect(row.young).toEqual({ value: 7, label: 'attended · 3 counted' })
    expect(row.actions.map(a => a.kind)).toEqual(['report', 'people'])
  })
  it('shows who is expected before it starts', () => {
    const [later] = daySessions([s('b', { start_time: '18:00:00', end_time: '20:00:00' })], '2026-12-08')
    const row = snapshotRow(later, { counts: { b: { total: 12, signedIn: 0 } }, now, terms })
    expect(row.young).toEqual({ value: 12, label: 'young people expected' })
    expect(row.staff).toBe(0)
  })
  it('names the day of a trip', () => {
    const [day2] = daySessions([s('t', { session_type: 'trip', session_date: '2026-12-07', end_date: '2026-12-09' })], '2026-12-08')
    expect(snapshotRow(day2, { now, terms }).dayNote).toBe('Day 2 of 3')
  })
})

describe('snapshotRows', () => {
  it('splits staff from volunteers from bare session_staff rows', () => {
    const entries = daySessions([s('a')], '2026-12-08')
    const [row] = snapshotRows(entries, {
      staff: [{ session_id: 'a', user_id: 'u1', role: 'lead' }, { session_id: 'a', user_id: 'u2', role: 'volunteer' }, { session_id: 'a', volunteer_id: 'v1' }],
      now, terms,
    })
    expect(row.staff).toBe(1)
    expect(row.volunteers).toBe(2)
  })
})

describe('daySummary', () => {
  const rows = list => snapshotRows(daySessions(list, '2026-12-08'), { now, terms })
  it('says when nothing is planned', () => {
    expect(daySummary([], terms)).toBe('Nothing planned')
  })
  it('counts sessions, live, done and cancelled', () => {
    const r = rows([s('done'), s('live', { start_time: '15:30:00', end_time: '17:00:00' }), s('off', { status: 'cancelled' })])
    expect(daySummary(r, terms)).toBe('2 sessions · 1 live now · 1 done · 1 cancelled')
  })
  it('flags times that overlap', () => {
    const r = rows([s('a', { start_time: '15:00:00', end_time: '17:00:00' }), s('b', { start_time: '16:00:00', end_time: '18:00:00' })])
    expect(daySummary(r, terms)).toMatch(/times overlap$/)
  })
  it('uses the organisation’s words', () => {
    expect(daySummary(rows([s('a')]), { session: 'club', sessions: 'clubs' })).toBe('1 club · 1 done')
  })
})

describe('dates', () => {
  it('moves across months and years', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('reads the day in full', () => {
    expect(longDay('2026-12-08')).toBe('Tuesday 8 December')
  })
  it('says today, tomorrow or yesterday', () => {
    expect(relativeDay('2026-12-08', '2026-12-08')).toBe('Today')
    expect(relativeDay('2026-12-09', '2026-12-08')).toBe('Tomorrow')
    expect(relativeDay('2026-12-07', '2026-12-08')).toBe('Yesterday')
    expect(relativeDay('2026-12-12', '2026-12-08')).toBe('')
  })
})
