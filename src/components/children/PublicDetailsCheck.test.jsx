import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PublicDetailsCheck from './PublicDetailsCheck'

const mockRpc = jest.fn()
jest.mock('../../lib/supabase', () => ({ supabase: { rpc: (...args) => mockRpc(...args) } }))

const TOKEN = 'k'.repeat(43)
const open = {
  state: 'open', adult: false, org: { name: 'Riverside', primary_color: '#1B9AAA' },
  person: { first_name: 'Ada', last_name: 'Lovelace', date_of_birth: '2014-03-02', parent_name: 'Sam', parent_phone: '0700', parent_email: 'sam@example.org',
    allergies: null, has_asthma: null, takes_medication: false, medication_details: null, travel_consent: true, free_school_meals: 'no' },
  consents: { photo_internal: true },
}

beforeEach(() => mockRpc.mockReset())

test('opens filled in with what is held', async () => {
  mockRpc.mockResolvedValueOnce({ data: open, error: null })
  render(<PublicDetailsCheck token={TOKEN} />)
  expect(await screen.findByText("Are Ada's details still right?")).toBeInTheDocument()
  expect(mockRpc).toHaveBeenCalledWith('get_details_check', { p_token: TOKEN })
  expect(screen.getByLabelText('Phone')).toHaveValue('0700')
  expect(screen.getByRole('switch', { name: /Can travel home on their own/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('switch', { name: 'I agree to: Photos — internal use' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('switch', { name: 'I agree to: Photos — public use' })).toHaveAttribute('aria-checked', 'false')
})

test('"Everything is correct" sends back exactly what was held', async () => {
  mockRpc.mockResolvedValueOnce({ data: open, error: null }).mockResolvedValueOnce({ data: 'confirmed', error: null })
  render(<PublicDetailsCheck token={TOKEN} />)
  fireEvent.click(await screen.findByText('✓ Everything is correct'))
  await waitFor(() => expect(mockRpc).toHaveBeenLastCalledWith('submit_details_check', { p_token: TOKEN, p_person: open.person, p_consents: open.consents }))
  expect(await screen.findByText('Thank you')).toBeInTheDocument()
  expect(screen.getByText(/now knows the details are up to date/)).toBeInTheDocument()
})

test('a change is sent for the organisation to check, with ticks as true or false', async () => {
  mockRpc.mockResolvedValueOnce({ data: open, error: null }).mockResolvedValueOnce({ data: 'submitted', error: null })
  render(<PublicDetailsCheck token={TOKEN} />)
  fireEvent.change(await screen.findByLabelText('Allergies'), { target: { value: 'Peanuts' } })
  fireEvent.click(screen.getByText('Send'))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2))
  const sent = mockRpc.mock.calls[1][1].p_person
  expect(sent.allergies).toBe('Peanuts')
  expect(sent.has_asthma).toBe(false)
  expect(await screen.findByText(/Your changes have gone to Riverside/)).toBeInTheDocument()
})

test('an adult is asked about themselves, without the travel-home question', async () => {
  mockRpc.mockResolvedValueOnce({ data: { ...open, adult: true }, error: null })
  render(<PublicDetailsCheck token={TOKEN} />)
  expect(await screen.findByText('Are these details still right?')).toBeInTheDocument()
  expect(screen.queryByText(/Can travel home on their own/)).toBeNull()
  expect(screen.getByText('Name of the main contact')).toBeInTheDocument()
})

test('used, expired and broken links say so', async () => {
  mockRpc.mockResolvedValueOnce({ data: { state: 'done', org: { name: 'Riverside' } }, error: null })
  const { unmount } = render(<PublicDetailsCheck token={TOKEN} />)
  expect(await screen.findByText('Thank you')).toBeInTheDocument()
  unmount()
  mockRpc.mockResolvedValueOnce({ data: { state: 'expired', org: { name: 'Riverside' } }, error: null })
  const second = render(<PublicDetailsCheck token={TOKEN} />)
  expect(await screen.findByText('This link has expired')).toBeInTheDocument()
  second.unmount()
  render(<PublicDetailsCheck token="" />)
  expect(await screen.findByText("This link doesn't work")).toBeInTheDocument()
})
