import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PublicChildRegistration, { ageOn } from './PublicChildRegistration'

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

test('ageOn counts whole years, birthday or not', () => {
  expect(ageOn('2008-12-10', '2026-12-10')).toBe(18)
  expect(ageOn('2008-12-11', '2026-12-10')).toBe(17)
  expect(ageOn('', '2026-12-10')).toBeNull()
})

const YEARS_AGO = n => { const d = new Date(); d.setFullYear(d.getFullYear() - n); return d.toISOString().slice(0, 10) }

test('the 18-and-over link asks the person about themselves and sends them as one self sign-up', async () => {
  window.history.pushState({}, '', `/register-child/solidarity-sports?s=${SID}&self=1`)
  mockRpc.mockImplementation(name => Promise.resolve(name === 'public_session_for_signup'
    ? { data: { id: SID, title: 'Christmas meeting', session_date: '2026-12-10' }, error: null }
    : { data: 1, error: null }))
  render(<PublicChildRegistration slug="solidarity-sports" />)
  expect(await screen.findByText('Adult participant sign-up · 18 or over')).toBeInTheDocument()
  expect(screen.getByText("You're signing up as an adult participant (18+)")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Registering a young person instead/ })).toHaveAttribute('href', '/register-child/solidarity-sports')
  expect(screen.getByRole('link', { name: /Want to volunteer instead/ })).toHaveAttribute('href', '/register-volunteer/solidarity-sports')
  // Emergency contact is captured for the adult themselves.
  expect(screen.getByText('Emergency contact name *')).toBeInTheDocument()
  expect(screen.queryByText(/Parent \/ carer/)).not.toBeInTheDocument()
  await screen.findByTestId('signup-session')

  fireEvent.change(screen.getByLabelText('First name *'), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Lee' } })
  fireEvent.change(screen.getByLabelText('Mobile'), { target: { value: '07700900123' } })
  const next = screen.getByRole('button', { name: /Continue/ })

  // Under 18 cannot go on.
  fireEvent.change(screen.getByLabelText('Date of birth *'), { target: { value: YEARS_AGO(16) } })
  expect(screen.getByRole('alert')).toHaveTextContent('18 or over')
  expect(next).toBeDisabled()

  fireEvent.change(screen.getByLabelText('Date of birth *'), { target: { value: YEARS_AGO(40) } })
  // Emergency contact is required, even for an adult signing themselves up.
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByText('Emergency contact name *').nextSibling, { target: { value: 'Jo Lee' } })
  fireEvent.change(screen.getByText('Emergency contact phone *').nextSibling, { target: { value: '07700900456' } })
  // Home address and postcode are required too.
  expect(next).toBeDisabled()
  fireEvent.change(screen.getByText('Home address *').nextSibling, { target: { value: '1 High Street' } })
  fireEvent.change(screen.getByText('Postcode *').nextSibling, { target: { value: 'WD18 0EU' } })
  expect(next).toBeEnabled()
  fireEvent.click(next)
  expect(screen.getByText('A bit more about you')).toBeInTheDocument()
  expect(screen.getByText(/I consent to photos of me being taken for the organisation's own use/)).toBeInTheDocument()
  expect(screen.getByText(/I consent to photos of me being used publicly/)).toBeInTheDocument()
  expect(screen.queryByText(/travel home independently/)).not.toBeInTheDocument()
  expect(screen.queryByText(/free school meals/i)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Add another/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Sign me up' }))

  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('submit_child_registrations', expect.anything()))
  const args = mockRpc.mock.calls.find(c => c[0] === 'submit_child_registrations')[1]
  expect(args.p_parent_name).toBe('Sam Lee')
  expect(args.p_parent_phone).toBe('07700900123')
  expect(args.p_session_id).toBe(SID)
  expect(args.p_children).toHaveLength(1)
  expect(args.p_children[0]).toMatchObject({ first_name: 'Sam', self_registered: true, travel_consent: true })
  expect(await screen.findByText("You're signed up")).toBeInTheDocument()
})

test('the young-person form links to the adult and volunteer forms', async () => {
  window.history.pushState({}, '', '/register-child/solidarity-sports')
  mockRpc.mockResolvedValue({ data: null, error: null })
  render(<PublicChildRegistration slug="solidarity-sports" />)
  expect(await screen.findByText("You're signing up as a parent or carer registering a young person")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /adult participant form/ })).toHaveAttribute('href', '/register-child/solidarity-sports?self=1')
  expect(screen.getByRole('link', { name: /Want to volunteer instead/ })).toHaveAttribute('href', '/register-volunteer/solidarity-sports')
})

test('an adult date of birth on the young-person form signposts the adult form', async () => {
  window.history.pushState({}, '', '/register-child/solidarity-sports')
  mockRpc.mockResolvedValue({ data: null, error: null })
  render(<PublicChildRegistration slug="solidarity-sports" />)
  await screen.findByText('Register a young person')
  fireEvent.change(screen.getByText('Parent / carer name *').nextSibling, { target: { value: 'Pat Lee' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900123' } })
  // Relationship and an emergency contact are required before continuing.
  expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Your relationship to the young person'), { target: { value: 'Mother' } })
  fireEvent.change(screen.getByText('Emergency contact name *').nextSibling, { target: { value: 'Jo Lee' } })
  fireEvent.change(screen.getByText('Emergency contact phone *').nextSibling, { target: { value: '07700900456' } })
  fireEvent.change(screen.getByText('Home address *').nextSibling, { target: { value: '1 High Street' } })
  fireEvent.change(screen.getByText('Postcode *').nextSibling, { target: { value: 'WD18 0EU' } })
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.change(screen.getByText('First name *').nextSibling, { target: { value: 'Sam' } })
  const dob = screen.getByText('Date of birth').nextSibling
  fireEvent.change(dob, { target: { value: YEARS_AGO(10) } })
  expect(screen.queryByText(/This date of birth is 18 or over/)).not.toBeInTheDocument()
  fireEvent.change(dob, { target: { value: YEARS_AGO(25) } })
  expect(screen.getByText(/This date of birth is 18 or over/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /adult participant form \(18\+\)/ })).toHaveAttribute('href', '/register-child/solidarity-sports?self=1')
  // Signposted, not blocked: a parent may still register an 18+ participant.
  expect(screen.getByRole('button', { name: /Continue/ })).toBeEnabled()
})

test('the young-person form sends relationship, collectors, split photo consent and marketing choice', async () => {
  window.history.pushState({}, '', '/register-child/solidarity-sports')
  mockRpc.mockResolvedValue({ data: 1, error: null })
  render(<PublicChildRegistration slug="solidarity-sports" />)
  await screen.findByText('Register a young person')
  expect(screen.getByRole('link', { name: 'How we use your information' }))
    .toHaveAttribute('href', 'https://www.launchsession.co.uk/privacy.html')
  fireEvent.change(screen.getByText('Parent / carer name *').nextSibling, { target: { value: 'Pat Lee' } })
  fireEvent.change(screen.getByLabelText('Your relationship to the young person'), { target: { value: 'Other' } })
  fireEvent.change(screen.getByText('Please say how you are related *').nextSibling, { target: { value: 'Grandmother' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900123' } })
  fireEvent.change(screen.getByText('Emergency contact name *').nextSibling, { target: { value: 'Jo Lee' } })
  fireEvent.change(screen.getByText('Emergency contact phone *').nextSibling, { target: { value: '07700900456' } })
  fireEvent.change(screen.getByText('Home address *').nextSibling, { target: { value: '1 High Street' } })
  fireEvent.change(screen.getByText('Postcode *').nextSibling, { target: { value: 'WD18 0EU' } })
  fireEvent.click(screen.getByLabelText(/Keep me updated with news and events/))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.change(screen.getByText('First name *').nextSibling, { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Who else may collect this child? (optional)').nextSibling, { target: { value: 'Uncle Bo' } })
  fireEvent.click(screen.getByLabelText(/photos being taken for the organisation's own use/))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.getByText('Grandmother')).toBeInTheDocument()
  expect(screen.getByText('Uncle Bo')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Submit registration' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('submit_child_registrations', expect.anything()))
  const args = mockRpc.mock.calls.find(c => c[0] === 'submit_child_registrations')[1]
  expect(args.p_emergency_contact_name).toBe('Jo Lee')
  expect(args.p_children[0]).toMatchObject({
    parent_relationship: 'Grandmother',
    authorised_collectors: 'Uncle Bo',
    consent_photo_internal: true,
    consent_photo_public: false,
    marketing_consent: true,
  })
})
