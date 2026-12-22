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
let mockRequests = []
let mockPeople
let mockTeam
let mockReadError
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: () => Promise.resolve({ data: { session: null } }),
      getUser: () => Promise.resolve({ data: { user: null } }),
    },
    storage: { from: () => ({ list: async () => ({ data: [] }), createSignedUrl: () => Promise.resolve({ data: null }), createSignedUrls: () => Promise.resolve({ data: [] }) }) },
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
          if (table === 'children' && q.op === 'insert') return Promise.resolve({ data: { id: 'new-child', ...q.payload }, error: null })
          if (table === 'attendance' && q.op === 'insert' && Array.isArray(q.payload)) {
            return Promise.resolve({ data: q.payload.map(r => ({ id: 'added-' + r.child_id, ...r })), error: null })
          }
          if (table === 'attendance' && q.op === 'insert') {
            return Promise.resolve({ data: { id: 'added-' + q.payload.child_id, ...q.payload }, error: null })
          }
          if (table === 'session_staff') return Promise.resolve({ data: mockTeam })
          if (table === 'children') {
            const ids = q.filters.find(f => f[0] === 'in')?.[2]
            return Promise.resolve({ data: mockPeople.filter(person => !ids || ids.includes(person.id)) })
          }
          if (table === 'attendance' && q.op === 'update') {
            const ids = (q.filters.find(f => f[0] === 'in') || [])[2] || [(q.filters.find(f => f[1] === 'id') || [])[2]]
            const rows = mockAttendance.filter(a => ids.includes(a.id) && q.filters.every(([op, field, value]) =>
              op === 'in' || (a[field] ?? null) === value)).map(a => ({ ...a, ...q.payload }))
            mockAttendance = mockAttendance.map(a => rows.find(saved => saved.id === a.id) || a)
            return Promise.resolve({ data: one ? rows[0] : rows, error: null })
          }
          if (table === 'sessions' && q.op === 'update') return Promise.resolve({ data: { ...mockSession, ...q.payload }, error: null })
          if (table === 'sessions') return Promise.resolve({ data: mockSession, error: null })
          if (table === 'attendance') {
            const matching = mockAttendance.filter(a => q.filters.every(([, field, value]) => a[field] === value))
            return Promise.resolve({ data: mockReadError ? null : matching, error: mockReadError })
          }
          if (table === 'child_registration_requests' && q.op === 'select') return Promise.resolve({ data: mockRequests, error: null })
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
  mockPeople = children
  mockTeam = []
  mockReadError = null
  localStorage.clear()
  mockRequests = []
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
  // No Start button for anyone: the first sign-in starts the session.
  expect(screen.queryByRole('button', { name: /Start session/ })).not.toBeInTheDocument()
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

test.each(['click', 'enter'])('a walk-in typed into the search is added and signed in in one step (%s)', async method => {
  renderPanel()
  const search = screen.getByRole('combobox', { name: 'Find someone to sign in or out' })
  fireEvent.change(search, { target: { value: 'Alex Van Dyke' } })
  await act(async () => {
    if (method === 'enter') fireEvent.keyDown(search, { key: 'Enter' })
    else fireEvent.click(screen.getByRole('button', { name: /Add “Alex Van Dyke” as a walk-in/ }))
  })
  const child = mockCalls.find(c => c.table === 'children' && c.op === 'insert')
  expect(child.payload).toEqual({ org_id: 'o1', first_name: 'Alex', last_name: 'Van Dyke', emergency_contact_name: null, emergency_contact_phone: null, is_walk_in: true, profile_incomplete: true, active: true })
  await waitFor(() => expect(mockCalls.some(c => c.table === 'attendance' && c.op === 'insert')).toBe(true))
  expect(mockCalls.find(c => c.table === 'attendance' && c.op === 'insert').payload)
    .toMatchObject({ org_id: 'o1', session_id: 's1', status: 'signed_in', signed_in_by: 'u1' })
  expect(await screen.findByText(/Alex added as a walk-in and signed in/)).toBeInTheDocument()
  // On the list straight away, with a way to add their details later.
  fireEvent.click(screen.getByRole('tab', { name: /Signed in/ }))
  await waitFor(() => expect(search).toHaveValue(''))
  expect(screen.getByText(/Alex Van Dyke/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add their details' })).toBeInTheDocument()
})

test('Enter on a name that matches someone on file does not make a duplicate', () => {
  mockAttendance = [mockAttendance[0]]
  renderPanel('staff')
  const box = screen.getByRole('combobox')
  fireEvent.change(box, { target: { value: 'Benjamin' } })
  fireEvent.change(box, { target: { value: 'Ben' } })
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(mockCalls.some(c => c.table === 'children' && c.op === 'insert')).toBe(false)
})

test('the Walk-in button opens a one-line form: name, Add, signed in', async () => {
  renderPanel('staff')
  fireEvent.click(screen.getByRole('button', { name: '+ Walk-in' }))
  const name = screen.getByLabelText('Walk-in')
  expect(name).toHaveFocus()
  fireEvent.change(name, { target: { value: 'Zara Khan' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
  expect(mockCalls.find(c => c.table === 'children' && c.op === 'insert').payload).toMatchObject({ first_name: 'Zara', last_name: 'Khan', is_walk_in: true })
  await waitFor(() => expect(name).toHaveValue(''))
  // Stays open for the next arrival.
  expect(screen.getByLabelText('Walk-in')).toBeInTheDocument()
})

test('a walk-in whose name is already on file is signed in on that record', async () => {
  mockAttendance = [mockAttendance[0], mockAttendance[1]]
  renderPanel('staff')
  fireEvent.click(screen.getByRole('button', { name: '+ Walk-in' }))
  const name = screen.getByLabelText('Walk-in')
  fireEvent.change(name, { target: { value: 'cal ng' } })
  expect(screen.getByRole('button', { name: /Cal Ng.*Sign in/ })).toBeInTheDocument()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })) })
  expect(mockCalls.some(c => c.table === 'children' && c.op === 'insert')).toBe(false)
  expect(mockCalls.find(c => c.table === 'attendance' && c.op === 'insert').payload).toMatchObject({ child_id: 'c3', status: 'signed_in' })
})

test('an empty register offers Walk-in and adding the people expected', () => {
  mockAttendance = []
  renderPanel('staff')
  expect(screen.getByText('Nobody on this register yet')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '+ Add young people' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '+ Walk-in' })).toBeInTheDocument()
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

test('a re-render with the same session does not undo the start the first sign-in made', async () => {
  const props = { childList: children, primary: '#123456', secondary: '#654321', orgId: 'o1', org: { id: 'o1' }, authUserId: 'u1', userRole: 'staff', reflections: [], onNavigate: () => {}, getLiveSessionStats: () => ({}) }
  const { rerender } = render(<LiveSessionPanel sessions={[mockSession]} attendance={mockAttendance} {...props} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0])
  await screen.findByText('LIVE SESSION')
  rerender(<LiveSessionPanel sessions={[mockSession]} attendance={mockAttendance} {...props} />)
  expect(screen.getByText('LIVE SESSION')).toBeInTheDocument()
})

test('Add young people opens its own page and adds the chosen people as expected', async () => {
  mockAttendance = []
  const others = [...children, { id: 'c4', first_name: 'Dee', last_name: 'Ray' }]
  renderPanel('staff', { id: 'o1' }, others)
  fireEvent.click(screen.getByRole('button', { name: '+ Add young people' }))
  const page = screen.getByRole('dialog', { name: 'Add young people' })
  expect(within(page).getByText('4 not on this register')).toBeInTheDocument()
  fireEvent.change(within(page).getByRole('searchbox'), { target: { value: 'ben' } })
  fireEvent.click(within(page).getByRole('checkbox'))
  fireEvent.change(within(page).getByRole('searchbox'), { target: { value: '' } })
  fireEvent.click(within(page).getByLabelText(/Dee Ray/))
  await act(async () => { fireEvent.click(within(page).getByRole('button', { name: 'Add 2 to the register' })) })
  const ins = mockCalls.find(c => c.table === 'attendance' && c.op === 'insert')
  expect(ins.payload).toEqual([
    { org_id: 'o1', session_id: 's1', child_id: 'c2', status: 'expected' },
    { org_id: 'o1', session_id: 's1', child_id: 'c4', status: 'expected' },
  ])
  expect(screen.queryByRole('dialog', { name: 'Add young people' })).not.toBeInTheDocument()
  expect(await screen.findByText('2 added to the register')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(2)
  // Nothing about the session changed: it starts with the first sign-in.
  expect(mockCalls.some(c => c.table === 'sessions' && c.op === 'update')).toBe(false)
})

test('a past register with no live start offers paper entry above the live controls', async () => {
  mockSession = { ...mockSession, session_date: '2020-07-03' }
  renderPanel('staff')
  expect(screen.queryByText(/due to start now/)).not.toBeInTheDocument()
  expect(screen.getByText(/OVERRUN · STILL OPEN/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Enter from paper/ }))
  expect(await screen.findByRole('dialog', { name: /Type up a paper register/ })).toHaveTextContent('3 Jul 2020')
})

// Brand colours with the branding package, a plain white panel without.
test('an org with the branding package gets a register in its own colours', async () => {
  const { container } = renderPanel('volunteer', { id: 'o1', branding_enabled: true, primary_color: '#7C3AED' })
  const root = container.querySelector('[data-register-branded]')
  expect(root.getAttribute('data-register-branded')).toBe('true')
  expect(root.style.getPropertyValue('--rg-bg')).toMatch(/^linear-gradient\(160deg, #/)
  expect(root.style.getPropertyValue('--rg-text')).toBe('#fff')
  // Same register underneath: signing in still writes the attendance row.
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0])
  await waitFor(() => expect(mockCalls.some(c => c.table === 'attendance' && c.op === 'update')).toBe(true))
})

test('without the branding package the register is a white panel on the app tokens', () => {
  const { container } = renderPanel('volunteer', { id: 'o1', branding_enabled: false, primary_color: '#7C3AED' })
  const root = container.querySelector('[data-register-branded]')
  expect(root.getAttribute('data-register-branded')).toBe('false')
  expect(root.style.getPropertyValue('--rg-bg')).toBe('var(--surface)')
  expect(root.style.getPropertyValue('--rg-text')).toBe('var(--text)')
  // The brand colour is not painted anywhere in the register.
  expect(container.innerHTML.toLowerCase()).not.toContain('7c3aed')
  expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(3)
})

test('the live register opens the general sign-up code separately from Invite and keeps attendance intact', () => {
  mockSession.opened_at = new Date().toISOString()
  renderPanel('staff', { id: 'o1', slug: 'club', name: 'Club' })
  const trigger = screen.getByRole('button', { name: 'Sign-up QR code' })
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: 'Sign-up QR code' })
  expect(within(dialog).getByText(window.location.host + '/register-child/club')).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Invite to sign up' })).not.toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(trigger).toHaveFocus()
  expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(3)
  expect(screen.getByRole('button', { name: /Invite/ })).toBeInTheDocument()
  expect(mockCalls.filter(call => call.op !== 'select')).toEqual([])
})

test('Invite sits beside ••• and opens the sign-up invite for this session', async () => {
  renderPanel('staff', { id: 'o1', slug: 'club', name: 'Club' })
  fireEvent.click(screen.getByRole('button', { name: /Invite/ }))
  expect(screen.getByRole('dialog', { name: 'Invite to sign up' })).toHaveTextContent('Tomorrow club')
  fireEvent.click(screen.getByRole('tab', { name: 'Text or WhatsApp' }))
  expect(decodeURIComponent(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href'))).toContain('/register-child/club')
  fireEvent.click(screen.getByRole('button', { name: 'Close invite' }))
  expect(screen.queryByRole('dialog', { name: 'Invite to sign up' })).not.toBeInTheDocument()
})

test('an empty register offers Walk-in and Add, with Invite only once at the top', () => {
  mockAttendance = []
  renderPanel('staff', { id: 'o1', slug: 'club', name: 'Club' })
  expect(screen.getByRole('button', { name: '+ Walk-in' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: /invite/i })).toHaveLength(1)
  expect(screen.getByRole('button', { name: '+ Add young people' })).toBeInTheDocument()
  // No counts to show yet.
  expect(screen.queryByRole('tablist', { name: 'Register lists' })).not.toBeInTheDocument()
})

test('a closed register, or an org with no public link, has no Invite or sign-up QR', () => {
  mockSession = { ...mockSession, opened_at: '2026-01-01T10:00:00Z', closed_at: '2026-01-01T12:00:00Z' }
  const { unmount } = renderPanel('staff', { id: 'o1', slug: 'club' })
  expect(screen.queryByRole('button', { name: 'Sign-up QR code' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^.?\s*Invite$/ })).not.toBeInTheDocument()
  unmount()
  mockSession = { ...mockSession, closed_at: null }
  renderPanel('staff', { id: 'o1' })
  expect(screen.queryByRole('button', { name: 'Sign-up QR code' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^.?\s*Invite$/ })).not.toBeInTheDocument()
})

test('people who signed up from the invite can be approved at the door and join the register', async () => {
  mockRequests = [{ id: 'r1', org_id: 'o1', session_id: 's1', status: 'pending', first_name: 'Dee', last_name: 'Fox', parent_name: 'Pat Fox' }]
  renderPanel('staff', { id: 'o1', slug: 'club' })
  const strip = await screen.findByRole('region', { name: 'Signed up from your invite' })
  expect(strip).toHaveTextContent('1 signed up from your invite')
  expect(strip).toHaveTextContent('Parent: Pat Fox')
  await act(async () => { fireEvent.click(within(strip).getByRole('button', { name: 'Approve Dee' })) })
  expect(await screen.findByText('Dee approved and added to the register')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Signed up from your invite' })).not.toBeInTheDocument()
  const added = mockCalls.find(c => c.table === 'attendance' && c.op === 'insert')
  expect(added.payload).toEqual({ org_id: 'o1', session_id: 's1', child_id: 'new-child', status: 'expected' })
  expect(screen.getByRole('tab', { name: /To arrive/ })).toHaveTextContent('4')
  expect(screen.getByText(/Dee Fox/)).toBeInTheDocument()
})

test('a volunteer sees invite sign-ups but cannot approve them', async () => {
  mockRequests = [{ id: 'r1', org_id: 'o1', session_id: 's1', status: 'pending', first_name: 'Dee' }]
  renderPanel('volunteer', { id: 'o1', slug: 'club' })
  const strip = await screen.findByRole('region', { name: 'Signed up from your invite' })
  expect(strip).toHaveTextContent('waiting for staff to approve')
  expect(within(strip).queryByRole('button')).not.toBeInTheDocument()
})

test('notes and close sit quietly at the foot of the register', async () => {
  renderPanel('staff', { id: 'o1', slug: 'club' })
  expect(screen.getByRole('button', { name: /Notes \(0\)/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Close register/ })).toBeInTheDocument()
})

test('a second device cannot overwrite a later arrival or departure with a stale mark or Undo', async () => {
  const org = { id: 'o1', collection_recording_required: false }
  mockSession.opened_at = '2026-12-22T10:00:00Z'
  renderPanel('staff', org)
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0])
  const undo = await screen.findByRole('button', { name: 'Undo' })
  const first = mockCalls.find(q => q.op === 'update')
  expect(first.filters).toEqual(expect.arrayContaining([
    ['eq', 'org_id', 'o1'], ['eq', 'session_id', 's1'], ['eq', 'child_id', 'c1'], ['eq', 'status', 'expected'],
  ]))
  mockAttendance[0] = { ...mockAttendance[0], status: 'signed_out', signed_out_by: 'u2' }
  fireEvent.click(undo)
  expect(await screen.findByText(/changed on another device/)).toBeInTheDocument()
  expect(mockAttendance[0]).toMatchObject({ status: 'signed_out', signed_out_by: 'u2' })
  await waitFor(() => expect(screen.getByRole('tab', { name: /Signed out/ })).toHaveTextContent('1'), { timeout: 3000 })
  expect(mockCalls.filter(q => q.op === 'update')[1].filters)
    .toContainEqual(['eq', 'signed_in_at', first.payload.signed_in_at])
})

test('refresh picks up remote walk-ins and team attendance, and freezes a closed register', async () => {
  jest.useFakeTimers()
  try {
    renderPanel('staff')
    await act(async () => {})
    mockPeople = children.concat({ id: 'c4', first_name: 'New', last_name: 'Arrival' })
    mockAttendance = mockAttendance.concat({ id: 'a4', org_id: 'o1', session_id: 's1', child_id: 'c4', status: 'signed_in' })
    mockTeam = [{ id: 't1', org_id: 'o1', session_id: 's1', user_id: 'u2', signed_in_at: '2026-12-22T12:00:00Z' }]
    await act(async () => jest.advanceTimersByTime(5000))
    expect(screen.getByRole('tab', { name: /Signed in/ })).toHaveTextContent('1')
    expect(screen.getByRole('button', { name: /Team 1\/1 in/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Signed in/ }))
    expect(screen.getByText('New Arrival')).toBeInTheDocument()
    expect(mockCalls.find(q => q.table === 'children').filters).toEqual([['eq','org_id','o1'],['in','id',['c4']]])
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(screen.getByText('Who is New leaving with?')).toBeInTheDocument()
    mockSession = { ...mockSession, closed_at: '2026-12-22T12:35:00Z' }
    await act(async () => jest.advanceTimersByTime(5000))
    expect(screen.queryByText('Who is New leaving with?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    expect(mockCalls.some(q => q.op !== 'select')).toBe(false)
  } finally { jest.useRealTimers() }
})

test('a failed read keeps the last list and a retry restores actions', async () => {
  jest.useFakeTimers()
  try {
    renderPanel('staff')
    mockReadError = { message: 'offline' }
    await act(async () => jest.advanceTimersByTime(5000))
    expect(screen.getByText(/Updates paused/)).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
    mockReadError = null
    fireEvent.click(screen.getByRole('button', { name: 'Retry register sync' }))
    await act(async () => jest.advanceTimersByTime(1600))
    expect(screen.getAllByRole('button', { name: 'Sign in' })).toHaveLength(3)
  } finally { jest.useRealTimers() }
})

test('a kiosk shares the register without exposing collection details, absence or Undo', async () => {
  localStorage.setItem('ls_kiosk_pin_o1', '4321')
  renderPanel('staff', { id: 'o1' }, children.map(c => ({ ...c, collection_contacts: [{ name: 'Private contact' }] })))
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('button', { name: 'Kiosk mode' }))
  const kiosk = within(screen.getByRole('dialog', { name: 'Self-service register' }))
  const search = kiosk.getByLabelText('Find your name')
  expect(kiosk.queryByText('Ada Lovelace')).not.toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'Ada' } })
  await act(async () => { fireEvent.click(kiosk.getByRole('button', { name: 'Sign in' })) })
  expect(search).toHaveValue('')
  expect(kiosk.getByText('1 on site')).toBeInTheDocument()
  expect(kiosk.queryByText('Undo')).not.toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'Ada' } })
  expect(kiosk.getByText('Ask staff to sign you out')).toBeInTheDocument()
  expect(kiosk.queryByText('Private contact')).not.toBeInTheDocument()
  expect(kiosk.queryByText('Absent')).not.toBeInTheDocument()
  expect(mockCalls.filter(q => q.table === 'attendance' && q.op === 'update')).toHaveLength(1)
})

test('a restricted departure cannot be included in one-tap or bulk sign-outs', async () => {
  mockAttendance.forEach(a => { a.status = 'signed_in' })
  const restricted = { ...children[0], collection_restricted: true, collection_restriction_note: 'Ask the lead' }
  renderPanel('staff', { id: 'o1', collection_recording_required: false }, [restricted, ...children.slice(1)])
  fireEvent.click(screen.getByRole('tab', { name: /Signed in/ }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0])
  expect(screen.getByRole('alert')).toHaveTextContent('Ask the lead')
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sign out several at once' }))
  expect(screen.getByRole('button', { name: 'All 2' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Select Ada Lovelace')).not.toBeInTheDocument()
  expect(mockCalls.some(q => q.op === 'update')).toBe(false)
})

test('hidden registers pause and a wake-up checks only their own organisation and session', async () => {
  jest.useFakeTimers()
  const state = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const original = window.BroadcastChannel
  const channel = { close: jest.fn(), postMessage: jest.fn() }
  window.BroadcastChannel = jest.fn(() => channel)
  const reads = () => mockCalls.filter(call => call.table === 'attendance' && call.op === 'select')
  try {
    const panel = renderPanel('staff')
    expect(window.BroadcastChannel).toHaveBeenCalledWith('register:o1:s1')
    await act(async () => {
      jest.advanceTimersByTime(12000)
      channel.onmessage({ data: 'refresh' })
    })
    expect(reads()).toHaveLength(0)
    state.mockReturnValue('visible')
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(reads()).toHaveLength(1)
    expect(reads()[0].filters).toEqual([['eq', 'org_id', 'o1'], ['eq', 'session_id', 's1']])
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0]) })
    expect(channel.postMessage.mock.calls).toEqual([['refresh']])
    await act(async () => {
      channel.onmessage({ data: 'refresh' })
      channel.onmessage({ data: 'refresh' })
      jest.advanceTimersByTime(1600)
    })
    expect(reads()).toHaveLength(2)
    panel.unmount()
    expect(channel.close).toHaveBeenCalledTimes(1)
    await act(async () => { jest.advanceTimersByTime(10000) })
    expect(reads()).toHaveLength(2)
  } finally {
    state.mockRestore()
    window.BroadcastChannel = original
    jest.useRealTimers()
  }
})

test('a kiosk offers one-tap sign-out only for permitted departures', async () => {
  localStorage.setItem('ls_kiosk_pin_o1', '4321')
  mockAttendance.forEach(a => { a.status = 'signed_in' })
  const people = [{ ...children[0], collection_restricted: true }, ...children.slice(1)]
  renderPanel('staff', { id: 'o1', collection_recording_required: false }, people)
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  fireEvent.click(screen.getByRole('button', { name: 'Kiosk mode' }))
  const kiosk = within(screen.getByRole('dialog', { name: 'Self-service register' }))
  const search = kiosk.getByLabelText('Find your name')
  fireEvent.change(search, { target: { value: 'Ada' } })
  expect(kiosk.getByText('Ask staff to sign you out')).toBeInTheDocument()
  expect(kiosk.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'Ben' } })
  await act(async () => { fireEvent.click(kiosk.getByRole('button', { name: 'Sign out' })) })
  expect(search).toHaveValue('')
  expect(kiosk.getByText('2 on site')).toBeInTheDocument()
  expect(mockAttendance[1]).toMatchObject({ status: 'signed_out', signed_out_by: 'u1' })
})
