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

const YEARS_AGO = n => { const d = new Date(); d.setFullYear(d.getFullYear() - n); return d.toISOString().slice(0, 10) }

// Step 1 needs a date of birth (16 or over), home address and how they
// found the organisation; step 2 needs an emergency contact.
async function fillRequired() {
  fireEvent.change(screen.getByText('Date of birth *').nextSibling, { target: { value: YEARS_AGO(30) } })
  if (!screen.getByLabelText('Home address *').value) {
    fireEvent.change(screen.getByLabelText('Home address *'), { target: { value: '1 High Street' } })
    fireEvent.change(screen.getByLabelText('Postcode *'), { target: { value: 'WD18 0EU' } })
  }
  fireEvent.click(screen.getByRole('radio', { name: 'Friend or family' }))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.change(await screen.findByText('Emergency contact name *').then(l => l.nextSibling), { target: { value: 'Jo Lee' } })
  fireEvent.change(screen.getByText('Emergency contact phone *').nextSibling, { target: { value: '07700900456' } })
}

test('the sign-up form collects a home address and postcode and sends them', async () => {
  mockRpc.mockResolvedValue({ data: 'app1', error: null })
  const Form = load()
  render(<Form />)
  fireEvent.change(await screen.findByText('First name *').then(l => l.nextSibling), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  fireEvent.change(screen.getByLabelText('Home address *'), { target: { value: '1 High Street, Edinburgh' } })
  fireEvent.change(screen.getByLabelText('Postcode *'), { target: { value: 'eh16 4nd ' } })
  fireEvent.change(screen.getByLabelText('Town or city (optional)'), { target: { value: 'Edinburgh' } })
  fireEvent.change(screen.getByLabelText('Occupation (optional)'), { target: { value: 'Teacher' } })
  fireEvent.change(screen.getByLabelText('What made you want to volunteer? (optional)'), { target: { value: 'Share my skills' } })
  await fillRequired()
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.getByText('Teacher')).toBeInTheDocument()
  expect(screen.getByText('Share my skills')).toBeInTheDocument()
  expect(screen.getByText('1 High Street, Edinburgh, Edinburgh, EH16 4ND')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  expect(mockRpc.mock.calls[0][1]).toMatchObject({ p_first_name: 'Sam', p_address: '1 High Street, Edinburgh', p_postcode: 'eh16 4nd', p_home_town: 'Edinburgh', p_occupation: 'Teacher', p_referral_source: 'Friend or family', p_volunteer_motivation: 'Share my skills' })
})

test('home address, postcode and how they found us are required', async () => {
  const Form = load()
  render(<Form />)
  fireEvent.change(await screen.findByText('First name *').then(l => l.nextSibling), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  fireEvent.change(screen.getByText('Date of birth *').nextSibling, { target: { value: YEARS_AGO(30) } })
  const next = screen.getByRole('button', { name: /Continue/ })
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Home address *'), { target: { value: '1 High Street' } })
  fireEvent.change(screen.getByLabelText('Postcode *'), { target: { value: 'not-a-postcode' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Other' }))
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Postcode *'), { target: { value: 'WD18 0EU' } })
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByText('Please tell us how *').nextSibling, { target: { value: 'Church noticeboard' } })
  expect(next).toBeEnabled()
})

test('the volunteer form links to the young-person and adult participant forms', async () => {
  const Form = load()
  render(<Form />)
  expect(await screen.findByText("You're signing up as a volunteer")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Registering a young person instead/ })).toHaveAttribute('href', '/register-child/riverside')
  expect(screen.getByRole('link', { name: /adult participant form/ })).toHaveAttribute('href', '/register-child/riverside?self=1')
})

test('under-16s cannot continue and 16-17 year olds are flagged as junior volunteers', async () => {
  const Form = load()
  render(<Form />)
  fireEvent.change(await screen.findByText('First name *').then(l => l.nextSibling), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  const next = screen.getByRole('button', { name: /Continue/ })
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByText('Date of birth *').nextSibling, { target: { value: YEARS_AGO(15) } })
  expect(screen.getByRole('alert')).toHaveTextContent('16 or over')
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByText('Date of birth *').nextSibling, { target: { value: YEARS_AGO(17) } })
  expect(screen.getByText(/junior volunteer/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Home address *'), { target: { value: '1 High Street' } })
  fireEvent.change(screen.getByLabelText('Postcode *'), { target: { value: 'WD18 0EU' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Event' }))
  expect(next).toBeEnabled()
})

test('certificate number, referral and marketing choice are sent', async () => {
  mockRpc.mockClear()
  mockRpc.mockResolvedValue({ data: 'app3', error: null })
  const Form = load()
  render(<Form />)
  expect(await screen.findByRole('link', { name: 'How we use your information' }))
    .toHaveAttribute('href', 'https://www.launchsession.co.uk/privacy.html')
  fireEvent.change(screen.getByText('First name *').nextSibling, { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  fireEvent.change(screen.getByLabelText('Ethnicity'), { target: { value: 'Pakistani' } })
  await fillRequired()
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.change(screen.getByText('DBS certificate number').nextSibling, { target: { value: '001234567890' } })
  fireEvent.change(screen.getByText('DBS expiry date').nextSibling, { target: { value: '2028-06-01' } })
  fireEvent.click(screen.getByLabelText(/Keep me updated with news and events/))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  const args = mockRpc.mock.calls[0][1]
  expect(args).toMatchObject({
    p_dbs_number: '001234567890', p_dbs_expiry: '2028-06-01',
    p_referral_source: 'Friend or family', p_referral_detail: null,
    p_marketing_consent: true, p_emergency_contact_name: 'Jo Lee',
    p_address: '1 High Street', p_postcode: 'WD18 0EU', p_ethnicity: 'Pakistani',
  })
})
