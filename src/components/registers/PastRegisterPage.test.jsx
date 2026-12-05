import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PastRegisterPage from './PastRegisterPage'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => true }))
// The register itself has its own tests; here, what the page gives it.
jest.mock('./LiveRegister', () => props => (
  <div>
    <div>register for {props.session.title}, {props.hasReflection ? 'reflection written' : 'no reflection'}</div>
    {props.onReflect && <button onClick={props.onReflect}>reflect</button>}
    <button onClick={() => props.onNavigate('children', { openChildId: 'c1' })}>open a young person</button>
  </div>
))

const org = { id: 'o1', name: 'Livity Youth Edinburgh', primary_color: '#7A1F2B' }
const closed = { id: 's1', title: 'Jack Kane Multi-Sports', closed_at: '2026-12-04T18:05:00Z' }

function tables({ session = closed, reflections = [], fail = 0 } = {}) {
  const asked = []
  let failures = fail
  supabase.from.mockImplementation(table => {
    const q = {
      select: () => q,
      eq: (column, value) => { asked.push(`${table}.${column}=${value}`); return q },
      limit: () => Promise.resolve({ data: reflections }),
      single: () => Promise.resolve(failures-- > 0 ? { data: null, error: { message: 'offline' } } : { data: session, error: null }),
    }
    return q
  })
  return asked
}

test('a closed register opens on its own page, under the organisation’s banner, from its own organisation', async () => {
  const asked = tables()
  render(<PastRegisterPage sessionId="s1" org={org} backLabel="Back to past registers" onClose={() => {}} />)
  expect(screen.getByRole('banner', { name: 'Livity Youth Edinburgh register' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Opening register')
  expect(await screen.findByText('register for Jack Kane Multi-Sports, no reflection')).toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Jack Kane Multi-Sports register' })).toBeInTheDocument()
  expect(asked).toEqual(expect.arrayContaining(['sessions.org_id=o1', 'sessions.id=s1', 'session_reflections.org_id=o1', 'session_reflections.session_id=s1']))
})

test('Back leaves the page', async () => {
  tables()
  const onClose = jest.fn()
  render(<PastRegisterPage sessionId="s1" org={org} backLabel="Back to past registers" onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: 'Back to past registers' }))
  expect(onClose).toHaveBeenCalled()
})

test('writing a reflection, or going anywhere else, leaves the page first', async () => {
  tables({ reflections: [{ id: 'r1' }] })
  const onClose = jest.fn(), onNavigate = jest.fn()
  render(<PastRegisterPage sessionId="s1" org={org} onClose={onClose} onNavigate={onNavigate} />)
  expect(await screen.findByText(/reflection written/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'reflect' }))
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(onNavigate).toHaveBeenLastCalledWith('planner', { reflectSessionId: 's1' })
  fireEvent.click(screen.getByRole('button', { name: 'open a young person' }))
  expect(onClose).toHaveBeenCalledTimes(2)
  expect(onNavigate).toHaveBeenLastCalledWith('children', { openChildId: 'c1' })
})

test('a register that is not closed goes to the live register instead', async () => {
  tables({ session: { id: 's1', title: 'Friday club', closed_at: null } })
  const onOpenLive = jest.fn()
  render(<PastRegisterPage sessionId="s1" org={org} onClose={() => {}} onOpenLive={onOpenLive} />)
  await waitFor(() => expect(onOpenLive).toHaveBeenCalledWith('s1'))
  expect(screen.queryByText(/register for/)).not.toBeInTheDocument()
})

test('a register that will not load says so, and Try again loads it', async () => {
  tables({ fail: 1 })
  render(<PastRegisterPage sessionId="s1" org={org} onClose={() => {}} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('This register could not be opened.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/register for Jack Kane Multi-Sports/)).toBeInTheDocument()
})
