import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import BroadcastSheet from './BroadcastSheet'
import { sendSessionBroadcast } from './broadcastApi'
import { supabase } from '../../../lib/supabase'

const mockPeople = [
  { person_key: 'child:c1', email: 'pat@example.org', first_name: 'Pat', display_name: 'Maya Patel', source: 'parent', child_id: 'c1', child_name: 'Maya Patel', parent_name: 'S. Patel', parent_phone: '07700 900123', register_status: 'signed_in', has_email: true, suppressed: false, included: true },
  { person_key: 'child:c2', email: null, first_name: null, display_name: 'Amara Osei', source: 'parent', child_id: 'c2', child_name: 'Amara Osei', parent_name: null, parent_phone: '07700 900456', register_status: 'expected', has_email: false, suppressed: false, included: true },
  { person_key: 'staff:t1', email: 'sam@example.org', first_name: 'Sam', display_name: 'Sam Staff', source: 'staff', child_id: null, child_name: null, parent_name: null, parent_phone: null, register_status: 'team', has_email: true, suppressed: false, included: true },
]

jest.mock('../../../lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(() => Promise.resolve({ data: mockPeople, error: null })),
    auth: { getUser: jest.fn(() => Promise.resolve({ data: { user: { id: 'u1' } } })) },
    from: jest.fn(() => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { full_name: 'Moe Test' } }) }) }),
    })),
  },
}))
jest.mock('./broadcastApi', () => ({ sendSessionBroadcast: jest.fn() }))

const org = { id: 'org-1', name: 'Solidarity Sports', primary_color: '#0e7490' }
const session = {
  id: 's1', org_id: 'org-1', title: 'Swimming Session', session_date: '2026-12-10',
  start_time: '16:30:00', end_time: '17:30:00', location: 'Watford Leisure Centre',
}

beforeEach(() => {
  sendSessionBroadcast.mockReset()
  supabase.rpc.mockResolvedValue({ data: mockPeople, error: null })
  supabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } })
  supabase.from.mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { full_name: 'Moe Test' } }) }) }),
  })
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } })
})

test('compose shows live counts, template prefill and the safeguard hint', async () => {
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  expect(await screen.findByText(/Parents\/carers of 2 · 1 staff · 0 volunteers · 2 will receive email/)).toBeTruthy()
  expect(screen.getByText(/1 family has no email on file/)).toBeTruthy()
  expect(screen.getByLabelText('Subject').value).toContain('Reminder: Swimming Session')
  expect(screen.getByLabelText('Message').value).toContain('Watford Leisure Centre')
  expect(screen.getByText(/Session logistics only/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Session cancelled' }))
  expect(screen.getByLabelText('Subject').value).toContain('cancelled')
})

test('add from register: picker annotates, adding updates the audience', async () => {
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  await screen.findByText(/will receive email/)
  fireEvent.click(screen.getByRole('radio', { name: /Staff & volunteers/ }))
  fireEvent.click(screen.getByRole('button', { name: /Add from register/ }))
  expect(await screen.findByText('Maya Patel')).toBeTruthy()
  expect(screen.getByText('Parent/carer: S. Patel')).toBeTruthy()
  expect(screen.getByText('No email on file')).toBeTruthy()
  expect(screen.getByText('Already included')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Search the register'), { target: { value: 'Amara' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  fireEvent.click(screen.getByRole('button', { name: /Done · 1 picked/ }))
  expect(await screen.findByText(/1 with no email on file|1 family has no email on file/)).toBeTruthy()
})

test('email send: confirm, send, delivery log with WhatsApp follow-up', async () => {
  sendSessionBroadcast.mockResolvedValue({
    success: true, broadcastId: 'b1', sent: 2, failed: 0, recipientCount: 3,
    skippedNoEmail: [{ person_key: 'child:c2', child_name: 'Amara Osei', parent_name: null, parent_phone: '07700 900456', source: 'parent' }],
    skippedOptedOut: 0,
  })
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  await screen.findByText(/will receive email/)
  fireEvent.click(screen.getByRole('button', { name: /Review & send · 2 emails/ }))
  expect(await screen.findByText('Send to 2 people?')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Send email/ }))
  expect(await screen.findByText(/Emailed individually to 2 people/)).toBeTruthy()
  expect(screen.getByText('Amara Osei')).toBeTruthy()
  const wa = screen.getByRole('link', { name: /WhatsApp/ })
  expect(wa.getAttribute('href')).toContain('https://wa.me/447700900456?text=')
  expect(sendSessionBroadcast).toHaveBeenCalledWith(expect.objectContaining({
    sessionId: 's1', audience: 'everyone', channel: 'email',
  }))
})

test('WhatsApp channel shows the prefilled link and records the share', async () => {
  sendSessionBroadcast.mockResolvedValue({ success: true, broadcastId: 'b2', sent: 0, failed: 0, recipientCount: 3, skippedNoEmail: [], skippedOptedOut: 0 })
  const open = jest.fn()
  window.open = open
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  await screen.findByText(/will receive email/)
  fireEvent.click(screen.getByRole('radio', { name: /WhatsApp link/ }))
  expect(await screen.findByText(/wa\.me\/\?text=/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Review WhatsApp link/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Open WhatsApp/ }))
  await waitFor(() => expect(open).toHaveBeenCalledWith(expect.stringContaining('https://wa.me/?text='), '_blank', 'noopener,noreferrer'))
  await waitFor(() => expect(sendSessionBroadcast).toHaveBeenCalledWith(expect.objectContaining({ channel: 'whatsapp' })))
  expect(await screen.findByText(/WhatsApp link opened/)).toBeTruthy()
})
