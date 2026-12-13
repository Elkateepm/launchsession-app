import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { supabase } from '../../lib/supabase'
import BroadcastStation from './BroadcastStation'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../context/OrgContext', () => ({ useTerms: () => ({ sessions: 'sessions', session: 'session' }) }))
jest.mock('../sessions/broadcast/BroadcastSheet', () => ({ session, initialAudience, initialTemplate, initialTab, onClose }) =>
  <button onClick={onClose}>{[session.id, initialAudience, initialTemplate, initialTab].join(' ')}</button>)

const org = { id: 'o1', branding_enabled: true, name: 'Riverside Club', primary_color: '#577aaa' }
const first = { id: 'a', title: 'Football', session_date: '2026-12-13', location: 'West Park' }
const rows = [first, { ...first, id: 'b', title: 'Cooking', location: 'East Hall', status: 'cancelled' }, { ...first, id: 'd', title: 'Draft plan', status: 'draft' }]
const query = result => {
  const q = { select: () => q, eq: jest.fn(() => q), lte: jest.fn(() => q), or: jest.fn(() => q), order: () => q, then: (ok, fail) => Promise.resolve(result).then(ok, fail) }
  return q
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-13T09:15:00Z'))
  supabase.from.mockReset()
})
afterEach(() => jest.useRealTimers())

test('session search, scoped query, two-week paging, cancellation and history entry points', async () => {
  const onLog = jest.fn()
  const q = query({ data: rows })
  supabase.from.mockReturnValue(q)
  render(<BroadcastStation org={org} canSend canSeeSessions onLog={onLog} />)
  await screen.findByText('Football')
  expect(supabase.from).toHaveBeenCalledWith('sessions')
  expect(q.eq).toHaveBeenCalledWith('org_id', org.id)
  expect(q.lte).toHaveBeenCalledWith('session_date', '2026-12-26')
  expect(screen.queryByText('Draft plan')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Compose for Football' }))
  fireEvent.click(screen.getByText('a expected reminder compose'))
  fireEvent.click(screen.getByRole('button', { name: 'History for Football' }))
  fireEvent.click(screen.getByText('a expected reminder history'))
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'east' } })
  expect(screen.queryByText('Football')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Compose for Cooking' }))
  fireEvent.click(screen.getByText('b expected cancelled compose'))
  fireEvent.click(screen.getByRole('button', { name: 'Messages log' }))
  expect(onLog).toHaveBeenCalledTimes(1)
  supabase.from.mockReturnValue(query({ data: [] }))
  fireEvent.click(screen.getByLabelText('Next two weeks'))
  expect(await screen.findByText(/No matches/)).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Clear search'))
  expect(screen.getByText(/No published sessions/)).toBeTruthy()
})

test('no session read or composer for restricted access, including a change while open', async () => {
  supabase.from.mockReturnValue(query({ data: [first] }))
  const { rerender } = render(<BroadcastStation org={org} canSeeSessions canSend={false} />)
  expect(screen.getByText(/permission to send/)).toBeTruthy()
  rerender(<BroadcastStation org={org} canSend canSeeSessions={false} />)
  expect(screen.getByText(/schedule access/)).toBeTruthy()
  expect(supabase.from).not.toHaveBeenCalled()
  rerender(<BroadcastStation org={org} canSend canSeeSessions />)
  fireEvent.click(await screen.findByLabelText('Compose for Football'))
  rerender(<BroadcastStation org={org} canSeeSessions canSend={false} />)
  expect(screen.queryByText('a expected reminder compose')).toBeNull()
  expect(screen.queryByText('Football')).toBeNull()
})

test('failed loads retry and London summer dates start on the right day', async () => {
  jest.setSystemTime(new Date('2026-07-05T23:15:00Z'))
  const q = query({ data: [] })
  supabase.from.mockReturnValueOnce(query({ error: true })).mockReturnValue(q)
  render(<BroadcastStation org={org} canSend canSeeSessions />)
  fireEvent.click(await screen.findByText('Try again'))
  expect(await screen.findByText(/No published sessions/)).toBeTruthy()
  expect(q.or).toHaveBeenCalledWith('session_date.gte.2026-07-06,end_date.gte.2026-07-06')
})
