import { renderHook, waitFor } from '@testing-library/react'
import useSafeguardingData from './useSafeguardingData'
import { childSignals } from './sgModel'

// The wellbeing query used to carry .limit(300), so once an organisation
// passed 300 checks the hub's low-mood counts and each child's check-in
// history silently lost the oldest ones. These tests drive the real hook
// against a mocked Supabase chain that records the query and serves ranged
// pages the way PostgREST would.
const mockState = { checks: [], failWellbeingFrom: null, wellbeingCalls: [] }

jest.mock('../../lib/supabase', () => {
  const rowsFor = (table) => (table === 'wellbeing_checks'
    ? mockState.checks
    : table === 'children'
      ? [{ id: 'g1', first_name: 'Jordan', last_name: 'Miles', active: true }]
      : [])
  const make = (table) => {
    const call = { table, select: null, eqs: [], orders: [], limit: null, range: null }
    const chain = {
      select: (...args) => { call.select = args; return chain },
      eq: (...args) => { call.eqs.push(args); return chain },
      order: (...args) => { call.orders.push(args); return chain },
      limit: (...args) => { call.limit = args; return chain },
      range: (...args) => { call.range = args; return chain },
      then: (resolve, reject) => {
        const rows = rowsFor(table)
        let result
        if (table === 'wellbeing_checks') {
          mockState.wellbeingCalls.push(call)
          result = mockState.failWellbeingFrom !== null && call.range && call.range[0] >= mockState.failWellbeingFrom
            ? { data: null, error: new Error('connection dropped'), count: null }
            : {
              data: call.range ? rows.slice(call.range[0], call.range[1] + 1) : rows,
              error: null,
              count: rows.length,
            }
        } else {
          result = {
            data: call.range ? rows.slice(call.range[0], call.range[1] + 1) : rows,
            error: null,
            count: rows.length,
          }
        }
        return Promise.resolve(result).then(resolve, reject)
      },
    }
    return chain
  }
  return { supabase: { from: make } }
})

const org = { id: 'o1' }

// Newest first, a minute apart so all 1,201 sit inside the 14-day low-mood
// window; only the oldest check -- far beyond the old 300 cap and beyond
// two full pages -- is a low mood.
const manyChecks = (n) => Array.from({ length: n }, (_, i) => ({
  id: `w${i}`,
  child_id: 'g1',
  mood: i === n - 1 ? 'worried' : 'happy',
  note: null,
  created_at: new Date(Date.now() - i * 60000).toISOString(),
}))

beforeEach(() => {
  mockState.checks = []
  mockState.failWellbeingFrom = null
  mockState.wellbeingCalls = []
})

describe('useSafeguardingData wellbeing checks', () => {
  it('loads every check in ranged pages, so counts include the oldest', async () => {
    mockState.checks = manyChecks(1201)
    const { result } = renderHook(() => useSafeguardingData(org))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.checks).toHaveLength(1201)
    expect(result.current.checks[1200].id).toBe('w1200')

    const signals = childSignals({
      children: result.current.children,
      checks: result.current.checks,
      today: result.current.today,
    })
    // The only low mood is the oldest check; under .limit(300) this read 0.
    expect(signals.g1.lowMoods).toBe(1)
    expect(signals.g1.lastCheck.id).toBe('w0')

    // Same columns and org scope as before, exact count asked for, stable
    // created_at-then-id order, ranged pages and no limit anywhere.
    expect(mockState.wellbeingCalls.map(c => c.range)).toEqual([[0, 499], [500, 999], [1000, 1499]])
    for (const call of mockState.wellbeingCalls) {
      expect(call.select).toEqual(['id, child_id, mood, note, created_at', { count: 'exact' }])
      expect(call.eqs).toEqual([['org_id', 'o1']])
      expect(call.orders).toEqual([
        ['created_at', { ascending: false }],
        ['id', { ascending: true }],
      ])
      expect(call.limit).toBeNull()
    }
  })

  it('shows no checks rather than a partial set when a later page fails', async () => {
    mockState.checks = manyChecks(1201)
    mockState.failWellbeingFrom = 500
    const { result } = renderHook(() => useSafeguardingData(org))
    await waitFor(() => expect(result.current.loading).toBe(false))

    // The first page alone would read as a complete, all-happy history.
    expect(result.current.checks).toEqual([])
    // The rest of the hub still loads.
    expect(result.current.children).toHaveLength(1)
  })
})
