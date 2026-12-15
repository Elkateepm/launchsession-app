import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MessagesLog from './MessagesLog'
import { supabase } from '../../lib/supabase'
import { retrySessionBroadcast } from '../sessions/broadcast/broadcastApi'

// Moe's 12 Dec screenshot, recounted, plus a failure: the screen must
// reconcile, never call skipped a problem, keep chips on-screen, and
// resend to failed recipients only behind a confirm.

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../context/OrgContext', () => ({
  useTerms: () => ({ session: 'session', people: 'young people' }),
}))
jest.mock('../../context/ModuleAccessContext', () => ({
  useModuleAccess: () => ({ levels: { messaging: 'edit', personal_details: 'edit' } }),
}))
jest.mock('../sessions/broadcast/broadcastApi', () => ({ retrySessionBroadcast: jest.fn() }))

const now = new Date()
const iso = hoursAgo => new Date(now.getTime() - hoursAgo * 3600000).toISOString()

const broadcasts = [
  {
    id: 'b-fail', session_id: 's1', sender_id: 'u1', audience: 'everyone',
    subject: 'Christmas party — tickets, times and what to bring', body: 'Party details.',
    channel: 'email', status: 'sent', recipient_count: 4, emailed_count: 1,
    failed_count: 1, skipped_count: 2, created_at: iso(5), sent_at: iso(5), last_sent_at: iso(5),
  },
  {
    id: 'b-ok', session_id: 's2', sender_id: 'u1', audience: 'expected',
    subject: 'Reminder: Friday Youth Night — Friday, 11 December', body: 'See you there.',
    channel: 'email', status: 'sent', recipient_count: 1, emailed_count: 1,
    failed_count: 0, skipped_count: 0, created_at: iso(30), sent_at: iso(30), last_sent_at: iso(30),
  },
]

let recipientRows = []
function freshRecipients() {
  return [
    { broadcast_id: 'b-fail', person_key: 'p1', display_name: 'Demo Parent One', parent_name: 'Demo Parent One', child_name: 'Kid One', first_name: 'Demo', parent_phone: '', source: 'parent', email: 'one@example.org', status: 'sent', error: null, sent_at: iso(5) },
    { broadcast_id: 'b-fail', person_key: 'p2', display_name: 'Demo Parent Two', parent_name: 'Demo Parent Two', child_name: 'Kid Two', first_name: 'Demo', parent_phone: '', source: 'parent', email: 'two@example.org', status: 'failed', error: '429 Too Many Requests', sent_at: null },
    { broadcast_id: 'b-fail', person_key: 'p3', display_name: 'Demo Parent Three', parent_name: 'Demo Parent Three', child_name: 'Kid Three', first_name: 'Demo', parent_phone: '07700900123', source: 'parent', email: null, status: 'skipped_no_email', error: null, sent_at: null },
    { broadcast_id: 'b-fail', person_key: 'p4', display_name: 'Demo Parent Four', parent_name: 'Demo Parent Four', child_name: 'Kid Four', first_name: 'Demo', parent_phone: '', source: 'parent', email: null, status: 'skipped_no_email', error: null, sent_at: null },
    { broadcast_id: 'b-ok', person_key: 'p5', display_name: 'Demo Parent Five', parent_name: 'Demo Parent Five', child_name: 'Kid Five', first_name: 'Demo', parent_phone: '', source: 'parent', email: 'five@example.org', status: 'sent', error: null, sent_at: iso(30) },
  ]
}

// A thenable chain stub: every builder call returns itself, awaiting it
// resolves the table's rows.
function chain(rows) {
  let current = rows
  const c = {
    select: () => c,
    eq: (col, val) => { current = current.filter(r => r[col] === val || r[col] === undefined); return c },
    in: () => c, order: () => c,
    limit: () => Promise.resolve({ data: current, error: null }),
    then: (resolve, reject) => Promise.resolve({ data: current, error: null }).then(resolve, reject),
  }
  return c
}

const org = { id: 'org-1', name: 'Solidarity Sports', primary_color: '#1B7FBD' }
const userProfile = { id: 'u1', role: 'admin', full_name: 'Moe Test' }

beforeEach(() => {
  recipientRows = freshRecipients()
  retrySessionBroadcast.mockReset()
  supabase.from.mockImplementation(table => {
    if (table === 'session_broadcasts') return chain(broadcasts)
    if (table === 'birthday_emails') return chain([])
    if (table === 'sessions') return chain([
      { id: 's1', title: 'Horse racing', session_date: '2026-12-13' },
      { id: 's2', title: 'Friday Youth Night', session_date: '2026-12-11' },
    ])
    if (table === 'user_profiles') return chain([{ id: 'u1', full_name: 'Moe Test' }])
    if (table === 'children') return chain([])
    if (table === 'session_broadcast_recipients') return chain(recipientRows)
    return chain([])
  })
})

test('summary reconciles, skipped is not a problem, failure banner leads', async () => {
  render(<MessagesLog org={org} userProfile={userProfile} />)
  expect(await screen.findByText('2 messages sent')).toBeTruthy()
  expect(screen.getByText('5 recipients = 2 delivered + 1 failed + 2 skipped')).toBeTruthy()
  expect(screen.getByText("1 person didn't get their message")).toBeTruthy()
  expect(screen.queryByText(/Problems needing attention/)).toBeNull()
  // Row chip names the failure; the clean row is green Delivered.
  expect(screen.getAllByText('1 failed').length).toBeGreaterThan(0)
  expect(screen.getAllByText('Delivered').length).toBeGreaterThan(0)
  expect(screen.getAllByText(/2 skipped — no email on file/).length).toBeGreaterThan(0)
})

test('filters fit and combine: status select and segmented type', async () => {
  render(<MessagesLog org={org} userProfile={userProfile} />)
  await screen.findByText('2 messages sent')
  fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'needs_action' } })
  expect(await screen.findByText(/Showing 1 of 1 message/)).toBeTruthy()
  expect(screen.queryByText(/Friday Youth Night — Friday/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Birthdays' }))
  expect(await screen.findByText('No messages match')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }))
  expect(await screen.findByText(/Showing 2 of 2 messages/)).toBeTruthy()
})

test('detail sheet: failed first, confirm names count, resend touches failed only', async () => {
  retrySessionBroadcast.mockImplementation(async () => {
    recipientRows = recipientRows.map(r => (r.status === 'failed' ? { ...r, status: 'sent', error: null, sent_at: iso(0) } : r))
    return { success: true, broadcastId: 'b-fail', sent: 2, failed: 0, pending: 0 }
  })
  render(<MessagesLog org={org} userProfile={userProfile} />)
  const row = await screen.findByRole('button', { name: /Open message: Christmas party/ })
  fireEvent.click(row)
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toBeTruthy()
  // Sheet layers above the bottom bar and its Launch disc.
  expect(Number(dialog.style.zIndex)).toBeGreaterThan(10003)
  expect(await screen.findByText('4 recipients = 1 delivered + 1 failed + 2 skipped')).toBeTruthy()
  // Opens pre-filtered to Failed from the row.
  expect(screen.getByText('Demo Parent Two')).toBeTruthy()
  expect(screen.queryByText('Demo Parent One')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: /Resend to 1 failed/ }))
  expect(await screen.findByText('Resend to the 1 person who missed it?')).toBeTruthy()
  expect(screen.getByText(/nobody gets a duplicate/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Resend to 1' }))
  await waitFor(() => expect(retrySessionBroadcast).toHaveBeenCalledWith('b-fail'))
  expect(await screen.findByText(/Resent to the people who missed it/)).toBeTruthy()
  expect(await screen.findByText('4 recipients = 2 delivered + 0 failed + 2 skipped')).toBeTruthy()
})

test('quiet period is calm, with a way to all time', async () => {
  const old = broadcasts.map(b => ({ ...b, created_at: iso(24 * 60), sent_at: iso(24 * 60), last_sent_at: iso(24 * 60) }))
  supabase.from.mockImplementation(table => {
    if (table === 'session_broadcasts') return chain(old)
    if (table === 'birthday_emails') return chain([])
    if (table === 'sessions') return chain([{ id: 's1', title: 'Horse racing' }, { id: 's2', title: 'Friday Youth Night' }])
    if (table === 'user_profiles') return chain([{ id: 'u1', full_name: 'Moe Test' }])
    if (table === 'children') return chain([])
    if (table === 'session_broadcast_recipients') return chain(recipientRows)
    return chain([])
  })
  render(<MessagesLog org={org} userProfile={userProfile} />)
  expect(await screen.findByText('A quiet month')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'View all time' }))
  expect(await screen.findByText('2 messages sent')).toBeTruthy()
})
