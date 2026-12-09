import React from 'react'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import QuickActionsPanel, { londonDayStartIso, assignProblem } from './QuickActionsPanel'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../incidents/InjuryForm', () => () => <div>injury-form-mock</div>)

const org = { id: 'org-1', name: 'Livity Youth Edinburgh', slug: 'livity-youth-edinburgh' }
const terms = { session: 'Session', Sessions: 'Sessions', person: 'Young person', People: 'Young people' }
const today = '2026-12-05'

const s1 = { id: 's1', title: 'Running Group', session_date: today, start_time: '07:30:00', end_time: '08:30:00', location: 'Lidl, 119 Niddrie Mains Road' }
const s2 = { id: 's2', title: 'Jack Kane Saturday Football sessions', session_date: '2026-11-21', start_time: '11:30:00', end_time: '13:30:00', location: 'Jack Kane Sports Centre' }
const s3 = { id: 's3', title: 'Venchie Youth Sessions — Day 46', session_date: today, start_time: '15:00:00', end_time: '17:00:00', location: 'Community hall' }

const teamMembers = [
  { id: 'm1', full_name: 'Sarah Donnelly', role: 'staff', status: 'active' },
  { id: 'm2', full_name: 'Callum Reid', role: 'volunteer', status: 'active' },
]

let calls
let mockInsertError = null
// session_staff's columns on the live database (9 Dec 2026).
const SESSION_STAFF_COLUMNS = ['id', 'org_id', 'session_id', 'user_id', 'volunteer_id', 'role', 'created_at', 'attended', 'signed_in_at', 'signed_out_at']
beforeEach(() => { mockInsertError = null })
function mockSupabase({ concerns = [], injuries = [], team = teamMembers } = {}) {
  calls = []
  supabase.from.mockImplementation(table => {
    const data = table === 'cause_for_concern' ? concerns : table === 'child_injuries' ? injuries : table === 'user_profiles' ? team : []
    const query = { then: resolve => Promise.resolve({ data, error: null }).then(resolve) }
    for (const method of ['select', 'eq', 'order', 'gte', 'limit']) query[method] = () => query
    // Inserts behave like PostgREST: a column the table lacks is an error,
    // so a test can no longer pass with a row the database would refuse.
    query.insert = rows => {
      const list = Array.isArray(rows) ? rows : [rows]
      list.forEach(row => calls.push([table, 'insert', row]))
      const bad = table === 'session_staff' && list.flatMap(Object.keys).find(k => !SESSION_STAFF_COLUMNS.includes(k))
      const result = mockInsertError ? { data: null, error: mockInsertError }
        : bad ? { data: null, error: { code: 'PGRST204', message: `Could not find the '${bad}' column of 'session_staff' in the schema cache` } }
        : { data: list.map((r, i) => ({ id: `new-${i}` })), error: null }
      const done = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
      return { ...done, select: () => done }
    }
    return query
  })
}

function baseProps(overrides = {}) {
  return {
    org, userProfile: { role: 'admin', full_name: 'Moe' }, people: [], terms, today, isMobile: false,
    todaySessions: [s1, s2, s3], sessionStaffList: { s2: [{ id: 'u1', name: 'Sam', type: 'staff' }] },
    openRegisters: [s1, s3], signedInBySession: { s1: 2, s3: 35 }, signedInStill: 37,
    oldestReflection: s2, reflectionsDue: 5, reviewCount: 5,
    canCloseRegisters: true, canAssignStaff: true, canReflect: true, canRaiseConcern: true, canLogInjury: true, canShare: true,
    canPlanSession: true, canAddPerson: true, defaultSession: s1,
    onCloseRegister: jest.fn(), onReflect: jest.fn(), onStaffAssigned: jest.fn(),
    onRaiseConcern: jest.fn(), onShare: jest.fn(), onNewSession: jest.fn(), onAddPerson: jest.fn(),
    onOpenAccidentBook: jest.fn(), loggedRefresh: 0,
    ...overrides,
  }
}

beforeEach(() => {
  mockSupabase()
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } })
})

test('londonDayStartIso: midnight London is midnight UTC in winter, 23:00 UTC the day before in summer', () => {
  expect(londonDayStartIso('2026-12-05')).toBe('2026-12-05T00:00:00.000Z')
  expect(londonDayStartIso('2026-07-05')).toBe('2026-07-04T23:00:00.000Z')
})

test('needs-you-now rows show live counts and close opens the register list', async () => {
  const props = baseProps()
  render(<QuickActionsPanel {...props} />)
  expect(screen.getByText('3 need you now')).toBeInTheDocument()
  expect(screen.getByText(/2 still open · 37 young people still signed in/)).toBeInTheDocument()
  expect(screen.getByText(/2 of 3 sessions still need staff/)).toBeInTheDocument()
  expect(screen.getByText(/Jack Kane Saturday Football sessions · waiting since Sat 21 Nov · 5 due/)).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Close today\u2019s registers/ }))
  const dialog = await screen.findByRole('dialog', { name: "Close today's registers" })
  expect(within(dialog).getByText('Running Group')).toBeInTheDocument()
  // The Day number is a display detail, not the title: stripped here too.
  expect(within(dialog).getByText('Venchie Youth Sessions')).toBeInTheDocument()
  expect(within(dialog).queryByText(/Day 46/)).not.toBeInTheDocument()
  fireEvent.click(within(dialog).getAllByRole('button', { name: 'Review & close' })[0])
  expect(props.onCloseRegister).toHaveBeenCalledWith(s1)
})

test('reflect opens the oldest reflection and concern is pre-filled with the open register', () => {
  const props = baseProps()
  render(<QuickActionsPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Write the oldest reflection/ }))
  expect(props.onReflect).toHaveBeenCalledWith(s2)
  fireEvent.click(screen.getByRole('button', { name: /Raise a concern/ }))
  expect(props.onRaiseConcern).toHaveBeenCalledWith(s1)
  expect(screen.getByText(/Session already picked: Running Group/)).toBeInTheDocument()
})

test('assign staff loads the real team and inserts a support row', async () => {
  const props = baseProps()
  render(<QuickActionsPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Put staff on today\u2019s sessions/ }))
  const dialog = await screen.findByRole('dialog', { name: "Put staff on today's sessions" })
  expect(await within(dialog).findAllByText('Sarah Donnelly · Staff')).toHaveLength(2) // one chip per unstaffed session
  fireEvent.click(within(dialog).getAllByText('Sarah Donnelly · Staff')[0])
  await waitFor(() => expect(calls).toContainEqual(['session_staff', 'insert', {
    session_id: 's1', user_id: 'm1', org_id: 'org-1', role: 'support',
  }]))
  expect(within(dialog).queryByRole('alert')).toBeNull()
  await waitFor(() => expect(props.onStaffAssigned).toHaveBeenCalled())
})

test('volunteers are assigned as volunteers, and already-assigned people are not offered twice', async () => {
  const props = baseProps({ sessionStaffList: { s1: [{ id: 'm1', name: 'Sarah Donnelly', type: 'staff' }], s2: [{ id: 'u1', name: 'Sam', type: 'staff' }] } })
  render(<QuickActionsPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Put staff on today\u2019s sessions/ }))
  const dialog = await screen.findByRole('dialog', { name: "Put staff on today's sessions" })
  // Sarah is already on Running Group, so she is offered only for Venchie — once, not twice.
  expect(within(dialog).getAllByText('Sarah Donnelly · Staff')).toHaveLength(1)
  fireEvent.click(within(dialog).getAllByText('Callum Reid · Volunteer')[0])
  await waitFor(() => expect(calls).toContainEqual(['session_staff', 'insert', {
    session_id: 's3', user_id: 'm2', org_id: 'org-1', role: 'volunteer',
  }]))
  await waitFor(() => expect(props.onStaffAssigned).toHaveBeenCalled())
})

test('when the jobs are done the panel says so instead of offering them', () => {
  render(<QuickActionsPanel {...baseProps({
    openRegisters: [], signedInBySession: {}, signedInStill: 0,
    sessionStaffList: { s1: [{ id: 'u1', name: 'Sam', type: 'staff' }], s2: [{ id: 'u1', name: 'Sam', type: 'staff' }], s3: [{ id: 'u1', name: 'Sam', type: 'staff' }] },
    oldestReflection: null, reflectionsDue: 0,
  })} />)
  expect(screen.getByText('All caught up ✓')).toBeInTheDocument()
  expect(screen.getByText('All registers closed')).toBeInTheDocument()
  expect(screen.getByText('Staff on every session')).toBeInTheDocument()
  expect(screen.getByText('Reflections up to date')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Close today's registers/ })).not.toBeInTheDocument()
})

test('share today writes a message from the real sessions, and injury opens pre-attached', async () => {
  const props = baseProps()
  render(<QuickActionsPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Share today/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Share today' })
  expect(within(dialog).getByText(/Running Group/)).toBeInTheDocument()
  expect(within(dialog).getByText(/07:30–08:30/)).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Copy message' }))
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
  expect(navigator.clipboard.writeText.mock.calls[0][0]).toMatch(/Venchie Youth Sessions/)
  expect(navigator.clipboard.writeText.mock.calls[0][0]).not.toMatch(/Day 46/)

  fireEvent.click(screen.getByRole('button', { name: 'Report link & QR code' }))
  expect(props.onShare).toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: /Log an injury/ }))
  expect(await screen.findByText('injury-form-mock')).toBeInTheDocument()
})

test('logged today lists concerns and injuries raised today', async () => {
  mockSupabase({
    concerns: [{ id: 'c1', child_name: 'Alex', created_at: '2026-12-05T10:00:00Z' }],
    injuries: [{ id: 'i1', child_name: 'Sam', occurred_at: '2026-12-05T11:30:00Z', created_at: '2026-12-05T11:30:00Z' }],
  })
  render(<QuickActionsPanel {...baseProps()} />)
  expect(await screen.findByText('Logged today')).toBeInTheDocument()
  expect(screen.getByText('Alex')).toBeInTheDocument()
  expect(screen.getByText('Sam')).toBeInTheDocument()
})

test('a volunteer with nothing to do gets no panel at all', () => {
  const { container } = render(<QuickActionsPanel {...baseProps({
    todaySessions: [], openRegisters: [], signedInBySession: {}, signedInStill: 0,
    oldestReflection: null, reflectionsDue: 0, reviewCount: 0,
    canCloseRegisters: false, canAssignStaff: false, canReflect: false,
    canRaiseConcern: false, canLogInjury: false, canShare: false,
    canPlanSession: false, canAddPerson: false, defaultSession: null,
  })} />)
  expect(container).toBeEmptyDOMElement()
  expect(screen.queryByText('Quick actions')).not.toBeInTheDocument()
})

test('a refused insert says why, and does not report success', async () => {
  mockInsertError = { code: '42501', message: 'new row violates row-level security policy for table "session_staff"' }
  const props = baseProps()
  render(<QuickActionsPanel {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Put staff on today’s sessions/ }))
  const dialog = await screen.findByRole('dialog', { name: "Put staff on today's sessions" })
  fireEvent.click((await within(dialog).findAllByText('Sarah Donnelly · Staff'))[0])
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Sarah was not added: your access does not let you change who is on this session.')
  expect(props.onStaffAssigned).not.toHaveBeenCalled()
})

describe('assignProblem', () => {
  const member = { full_name: 'Edviges Tavares Lima' }
  afterEach(() => { Object.defineProperty(navigator, 'onLine', { value: true, configurable: true }) })
  it('blames the connection only when the device is offline', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    expect(assignProblem({ message: 'Failed to fetch' }, member)).toBe('No connection, so Edviges was not added. Try again when you are back online.')
  })
  it('names a duplicate and a permission problem', () => {
    expect(assignProblem({ code: '23505' }, member)).toBe('Edviges is already on that session.')
    expect(assignProblem({ message: 'That did not save. You may not have permission to change who is on this session.' }, member)).toMatch(/your access does not let you/)
  })
  it('falls back to a plain retry message', () => {
    expect(assignProblem({ code: 'PGRST204' }, member)).toBe('Edviges was not added. Try again, or add them from the session\'s Who\'s coming.')
  })
})

test('a register that is running is open, not "All registers closed"', () => {
  const props = baseProps({
    openRegisters: [], signedInBySession: {}, signedInStill: 0,
    sessionStaffList: { s1: [{ id: 'u1', name: 'Sam', type: 'staff' }], s2: [{ id: 'u1', name: 'Sam', type: 'staff' }], s3: [{ id: 'u1', name: 'Sam', type: 'staff' }] },
  })
  render(<QuickActionsPanel {...props} liveRegisters={[props.todaySessions[0]]} liveSignedIn={20} />)
  expect(screen.getByText('1 register open now · 20 signed in')).toBeInTheDocument()
  expect(screen.queryByText('All registers closed')).not.toBeInTheDocument()
})
