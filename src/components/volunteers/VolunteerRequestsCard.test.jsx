import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import VolunteerRequestsCard from './VolunteerRequestsCard'

const mockCalls = []
let mockInsertError = null
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: table => ({
      insert: row => { mockCalls.push({ table, op: 'insert', row }); return Promise.resolve({ error: mockInsertError }) },
      delete: () => ({ eq: (c, v) => { mockCalls.push({ table, op: 'delete', v }); return Promise.resolve({ error: null }) } }),
      update: patch => ({ eq: (c, v) => { mockCalls.push({ table, op: 'update', patch, v }); return Promise.resolve({ error: null }) } }),
    }),
  },
}))

beforeAll(() => { global.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } })
beforeEach(() => { mockCalls.length = 0; mockInsertError = null })

const session = { id: 's1', org_id: 'o1', title: 'Youth Club', session_date: '2026-12-05', start_time: '15:00:00', location: 'The Venchie, 61 Niddrie Mains Terrace' }
const requests = [{ id: 'r1', session_id: 's1', user_id: 'u1', created_at: new Date().toISOString(), session }]
const names = { u1: 'Maria Correia' }

test('shows nothing when nobody is asking', () => {
  const { container } = render(<VolunteerRequestsCard requests={[]} />)
  expect(container).toBeEmptyDOMElement()
})

test('says who, which session and when', () => {
  render(<VolunteerRequestsCard requests={requests} names={names} fullSessionIds={new Set(['s1'])} />)
  expect(screen.getByText('Asking to help')).toBeInTheDocument()
  expect(screen.getByText('Maria Correia')).toBeInTheDocument()
  expect(screen.getByText('Youth Club')).toBeInTheDocument()
  expect(screen.getByText(/Sat 5 Dec, 3pm · The Venchie · asked just now/)).toBeInTheDocument()
  expect(screen.getByText(/already full/)).toBeInTheDocument()
})

test('accept puts them on the session team and clears the request', async () => {
  const onChanged = jest.fn()
  render(<VolunteerRequestsCard requests={requests} names={names} onChanged={onChanged} />)
  fireEvent.click(screen.getByRole('button', { name: 'Accept Maria Correia for Youth Club' }))
  expect(await screen.findByText('Maria Correia is on the team for Youth Club.')).toBeInTheDocument()
  expect(mockCalls).toEqual([
    { table: 'session_staff', op: 'insert', row: { session_id: 's1', user_id: 'u1', org_id: 'o1', role: 'volunteer' } },
    { table: 'session_volunteer_requests', op: 'delete', v: 'r1' },
  ])
  expect(onChanged).toHaveBeenCalled()
})

test('decline records who decided', async () => {
  render(<VolunteerRequestsCard requests={requests} names={names} userId="me" />)
  fireEvent.click(screen.getByRole('button', { name: 'Decline Maria Correia for Youth Club' }))
  expect(await screen.findByText('Request from Maria Correia declined.')).toBeInTheDocument()
  expect(mockCalls[0]).toMatchObject({ table: 'session_volunteer_requests', op: 'update', v: 'r1', patch: { status: 'declined', decided_by: 'me' } })
})

test('a refused accept explains why and keeps the request', async () => {
  mockInsertError = { message: 'VOLUNTEER_NOT_READY: checks' }
  const onChanged = jest.fn()
  render(<VolunteerRequestsCard requests={requests} names={names} onChanged={onChanged} />)
  fireEvent.click(screen.getByRole('button', { name: 'Accept Maria Correia for Youth Club' }))
  expect(await screen.findByText(/Maria Correia: Their checks are not up to date/)).toBeInTheDocument()
  expect(mockCalls.some(c => c.op === 'delete')).toBe(false)
  expect(onChanged).not.toHaveBeenCalled()
})
