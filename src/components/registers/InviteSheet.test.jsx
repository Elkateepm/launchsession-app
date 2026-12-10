import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import InviteSheet from './InviteSheet'

jest.mock('../../lib/supabase', () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'tok' } } }) } },
}))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('../shared/QRShareSheet', () => ({ loadQRLib: () => new Promise(() => {}) }))

const SID = '5a3b1e27-27a0-41d7-8652-3a57374f8259'
const org = { id: 'o1', slug: 'solidarity-sports', name: 'Solidarity Sports' }
const session = { id: SID, title: 'Christmas meeting', session_date: '2026-12-10', start_time: '12:00', end_time: '14:00' }
const url = `https://app.test/register-child/solidarity-sports?s=${SID}`

afterEach(() => { delete global.fetch })

test('opens on a QR code for the door, with a big version', () => {
  render(<InviteSheet org={org} session={session} origin="https://app.test" onClose={() => {}} />)
  expect(screen.getByRole('dialog', { name: 'Invite to sign up' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'QR code' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('img', { name: /QR code to sign up for Christmas meeting/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show it big for the door' }))
  expect(screen.getByRole('dialog', { name: 'Sign-up QR code' })).toHaveTextContent('Scan to sign up')
})

test('a phone number opens WhatsApp or Messages with the session link written', () => {
  render(<InviteSheet org={org} session={session} origin="https://app.test" onClose={() => {}} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Text or WhatsApp' }))
  expect(screen.getByRole('button', { name: 'Send a text' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '07700 900123' } })
  const wa = screen.getByRole('link', { name: 'Send on WhatsApp' })
  expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/447700900123\?text=/)
  expect(decodeURIComponent(wa.getAttribute('href'))).toContain(url)
  const sms = screen.getByRole('link', { name: 'Send a text' })
  expect(sms.getAttribute('href')).toMatch(/^sms:07700900123\?&body=/)
  expect(decodeURIComponent(sms.getAttribute('href'))).toContain('Christmas meeting')
})

test('email sends the registration invite for this session', async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, sent: 2, failed: [] }) }))
  render(<InviteSheet org={org} session={session} origin="https://app.test" onClose={() => {}} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Email' }))
  fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@x.com, b@y.org' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Email the invite to 2 people' })) })
  expect(global.fetch).toHaveBeenCalledWith('/api/send-form-email', expect.objectContaining({ method: 'POST' }))
  const [, init] = global.fetch.mock.calls[0]
  expect(init.headers.Authorization).toBe('Bearer tok')
  expect(JSON.parse(init.body)).toEqual({ type: 'registration', emails: ['a@x.com', 'b@y.org'], session_id: SID })
  expect(screen.getByRole('status')).toHaveTextContent('Invite emailed to 2 people.')
})

test('a refused email says why', async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: 'This register is closed, so nobody can sign up to it now.' }) }))
  render(<InviteSheet org={org} session={session} origin="https://app.test" onClose={() => {}} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Email' }))
  fireEvent.change(screen.getByLabelText('Email addresses'), { target: { value: 'a@x.com' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Email the invite' })) })
  expect(screen.getByRole('status')).toHaveTextContent(/register is closed/)
})

test('Escape and × close it', () => {
  const onClose = jest.fn()
  render(<InviteSheet org={org} session={session} origin="https://app.test" onClose={onClose} />)
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: 'Close invite' }))
  expect(onClose).toHaveBeenCalledTimes(2)
})
