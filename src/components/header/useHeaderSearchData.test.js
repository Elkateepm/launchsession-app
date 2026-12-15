import { renderHook, act, waitFor } from '@testing-library/react'
import { useHeaderSearchData, clearHeaderSearchCache } from './useHeaderSearchData'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))

const rows = {
  children: [{ id: 'c1', first_name: 'Amara', last_name: 'Diallo', active: true }],
  sessions: [{ id: 's1', title: 'Multi-sport', session_date: '2026-12-09' }],
}
let calls
beforeEach(() => {
  clearHeaderSearchCache()
  calls = []
  supabase.from.mockImplementation(table => {
    const call = { table, steps: [] }
    calls.push(call)
    const chain = new Proxy({}, {
      get: (_, name) => {
        if (name === 'then') return (ok, bad) => Promise.resolve({ data: rows[table], error: null }).then(ok, bad)
        return (...args) => { call.steps.push([name, ...args]); return chain }
      },
    })
    return chain
  })
})

const hook = props => renderHook(p => useHeaderSearchData(p), { initialProps: { orgId: 'o1', userId: 'u1', people: true, sessions: true, today: '2026-12-09', ...props } })

describe('useHeaderSearchData', () => {
  it('reads nothing until the box is opened', () => {
    const { result } = hook()
    expect(calls).toEqual([])
    expect(result.current.children).toEqual([])
  })

  it('reads young people and nearby sessions for the organisation when opened', async () => {
    const { result } = hook()
    act(() => { result.current.load() })
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.children).toEqual(rows.children)
    expect(result.current.sessions).toEqual(rows.sessions)
    const kids = calls.find(c => c.table === 'children').steps
    expect(kids).toContainEqual(['eq', 'org_id', 'o1'])
    expect(kids).toContainEqual(['eq', 'active', true])
    const sess = calls.find(c => c.table === 'sessions').steps
    expect(sess).toContainEqual(['gte', 'session_date', '2026-10-10'])
    expect(sess).toContainEqual(['lte', 'session_date', '2027-06-07'])
  })

  it('never asks for young people without access to them', async () => {
    const { result } = hook({ people: false })
    act(() => { result.current.load() })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.map(c => c.table)).toEqual(['sessions'])
    expect(result.current.children).toEqual([])
  })

  it('keeps what it read for a while, per organisation, login and access', async () => {
    const first = hook()
    act(() => { first.result.current.load() })
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    first.unmount()
    const again = hook()
    expect(again.result.current.children).toEqual(rows.children)
    act(() => { again.result.current.load() })
    expect(calls).toHaveLength(2)
    // Another login on the same computer reads its own.
    again.rerender({ orgId: 'o1', userId: 'u2', people: true, sessions: true, today: '2026-12-09' })
    expect(again.result.current.children).toEqual([])
  })
})
