import React from 'react'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { LiveSessionPanel } from './Hub'

// A recording Supabase stand-in: every call lands in `mockCalls`.
const mockCalls = []
let mockSession
const children = [
  { id: 'c1', first_name: 'Ada', last_name: 'Lovelace' },
  { id: 'c2', first_name: 'Ben', last_name: 'Okri' },
  { id: 'c3', first_name: 'Cal', last_name: 'Ng' },
]
let mockAttendance
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: () => Promise.resolve({ data: { session: null } }),
      getUser: () => Promise.resolve({ data: { user: null } }),
    },
    storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null }), createSignedUrls: () => Promise.resolve({ data: [] }) }) },
    rpc: () => Promise.resolve({ data: null, error: null }),
    channel: () => ({ on() { return this }, subscribe() { return this } }),
    removeChannel: () => {},
    from: table => {
      const q = { table, op: 'select', filters: [], payload: null }
      const api = {
        select: () => api, order: () => api, limit: () => api,
        eq: (k, v) => { q.filters.push(['eq', k, v]); return api },
        is: (k, v) => { q.filters.push(['is', k, v]); return api },
        in: (k, v) => { q.filters.push(['in', k, v]); return api },
        update: p => { q.op = 'update'; q.payload = p; return api },
        insert: p => { q.op = 'insert'; q.payload = p; return api },
        single: () => api.result(true), maybeSingle: () => api.result(true),
        result: one => {
          mockCalls.push(q)
          if (table === 'attendance' && q.op === 'insert') {
            return Promise.resolve({ data: { id: 'added-' + q.payload.child_id, ...q.payload }, error: null })
          }
          if (table === 'attendance' && q.op === 'update') {
            const ids = (q.filters.find(f => f[0] === 'in') || [])[2] || [(q.filters.find(f => f[1] === 'id') || [])[2]]
            const rows = mockAttendance.filter(a => ids.includes(a.id)).map(a => ({ ...a, ...q.payload }))
            return Promise.resolve({ data: one ? rows[0] : rows, error: null })
          }
          if (table === 'sessions' && q.op === 'update') return Promise.resolve({ data: { ...mockSession, ...q.payload }, error: null })
          if (table === 'sessions') return Promise.resolve({ data: mockSession, error: null })
          if (table === 'attendance') return Promise.resolve({ data: mockAttendance, error: null })
          return Promise.resolve({ data: one ? null : [], error: null })
        },
        then: (res, rej) => api.result(false).then(res, rej),
      }
      return api
    },
  },
}))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('../../hooks/useOrgSettings', () => ({ useOrgSettings: () => ({ groups: [] }) }))

const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)

function renderPanel(role = 'volunteer', org = { id: 'o1' }, people = children) {
  return render(
    <LiveSessionPanel sessions={[mockSession]} childList={people} attendance={mockAttendance}
      primary="#123456" secondary="#654321" orgId="o1" org={org} authUserId="u1" userRole={role}
      reflections={[]} onNavigate={() => {}} getLiveSessionStats={() => ({})} />
  )
}

beforeEach(() => {
  mockCalls.length = 0
  mockSession = { id: 's1', org_id: 'o1', title: 'Tomorrow club', session_date: tomorrow, start_time: '18:00', end_time: '20:00', opened_at: null, closed_at: null }
  mockAttendance = children.map((c, i) => ({ id: `a${i + 1}`, org_id: 'o1', session_id: 's1', child_id: c.id, status: 'expected' }))
})

test('the register is open for sign-ins a day before the session starts', () => {
  renderPanel()
  expect(screen.getByText(/Register is open\. Signing the first person in starts the session/)).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(3)
  expect(screen.queryByText(/Open register early/)).not.toBeInTheDocument()
  expect(screen.queryByText(/opens 30 minutes before/)).not.toBeInTheDocument()
  // Volunteers do not get a Start button (the database refuses them).
  expect(screen.queryByRole('button', { name: /Start session/ })).not.toBeInTheDocument()
})

test('the first sign-in starts the session; a volunteer only reads back what the database did', async () => {
  mockSession = { ...mockSession }
  renderPanel('volunteer')
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0])
  expect(await screen.findByText('LIVE SESSION')).toBeInTheDocument()
  const att = mockCalls.find(c => c.table === 'attendance' && c.op === 'update')
  expect(att.payload).toMatchObject({ status: 'signed_in', signed_in_by: 'u1' })
  expect(mockCalls.some(c => c.table === 'sessions' && c.op === 'update')).toBe(false)
  expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
})

test('staff starting by first sign-in write opened_at, guarded against restarting', async () => {
  renderPanel('staff')
  expect(screen.getByRole('button', { name: /Start session/ })).toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[1])
  await screen.findByText('LIVE SESSION')
  const start = mockCalls.find(c => c.table === 'sessions' && c.op === 'update')
  expect(start.payload).toMatchObject({ opened_by: 'u1' })
  expect(start.filters).toEqual(expect.arrayContaining([['is', 'opened_at', null], ['is', 'closed_at', null]]))
})

test('Undo puts the person back to expected', async () => {
  renderPanel('staff')
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0])
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => {
    const ups = mockCalls.filter(c => c.table === 'attendance' && c.op === 'update')
    expect(ups[ups.length - 1].payload).toMatchObject({ status: 'expected', signed_in_at: null })
  })
})

test('typing a name and pressing Enter signs that person in', async () => {
  renderPanel('staff')
  const box = screen.getByRole('combobox', { name: /Find someone/ })
  fireEvent.change(box, { target: { value: 'ben' } })
  expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(1)
  await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }) })
  const att = mockCalls.find(c => c.table === 'attendance' && c.op === 'update')
  expect(att.filters).toEqual(expect.arrayContaining([['eq', 'id', 'a2']]))
  // Same input, still there: starting the session did not remount the list.
  await waitFor(() => expect(box).toHaveValue(''))
  expect(box.isConnected).toBe(true)
})

test('several people can be signed in with one save', async () => {
  renderPanel('staff')
  fireEvent.click(screen.getByRole('button', { name: 'Sign in several at once' }))
  fireEvent.click(screen.getByRole('button', { name: 'All 3' }))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Sign in 3 selected/ })) })
  const bulk = mockCalls.filter(c => c.table === 'attendance' && c.op === 'update')
  expect(bulk).toHaveLength(1)
  expect(bulk[0].filters).toEqual(expect.arrayContaining([['in', 'id', ['a1', 'a2', 'a3']], ['eq', 'session_id', 's1']]))
  expect(await screen.findByText(/3 signed in at/)).toBeInTheDocument()
})

test('a failed save says so and does not claim a sign-in', async () => {
  renderPanel('staff')
  const { supabase } = require('../../lib/supabase')
  const realFrom = supabase.from
  supabase.from = table => {
    const api = realFrom(table)
    if (table === 'attendance') api.single = () => Promise.resolve({ data: null, error: { message: 'boom' } })
    return api
  }
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0])
  expect(await screen.findByText(/Could not save/)).toBeInTheDocument()
  expect(screen.queryByText(/signed in at/)).not.toBeInTheDocument()
  expect(screen.queryByText('LIVE SESSION')).not.toBeInTheDocument()
  supabase.from = realFrom
})

test.each(['click', 'enter'])('starts a walk-in from the register search by %s', method => {
  renderPanel()
  const search = screen.getByRole('combobox', { name: 'Find someone to sign in or out' })
  fireEvent.change(search, { target: { value: 'Alex Van Dyke' } })
  if (method === 'enter') fireEvent.keyDown(search, { key: 'Enter' })
  else fireEvent.click(screen.getByRole('button', { name: /Add walk-in for/ }))
  expect(screen.getByPlaceholderText('Search by name...')).toHaveValue('Alex Van Dyke')
  expect(screen.getByPlaceholderText('First name *')).toHaveValue('Alex')
  expect(screen.getByPlaceholderText('Last name')).toHaveValue('Van Dyke')
  expect(screen.getByRole('button', { name: 'Create & Sign In' })).toBeDisabled()
})

test('opening an empty register shows existing people who can be signed in as walk-ins', async () => {
  mockAttendance = []
  renderPanel('staff')
  const box = screen.getByRole('combobox')
  fireEvent.focus(box)
  const list = screen.getByRole('listbox', { name: 'Matching people' })
  expect(box).toHaveAttribute('aria-controls', list.id)
  expect(within(list).getAllByRole('option')).toHaveLength(3)
  fireEvent.click(within(list).getByRole('option', { name: /Cal Ng.*Not on register.*Add & sign in/ }))
  await screen.findByText('LIVE SESSION')
  expect(mockCalls.filter(c => c.table === 'attendance' && c.op === 'insert')).toHaveLength(1)
  expect(mockCalls.find(c => c.table === 'attendance' && c.op === 'insert').payload)
    .toMatchObject({ org_id: 'o1', session_id: 's1', child_id: 'c3', status: 'signed_in' })
  expect(mockCalls.some(c => c.table === 'children' && c.op === 'insert')).toBe(false)
  fireEvent.click(box)
  expect(screen.getByRole('option', { name: /Cal Ng.*Signed in.*Sign out/ })).toBeInTheDocument()
  expect(screen.getAllByRole('option', { name: /Cal Ng/ })).toHaveLength(1)
})

test('duplicate names require a choice and keyboard selection acts on the chosen profile', async () => {
  const otherBen = { id: 'other-ben', first_name: 'Ben', last_name: 'Okri', group_name: 'Swimmers' }
  renderPanel('staff', { id: 'o1' }, [...children, otherBen])
  const box = screen.getByRole('combobox')
  fireEvent.change(box, { target: { value: 'Ben Okri' } })
  const [onRegister, walkIn] = screen.getAllByRole('option')
  expect(onRegister).toHaveTextContent('Expected')
  expect(walkIn).toHaveTextContent('Swimmers')
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(mockCalls.some(c => c.op !== 'select')).toBe(false)
  fireEvent.keyDown(box, { key: 'ArrowDown' })
  expect(box).toHaveAttribute('aria-activedescendant', onRegister.id)
  fireEvent.keyDown(box, { key: 'ArrowDown' })
  expect(box).toHaveAttribute('aria-activedescendant', walkIn.id)
  await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }) })
  expect(mockCalls.find(c => c.table === 'attendance' && c.op === 'insert').payload.child_id).toBe(otherBen.id)
  expect(mockCalls.some(c => c.table === 'attendance' && c.op === 'update')).toBe(false)
})

test('choosing a signed-in person opens their collection form', () => {
  mockAttendance[0].status = 'signed_in'
  renderPanel()
  fireEvent.focus(screen.getByRole('combobox'))
  fireEvent.click(screen.getByRole('option', { name: /Ada Lovelace.*Signed in.*Sign out/ }))
  expect(screen.getByText('Who is Ada leaving with?')).toBeInTheDocument()
  expect(mockCalls.some(c => c.op !== 'select')).toBe(false)
})

test('closed register suggestions are read-only and limited to the roster', () => {
  mockSession.closed_at = '2026-12-02T12:00:00Z'
  mockAttendance = [mockAttendance[0]]
  renderPanel()
  fireEvent.click(screen.getByRole('button', { name: /View session summary/ }))
  const box = screen.getByRole('combobox')
  fireEvent.focus(box)
  expect(screen.getAllByRole('option')).toHaveLength(1)
  fireEvent.click(screen.getByRole('option', { name: /Ada Lovelace.*View/ }))
  expect(box).toHaveValue('Ada Lovelace')
  expect(box).toHaveAttribute('aria-expanded', 'false')
  expect(mockCalls.some(c => c.op !== 'select')).toBe(false)
})
