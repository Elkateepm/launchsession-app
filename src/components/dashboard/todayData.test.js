import { loadTodayData } from './todayData'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../lib/today', () => ({ todayInLondon: () => '2026-10-09', londonDayOffset: () => '2026-10-15' }))

let queries
function mockTables(results) {
  queries = []
  supabase.from.mockImplementation(table => {
    const q = { table, then: (resolve, reject) => Promise.resolve(results[table] || { data: [] }).then(resolve, reject) }
    for (const method of ['select', 'eq', 'in', 'lte', 'or', 'order']) q[method] = jest.fn(() => q)
    queries.push(q)
    return q
  })
}

beforeEach(() => mockTables({ sessions: { data: [{ id: 's1', session_date: '2026-10-09' }, { id: 's2', session_date: '2026-10-12' }, { id: 'draft', session_date: '2026-10-13', status: 'draft' }, { id: 'archived', session_date: '2026-10-12', archived_at: '2026-10-10' }] } }))

test('every request is scoped and week reads exclude drafts and archived bookings from dependent lookups', async () => {
  await loadTodayData('org-1', { schedule: true, registers: true, planner: true, broadcasts: true })
  for (const q of queries) expect(q.eq).toHaveBeenCalledWith('org_id', 'org-1')
  expect(queries.find(q => q.table === 'sessions').or).toHaveBeenCalledWith('session_date.gte.2026-10-09,end_date.gte.2026-10-09')
  for (const table of ['attendance', 'session_staff', 'session_broadcasts']) expect(queries.find(q => q.table === table).in).toHaveBeenCalledWith('session_id', ['s1', 's2'])
  expect(queries.some(q => q.table === 'children')).toBe(false)
  // Office data stays in Office: the delivery page never asks for HR.
  expect(queries.some(q => q.table === 'hr_needs_attention')).toBe(false)
})

test('staff names resolve from profiles for the people on sessions', async () => {
  mockTables({
    sessions: { data: [{ id: 's1', session_date: '2026-10-09' }] },
    session_staff: { data: [{ id: 't1', session_id: 's1', user_id: 'u1' }, { id: 't2', session_id: 's1', volunteer_id: 'v1' }] },
    user_profiles: { data: [{ id: 'u1', full_name: 'Priya Shah' }] },
  })
  const result = await loadTodayData('org-1', { schedule: true, planner: true })
  expect(result.staffNames).toEqual({ u1: 'Priya Shah' })
  expect(queries.find(q => q.table === 'user_profiles').in).toHaveBeenCalledWith('id', ['u1', 'v1'])
})

test('does not query modules the viewer cannot use', async () => {
  await loadTodayData('org-1', { schedule: true })
  expect(queries.map(q => q.table)).toEqual(['sessions'])
})

test('partial query failures are not presented as zero people or no staff', async () => {
  mockTables({ sessions: { data: [{ id: 's1', session_date: '2026-10-09' }] }, attendance: { error: { message: 'Offline' } }, session_staff: { error: { message: 'Offline' } }, session_broadcasts: { error: { message: 'Offline' } } })
  const result = await loadTodayData('org-1', { schedule: true, registers: true, planner: true, broadcasts: true })
  expect(result.sessions).toHaveLength(1)
  expect(result.attendance).toBeNull()
  expect(result.staff).toBeNull()
  expect(result.broadcasts).toBeNull()
  expect(result.errors).toEqual(['attendance', 'staffing', 'messaging'])
})

test('a failed schedule does not produce an empty day or trigger dependent reads', async () => {
  mockTables({ sessions: { error: { message: 'Offline' } } })
  const result = await loadTodayData('org-1', { schedule: true, registers: true, planner: true, broadcasts: true })
  expect(result.sessions).toBeNull()
  expect(result.errors).toEqual(['schedule'])
  expect(queries.map(q => q.table)).toEqual(['sessions'])
})

test('risk status uses one scoped weekly lookup and does not load emergency or contact fields', async () => {
  const data = await loadTodayData('org-1', { schedule: true, risk: true })
  expect(data.risks).toEqual([])
  const query = queries.find(q => q.table === 'risk_assessment_sessions')
  expect(query.in).toHaveBeenCalledWith('session_id', ['s1', 's2'])
  expect(query.eq).toHaveBeenCalledWith('org_id', 'org-1')
  expect(query.select.mock.calls[0][0]).not.toMatch(/emergency|contact|hospital/)
  expect(queries.find(q => q.table === 'sessions').select.mock.calls[0][0].split(',')).not.toContain('plan')
})

test('a failure reading risk links leaves other data intact and risk status unknown', async () => {
  mockTables({ sessions: { data: [{ id: 's1', lead_staff_id: 'p1' }] }, risk_assessment_sessions: { error: { message: 'Offline' } } })
  const result = await loadTodayData('org-1', { schedule: true, planner: true, risk: true })
  expect(result.risks).toBeNull()
  expect(result.errors).toEqual(['risk assessments'])
  expect(result.sessions).toHaveLength(1)
  expect(queries.find(q => q.table === 'user_profiles').in).toHaveBeenCalledWith('id', ['p1'])
})
