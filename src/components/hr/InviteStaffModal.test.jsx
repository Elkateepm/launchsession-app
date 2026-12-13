import React from 'react'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { InviteStaffModal } from './HRCentre'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), auth: { getSession: jest.fn(), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => true }))

const org = { id: 'o1', slug: 'riverside', name: 'Riverside Youth Club' }

test('from Team, an owner can invite a volunteer, and every box is labelled', () => {
  render(<InviteStaffModal org={org} primary="#0E7C86" inviterRole="owner" title="Invite someone" onClose={() => {}} onSent={() => {}} />)
  expect(screen.getByRole('dialog', { name: 'Invite someone' })).toBeInTheDocument()
  for (const name of ['FIRST NAME', 'LAST NAME', 'EMAIL', 'ROLE']) expect(screen.getByLabelText(name)).toBeInTheDocument()
  const roles = within(screen.getByLabelText('ROLE')).getAllByRole('option').map(o => o.textContent)
  expect(roles).toEqual(['Staff', 'Manager', 'Admin', 'Volunteer'])
})

test('each role is offered only the roles it may invite', () => {
  render(<InviteStaffModal org={org} primary="#0E7C86" inviterRole="staff" onClose={() => {}} onSent={() => {}} />)
  const role = screen.getByLabelText('ROLE')
  expect(within(role).getAllByRole('option').map(o => o.textContent)).toEqual(['Volunteer'])
  expect(role).toHaveValue('volunteer')
  // Faded, not missing, while the form is empty.
  expect(screen.getByRole('button', { name: 'Send invite' })).toBeDisabled()
})

test('owners, admins and managers can switch to a join link; staff cannot', () => {
  const { unmount } = render(<InviteStaffModal org={org} primary="#0E7C86" inviterRole="manager" onClose={() => {}} onSent={() => {}} />)
  expect(screen.getByRole('tab', { name: 'Share a link or QR' })).toBeInTheDocument()
  unmount()
  render(<InviteStaffModal org={org} primary="#0E7C86" inviterRole="staff" onClose={() => {}} onSent={() => {}} />)
  expect(screen.queryByRole('tab', { name: 'Share a link or QR' })).not.toBeInTheDocument()
})

test('says what the chosen role can do', () => {
  render(<InviteStaffModal org={org} primary="#0E7C86" inviterRole="owner" onClose={() => {}} onSent={() => {}} />)
  expect(screen.getByText(/Runs sessions and registers/)).toBeInTheDocument()
})

test('an admin inviting a manager or staff member chooses what they can open; managers and volunteers do not', () => {
  const { unmount } = render(<InviteStaffModal org={org} inviterRole="admin" onClose={() => {}} onSent={() => {}} />)
  const choice = screen.getByRole('group', { name: 'WHAT CAN THEY OPEN?' })
  expect(within(choice).getAllByRole('radio').map(r => r.closest('label').textContent)).toEqual([
    expect.stringContaining('What every staff member gets'), expect.stringContaining('Full access'),
    expect.stringContaining('Runs sessions'), expect.stringContaining('View only'),
  ])
  fireEvent.change(screen.getByLabelText('ROLE'), { target: { value: 'volunteer' } })
  expect(screen.queryByRole('group', { name: 'WHAT CAN THEY OPEN?' })).not.toBeInTheDocument()
  unmount()
  render(<InviteStaffModal org={org} inviterRole="manager" onClose={() => {}} onSent={() => {}} />)
  expect(screen.queryByRole('group', { name: 'WHAT CAN THEY OPEN?' })).not.toBeInTheDocument()
})

test('the chosen access goes with the invite', async () => {
  const { supabase } = require('../../lib/supabase')
  supabase.from.mockReturnValue({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }) }) })
  supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: 't' } } })
  window.confirm = jest.fn().mockReturnValueOnce(false).mockReturnValue(true)
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, email_sent: true }) }))
  render(<InviteStaffModal org={org} inviterRole="admin" onClose={() => {}} onSent={() => {}} />)
  fireEvent.change(screen.getByLabelText('EMAIL'), { target: { value: 'sam@example.com' } })
  fireEvent.click(screen.getByRole('radio', { name: /View only/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
  expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/staff.*sam@example.com.*Riverside Youth Club/))
  expect(global.fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
  expect(await screen.findByText(/Sent · Awaiting response/)).toBeInTheDocument()
  expect(await screen.findByText(/They'll be able to open: View only/)).toBeInTheDocument()
  const body = JSON.parse(global.fetch.mock.calls[0][1].body)
  expect(body).toMatchObject({ email: 'sam@example.com', role: 'staff', access_preset: 'View only' })
  expect(body.access).toMatchObject({ registers: 'view' })
  // Sensitive information is never in a preset: an admin opens it afterwards.
  expect(body.access.safeguarding).toBeUndefined()
})

test('a join-link shortcut opens the QR panel only for authorised roles', async () => {
  const { supabase } = require('../../lib/supabase')
  supabase.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) })
  const { unmount } = render(<InviteStaffModal org={org} inviterRole="manager" initialMode="link" />)
  expect(await screen.findByRole('button', { name: 'Create a join link' })).toBeEnabled()
  unmount()
  render(<InviteStaffModal org={org} inviterRole="staff" initialMode="link" />)
  expect(screen.queryByRole('button', { name: 'Create a join link' })).toBeNull()
  expect(screen.getByLabelText('EMAIL')).toBeInTheDocument()
})
