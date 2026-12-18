import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const mockRpc = jest.fn()
const mockUpload = jest.fn()
jest.mock('../../lib/supabase', () => ({
  supabase: {
    storage: { from: (bucket) => ({ upload: (...args) => mockUpload(bucket, ...args) }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'o1', slug: 'riverside', name: 'Riverside', primary_color: '#EC5428', secondary_color: '#16110E' } }) }) }) }),
    rpc: (...args) => mockRpc(...args),
    functions: { invoke: jest.fn().mockResolvedValue({}) },
  },
}))

// The DBS photo's file name uses the browser's crypto, which jsdom lacks here.
if (!global.crypto) global.crypto = require('crypto').webcrypto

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
  await fillRequired()
  for (let i = 0; i < 2; i++) fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('radio', { name: /I don't have one/ }))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.getByText('1 High Street, Edinburgh, EH16 4ND')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  expect(mockRpc.mock.calls[0][1]).toMatchObject({ p_first_name: 'Sam', p_address: '1 High Street, Edinburgh', p_postcode: 'eh16 4nd' })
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

test('the volunteer form offers no switch to the other sign-up forms', async () => {
  const Form = load()
  render(<Form />)
  expect(await screen.findByText("You're signing up as a volunteer")).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /young person/i })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /adult participant/i })).not.toBeInTheDocument()
  expect(document.querySelector('a[href^="/register-child/"]')).toBeNull()
})

test('the form card wears the organisation\'s brand', async () => {
  const Form = load()
  render(<Form />)
  // Each step is a card titled for that step, with where you are in the form.
  expect(await screen.findByRole('heading', { level: 2, name: 'About you' })).toBeInTheDocument()
  expect(screen.getByText('Step 1 of 5')).toBeInTheDocument()
  // The brand colours become the --org-* variables the card and buttons read.
  const root = document.documentElement.style
  expect(root.getPropertyValue('--org-primary')).toBe('#EC5428')
  expect(root.getPropertyValue('--org-secondary')).toBe('#16110E')
  expect(root.getPropertyValue('--org-solid')).not.toBe('')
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
  fireEvent.click(screen.getByRole('radio', { name: /I have a DBS/ }))
  fireEvent.change(screen.getByText('DBS certificate number').nextSibling, { target: { value: '001234567890' } })
  fireEvent.change(screen.getByText('DBS expiry date').nextSibling, { target: { value: '2028-06-01' } })
  fireEvent.click(screen.getByLabelText(/Keep me updated with news and events/))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  const args = mockRpc.mock.calls[0][1]
  expect(args).toMatchObject({
    p_dbs_number: '001234567890', p_dbs_expiry: '2028-06-01', p_dbs_status: 'yes',
    p_referral_source: 'Friend or family', p_referral_detail: null,
    p_marketing_consent: true, p_emergency_contact_name: 'Jo Lee',
    p_address: '1 High Street', p_postcode: 'WD18 0EU', p_ethnicity: 'Pakistani',
  })
})

async function toStep4() {
  render(<Form />)
  fireEvent.change(await screen.findByText('First name *').then(l => l.nextSibling), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByText('Phone').nextSibling, { target: { value: '07700900000' } })
  await fillRequired()
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
}

test('the DBS step needs an answer, and "I don\'t have one" is sent as no', async () => {
  mockRpc.mockReset(); mockRpc.mockResolvedValue({ data: 'app-1', error: null })
  await toStep4()
  expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('radio', { name: /I have a DBS/ }))
  fireEvent.change(screen.getByText('DBS certificate number').nextSibling, { target: { value: '001234567890' } })
  fireEvent.click(screen.getByRole('radio', { name: /I don't have one/ }))
  expect(screen.queryByText('DBS certificate number')).not.toBeInTheDocument()
  expect(screen.getByText(/will talk to you about getting one/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.getByText("I don't have one yet")).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockRpc).toHaveBeenCalled())
  expect(mockRpc.mock.calls[0][1]).toMatchObject({ p_dbs_status: 'no', p_dbs_number: null, p_dbs_expiry: null })
  expect(mockUpload).not.toHaveBeenCalled()
})

test('a DBS photo is uploaded under the new application and attached to it', async () => {
  mockRpc.mockReset(); mockUpload.mockReset()
  mockRpc.mockImplementation((fn) => Promise.resolve(fn === 'submit_volunteer_application' ? { data: 'app-1', error: null } : { data: true, error: null }))
  mockUpload.mockResolvedValue({ error: null })
  await toStep4()
  fireEvent.click(screen.getByRole('radio', { name: /I have a DBS/ }))
  const file = new File(['x'], 'dbs.jpg', { type: 'image/jpeg' })
  fireEvent.change(document.getElementById('pvr-dbs-file'), { target: { files: [file] } })
  expect(screen.getByText('dbs.jpg')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.getByText('photo added')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Submit application' }))
  await waitFor(() => expect(mockUpload).toHaveBeenCalled())
  const [bucket, path, sent] = mockUpload.mock.calls[0]
  expect(bucket).toBe('volunteer-dbs')
  expect(path).toMatch(/^app-1\/dbs-[0-9a-f]{16}\.jpg$/)
  expect(sent).toBe(file)
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('attach_volunteer_dbs_certificate', { p_application_id: 'app-1', p_path: path }))
})

test('a file that is not a photo or PDF is refused before submitting', async () => {
  await toStep4()
  fireEvent.click(screen.getByRole('radio', { name: /I have a DBS/ }))
  fireEvent.change(document.getElementById('pvr-dbs-file'), { target: { files: [new File(['x'], 'notes.docx', { type: 'application/msword' })] } })
  expect(screen.getByRole('alert')).toHaveTextContent(/photo .* or a PDF/)
  expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled()
})
