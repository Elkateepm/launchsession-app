import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import BroadcastSheet from './BroadcastSheet'
import { retrySessionBroadcast, sendSessionBroadcast } from './broadcastApi'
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
    from: jest.fn(),
  },
}))
jest.mock('./broadcastApi', () => ({ sendSessionBroadcast: jest.fn(), retrySessionBroadcast: jest.fn() }))

// A chainable query stub: profile lookups end in maybeSingle, the
// recent-broadcasts lookup ends in limit.
let recentBroadcasts = []
const fromStub = () => ({
  select: () => ({
    eq: () => ({
      maybeSingle: () => Promise.resolve({ data: { full_name: 'Moe Test' } }),
      or: () => ({
        order: () => ({ limit: () => Promise.resolve({ data: recentBroadcasts, error: null }) }),
      }),
    }),
  }),
})

const org = { id: 'org-1', name: 'Solidarity Sports', primary_color: '#0e7490' }
const session = {
  id: 's1', org_id: 'org-1', title: 'Swimming Session', session_date: '2026-12-10',
  start_time: '16:30:00', end_time: '17:30:00', location: 'Watford Leisure Centre',
}

beforeEach(() => {
  sendSessionBroadcast.mockReset()
  retrySessionBroadcast.mockReset()
  recentBroadcasts = []
  supabase.rpc.mockResolvedValue({ data: mockPeople, error: null })
  supabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } })
  supabase.from.mockImplementation(fromStub)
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
    success: true, broadcastId: 'b1', sent: 2, failed: 0, pending: 0, recipientCount: 3,
    failedRecipients: [],
    skippedNoEmail: [{ person_key: 'child:c2', child_name: 'Amara Osei', parent_name: null, parent_phone: '07700 900456', source: 'parent' }],
    skippedOptedOut: [],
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
  sendSessionBroadcast.mockResolvedValue({ success: true, broadcastId: 'b2', sent: 0, failed: 0, pending: 0, recipientCount: 3, failedRecipients: [], skippedNoEmail: [], skippedOptedOut: [] })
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

test('failed emails: amber log names who failed and why, Retry failed re-sends only them', async () => {
  sendSessionBroadcast.mockResolvedValue({
    success: true, broadcastId: 'b3', sent: 1, failed: 1, pending: 0, recipientCount: 3,
    failedRecipients: [{
      person_key: 'staff:t1', display_name: 'Sam Volunteer', first_name: 'Sam',
      child_name: null, parent_name: null, email: 'sam@example.org',
      error: '429: {"message":"Too many requests. You can only make 10 requests per second."}',
    }],
    skippedNoEmail: [{ person_key: 'child:c2', child_name: 'Amara Osei', parent_name: null, parent_phone: '07700 900456', source: 'parent' }],
    skippedOptedOut: [{ person_key: 'child:c9', child_name: 'Opted Out Kid', parent_name: null, email: 'out@example.org' }],
  })
  retrySessionBroadcast.mockResolvedValue({
    success: true, broadcastId: 'b3', sent: 2, failed: 0, pending: 0, recipientCount: 3, retried: 1,
    failedRecipients: [],
    skippedNoEmail: [{ person_key: 'child:c2', child_name: 'Amara Osei', parent_name: null, parent_phone: '07700 900456', source: 'parent' }],
    skippedOptedOut: [{ person_key: 'child:c9', child_name: 'Opted Out Kid', parent_name: null, email: 'out@example.org' }],
  })
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  await screen.findByText(/will receive email/)
  fireEvent.click(screen.getByRole('button', { name: /Review & send · 2 emails/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Send email/ }))

  // No green success styling when someone failed: the heading and banner
  // say so plainly, with the reason in words, not a raw 429.
  expect(await screen.findByText('Some emails did not go through')).toBeTruthy()
  expect(screen.getByText(/1 emailed · 1 failed/)).toBeTruthy()
  expect(screen.getByText(/mail service was busy/)).toBeTruthy()
  expect(screen.queryByText(/429/)).toBeNull()
  expect(screen.getByText(/Unsubscribed from email — not emailed \(1\)/)).toBeTruthy()
  expect(screen.getByText('Opted Out Kid')).toBeTruthy()
  // A failed volunteer is named, not shown as a bare email address.
  expect(screen.getByText('Sam Volunteer')).toBeTruthy()
  expect(screen.queryByText('sam@example.org')).toBeNull()

  // Retry failed is in the banner (visible without scrolling) as well as
  // below the failure list; either one re-sends only the failures.
  const retryButtons = screen.getAllByRole('button', { name: /Retry failed \(1\)/ })
  expect(retryButtons).toHaveLength(2)
  fireEvent.click(retryButtons[0])
  await waitFor(() => expect(retrySessionBroadcast).toHaveBeenCalledWith('b3'))
  expect(await screen.findByText(/Emailed individually to 2 people/)).toBeTruthy()
  expect(screen.getByText('Broadcast sent')).toBeTruthy()
})

test('confirm sheet warns when this exact message was sent minutes ago', async () => {
  recentBroadcasts = [{
    audience: 'everyone', channel: 'email',
    subject: 'Reminder: Swimming Session — Thursday, 10 December 2026',
    body: 'A quick reminder that Swimming Session is on Thursday, 10 December 2026, 16:30–17:30 at Watford Leisure Centre.\n\nWe look forward to seeing you there.',
    created_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
  }]
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  await screen.findByText(/will receive email/)
  fireEvent.click(screen.getByRole('button', { name: /Review & send · 2 emails/ }))
  expect(await screen.findByText(/You sent this exact message at \d{2}:\d{2} — send again\?/)).toBeTruthy()
  // The warning informs; it does not block a deliberate resend.
  expect(screen.getByRole('button', { name: /Send email/ })).toBeTruthy()
})

test('confirm sheet still warns when only a Retry failed went out minutes ago', async () => {
  // The broadcast itself is hours old; its retry is what just sent.
  recentBroadcasts = [{
    audience: 'everyone', channel: 'email',
    subject: 'Reminder: Swimming Session — Thursday, 10 December 2026',
    body: 'A quick reminder that Swimming Session is on Thursday, 10 December 2026, 16:30–17:30 at Watford Leisure Centre.\n\nWe look forward to seeing you there.',
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    sent_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    last_sent_at: new Date(Date.now() - 60 * 1000).toISOString(),
  }]
  render(<BroadcastSheet org={org} session={session} onClose={jest.fn()} />)
  await screen.findByText(/will receive email/)
  fireEvent.click(screen.getByRole('button', { name: /Review & send · 2 emails/ }))
  expect(await screen.findByText(/You sent this exact message at \d{2}:\d{2} — send again\?/)).toBeTruthy()
})
