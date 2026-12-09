import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import AccessSection from './AccessSection'

// A chainable stand-in for the Supabase query builder: every filter returns
// the builder, awaiting it gives the table's rows, and writes are recorded.
const mockDb = { tables: {}, writes: [] }
jest.mock('../../lib/supabase', () => {
  const builder = (table, op = 'select', payload = null) => {
    const b = { filters: [] }
    ;['select', 'eq', 'in', 'order', 'limit'].forEach(fn => { b[fn] = (...args) => { b.filters.push([fn, ...args]); return b } })
    b.then = (resolve, reject) => {
      if (op !== 'select') mockDb.writes.push({ table, op, payload, filters: b.filters.filter(f => f[0] === 'eq').map(f => [f[1], f[2]]) })
      return Promise.resolve({ data: op === 'select' ? (mockDb.tables[table] || []) : null, error: null }).then(resolve, reject)
    }
    return b
  }
  return {
    supabase: {
      auth: { getUser: () => Promise.resolve({ data: { user: { id: 'me' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      from: table => {
        const b = builder(table)
        b.upsert = (payload) => builder(table, 'upsert', payload)
        b.delete = () => builder(table, 'delete')
        return b
      },
    },
  }
})

const org = { id: 'o1', plan: 'platform', modules: ['registers', 'volunteers'] }
const team = [
  { id: 'me', full_name: 'Edviges Tavares Lima', role: 'admin', status: 'active' },
  { id: 'u1', full_name: 'Julia Tarajkowicz', role: 'staff', status: 'active' },
  { id: 'u2', full_name: 'Marcio Santos', role: 'manager', status: 'active' },
]

beforeAll(() => { global.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } })
beforeEach(() => {
  mockDb.writes = []
  mockDb.tables = { user_profiles: team, module_access_grants: [], module_access_defaults: [], module_access_audit: [] }
  window.confirm = jest.fn(() => true)
})

test('only admins can open it', () => {
  render(<AccessSection org={org} isAdmin={false} />)
  expect(screen.getByText('Admins only')).toBeInTheDocument()
})

test('lists the team with what each can open, and opens the first person who can be limited', async () => {
  render(<AccessSection org={org} isAdmin />)
  const list = await screen.findByRole('list', { name: 'Team' })
  expect(within(list).getAllByRole('listitem').map(b => b.textContent)).toEqual([
    expect.stringContaining('Marcio Santos'), expect.stringContaining('Julia Tarajkowicz'), expect.stringContaining('Edviges Tavares Lima'),
  ])
  expect(within(list).getByText('Julia Tarajkowicz').closest('button').textContent).toContain('Everything except sensitive information')
  expect(screen.getByRole('heading', { name: 'Marcio Santos' })).toBeInTheDocument()
})

test('Young People is never marked as missing from the plan', async () => {
  render(<AccessSection org={org} isAdmin />)
  await screen.findByRole('heading', { name: 'Marcio Santos' })
  const people = screen.getByRole('radiogroup', { name: 'Young People' })
  expect(people.closest('div[style]').parentElement.textContent).not.toContain('Not on your plan')
  // Payments is a paid module this organisation does not have.
  expect(screen.getByRole('radio', { name: 'Payments: Full access' })).toBeDisabled()
})

test('changing one area writes a setting for that person', async () => {
  render(<AccessSection org={org} isAdmin />)
  fireEvent.click(within(await screen.findByRole('list', { name: 'Team' })).getByText('Julia Tarajkowicz'))
  fireEvent.click(await screen.findByRole('radio', { name: 'Registers: View only' }))
  expect(await screen.findByText('Julia Tarajkowicz: Registers is now view only.')).toBeInTheDocument()
  expect(mockDb.writes[0]).toMatchObject({
    table: 'module_access_grants', op: 'upsert',
    payload: { org_id: 'o1', user_id: 'u1', module_key: 'registers', level: 'view', granted_by: 'me' },
  })
})

test('a personal setting says so, and can go back to the role', async () => {
  mockDb.tables.module_access_grants = [{ user_id: 'u1', module_key: 'registers', level: 'view' }]
  render(<AccessSection org={org} isAdmin />)
  fireEvent.click(within(await screen.findByRole('list', { name: 'Team' })).getByText('Julia Tarajkowicz'))
  expect(await screen.findByText('Set for Julia')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Back to Staff (full access)' }))
  await waitFor(() => expect(mockDb.writes[0]).toMatchObject({ table: 'module_access_grants', op: 'delete' }))
  expect(mockDb.writes[0].filters).toEqual([['org_id', 'o1'], ['user_id', 'u1'], ['module_key', 'registers']])
})

test('a preset sets every area for the person in one go', async () => {
  render(<AccessSection org={org} isAdmin />)
  fireEvent.click(within(await screen.findByRole('list', { name: 'Team' })).getByText('Julia Tarajkowicz'))
  fireEvent.click(await screen.findByRole('button', { name: 'View only' }))
  await waitFor(() => expect(mockDb.writes).toHaveLength(1))
  expect(window.confirm).toHaveBeenCalled()
  expect(mockDb.writes[0].payload).toHaveLength(14)
  expect(mockDb.writes[0].payload.some(r => r.module_key === 'safeguarding')).toBe(false)
  expect(mockDb.writes[0].payload.every(r => r.user_id === 'u1')).toBe(true)
})

test('admins are shown as unrestricted, with nothing to change', async () => {
  render(<AccessSection org={org} isAdmin />)
  fireEvent.click(within(await screen.findByRole('list', { name: 'Team' })).getByText('Edviges Tavares Lima'))
  expect(await screen.findByText(/Admins can open everything, and can't be limited here/)).toBeInTheDocument()
  expect(screen.queryByRole('radiogroup', { name: 'Registers' })).not.toBeInTheDocument()
})

test('everyone being an admin is explained, not left blank', async () => {
  mockDb.tables.user_profiles = [team[0]]
  render(<AccessSection org={org} isAdmin />)
  expect(await screen.findByText(/Everyone here is an admin/)).toBeInTheDocument()
})

test('roles show real levels and write role settings; disciplinary records are not on a role', async () => {
  mockDb.tables.module_access_defaults = [{ role: 'staff', module_key: 'volunteers', level: 'view' }]
  render(<AccessSection org={org} isAdmin />)
  fireEvent.click(await screen.findByRole('tab', { name: 'Roles' }))
  expect(screen.getByRole('radio', { name: 'Volunteers: View only' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText('Changed for this organisation')).toBeInTheDocument()
  expect(screen.queryByRole('radiogroup', { name: 'Disciplinary & warnings' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'Calendar: No access' }))
  await waitFor(() => expect(mockDb.writes[0]).toMatchObject({
    table: 'module_access_defaults', op: 'upsert', payload: { org_id: 'o1', role: 'staff', module_key: 'calendar', level: 'none' },
  }))
})

test('history reads as sentences', async () => {
  mockDb.tables.module_access_audit = [{ id: 'h1', actor_id: 'me', target_user: 'u1', module_key: 'registers', new_level: 'view', action: 'INSERT', created_at: '2026-12-02T10:00:00Z' }]
  render(<AccessSection org={org} isAdmin />)
  fireEvent.click(await screen.findByRole('tab', { name: 'History' }))
  expect(screen.getByText("Edviges Tavares Lima set Julia Tarajkowicz's Registers to view only")).toBeInTheDocument()
})

test('invited people show what they will get, and Invite someone opens the invite form', async () => {
  mockDb.tables.admin_invites = [
    { id: 'i1', email: 'new@example.com', full_name: 'New Person', role: 'staff', access_preset: 'Runs sessions', created_at: '2026-12-02T09:00:00Z' },
    { id: 'i2', email: 'other@example.com', full_name: null, role: 'manager', access_preset: null, created_at: '2026-12-02T08:00:00Z' },
  ]
  render(<AccessSection org={org} isAdmin />)
  const invited = await screen.findByRole('region', { name: 'Invited, not joined yet' })
  expect(within(invited).getByText('Will get “Runs sessions”')).toBeInTheDocument()
  expect(within(invited).getByText('Will get what every manager gets')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '+ Invite someone' }))
  expect(screen.getByRole('dialog', { name: 'Invite someone' })).toBeInTheDocument()
  expect(screen.getByRole('group', { name: 'WHAT CAN THEY OPEN?' })).toBeInTheDocument()
})
