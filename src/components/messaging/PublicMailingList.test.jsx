import React from 'react'
import fs from 'fs'
import path from 'path'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const mockRpc = jest.fn()
let mockOrg
jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: mockOrg }) }) }) }),
    rpc: (...args) => mockRpc(...args),
  },
}))

const { default: PublicMailingList, parseSubscribePath, consentWording } = require('./PublicMailingList')

const TOKEN = '3f2b6c1e-8a4d-4f5e-9b7a-1c2d3e4f5a6b'
const at = (p) => window.history.pushState({}, '', p)

beforeEach(() => {
  mockOrg = { id: 'o1', slug: 'riverside', name: 'Riverside Youth', primary_color: '#EC5428', secondary_color: '#16110E', logo_url: null }
  mockRpc.mockReset()
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ success: true }) })
})

function fill({ name = 'Sam', email = 'sam@example.org', tick = true } = {}) {
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: name } })
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } })
  if (tick) fireEvent.click(screen.getByRole('checkbox'))
}

test('reads the organisation and, from the emailed link, the token', () => {
  expect(parseSubscribePath('/subscribe/riverside')).toEqual({ slug: 'riverside', token: '' })
  expect(parseSubscribePath(`/subscribe/riverside/confirm/${TOKEN}`)).toEqual({ slug: 'riverside', token: TOKEN })
  expect(parseSubscribePath('/subscribe/riverside/confirm/not-a-token')).toEqual({ slug: 'riverside', token: '' })
})

test('the sign-up card wears the organisation\'s brand and asks for a name, an email and a tick', async () => {
  at('/subscribe/riverside')
  render(<PublicMailingList />)
  expect(await screen.findByRole('heading', { level: 2, name: 'Join the mailing list' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Riverside Youth' })).toBeInTheDocument()
  const root = document.documentElement.style
  expect(root.getPropertyValue('--org-primary')).toBe('#EC5428')
  expect(root.getPropertyValue('--org-secondary')).toBe('#16110E')
  expect(screen.getByLabelText('First name')).toBeInTheDocument()
  expect(screen.getByLabelText('Email address')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: consentWording('Riverside Youth') })).not.toBeChecked()
  expect(document.title).toBe('Riverside Youth · Mailing list')
})

test('nothing is sent without a name, a real address and the tick', async () => {
  at('/subscribe/riverside')
  render(<PublicMailingList />)
  const join = await screen.findByRole('button', { name: 'Join the mailing list' })
  fireEvent.click(join)
  expect(screen.getByRole('alert')).toHaveTextContent('Please add your first name.')
  fill({ email: 'not-an-email', tick: false })
  fireEvent.click(join)
  expect(screen.getByRole('alert')).toHaveTextContent('Please check your email address.')
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'sam@example.org' } })
  fireEvent.click(join)
  expect(screen.getByRole('alert')).toHaveTextContent('Please tick the box')
  expect(global.fetch).not.toHaveBeenCalled()
})

test('joining asks the server to email a link, then says to check the inbox', async () => {
  at('/subscribe/riverside')
  render(<PublicMailingList />)
  await screen.findByRole('button', { name: 'Join the mailing list' })
  fill({ name: ' Sam ', email: ' sam@example.org ' })
  fireEvent.click(screen.getByRole('button', { name: 'Join the mailing list' }))
  expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument()
  const [url, init] = global.fetch.mock.calls[0]
  expect(url).toBe('/api/send-form-email')
  expect(init.method).toBe('POST')
  expect(JSON.parse(init.body)).toEqual({ type: 'mailing_list_join', slug: 'riverside', first_name: 'Sam', email: 'sam@example.org', consent: true, website: '' })
  expect(screen.getByText('sam@example.org')).toBeInTheDocument()
  expect(mockRpc).not.toHaveBeenCalled()
})

test('a refusal from the server is shown, and the form stays', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, json: () => Promise.resolve({ error: 'Too many sign-ups just now. Please try again in 15 minutes.' }) })
  at('/subscribe/riverside')
  render(<PublicMailingList />)
  await screen.findByRole('button', { name: 'Join the mailing list' })
  fill()
  fireEvent.click(screen.getByRole('button', { name: 'Join the mailing list' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Too many sign-ups just now')
  expect(screen.getByLabelText('First name')).toHaveValue('Sam')
})

test('the emailed link waits for a tap before it confirms', async () => {
  mockRpc.mockResolvedValue({ data: [{ org_name: 'Riverside Youth', org_slug: 'riverside', first_name: 'Sam' }], error: null })
  at(`/subscribe/riverside/confirm/${TOKEN}`)
  render(<PublicMailingList />)
  const yes = await screen.findByRole('button', { name: 'Yes, add me to the mailing list' })
  expect(mockRpc).not.toHaveBeenCalled()
  fireEvent.click(yes)
  expect(await screen.findByRole('heading', { name: "You're on the list" })).toBeInTheDocument()
  expect(mockRpc).toHaveBeenCalledWith('confirm_mailing_list', { p_token: TOKEN })
  expect(screen.getByText(/Thanks Sam\./)).toBeInTheDocument()
})

test('a used or expired link offers to sign up again', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'This link has expired or has already been used.' } })
  at(`/subscribe/riverside/confirm/${TOKEN}`)
  render(<PublicMailingList />)
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, add me to the mailing list' }))
  expect(await screen.findByRole('heading', { name: 'This link has already been used or has expired' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Sign up again' })).toHaveAttribute('href', '/subscribe/riverside')
})

test('an organisation that is not there says so', async () => {
  mockOrg = null
  at('/subscribe/nobody')
  render(<PublicMailingList />)
  expect(await screen.findByText("We couldn't find that mailing list.")).toBeInTheDocument()
})

test('the tick box says exactly what the database records as consent', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../../../supabase/migrations/20261217120000_mailing_list_signup.sql'), 'utf8')
  const stored = sql.match(/v_consent := format\('([^']+)', v_org\.name\)/)
  expect(stored).not.toBeNull()
  expect(stored[1].replace('%s', 'Riverside Youth')).toBe(consentWording('Riverside Youth'))
})

test('privacy link and no way round to other forms', async () => {
  at('/subscribe/riverside')
  render(<PublicMailingList />)
  await screen.findByRole('button', { name: 'Join the mailing list' })
  expect(screen.getByRole('link', { name: 'How we use your information' })).toHaveAttribute('href', 'https://www.launchsession.co.uk/privacy.html')
  expect(document.querySelector('a[href^="/register-"]')).toBeNull()
  await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(1))
})


test('the page says what joining gets you, in the organisation\'s words', async () => {
  at('/subscribe/riverside')
  render(<PublicMailingList />)
  expect(await screen.findByRole('heading', { name: "What you'll get" })).toBeInTheDocument()
  expect(screen.getByText('Session and event news')).toBeInTheDocument()
  expect(screen.getByText('Stories and celebrations')).toBeInTheDocument()
  expect(screen.getByText(/no spam, and every email has an unsubscribe link/)).toBeInTheDocument()
})
