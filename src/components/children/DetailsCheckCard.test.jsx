import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import DetailsCheckCard from './DetailsCheckCard'

const mockRpc = jest.fn()
const mockAnswers = jest.fn()
jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (...args) => mockRpc(...args),
    from: () => {
      const api = { select: () => api, eq: () => api, maybeSingle: () => mockAnswers() }
      return api
    },
  },
}))
const mockRequest = jest.fn()
jest.mock('../../lib/detailsCheckApi', () => ({ requestDetailsCheck: (...a) => mockRequest(...a) }))

const child = { id: 'c1', first_name: 'Ada', parent_email: 'sam@example.org' }

beforeEach(() => { mockRpc.mockReset(); mockAnswers.mockReset(); mockRequest.mockReset() })

test('sends a request to the contact on file', async () => {
  mockRequest.mockResolvedValue({ sent: 1 })
  const onChanged = jest.fn()
  render(<DetailsCheckCard child={child} requests={[]} onChanged={onChanged} />)
  expect(screen.getByText('Never checked by the family')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Request updated details'))
  await waitFor(() => expect(mockRequest).toHaveBeenCalledWith(['c1']))
  expect(await screen.findByText(/Sent to sam@example.org/)).toBeInTheDocument()
  expect(onChanged).toHaveBeenCalled()
})

test('no email on file means no send', () => {
  render(<DetailsCheckCard child={{ ...child, parent_email: null }} requests={[]} />)
  expect(screen.getByText('Request updated details')).toBeDisabled()
  expect(screen.getByText('Add an email address to send this.')).toBeInTheDocument()
})

test('changes sent back can be accepted one by one', async () => {
  mockAnswers.mockResolvedValue({ data: { changes: { allergies: { from: null, to: 'Peanuts' }, parent_phone: { from: '0700', to: '0711' } } } })
  mockRpc.mockResolvedValue({ data: 1, error: null })
  const waiting = { id: 'r1', status: 'submitted', created_at: '2026-12-01', submitted_at: '2026-12-02T10:00:00Z', changed_count: 2 }
  render(<DetailsCheckCard child={child} requests={[waiting]} />)
  expect(await screen.findByText('Peanuts')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: /Phone/ }))
  fireEvent.click(screen.getByText('Accept 1'))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('apply_details_check', { p_request: 'r1', p_accept: ['allergies'] }))
})

test('without access to the answers, it says who can review', async () => {
  mockAnswers.mockResolvedValue({ data: null })
  const waiting = { id: 'r1', status: 'submitted', created_at: '2026-12-01', submitted_at: '2026-12-02T10:00:00Z', changed_count: 1 }
  render(<DetailsCheckCard child={child} requests={[waiting]} />)
  expect(await screen.findByText(/Only staff who can see personal and medical details/)).toBeInTheDocument()
})
