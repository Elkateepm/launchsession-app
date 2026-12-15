import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import Calendar from './Calendar'
import { supabase } from '../../lib/supabase'
import { todayInLondon } from '../../lib/today'
import { addDaysIso } from '../../lib/calendarItems'

jest.mock('../../lib/supabase', () => ({ supabase: {
  auth: { getSession: jest.fn(), getUser: jest.fn(), onAuthStateChange: jest.fn() },
  from: jest.fn(), storage: { from: jest.fn() }, rpc: jest.fn(),
} }))
jest.mock('../../lib/useRealtimeTable', () => ({ useRealtimeTable: () => {} }))

const org = { id: 'o1', name: 'Riverside Youth Club', primary_color: '#1B9AAA' }
const today = todayInLondon()
const later = addDaysIso(today, 2)

function serve(tables) {
  supabase.from.mockImplementation(table => {
    const result = { data: tables[table] || [], error: null }
    const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
    for (const m of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'limit', 'not', 'is', 'single', 'maybeSingle']) query[m] = jest.fn(() => query)
    return query
  })
}

beforeEach(() => {
  sessionStorage.clear()
  global.fetch = jest.fn(() => Promise.reject(new Error('offline')))
})

const football = { id: 's1', title: 'Football', session_type: 'activity', session_date: today, start_time: '16:00:00', end_time: '18:00:00', status: 'scheduled', volunteer_limit: 3, location: 'Park' }
const trip = { id: 's2', title: 'Lake District', session_type: 'residential', session_date: today, end_date: addDaysIso(today, 2), start_time: '08:00:00', end_time: '17:00:00', status: 'scheduled', risk_assessment_required: true }

test("today's panel lists what is on, with what still needs sorting", async () => {
  serve({ sessions: [football, trip], session_staff: [{ session_id: 's1' }] })
  render(<Calendar org={org} onNavigate={jest.fn()} />)
  const panel = await screen.findByRole('region', { name: /in detail/ })
  expect(await within(panel).findByText('Football')).toBeInTheDocument()
  expect(within(panel).getByText('Needs 2 more staff')).toBeInTheDocument()
  expect(within(panel).getByText('Needs a risk assessment')).toBeInTheDocument()
  expect(within(panel).getByText('Day 1 of 3')).toBeInTheDocument()
  // And the summary offers to show only those.
  expect(screen.getByRole('button', { name: /1 needs staff/ })).toBeInTheDocument()
})

test('a residential appears on every day it runs', async () => {
  serve({ sessions: [{ ...trip, session_date: '2027-03-10', end_date: '2027-03-12' }] })
  render(<Calendar org={org} onNavigate={jest.fn()} initialDate="2027-03-10" />)
  expect(await screen.findAllByRole('button', { name: /Lake District.*day \d of 3/ })).toHaveLength(3)
})

test('planning on a day sends the date to the planner', async () => {
  serve({ sessions: [] })
  const onNavigate = jest.fn()
  render(<Calendar org={org} onNavigate={onNavigate} initialDate={later} />)
  fireEvent.click(await screen.findByRole('button', { name: /^\+ Plan on/ }))
  fireEvent.click(await screen.findByRole('button', { name: /A trip or event/ }))
  expect(onNavigate).toHaveBeenCalledWith('planner', { autoOpenWizard: true, planDate: later, planType: 'trip' })
})

test("a session opens with its register on the day, and links to its other pages", async () => {
  serve({ sessions: [{ ...football, project_id: 'p1' }], projects: [{ id: 'p1', name: 'Summer Programme' }], risk_assessment_sessions: [{ session_id: 's1', assessment_id: 'ra1' }] })
  const onNavigate = jest.fn()
  render(<Calendar org={org} onNavigate={onNavigate} />)
  const panel = await screen.findByRole('region', { name: /in detail/ })
  fireEvent.click(await within(panel).findByText('Football'))
  fireEvent.click(await screen.findByRole('button', { name: /Summer Programme/ }))
  expect(onNavigate).toHaveBeenCalledWith('projects', { projectId: 'p1' })

  fireEvent.click(within(panel).getByText('Football'))
  fireEvent.click(await screen.findByRole('button', { name: /Risk assessment\s*Linked/ }))
  expect(onNavigate).toHaveBeenCalledWith('risk_assessments', { openAssessmentId: 'ra1' })

  fireEvent.click(within(panel).getByText('Football'))
  // "Open register" while it can still be taken, "View register" once it has finished.
  fireEvent.click(await screen.findByRole('button', { name: /(Open|View) register/ }))
  // Not closed, so the live register; a closed one goes straight to its own page.
  expect(onNavigate).toHaveBeenCalledWith('registers', { sessionId: 's1', closed: false, returnTo: 'calendar' })
})

test('without planning rights there is nothing to plan or edit', async () => {
  serve({ sessions: [football] })
  render(<Calendar org={org} onNavigate={jest.fn()} access={{ plan: false }} />)
  const panel = await screen.findByRole('region', { name: /in detail/ })
  await within(panel).findByText('Football')
  expect(screen.queryByRole('button', { name: /Plan something/ })).toBeNull()
  expect(within(panel).queryByRole('button', { name: /^\+ Plan on/ })).toBeNull()
  fireEvent.click(within(panel).getByText('Football'))
  expect(screen.queryByRole('button', { name: 'Edit plan' })).toBeNull()
})

test('hiding a kind takes it off the calendar', async () => {
  serve({ sessions: [football, trip] })
  render(<Calendar org={org} onNavigate={jest.fn()} />)
  const panel = await screen.findByRole('region', { name: /in detail/ })
  await within(panel).findByText('Lake District')
  fireEvent.click(screen.getByRole('button', { name: /Trips & residentials/ }))
  expect(within(panel).queryByText('Lake District')).toBeNull()
  expect(within(panel).getByText('Football')).toBeInTheDocument()
})

test('a day sent while the calendar is open is shown, every time it is sent', async () => {
  serve({ sessions: [] })
  const { rerender } = render(<Calendar org={org} onNavigate={jest.fn()} initialDate="2027-03-10" />)
  expect(await screen.findByRole('region', { name: /10 March.* in detail/ })).toBeInTheDocument()
  rerender(<Calendar org={org} onNavigate={jest.fn()} initialDate="2027-03-10" jump={{ date: '2027-04-14', token: 1 }} />)
  expect(await screen.findByRole('region', { name: /14 April.* in detail/ })).toBeInTheDocument()
  // Moved away, then sent the same day again: back to it.
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
  expect(await screen.findByRole('region', { name: /May.* in detail/ })).toBeInTheDocument()
  rerender(<Calendar org={org} onNavigate={jest.fn()} initialDate="2027-03-10" jump={{ date: '2027-04-14', token: 2 }} />)
  expect(await screen.findByRole('region', { name: /14 April.* in detail/ })).toBeInTheDocument()
})

// ── Orbit's launch check ────────────────────────────────────────────────────
const soon = addDaysIso(today, 3)
const notReady = { id: 'u1', title: 'After-School Football', session_type: 'sports', session_date: soon, start_time: '16:00:00', end_time: '17:30:00', status: 'scheduled', location: 'Fulham Hub', risk_assessment_required: true }
const ready = { id: 'u0', title: 'Youth Club', session_type: 'activity', session_date: addDaysIso(today, 2), start_time: '17:00:00', end_time: '19:00:00', status: 'scheduled', location: 'Riverside Hall', lead_staff_id: 'lead-1', allow_walk_ins: true }

test('Orbit only calls the next session ready when it is, and each gap goes straight to its fix', async () => {
  serve({ sessions: [notReady] })
  const onNavigate = jest.fn()
  render(<Calendar org={org} onNavigate={onNavigate} />)
  const card = await screen.findByRole('region', { name: 'Launch check' })
  expect(within(card).getByText('3 things to sort before launch')).toBeInTheDocument()
  expect(within(card).queryByText(/ready for launch/)).not.toBeInTheDocument()
  expect(within(card).getByText('Fulham Hub')).toBeInTheDocument()
  // A gap is a button to the part of the planner that holds it.
  fireEvent.click(within(card).getByRole('button', { name: /Choose who’s leading/ }))
  expect(onNavigate).toHaveBeenCalledWith('planner', { editSessionId: 'u1', editStep: 'details' })
})

test('Get it ready opens the session on its checklist, with a fix button on each gap', async () => {
  serve({ sessions: [notReady] })
  const onNavigate = jest.fn()
  render(<Calendar org={org} onNavigate={onNavigate} />)
  const card = await screen.findByRole('region', { name: 'Launch check' })
  fireEvent.click(within(card).getByRole('button', { name: 'Get it ready' }))
  const list = await screen.findByRole('region', { name: 'Ready for launch?' })
  expect(within(list).getByText('3 things to sort before launch')).toBeInTheDocument()
  const row = within(list).getByText('Add a risk assessment').closest('li')
  fireEvent.click(within(row).getByRole('button', { name: 'Add →' }))
  expect(onNavigate).toHaveBeenCalledWith('planner', { editSessionId: 'u1', editStep: 'risk' })
})

test('a ready session says so, and the card steps through what comes next', async () => {
  serve({ sessions: [notReady, ready], user_profiles: [{ id: 'lead-1', full_name: 'Sam Taylor' }] })
  render(<Calendar org={org} onNavigate={jest.fn()} />)
  const card = await screen.findByRole('region', { name: 'Launch check' })
  expect(within(card).getByText('Your next session is ready for launch!')).toBeInTheDocument()
  expect(within(card).getByText('Led by Sam Taylor')).toBeInTheDocument()
  expect(within(card).getByText('Walk-ins welcome')).toBeInTheDocument()
  expect(within(card).getByText('1 of 2')).toBeInTheDocument()
  // Ready is not a gap, so there is nothing to fix and the button just opens it.
  expect(within(card).queryByRole('button', { name: /Sort it in the planner/ })).not.toBeInTheDocument()
  fireEvent.click(within(card).getByRole('button', { name: 'Next session' }))
  expect(within(card).getByText(/^Coming up · /)).toBeInTheDocument()
  expect(within(card).getByText('3 things to sort before launch')).toBeInTheDocument()
  fireEvent.click(within(card).getByRole('button', { name: 'Previous session' }))
  fireEvent.click(within(card).getByRole('button', { name: 'Open it' }))
  const list = await screen.findByRole('region', { name: 'Ready for launch?' })
  expect(within(list).getByText('Ready for launch')).toBeInTheDocument()
  expect(within(list).queryByRole('button')).not.toBeInTheDocument()
})

test('someone who cannot edit plans sees the gaps but no fix buttons', async () => {
  serve({ sessions: [notReady] })
  render(<Calendar org={org} onNavigate={jest.fn()} access={{ plan: false, risk: false }} />)
  const card = await screen.findByRole('region', { name: 'Launch check' })
  expect(within(card).getByText('Choose who’s leading')).toBeInTheDocument()
  expect(within(card).queryByRole('button', { name: /Sort it in the planner/ })).not.toBeInTheDocument()
})
