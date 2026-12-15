import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { InviteParentModal } from './ChildrenDirectory'

const mockOrder = jest.fn()
jest.mock('../../lib/supabase', () => ({ supabase: {
  auth: { getSession: async () => ({ data: { session: {} } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  from: () => ({ select: () => ({ eq: () => ({ order: mockOrder }) }) }),
} }))

const org = { id: 'o1', name: 'Riverside', slug: 'riverside' }
const email = 'parent@example.org'

beforeEach(() => {
  mockOrder.mockResolvedValue({ data: [] })
  window.confirm = jest.fn(() => true)
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ sent: 1, failed: [] }) }))
})

test('a parent can be invited only after confirmation and a saved invitation can be resent', async () => {
  render(<InviteParentModal org={org} onClose={() => {}} />)
  fireEvent.change(screen.getByPlaceholderText('parent@example.com'), { target: { value: email } })
  window.confirm.mockReturnValueOnce(false)
  fireEvent.click(screen.getByText('Send'))
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining(email))
  expect(global.fetch).not.toHaveBeenCalled()
  mockOrder.mockResolvedValue({ data: [{ email, sent_at: '2026-12-10T10:00:00Z' }] })
  fireEvent.click(screen.getByText('Send'))
  expect(await screen.findByRole('status')).toHaveTextContent('Sent · Awaiting response')
  fireEvent.click(await screen.findByText('Awaiting response (1)'))
  fireEvent.click(screen.getByText(email))
  window.confirm.mockReturnValue(false)
  fireEvent.click(screen.getByText('Resend'))
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

test('an unsuccessful registration email is never marked sent', async () => {
  global.fetch.mockResolvedValue({ ok: true, json: async () => ({ sent: 0, failed: [email] }) })
  render(<InviteParentModal org={org} onClose={() => {}} />)
  fireEvent.change(screen.getByPlaceholderText('parent@example.com'), { target: { value: email } })
  fireEvent.click(screen.getByText('Send'))
  expect(await screen.findByText(/Could not send/)).toBeInTheDocument()
  expect(screen.queryByText(/Awaiting response/)).toBeNull()
})
