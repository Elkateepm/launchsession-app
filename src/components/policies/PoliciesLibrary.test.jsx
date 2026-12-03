import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PoliciesLibrary from './PoliciesLibrary'
import VolunteerPolicies from './VolunteerPolicies'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn(() => Promise.resolve({})), storage: { from: jest.fn() } } }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))

const org = { id: 'org1', name: 'Riverside Youth', primary_color: '#0E7C86' }
const POLICIES = [
  { id: 'p1', org_id: 'org1', title: 'Safeguarding policy 2026', category: 'safeguarding', audience: 'everyone', is_safeguarding_policy: true, file_path: 'org1/a/sg.pdf', file_name: 'sg.pdf', file_updated_at: '2026-11-10T00:00:00Z', review_due: '2099-01-01' },
  { id: 'p2', org_id: 'org1', title: 'Health and safety', category: 'health_safety', audience: 'everyone', is_safeguarding_policy: false, file_path: 'org1/b/hs.pdf', file_name: 'hs.pdf', file_updated_at: '2026-11-10T00:00:00Z', review_due: '2020-01-01' },
  { id: 'p3', org_id: 'org1', title: 'Disciplinary procedure', category: 'staff_conduct', audience: 'staff', is_safeguarding_policy: false, file_path: 'org1/c/d.pdf', file_name: 'd.pdf', file_updated_at: '2026-11-10T00:00:00Z' },
]

// A chainable stand-in for supabase.from(table): every filter returns itself,
// and awaiting it gives the table's rows.
function table(rows) {
  const q = {}
  for (const m of ['select', 'eq', 'order', 'in', 'is', 'gte']) q[m] = jest.fn(() => q)
  q.maybeSingle = jest.fn(() => Promise.resolve({ data: rows[0] || null, error: null }))
  q.then = (ok, bad) => Promise.resolve({ data: rows, error: null }).then(ok, bad)
  return q
}

function mockTables({ policies = POLICIES, people = [], reads = [] } = {}) {
  supabase.from.mockImplementation(name => table(
    name === 'org_policies' ? policies : name === 'user_profiles' ? people : name === 'org_policy_reads' ? reads : []
  ))
}

beforeEach(() => { supabase.rpc.mockImplementation(() => Promise.resolve({})) })

test('a manager sees the library, the chosen safeguarding policy, review warnings and who has read each one', async () => {
  mockTables({
    people: [{ id: 'u1', full_name: 'Ada Admin', role: 'admin' }, { id: 'u2', full_name: 'Val Volunteer', role: 'volunteer' }],
    reads: [{ policy_id: 'p2', user_id: 'u2', read_at: '2026-11-20T00:00:00Z' }],
  })
  render(<PoliciesLibrary org={org} userRole="manager" />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Policies & procedures' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Add a policy/ })).toBeInTheDocument()
  const sg = await screen.findByRole('region', { name: 'Safeguarding policy' })
  expect(sg).toHaveTextContent('Safeguarding policy 2026')
  expect(sg).toHaveTextContent('Every member of staff and every volunteer can open this.')
  expect(screen.getByText('Review overdue')).toBeInTheDocument()
  expect(screen.getByText('Staff only')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Read by 1 of 2. See who' }))
  expect(await screen.findByRole('dialog', { name: /Who has read Health and safety/ })).toHaveTextContent('Ada Admin')
})

test('with no safeguarding policy, a manager is asked to upload one and the form is set up for it', async () => {
  mockTables({ policies: [] })
  render(<PoliciesLibrary org={org} userRole="admin" />)
  fireEvent.click(await screen.findByRole('button', { name: /Upload safeguarding policy/ }))
  const dialog = screen.getByRole('dialog', { name: 'Upload your safeguarding policy' })
  expect(dialog).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: /This is our safeguarding policy/ })).toBeChecked()
  expect(screen.getByRole('radio', { name: /Staff only/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose the document to upload.')
})

test('staff can read but not change the library', async () => {
  mockTables()
  render(<PoliciesLibrary org={org} userRole="staff" />)
  expect(await screen.findByText('Health and safety')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Add a policy/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull()
  expect(screen.queryByText(/of \d+ read/)).toBeNull()
})

test('opening a policy signs a link to it and records the read', async () => {
  mockTables()
  const createSignedUrl = jest.fn(() => Promise.resolve({ data: { signedUrl: 'https://files.test/hs.pdf' }, error: null }))
  supabase.storage.from.mockReturnValue({ createSignedUrl })
  const win = { location: {}, close: jest.fn() }
  const open = jest.spyOn(window, 'open').mockReturnValue(win)
  render(<PoliciesLibrary org={org} userRole="staff" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open Health and safety' }))
  await waitFor(() => expect(win.location.href).toBe('https://files.test/hs.pdf'))
  expect(supabase.storage.from).toHaveBeenCalledWith('org-policies')
  expect(createSignedUrl).toHaveBeenCalledWith('org1/b/hs.pdf', 300)
  expect(supabase.rpc).toHaveBeenCalledWith('mark_policy_read', { p_policy: 'p2' })
  open.mockRestore()
})

test('volunteers get the safeguarding policy first, and see what they have and have not read', async () => {
  mockTables({ policies: POLICIES.filter(p => p.audience === 'everyone'), reads: [{ policy_id: 'p1', read_at: '2026-11-01T00:00:00Z' }] })
  render(<VolunteerPolicies org={org} user={{ id: 'u2' }} />)
  expect(await screen.findByRole('button', { name: 'Read the safeguarding policy' })).toBeInTheDocument()
  expect(screen.getByText('Updated since you read it')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Health and safety/ })).toHaveTextContent('Not read yet')
})

test('volunteers are told when there is no safeguarding policy yet', async () => {
  mockTables({ policies: [] })
  render(<VolunteerPolicies org={org} user={{ id: 'u2' }} />)
  expect(await screen.findByText(/hasn't added it yet/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Read the safeguarding policy' })).toBeNull()
})
