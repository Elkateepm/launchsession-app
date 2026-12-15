import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { SessionPeopleSheet, PeopleStrip, sessionPhase } from './SessionPeople'

// A small in-memory database: enough filtering for the sheet's queries, and
// writes that stick, so a test sees what the next read would.
const mockDb = {}
const mockWrites = []
const mockFail = { insert: null, update: null, rpc: null }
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
      maybeSingle: () => Promise.resolve(run(table, state)).then(r => ({ ...r, data: (r.data || [])[0] || null })),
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
  const rpc = (name, args) => name === 'correct_session_headcount'
    ? Promise.resolve((() => {
      if (mockFail.rpc) return { data: null, error: mockFail.rpc }
      mockWrites.push(['rpc', name, args])
      const row = { session_id: args.p_session, org_id: 'o1', new_count: args.p_new, returning_count: args.p_returning, corrected_at: '2026-12-09T10:00:00Z' }
      mockDb.session_headcounts = [row]
      return { data: row, error: null }
    })())
    : name === 'save_paper_register'
    ? Promise.resolve(mockFail.rpc ? { data: null, error: mockFail.rpc } : (mockWrites.push(['rpc', name, args]), { data: { rows: args.p_entries.map(e => ({ child_id: e.child_id, status: e.status })) }, error: null }))
    : Promise.resolve(name === 'session_assignable_staff'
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
  mockFail.rpc = null
  mockDb.sessions = [{ id: 's1', org_id: 'o1', allow_walk_ins: false }]
  mockDb.session_headcounts = []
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

test('young people are added without any notice', async () => {
  open()
  fireEvent.click(await screen.findByRole('button', { name: /Kai Nakamura/ }))
  expect(screen.queryByRole('checkbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Add 1/ }))
  await waitFor(() => expect(mockWrites).toHaveLength(1))
  expect(posts).toEqual([])
})

test('staff added are pushed, with no volunteer email', async () => {
  open({ kind: 'staff' })
  fireEvent.click(await screen.findByRole('button', { name: /Aisha Rahman/ }))
  expect(screen.getByRole('checkbox', { name: 'Send a push notice' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 staff' }))
  expect(await screen.findByText('Added, with a push notice to them.')).toBeInTheDocument()
  expect(posts).toEqual([['/api/send-form-email', { type: 'push', event_type: 'STAFF_ADDED_TO_SESSION', target_user_ids: ['s2'], session_id: 's1' }]])
})

test('switching the staff push notice off sends nothing', async () => {
  open({ kind: 'staff' })
  fireEvent.click(await screen.findByRole('button', { name: /Aisha Rahman/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Send a push notice' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 staff' }))
  await waitFor(() => expect(mockWrites).toHaveLength(1))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Aisha Rahman' })).toBeInTheDocument())
  expect(posts).toEqual([])
})

test('a failed staff push is said plainly; the booking stays', async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: false }))
  open({ kind: 'staff' })
  fireEvent.click(await screen.findByRole('button', { name: /Aisha Rahman/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 staff' }))
  expect(await screen.findByText(/push notice could not be sent/)).toBeInTheDocument()
  expect(mockDb.session_staff.some(r => r.user_id === 's2')).toBe(true)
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

// ─── Correcting after the session ────────────────────────────────

const afterAccess = { team: true, young: true, afterTeam: true, afterYoung: true }

test('after a session, young people ticked or added are recorded as there, through the paper register path', async () => {
  const onChanged = jest.fn()
  open({ past: true, access: afterAccess, onChanged })
  expect(await screen.findByText('Backdate attendance')).toBeInTheDocument()
  // Mia was expected and never signed in: she can be ticked. Amara is already a record.
  fireEvent.click(await screen.findByRole('button', { name: /Mia Ogundimu/ }))
  expect(screen.queryByRole('button', { name: /Amara Diallo/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Kai Nakamura/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Record 2 as there' }))
  await waitFor(() => expect(mockWrites.find(w => w[0] === 'rpc')).toBeTruthy())
  const [, name, args] = mockWrites.find(w => w[0] === 'rpc')
  expect(name).toBe('save_paper_register')
  expect(args).toMatchObject({ p_org: 'o1', p_session: 's1', p_date: '2026-12-08', p_closed: false })
  // 16:00–17:30 London in December is GMT.
  expect(args.p_entries).toEqual(expect.arrayContaining([
    { child_id: 'c1', attendance_id: 'a1', previous_status: 'expected', previous_in: null, previous_out: null, status: 'signed_out', arrived: '2026-12-08T16:00:00.000Z', departed: '2026-12-08T17:30:00.000Z' },
    { child_id: 'c2', attendance_id: null, previous_status: null, previous_in: null, previous_out: null, status: 'signed_out', arrived: '2026-12-08T16:00:00.000Z', departed: '2026-12-08T17:30:00.000Z' },
  ]))
  expect(await screen.findByText(/Recorded 2 young people as there, 16:00–17:30/)).toBeInTheDocument()
  // Nothing went in as merely "expected".
  expect(mockWrites.filter(w => w[0] === 'attendance')).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
  expect(onChanged).toHaveBeenCalledTimes(1)
})

test('a closed register says the change is logged as a correction, and tells the database it is closed', async () => {
  open({ past: true, access: afterAccess, session: { ...session, closed_at: '2026-12-08T18:00:00Z' } })
  expect(await screen.findByText(/logged as a correction made after the session/)).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: /Tom Reid/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Record 1 as there' }))
  await waitFor(() => expect(mockWrites.find(w => w[0] === 'rpc')?.[2].p_closed).toBe(true))
})

test('other times can be given; a departure before the arrival is refused', async () => {
  open({ past: true, access: afterAccess })
  fireEvent.click(await screen.findByRole('button', { name: /Kai Nakamura/ }))
  fireEvent.change(screen.getByLabelText('Left'), { target: { value: '15:00' } })
  expect(screen.getByRole('alert')).toHaveTextContent('They left before they arrived.')
  expect(screen.getByRole('button', { name: 'Record 1 as there' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Left'), { target: { value: '17:00' } })
  fireEvent.change(screen.getByLabelText('Arrived'), { target: { value: '16:30' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record 1 as there' }))
  await waitFor(() => expect(mockWrites.find(w => w[0] === 'rpc')?.[2].p_entries[0]).toMatchObject({ arrived: '2026-12-08T16:30:00.000Z', departed: '2026-12-08T17:00:00.000Z' }))
})

test('a register changed elsewhere is reported and nothing is claimed', async () => {
  mockFail.rpc = { code: '40001', message: 'Attendance changed' }
  open({ past: true, access: afterAccess })
  fireEvent.click(await screen.findByRole('button', { name: /Kai Nakamura/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Record 1 as there' }))
  expect(await screen.findByText(/changed on another device/)).toBeInTheDocument()
  expect(screen.queryByText(/Recorded/)).toBeNull()
})

test('after a session, staff are added as attended, and a booked lead who was never signed in can be marked', async () => {
  open({ past: true, access: afterAccess, kind: 'staff' })
  fireEvent.click(await screen.findByRole('button', { name: /Sam Taylor/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Aisha Rahman/ }))
  // Recording who was there afterwards tells nobody: no toggle, no push.
  expect(screen.queryByRole('checkbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Record 2 as there' }))
  const there = { attended: true, signed_in_at: '2026-12-08T16:00:00.000Z', signed_out_at: '2026-12-08T17:30:00.000Z' }
  await waitFor(() => expect(mockWrites).toContainEqual(['session_staff', 'insert', [{ org_id: 'o1', session_id: 's1', user_id: 's2', role: 'support', ...there }]]))
  await waitFor(() => expect(mockWrites).toContainEqual(['session_staff', 'update', there, ['t1']]))
  expect(posts).toEqual([])
})

test('after a session, volunteers are added as there without any email or push', async () => {
  open({ past: true, access: afterAccess, kind: 'volunteers' })
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Lee/ }))
  expect(screen.queryByText('Email them and send a push notice')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Record 1 as there' }))
  await waitFor(() => expect(mockWrites).toContainEqual(['session_staff', 'insert', [expect.objectContaining({ user_id: 'v2', role: 'volunteer', attended: true })]]))
  expect(posts).toEqual([])
})

test('managers (no after-session access) and cancelled sessions cannot correct', async () => {
  const { unmount } = open({ past: true, access: { team: true, young: true, afterTeam: false, afterYoung: false } })
  expect(await screen.findByText(/Only owners, admins and staff/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Record/ })).toBeNull()
  expect(screen.queryByText(/who were there/)).toBeNull()
  unmount()
  open({ past: true, access: afterAccess, session: { ...session, status: 'cancelled' } })
  expect(await screen.findByText(/is cancelled/)).toBeInTheDocument()
  expect(screen.queryByText('Backdate attendance')).toBeNull()
})

// ─── Headcounts at the door ──────────────────────────────────────

test('a headcount shows on the young people list, without names', async () => {
  mockDb.session_headcounts = [{ session_id: 's1', org_id: 'o1', new_count: 15, returning_count: 27 }]
  open()
  expect(await screen.findByText('42 counted at the door')).toBeInTheDocument()
  expect(screen.getByText(/15 new · 27 returning, without names/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Correct' })).toBeNull()
})

test('after the session, a headcount can be added as a correction', async () => {
  open({ past: true, access: afterAccess, session: { ...session, allow_walk_ins: true, closed_at: '2026-12-08T18:00:00Z' } })
  expect(await screen.findByText(/Nobody was counted at the door/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Add a headcount' }))
  fireEvent.change(screen.getByLabelText('New'), { target: { value: '15' } })
  fireEvent.change(screen.getByLabelText('Returning'), { target: { value: '27' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save headcount' }))
  await waitFor(() => expect(mockWrites).toContainEqual(['rpc', 'correct_session_headcount', { p_session: 's1', p_new: 15, p_returning: 27, p_was_new: 0, p_was_returning: 0 }]))
  expect(await screen.findByText('42 counted at the door')).toBeInTheDocument()
  expect(screen.getByText(/Corrected after the session/)).toBeInTheDocument()
  expect(screen.getByText('Headcount saved: 42 counted at the door.')).toBeInTheDocument()
})

test('a correction sends the counts it was shown, and a bad number is refused', async () => {
  mockDb.session_headcounts = [{ session_id: 's1', org_id: 'o1', new_count: 15, returning_count: 27 }]
  open({ past: true, access: afterAccess })
  fireEvent.click(await screen.findByRole('button', { name: 'Correct' }))
  fireEvent.change(screen.getByLabelText('New'), { target: { value: '-2' } })
  expect(screen.getByRole('button', { name: 'Save headcount' })).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent(/whole number/)
  fireEvent.change(screen.getByLabelText('New'), { target: { value: '16' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save headcount' }))
  await waitFor(() => expect(mockWrites).toContainEqual(['rpc', 'correct_session_headcount', { p_session: 's1', p_new: 16, p_returning: 27, p_was_new: 15, p_was_returning: 27 }]))
})

test('a headcount changed on another device is reported, not overwritten', async () => {
  mockDb.session_headcounts = [{ session_id: 's1', org_id: 'o1', new_count: 1, returning_count: 0 }]
  mockFail.rpc = { code: '40001', message: 'Headcount changed' }
  open({ past: true, access: afterAccess })
  fireEvent.click(await screen.findByRole('button', { name: 'Correct' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save headcount' }))
  expect(await screen.findByText(/changed on another device/)).toBeInTheDocument()
})

test('without after-session access a headcount is shown, not changeable', async () => {
  mockDb.session_headcounts = [{ session_id: 's1', org_id: 'o1', new_count: 2, returning_count: 3 }]
  open({ past: true, access: { team: true, young: true, afterTeam: false, afterYoung: false } })
  expect(await screen.findByText('5 counted at the door')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Correct' })).toBeNull()
})

// ─── Time-aware ──────────────────────────────────────────────────

test('the pop-up is named for where the session is in time', () => {
  const s = { session_date: '2026-12-10', start_time: '16:30:00', end_time: '17:30:00' }
  expect(sessionPhase(s, false, new Date('2026-12-10T12:00:00Z'))).toBe('upcoming')
  expect(sessionPhase(s, false, new Date('2026-12-10T16:45:00Z'))).toBe('live')
  expect(sessionPhase({ ...s, opened_at: '2026-12-10T16:00:00Z' }, false, new Date('2026-12-10T16:10:00Z'))).toBe('live')
  expect(sessionPhase(s, true)).toBe('past')
})

test('a past session shows who came, with times, then a place to backdate the rest', async () => {
  mockDb.attendance[1] = { ...mockDb.attendance[1], status: 'signed_out', signed_in_at: '2026-12-08T16:05:00Z', signed_out_at: '2026-12-08T17:25:00Z' }
  open({ past: true, access: afterAccess })
  expect(screen.getByRole('heading', { name: 'Who came' })).toBeInTheDocument()
  const cameSection = await screen.findByRole('region', { name: /who came/ })
  expect(await within(cameSection).findByText('Amara Diallo')).toBeInTheDocument()
  expect(within(cameSection).getByText(/Arrived 16:05, left 17:25/)).toBeInTheDocument()
  expect(within(cameSection).queryByText('Mia Ogundimu')).toBeNull()
  const tally = screen.getByRole('group', { name: 'Attendance' })
  expect(tally).toHaveTextContent('1Came')
  expect(tally).toHaveTextContent('1Absent or not marked')
  const notCame = screen.getByRole('region', { name: /did not come/ })
  expect(within(notCame).getByRole('button', { name: /Mia Ogundimu/ })).toBeInTheDocument()
  expect(screen.getByRole('note', { name: 'Backdate attendance' })).toBeInTheDocument()
})

test('before a session it is still Who’s coming, with no backdating', async () => {
  open({ session: { ...session, session_date: '2099-01-01' } })
  expect(screen.getByRole('heading', { name: 'Who’s coming' })).toBeInTheDocument()
  await screen.findByText('Mia Ogundimu')
  expect(screen.queryByText('Backdate attendance')).toBeNull()
})
