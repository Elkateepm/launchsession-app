import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import RegisterWorkspace from './RegisterWorkspace'
import { registerView, ageOnDate, UNGROUPED } from './registerView'
import { getTerms } from '../../lib/terminology'

jest.mock('../shared/SignedImg', () => () => null)
const people = [
  { id: 'a', first_name: 'Alex', last_name: 'Example', group_name: 'Tigers', date_of_birth: '2014-10-06' },
  { id: 'b', first_name: 'Sam', last_name: 'Example', group_name: 'Teens', allergies: 'Pollen' },
  { id: 'c', first_name: 'River', last_name: 'Example', group_name: 'Old group', has_epipen: true },
]
const groups = [{ key: 't', label: 'Tigers', color: '#6245db' }, { key: 's', label: 'Teens', color: '#0f766e' }]
const session = { id: 's1', title: 'After-school club', start_time: '15:30', end_time: '18:00', opened_at: '2026-10-05T14:30:00Z' }
const secondSession = { id: 's2', title: 'Football', start_time: '16:00' }
const attendance = [
  { session_id: 's1', child_id: 'a', status: 'expected' },
  { session_id: 's1', child_id: 'b', status: 'signed_in' },
  { session_id: 's2', child_id: 'c', status: 'signed_in' },
]
const props = () => ({
  org: { id: 'o1', name: 'Example organisation', primary_color: '#6245db' }, terms: getTerms(), people, sessions: [session, secondSession], session, groups, attendance,
  selectedIds: new Set(), onClearSelection: jest.fn(), onSessionChange: jest.fn(), onSelectMode: jest.fn(), onToggleSelect: jest.fn(), onSelectVisible: jest.fn(), onAssign: jest.fn(), onPerson: jest.fn(), onOpenRegister: jest.fn(), onPlan: jest.fn(), onToday: jest.fn(), onAdd: jest.fn(), onImport: jest.fn(), onTemplates: jest.fn(), onGroups: jest.fn(), onMedical: jest.fn(), onPrint: jest.fn(), onHistory: jest.fn(), onArchive: jest.fn(),
})

test('roster and totals exclude people from other sessions and from the directory', () => {
  const result = registerView({ people, attendance, sessionId: 's1', groups })
  expect(result.visible.map(person => person.id)).toEqual(['a', 'b'])
  expect(result.counts).toMatchObject({ total: 2, signed_in: 1, expected: 1 })
  expect(registerView({ people, attendance, sessionId: 's3', groups }).counts.total).toBe(0)
})

test('trimmed search and case-insensitive groups work together', () => {
  const result = registerView({ people, attendance, sessionId: 's1', groups, search: '  ALEX  ', group: 'tigers' })
  expect(result.visible.map(person => person.id)).toEqual(['a'])
})

test('unconfigured groups are ungrouped and EpiPens count as care alerts', () => {
  const result = registerView({ people, attendance, sessionId: 's1', groups, directory: true, group: UNGROUPED, filter: 'alerts' })
  expect(result.visible.map(person => person.id)).toEqual(['c'])
  expect(result.alertCount).toBe(2)
})

test('age changes on the birthday in London', () => {
  expect(ageOnDate('2014-10-06', '2026-10-05')).toBe(11)
  expect(ageOnDate('2014-10-06', '2026-10-06')).toBe(12)
  expect(ageOnDate(null)).toBeNull()
})

test('the On site filter shows only who is on site', () => {
  render(<RegisterWorkspace {...props()} />)
  fireEvent.click(screen.getByRole('button', { name: 'On site' }))
  expect(screen.getByRole('button', { name: 'Open Sam Example' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open Alex Example' })).not.toBeInTheDocument()
})

test('directory shows everyone; attendance opens the selected session route', () => {
  const callbacks = props()
  render(<RegisterWorkspace {...callbacks} />)
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Register views' })).getByRole('button', { name: /Everyone/ }))
  expect(screen.getByRole('button', { name: 'Open River Example' })).toBeInTheDocument()
  const card = screen.getByRole('article', { name: /After-school club/ })
  fireEvent.click(within(card).getByRole('button', { name: /Take attendance/ }))
  expect(callbacks.onOpenRegister).toHaveBeenCalledTimes(1)
  expect(callbacks.onOpenRegister).toHaveBeenCalledWith(session)
  fireEvent.click(screen.getByRole('button', { name: 'Show Football in the list below' }))
  expect(callbacks.onSessionChange).toHaveBeenCalledWith('s2')
  expect(callbacks.onOpenRegister).toHaveBeenCalledTimes(1)
})

test('tools print only filtered people and allow access to the archive', () => {
  const callbacks = props()
  render(<RegisterWorkspace {...callbacks} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'Search by name' }), { target: { value: 'Alex' } })
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }))
  fireEvent.click(screen.getByRole('button', { name: 'Print current view' }))
  expect(callbacks.onPrint).toHaveBeenCalledWith([people[0]], true)
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }))
  fireEvent.click(screen.getByRole('button', { name: 'Archived registers' }))
  expect(callbacks.onArchive).toHaveBeenCalled()
})

test('selection includes only shown people', () => {
  const callbacks = props()
  render(<RegisterWorkspace {...callbacks} selectMode />)
  fireEvent.change(screen.getByRole('textbox', { name: 'Search by name' }), { target: { value: 'Sam' } })
  fireEvent.click(screen.getByRole('button', { name: 'Select shown' }))
  expect(callbacks.onSelectVisible).toHaveBeenCalledWith(['b'])
})

test('with no session the directory and planner remain usable', () => {
  const callbacks = props()
  render(<RegisterWorkspace {...callbacks} session={null} sessions={[]} />)
  expect(screen.queryByText('Not marked')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open River Example' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Open session planner/ }))
  expect(callbacks.onPlan).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Import register' }))
  expect(callbacks.onImport).toHaveBeenCalled()
})

test('a session with no attendance does not pretend the entire directory is expected', () => {
  render(<RegisterWorkspace {...props()} attendance={[]} />)
  expect(screen.getByText('Build this register')).toBeInTheDocument()
  expect(within(screen.getByRole('article', { name: /After-school club/ })).getByLabelText('0 of 0 on site now')).toBeInTheDocument()
})


test('failed session fetch has a retry and never pretends there are no plans', () => {
  const onRetrySessions = jest.fn()
  render(<RegisterWorkspace {...props()} session={null} sessions={[]} sessionsError="Could not load plans" onRetrySessions={onRetrySessions} />)
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load plans')
  expect(screen.queryByText(/No session scheduled/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry sessions' }))
  expect(onRetrySessions).toHaveBeenCalled()
})

test('filter changes clear the hidden bulk selection and delivery shortcuts navigate', () => {
  const callbacks = props()
  render(<RegisterWorkspace {...callbacks} />)
  fireEvent.click(screen.getByRole('button', { name: /Care alerts/ }))
  expect(callbacks.onClearSelection).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Today' }))
  expect(callbacks.onToday).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Sessions' }))
  expect(callbacks.onPlan).toHaveBeenCalled()
})

test('recurring sessions show without their stored Day number; a residential keeps its', () => {
  const running = { id: 's3', title: 'Running Group — Day 46', session_type: 'activity', start_time: '07:30' }
  const residential = { id: 's4', title: 'PGL Summer Residential — Day 2', session_type: 'residential', start_time: '09:00' }
  render(<RegisterWorkspace {...props()} sessions={[running, residential]} session={running} />)
  expect(screen.getByRole('heading', { name: 'Running Group' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'PGL Summer Residential — Day 2' })).toBeInTheDocument()
})

// ── Today's registers, Everyone, Over 18, Under 18 ───────────────────────────

const aged = [
  { id: 'kid', first_name: 'Kid', last_name: 'A', date_of_birth: '2012-05-01' },
  { id: 'adult', first_name: 'Adult', last_name: 'B', date_of_birth: '2000-01-01' },
  { id: 'turns', first_name: 'Turns', last_name: 'C', date_of_birth: '2008-12-09' },
  { id: 'nodob', first_name: 'Nodob', last_name: 'D' },
]

test('Over 18 and Under 18 sort by age today; no date of birth is in neither', () => {
  const base = { people: aged, attendance: [], sessionId: null, groups, today: '2026-12-09' }
  expect(registerView({ ...base, scope: 'adults' }).visible.map(p => p.id)).toEqual(['adult', 'turns'])
  expect(registerView({ ...base, scope: 'under18' }).visible.map(p => p.id)).toEqual(['kid'])
  expect(registerView({ ...base, scope: 'everyone' }).visible).toHaveLength(4)
  expect(registerView({ ...base, scope: 'everyone' }).scopeCounts).toMatchObject({ everyone: 4, adults: 2, under18: 1 })
})

test("Today's registers lists everyone on any of today's sessions once, with their liveliest status", () => {
  const todayAttendance = [
    { session_id: 's1', child_id: 'a', status: 'expected' },
    { session_id: 's1', child_id: 'b', status: 'absent' },
    { session_id: 's2', child_id: 'b', status: 'signed_in' },
    { session_id: 's2', child_id: 'c', status: 'signed_out' },
    { session_id: 'old', child_id: 'c', status: 'signed_in' },
  ]
  const result = registerView({ people, attendance, sessionId: 's1', scope: 'today', todayAttendance, todaySessionIds: ['s1', 's2'], groups })
  expect(result.visible.map(p => p.id)).toEqual(['a', 'c', 'b'])
  expect(result.statusOf('b')).toBe('signed_in')
  expect(result.statusOf('c')).toBe('signed_out')
  expect(result.sessionOf('b')).toBe('s2')
  // The hero's totals still count only the chosen register.
  expect(result.counts).toMatchObject({ total: 2, signed_in: 1 })
  expect(result.scopeCounts.today).toBe(3)
})

test('the page offers This register, Today’s registers, Everyone, Over 18 and Under 18', () => {
  const todayAttendance = [...attendance]
  render(<RegisterWorkspace {...props()} people={[...people, ...aged]} todayAttendance={todayAttendance} />)
  const nav = screen.getByRole('navigation', { name: 'Register views' })
  for (const name of [/This register/, /Today's registers 3/, /Everyone 7/, /Over 18/, /Under 18/]) expect(within(nav).getByRole('button', { name })).toBeInTheDocument()
  fireEvent.click(within(nav).getByRole('button', { name: /Today's registers/ }))
  expect(screen.getByRole('heading', { name: "Today's registers" })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open River Example' })).toBeInTheDocument()
  expect(within(screen.getByRole('list', { name: /registers|Attendance/ })).getByText('Football')).toBeInTheDocument()
  fireEvent.click(within(nav).getByRole('button', { name: /Over 18/ }))
  expect(screen.getByRole('button', { name: 'Open Adult B' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open Kid A' })).not.toBeInTheDocument()
  fireEvent.click(within(nav).getByRole('button', { name: /Under 18/ }))
  expect(screen.getByRole('button', { name: 'Open Kid A' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open Adult B' })).not.toBeInTheDocument()
})

// ── One card per session today ───────────────────────────────────────────────

test('every session today gets a card, in running order, and a tap opens its register', () => {
  const callbacks = props()
  const early = { id: 's0', title: 'Breakfast club', start_time: '08:00', end_time: '09:00', closed_at: '2026-12-09T09:05:00Z' }
  const late = { id: 's9', title: 'Youth night', start_time: '19:00', end_time: '21:00' }
  const todayAttendance = [...attendance, { session_id: 's0', child_id: 'a', status: 'signed_out' }, { session_id: 's0', child_id: 'b', status: 'absent' }]
  render(<RegisterWorkspace {...callbacks} sessions={[late, session, secondSession, early]} todayAttendance={todayAttendance} />)
  const cards = screen.getAllByRole('article')
  expect(cards.map(card => within(card).getByRole('heading').textContent)).toEqual(['Breakfast club', 'After-school club', 'Football', 'Youth night'])
  // A closed register still shows its counts and says it is closed.
  expect(cards[0]).toHaveTextContent('Register closed')
  expect(within(cards[0]).getByLabelText('0 of 2 on site now')).toBeInTheDocument()
  expect(within(cards[0]).getByRole('button', { name: /View register/ })).toBeInTheDocument()
  // The chosen register counts from its live rows.
  expect(within(cards[1]).getByLabelText('1 of 2 on site now')).toBeInTheDocument()
  expect(cards[1]).toHaveTextContent('Listed below')
  // Tapping anywhere on a card opens that session's register.
  fireEvent.click(within(cards[2]).getByRole('heading'))
  expect(callbacks.onOpenRegister).toHaveBeenLastCalledWith(secondSession)
  fireEvent.click(cards[3])
  expect(callbacks.onOpenRegister).toHaveBeenLastCalledWith(late)
})

test("other sessions' counts wait for the day's rows instead of showing zero", () => {
  render(<RegisterWorkspace {...props()} dayLoading />)
  expect(within(screen.getByRole('article', { name: /Football/ })).getByLabelText('Counts loading')).toBeInTheDocument()
  expect(within(screen.getByRole('article', { name: /After-school club/ })).getByLabelText('1 of 2 on site now')).toBeInTheDocument()
})

test('cancelled, draft and archived sessions get no card', () => {
  const gone = [{ id: 'x1', title: 'Cancelled', cancelled_at: 'x' }, { id: 'x2', title: 'Draft', status: 'draft' }, { id: 'x3', title: 'Archived', archived_at: 'x' }]
  render(<RegisterWorkspace {...props()} sessions={[session, ...gone]} />)
  expect(screen.getAllByRole('article')).toHaveLength(1)
  // One session keeps the wide card and needs no Show list.
  expect(screen.queryByRole('button', { name: /in the list below/ })).not.toBeInTheDocument()
})
