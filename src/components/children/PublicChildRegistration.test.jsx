import React from 'react'
import { render, screen } from '@testing-library/react'
import PublicChildRegistration from './PublicChildRegistration'

const SID = '5a3b1e27-27a0-41d7-8652-3a57374f8259'
const mockRpc = jest.fn()
jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const api = { select: () => api, eq: () => api, maybeSingle: () => Promise.resolve({ data: { id: 'o1', name: 'Solidarity Sports', slug: 'solidarity-sports' } }) }
      return api
    },
    rpc: (...args) => mockRpc(...args),
  },
}))

beforeEach(() => mockRpc.mockReset())

test('a phone handed over in the app ignores the page link', async () => {
  window.history.pushState({}, '', `/register-child/solidarity-sports?s=${SID}`)
  mockRpc.mockResolvedValue({ data: { id: SID, title: 'Christmas meeting', session_date: '2026-12-10', start_time: '12:00:00', end_time: '14:00:00' }, error: null })
  render(<PublicChildRegistration slug="solidarity-sports" onRegisterAnother={() => {}} />)
  // A phone handed over in the app never reads the page's link.
  expect(mockRpc).not.toHaveBeenCalled()
})

test('the public form looks the session up and shows it', async () => {
  window.history.pushState({}, '', `/register-child/solidarity-sports?s=${SID}`)
  mockRpc.mockResolvedValue({ data: { id: SID, title: 'Christmas meeting', session_date: '2026-12-10', start_time: '12:00:00', end_time: '14:00:00' }, error: null })
  render(<PublicChildRegistration slug="solidarity-sports" />)
  expect(await screen.findByTestId('signup-session')).toHaveTextContent('Signing up for Christmas meeting')
  expect(screen.getByTestId('signup-session')).toHaveTextContent('Thu 10 Dec · 12:00–14:00')
  expect(mockRpc).toHaveBeenCalledWith('public_session_for_signup', { p_org_slug: 'solidarity-sports', p_session_id: SID })
})

test('a closed or unknown session is simply not shown', async () => {
  window.history.pushState({}, '', `/register-child/solidarity-sports?s=${SID}`)
  mockRpc.mockResolvedValue({ data: null, error: null })
  render(<PublicChildRegistration slug="solidarity-sports" />)
  expect(await screen.findByText('Register a young person')).toBeInTheDocument()
  expect(screen.queryByTestId('signup-session')).not.toBeInTheDocument()
})
