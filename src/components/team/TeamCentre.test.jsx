import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import TeamCentre from './TeamCentre'

const initialRows = {
  user_profiles: [
    { id: 'a1', full_name: 'Mohammed Elkateep', email: 'm@example.org', role: 'admin', approval_status: 'approved', status: 'active', photo_url: 'staff/a1.jpg' },
    { id: 'v1', full_name: 'Moe', email: 'moe@example.org', role: 'volunteer', approval_status: 'approved', status: 'active' },
    { id: 'v2', full_name: 'Jo Bloggs', email: 'jo@example.org', role: 'volunteer', approval_status: 'approved', status: 'pending_invite', invite_email_status: 'sent' },
  ],
  admin_invites: [], team_join_requests: [],
}
let mockRows
beforeEach(() => {
  mockRows = { ...initialRows, user_profiles: [...initialRows.user_profiles] }
})

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: t => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, then: (res, rej) => Promise.resolve({ data: mockRows[t] || [] }).then(res, rej) }; return q },
    rpc: jest.fn(async () => ({ data: [] })),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: () => Promise.resolve({ data: { session: null } }) },
  },
}))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('../shared/SignedImg', () => ({ __esModule: true, default: () => <img alt="" data-testid="signed" /> }))
jest.mock('../hr/MemberAccess', () => () => null)
jest.mock('../hr/StaffHRProfile', () => () => null)
jest.mock('../hr/HRCentre', () => ({ InviteStaffModal: ({ initialMode }) => <div role="dialog">{initialMode} invite form</div> }))

const org = { id: 'o1', name: 'Solidarity Sports', primary_color: '#F2E21B' }
const me = { id: 'a1', role: 'admin' }

test('the banner, signed photos, and an invited volunteer marked as invited', async () => {
  render(<TeamCentre org={org} session={{ user: { id: 'a1' } }} userProfile={me} hasHR={false} />)
  expect(await screen.findByText('Jo Bloggs')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Team' })).toBeInTheDocument()
  expect(screen.getByText('Sent · Awaiting response')).toBeInTheDocument()
  expect(screen.getAllByTestId('signed')).toHaveLength(1)
  // Invited people are not active accounts.
  expect(screen.getByRole('button', { name: /2\s*Active accounts/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /\+ Invite someone/ }))
  expect(screen.getByRole('dialog')).toHaveTextContent('invite form')
})

test('the stat cards filter the list', async () => {
  render(<TeamCentre org={org} session={{ user: { id: 'a1' } }} userProfile={me} hasHR={false} />)
  await screen.findByText('Jo Bloggs')
  fireEvent.click(screen.getByRole('button', { name: /1\s*Pending invites/ }))
  expect(screen.queryByText('Moe')).not.toBeInTheDocument()
  expect(screen.getByText('Jo Bloggs')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Volunteers.*delivery team/ }))
  expect(screen.getByText('Moe')).toBeInTheDocument()
  expect(screen.queryByText('Mohammed Elkateep')).not.toBeInTheDocument()
})

test('active counts and search results exclude suspended, declined and pending profiles', async () => {
  mockRows.user_profiles.push(
    { id: 's', full_name: 'Sam', role: 'staff', approval_status: 'approved', status: 'suspended' },
    { id: 'd', full_name: 'Dev', role: 'volunteer', approval_status: 'declined', status: 'active' },
    { id: 'p', full_name: 'Pat', role: 'staff', approval_status: 'pending' },
  )
  render(<TeamCentre org={org} userProfile={me} hasHR={false} />)
  await screen.findByText('Suspended')
  fireEvent.click(screen.getByRole('button', { name: /2 Active accounts/ }))
  expect(screen.queryByText('Sam')).not.toBeInTheDocument()
  expect(screen.queryByText('Dev')).not.toBeInTheDocument()
  expect(screen.queryByText('Jo Bloggs')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /1 Volunteers/ }))
  expect(screen.getByText('Moe')).toBeInTheDocument()
  expect(screen.queryByText('Jo Bloggs')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByText('Dev')).toBeInTheDocument()
})

test('staff and volunteer invites share a searchable directory, managers cannot cancel a staff invite', async () => {
  mockRows.admin_invites = [{ id: 'pending', full_name: 'James', email: 'test@example.org', role: 'staff', invite_email_status: 'failed' }]
  render(<TeamCentre org={org} userProfile={{ id: 'm', role: 'manager' }} onNavigate={jest.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: /2 Pending invites/ }))
  expect(screen.getByText('Jo Bloggs')).toBeInTheDocument()
  expect(screen.getByText('Last email failed · Try again')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Resend' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Manage access' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Search team members'), { target: { value: 'test@' } })
  fireEvent.click(screen.getByRole('button', { name: 'List view' }))
  expect(screen.getByText('James')).toBeVisible()
  expect(screen.queryByText('Jo Bloggs')).toBeNull()
})

test('the access and QR shortcuts use the existing destinations', async () => {
  const navigate = jest.fn()
  render(<TeamCentre org={org} userProfile={me} onNavigate={navigate} />)
  await screen.findByText('Moe')
  fireEvent.click(screen.getByRole('button', { name: 'Manage access' }))
  expect(navigate).toHaveBeenCalledWith('settings', { section: 'access' })
  fireEvent.click(screen.getByRole('button', { name: 'Join link & QR' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('link invite form')
})

test.each([true, false])('approval queue combines requests while respecting HR access (%s)', async hasHR => {
  mockRows.user_profiles.push({ id: 'p', full_name: 'Pat', email: 'pat@example.org', role: 'staff', approval_status: 'pending' })
  mockRows.team_join_requests = [{ id: 'join', full_name: 'Kim', email: 'k@example.org' }]
  const navigate = jest.fn()
  render(<TeamCentre org={org} userProfile={me} onNavigate={navigate} hasHR={hasHR} />)
  fireEvent.click(await screen.findByRole('button', { name: /2 Awaiting approval/ }))
  expect(screen.getByText('Kim')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /Pat/ }))
  if (hasHR) expect(navigate).toHaveBeenCalledWith('hr')
  else {
    expect(screen.getByRole('dialog', { name: 'Profile for Pat' })).toBeVisible()
    expect(screen.queryByText('Open HR record')).not.toBeInTheDocument()
  }
})

test('direct internal mail starts with only the chosen staff member selected', async () => {
  mockRows.user_profiles.push({ id: 's', full_name: 'Casey', role: 'staff', status: 'active', approval_status: 'approved' })
  render(<TeamCentre org={org} userProfile={me} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Write internal mail to Casey' }))
  expect(await screen.findByText('To Casey')).toBeVisible()
  expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(1)
  expect(screen.getByRole('checkbox', { name: /Casey/ })).toBeChecked()
  expect(screen.queryByRole('checkbox', { name: /Moe/ })).toBeNull()
  expect(screen.getByRole('button', { name: 'Send internal mail' })).toBeDisabled()
})
