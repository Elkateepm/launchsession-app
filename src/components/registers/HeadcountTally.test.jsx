import React from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import HeadcountTally from './HeadcountTally'

const mockState = { row: null, rpcCalls: [], fail: null, readError: null }
jest.mock('../../lib/supabase', () => {
  const from = () => {
    const q = { select: () => q, eq: () => q, in: () => q, maybeSingle: () => Promise.resolve(mockState.readError ? { data: null, error: mockState.readError } : { data: mockState.row, error: null }) }
    return q
  }
  const rpc = (name, args) => {
    mockState.rpcCalls.push([name, args])
    if (mockState.fail) return Promise.resolve({ data: null, error: mockState.fail })
    const r = mockState.row || { new_count: 0, returning_count: 0 }
    mockState.row = { ...r, new_count: Math.max(0, r.new_count + args.p_new), returning_count: Math.max(0, r.returning_count + args.p_returning) }
    return Promise.resolve({ data: mockState.row, error: null })
  }
  return { supabase: { from, rpc } }
})

const walkIn = { id: 's1', org_id: 'o1', allow_walk_ins: true, closed_at: null }
beforeEach(() => { mockState.row = null; mockState.rpcCalls = []; mockState.fail = null; mockState.readError = null })

test('on a walk-in register, taps count new and returning, one person each', async () => {
  render(<HeadcountTally orgId="o1" session={walkIn} />)
  fireEvent.click(await screen.findByRole('button', { name: /Count one new/ }))
  fireEvent.click(screen.getByRole('button', { name: /Count one new/ }))
  fireEvent.click(screen.getByRole('button', { name: /Count one returning/ }))
  expect(screen.getByRole('status')).toHaveTextContent('3 counted · 2 new · 1 returning')
  await waitFor(() => expect(mockState.rpcCalls).toHaveLength(3))
  expect(mockState.rpcCalls[0]).toEqual(['tally_session_headcount', { p_session: 's1', p_new: 1, p_returning: 0 }])
  expect(mockState.rpcCalls[2]).toEqual(['tally_session_headcount', { p_session: 's1', p_new: 0, p_returning: 1 }])
  await waitFor(() => expect(mockState.row).toMatchObject({ new_count: 2, returning_count: 1 }))
})

test('− takes a mistap back, and does nothing at 0', async () => {
  mockState.row = { new_count: 1, returning_count: 0 }
  render(<HeadcountTally orgId="o1" session={walkIn} />)
  expect(await screen.findByRole('button', { name: 'Take one returning off' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Take one new off' }))
  await waitFor(() => expect(mockState.rpcCalls).toEqual([['tally_session_headcount', { p_session: 's1', p_new: -1, p_returning: 0 }]]))
  expect(screen.getByRole('status')).toHaveTextContent('0 counted')
})

test('a refused tap is taken back and said plainly', async () => {
  mockState.fail = { code: '42501', message: 'denied' }
  render(<HeadcountTally orgId="o1" session={walkIn} />)
  fireEvent.click(await screen.findByRole('button', { name: /Count one new/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/access does not let you/)
  expect(screen.getByRole('status')).toHaveTextContent('0 counted')
})

test('a closed register only shows the numbers', async () => {
  mockState.row = { new_count: 15, returning_count: 27 }
  render(<HeadcountTally orgId="o1" session={{ ...walkIn, closed_at: '2026-12-04T21:00:00Z' }} />)
  expect(await screen.findByText(/42 counted · 15 new · 27 returning/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Count one new/ })).toBeDisabled()
  expect(screen.queryByRole('button', { name: /Take one/ })).toBeNull()
  expect(screen.getByText(/open Who’s coming on the session card/)).toBeInTheDocument()
})

test('a named-only register shows no tally; one with a count does', async () => {
  const { container, unmount } = render(<HeadcountTally orgId="o1" session={{ ...walkIn, allow_walk_ins: false }} />)
  await act(async () => {})
  expect(container).toBeEmptyDOMElement()
  unmount()
  mockState.row = { new_count: 0, returning_count: 2 }
  render(<HeadcountTally orgId="o1" session={{ ...walkIn, allow_walk_ins: false }} />)
  expect(await screen.findByText('Headcount at the door')).toBeInTheDocument()
})

test('before headcounts exist in the database, nothing breaks', async () => {
  mockState.readError = { code: '42P01', message: 'relation does not exist' }
  render(<HeadcountTally orgId="o1" session={walkIn} />)
  expect(await screen.findByText('Headcount at the door')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('0 counted')
})
