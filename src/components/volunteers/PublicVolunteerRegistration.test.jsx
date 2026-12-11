import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const mockRpc = jest.fn()
jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'o1', slug: 'riverside', name: 'Riverside' } }) }) }) }),
    rpc: (...args) => mockRpc(...args),
    functions: { invoke: jest.fn().mockResolvedValue({}) },
  },
}))

// The page reads its organisation from the address when it loads.
window.history.pushState({}, '', '/register-volunteer/riverside')
const Form = require('./PublicVolunteerRegistration').default
const load = () => Form

test('the sign-up form collects a home address and postcode and sends them', async () => {
  mockRpc.mockResolvedValue({ data: 'app1', error: null })
  const Form = load()
  render(<Form />)
  fireEvent.change(await screen.findByText('First name *').then(l => l.nextSibling), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  fireEvent.change(screen.getByLabelText('Home address'), { target: { value: '1 High Street, Edinburgh' } })
  fireEvent.change(screen.getByLabelText('Occupation'), { target: { value: 'Teacher' } })
  fireEvent.change(screen.getByLabelText('How did you hear about us?'), { target: { value: 'Social media' } })
  fireEvent.change(screen.getByLabelText('More detail'), { target: { value: 'Instagram' } })
  fireEvent.change(screen.getByLabelText('What made you want to volunteer?'), { target: { value: 'Share my skills' } })
  fireEvent.change(screen.getByLabelText('Postcode'), { target: { value: 'eh16 4nd ' } })
  for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.getByText('Social media · Instagram')).toBeInTheDocument()
  expect(screen.getByText('Share my skills')).toBeInTheDocument()
  expect(screen.getByText('1 High Street, Edinburgh, EH16 4ND')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  expect(mockRpc.mock.calls[0][1]).toMatchObject({ p_first_name: 'Sam', p_address: '1 High Street, Edinburgh', p_postcode: 'eh16 4nd', p_occupation: 'Teacher', p_referral_source: 'Social media', p_referral_detail: 'Instagram', p_volunteer_motivation: 'Share my skills' })
})

test('address stays optional', async () => {
  mockRpc.mockClear()
  mockRpc.mockResolvedValue({ data: 'app2', error: null })
  const Form = load()
  render(<Form />)
  fireEvent.change(await screen.findByText('First name *').then(l => l.nextSibling), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  expect(mockRpc.mock.calls[0][1]).toMatchObject({ p_address: null, p_postcode: null })
})
