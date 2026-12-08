import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { SessionPeopleSheet, PeopleStrip } from './SessionPeople'

// A small in-memory database: enough filtering for the sheet's queries, and
// writes that stick, so a test sees what the next read would.
const mockDb = {}
const mockWrites = []
const mockFail = { insert: null, update: null }
jest.mock('../../lib/supabase', () => {
  const run = (table, state) => {
    const pass = r => state.filters.every(f => f(r))
    if (state.op === 'insert') {
      if (mockFail.insert) return { data: null, error: mockFail.insert }
      const rows = state.rows.map((r, i) => ({ id: `${table}-new-${mockDb[table].length + i}`, ...r }))
      mockDb[table].push(...rows); mockWrites.push([table, 'insert', state.rows]); return { data: rows, error: null }
    }
    if (state.op === 'update') {
      if (mockFail.update) return { data: null, error: mockFail.update }
      const hit = mockDb[table].filter(pass); hit.forEach(r => Object.assign(r, state.rows)); mockWrites.push([table, 'update', state.rows, hit.map(r => r.id)]); return { data: hit, error: null }
    }
    if (state.op === 'delete') {
      const gone = mockDb[table].filter(pass)
      mockDb[table] = mockDb[table].filter(r => !pass(r)); mockWrites.push([table, 'delete', gone.map(r => r.id)]); return { data: gone, error: null }
    }
    return { data: mockDb[table].filter(pass), error: null }
  }
  const from = table => {
    const state = { filters: [], op: 'select' }
    const q = {
      select: () => q, order: () => q,
      eq: (k, v) => { state.filters.push(r => r[k] === v); return q },
      in: (k, v) => { state.filters.push(r => v.includes(r[k])); return q },
      is: (k, v) => { state.filters.push(r => (r[k] ?? null) === v); return q },
      or: () => { state.filters.push(r => !r.status || r.status === 'expected'); return q },
      insert: rows => { state.op = 'insert'; state.rows = rows; return q },
      delete: () => { state.op = 'delete'; return q },
      update: rows => { state.op = 'update'; state.rows = rows; return q },
      then: (res, rej) => Promise.resolve(run(table, state)).then(res, rej),
    }
    return q
  }
  const rpc = name => Promise.resolve(name === 'session_assignable_staff'
    ? { data: [{ user_id: 'lead', full_name: 'Sam Taylor', job_title: 'Session lead', is_active: true }, { user_id: 's2', full_name: 'Aisha Rahman', job_title: 'Youth worker', is_active: true }, { user_id: null, full_name: 'No Login', is_active: true }], error: null }
    : { data: null, error: null })
  return { supabase: { from, rpc, auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'tok' } } }) } } }
})
jest.mock('../../context/ModuleAccessContext', () => ({ useModuleAccess: () => ({ levels: null }) }))

const org = { id: 'o1' }
const session = { id: 's1', org_id: 'o1', title: 'After-School Football', session_date: '2026-12-08', start_time: '16:00:00', end_time: '17:30:00', lead_staff_id: 'lead', volunteer_limit: 2 }
const access = { team: true, young: true }

let posts
beforeEach(() => {
  posts = []
  global.fetch = jest.fn((url, init) => { posts.push([url, JSON.parse(init.body)]); return Promise.resolve({ ok: true }) })
  mockWrites.length = 0
  mockFail.insert = null
  mockFail.update = null
  mockDb.sessions = [{ id: 's1', org_id: 'o1', allow_walk_ins: false }]
  mockDb.children = [
    { id: 'c1', org_id: 'o1', first_name: 'Mia', last_name: 'Ogundimu', group_name: 'Scouts', active: true },
    { id: 'c2', org_id: 'o1', first_name: 'Kai', last_name: 'Nakamura', group_name: 'Scouts', active: true },
    { id: 'c3', org_id: 'o1', first_name: 'Tom', last_name: 'Reid', group_name: 'Scouts', active: true },
    { id: 'c4', org_id: 'o1', first_name: 'Amara', last_name: 'Diallo', group_name: null, active: true },
    { id: 'x9', org_id: 'o2', first_name: 'Other', last_name: 'Org', active: true },
  ]
  mockDb.attendance = [
    { id: 'a1', org_id: 'o1', session_id: 's1', child_id: 'c1', status: 'expected' },
    { id: 'a2', org_id: 'o1', session_id: 's1', child_id: 'c4', status: 'signed_in' },
  ]
  mockDb.session_staff = [
    { id: 't1', org_id: 'o1', session_id: 's1', user_id: 'lead', role: 'lead' },
    { id: 't2', org_id: 'o1', session_id: 's1', user_id: 'v1', role: 'volunteer' },
  ]
  mockDb.user_profiles = [
    { id: 'v1', org_id: 'o1', full_name: 'Priya Shah', role: 'volunteer', status: 'active' },
    { id: 'v2', org_id: 'o1', full_name: 'Jordan Lee', role: 'volunteer', status: 'active' },
    { id: 'v3', org_id: 'o1', full_name: 'Gone Away', role: 'volunteer', status: 'inactive' },
  ]
})

const open = (props = {}) => render(<SessionPeopleSheet org={org} session={session} access={access} onClose={jest.fn()} {...props} />)

test('shows who is booked, with records that must stay marked as such', async () => {
  open()
  expect(await screen.findByText('Mia Ogundimu')).toBeInTheDocument()
  expect(screen.getByText('Amara Diallo')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Remove Mia Ogundimu' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove Amara Diallo' })).toBeNull()
  expect(screen.getByText('On the register')).toBeInTheDocument()
  // Another organisation's child is never offered.
  expect(screen.queryByText('Other Org')).toBeNull()
})

test('removing an expected young person deletes only their row', async () => {
  const onChanged = jest.fn(), onClose = jest.fn()
  open({ onChanged, onClose })
  fireEvent.click(await screen.findByRole('button', { name: 'Remove Mia Ogundimu' }))
  await waitFor(() => expect(mockWrites).toContainEqual(['attendance', 'delete', ['a1']]))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Mia Ogundimu' })).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
  expect(onChanged).toHaveBeenCalledTimes(1)
  expect(onClose).toHaveBeenCalled()
})

test('a whole group goes on as expected, skipping who is already there', async () => {
  open()
  fireEvent.click(await screen.findByRole('button', { name: /All of Scouts · 2/ }))
  await waitFor(() => expect(mockWrites[0]).toEqual(['attendance', 'insert', [
    { org_id: 'o1', session_id: 's1', child_id: 'c2', status: 'expected' },
    { org_id: 'o1', session_id: 's1', child_id: 'c3', status: 'expected' },
  ]]))
})

test('staff are picked from assignable staff and go on as support; the lead stays', async () => {
  open({ kind: 'staff' })
  expect(await screen.findByText('Change on Edit')).toBeInTheDocument()
  expect(screen.queryByText('No Login')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: /Aisha Rahman/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 staff' }))
  await waitFor(() => expect(mockWrites[0]).toEqual(['session_staff', 'insert', [{ org_id: 'o1', session_id: 's1', user_id: 's2', role: 'support' }]]))
})

test('volunteers come from active volunteer accounts and go on as the portal books them', async () => {
  open({ kind: 'volunteers' })
  expect(await screen.findByText('Priya Shah')).toBeInTheDocument()
  expect(screen.queryByText('Gone Away')).toBeNull()
  expect(screen.getByText(/1 of 2 places/)).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Lee/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 volunteer' }))
  await waitFor(() => expect(mockWrites[0]).toEqual(['session_staff', 'insert', [{ org_id: 'o1', session_id: 's1', user_id: 'v2', role: 'volunteer' }]]))
})

test('a refused save says so and changes nothing', async () => {
  mockFail.insert = { message: 'new row violates row-level security policy' }
  open({ kind: 'volunteers' })
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Lee/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 volunteer' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('row-level security')
})

test('finished sessions and view-only access show people without changing them', async () => {
  const { unmount } = open({ past: true })
  expect(await screen.findByText('Mia Ogundimu')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull()
  expect(screen.getByText(/has finished/)).toBeInTheDocument()
  unmount()
  open({ access: { team: true, young: false } })
  expect(await screen.findByText('Mia Ogundimu')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /Volunteers/ }))
  expect(await screen.findByRole('button', { name: 'Remove Priya Shah' })).toBeInTheDocument()
})

test('the card strip opens the sheet at the kind tapped', () => {
  const onOpen = jest.fn()
  render(<PeopleStrip youngCount={3} staffNames={['Sam Taylor']} volunteerNames={['Priya Shah']} volunteerLimit={2} canEdit onOpen={onOpen} />)
  const strip = screen.getByRole('button', { name: /^1\/2 Volunteers/ })
  fireEvent.click(strip)
  expect(onOpen).toHaveBeenCalledWith('volunteers')
  fireEvent.click(screen.getByRole('button', { name: /^3 young people expected/ }))
  expect(onOpen).toHaveBeenCalledWith('young')
  expect(within(screen.getByRole('button', { name: /^1 Staff/ })).getByText('Staff')).toBeInTheDocument()
})

test('volunteers added are emailed and pushed, unless that is switched off', async () => {
  open({ kind: 'volunteers' })
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Lee/ }))
  expect(screen.getByRole('checkbox', { name: 'Email them and send a push notice' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 volunteer' }))
  expect(await screen.findByText(/emailed them with a push notice/)).toBeInTheDocument()
  expect(posts.map(p => p[0]).sort()).toEqual(['/api/send-form-email', '/api/send-volunteer-broadcast'])
  const push = posts.find(p => p[0] === '/api/send-form-email')[1]
  expect(push).toMatchObject({ type: 'push', event_type: 'STAFF_ADDED_TO_SESSION', target_user_ids: ['v2'], session_id: 's1' })
  const email = posts.find(p => p[0] === '/api/send-volunteer-broadcast')[1]
  expect(email).toMatchObject({ org_id: 'o1', channel: 'email', audience: { volunteer_ids: ['v2'] }, subject: "You've been added to After-School Football" })
})

test('switching the notice off sends nothing', async () => {
  open({ kind: 'volunteers' })
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Lee/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Email them and send a push notice' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 volunteer' }))
  await waitFor(() => expect(mockWrites).toHaveLength(1))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Jordan Lee' })).toBeInTheDocument())
  expect(posts).toEqual([])
})

test('a failed email is said plainly; the booking stays', async () => {
  global.fetch = jest.fn(url => Promise.resolve({ ok: url !== '/api/send-volunteer-broadcast' }))
  open({ kind: 'volunteers' })
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Lee/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 volunteer' }))
  expect(await screen.findByText(/email could not be sent/)).toBeInTheDocument()
  expect(mockDb.session_staff.some(r => r.user_id === 'v2')).toBe(true)
})

test('young people and staff are added without any notice', async () => {
  open({ kind: 'staff' })
  fireEvent.click(await screen.findByRole('button', { name: /Aisha Rahman/ }))
  expect(screen.queryByRole('checkbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 staff' }))
  await waitFor(() => expect(mockWrites).toHaveLength(1))
  expect(posts).toEqual([])
})

test('"This is a walk-in session" sets the session form\'s Walk-ins flag', async () => {
  const onChanged = jest.fn()
  open({ onChanged })
  const sw = await screen.findByRole('switch', { name: /This is a walk-in session/ })
  expect(sw).toHaveAttribute('aria-checked', 'false')
  fireEvent.click(sw)
  await waitFor(() => expect(mockWrites).toContainEqual(['sessions', 'update', { allow_walk_ins: true }, ['s1']]))
  expect(sw).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByText(/can turn up on the day/)).toBeInTheDocument()
  // The list is left alone.
  expect(mockDb.attendance).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
  expect(onChanged).toHaveBeenCalled()
})

test('a refused walk-in change flips back and says so', async () => {
  mockFail.update = { message: 'permission denied for table sessions' }
  open({ session: { ...session, allow_walk_ins: true } })
  const sw = await screen.findByRole('switch', { name: /This is a walk-in session/ })
  fireEvent.click(sw)
  expect(await screen.findByRole('alert')).toHaveTextContent('permission denied')
  expect(sw).toHaveAttribute('aria-checked', 'true')
})

test('without edit access a walk-in session is shown, not switchable', async () => {
  open({ session: { ...session, allow_walk_ins: true }, access: { team: false, young: false } })
  expect(await screen.findByText(/This is a walk-in session/)).toBeInTheDocument()
  expect(screen.queryByRole('switch')).toBeNull()
})
