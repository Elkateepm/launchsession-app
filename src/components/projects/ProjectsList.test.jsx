import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import ProjectsList from './ProjectsList'

let rows = {}
const builder = table => {
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q, then: (res, rej) => Promise.resolve({ data: rows[table] || [] }).then(res, rej) }
  return q
}
jest.mock('../../lib/supabase', () => ({ supabase: { from: t => builder(t), rpc: jest.fn() } }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('../../lib/today', () => ({ todayInLondon: () => '2026-11-26' }))
// sessionPhase with the clock fixed at 10:00 on the mocked today, so
// "live now" does not depend on when the test runs.
jest.mock('../../lib/sessionPhase', () => ({
  londonDate: () => '2026-11-26',
  londonNow: () => '2026-11-26T10:00:00',
  sessionPhase: s => {
    if (s.status === 'cancelled' || s.cancelled_at) return 'cancelled'
    if (s.status === 'draft') return 'draft'
    if (s.closed_at || s.status === 'completed') return 'completed'
    if (!s.session_date) return 'upcoming'
    const overnight = s.end_time && s.start_time && s.end_time < s.start_time
    const multiDay = ['trip', 'residential', 'holiday'].includes(s.session_type)
    const endDate = (overnight || multiDay) && s.end_date > s.session_date ? s.end_date : s.session_date
    const clock = '2026-11-26T10:00:00'
    if (clock > `${endDate}T${(s.end_time || '23:59:59').padEnd(8, ':00')}`) return 'completed'
    return clock >= `${s.session_date}T${(s.start_time || '00:00:00').padEnd(8, ':00')}` ? 'live' : 'upcoming'
  },
}))
jest.mock('./ProjectWizard', () => ({ __esModule: true, default: ({ initialHoliday }) => <div role="dialog">wizard {initialHoliday || 'blank'}</div>, PROJECT_TYPES: [{ key: 'holiday_project', label: 'Holiday Project' }] }))

const org = { id: 'o1', name: 'Riverside', primary_color: '#0E7C86' }

test('with no projects, invites the first one and offers school holidays', async () => {
  rows = { projects: [] }
  render(<ProjectsList org={org} session={{}} onNavigate={jest.fn()} />)
  expect(await screen.findByText('Plan your first programme')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Christmas holidays 2026/ }))
  expect(screen.getByRole('dialog')).toHaveTextContent('wizard 2026-12-21')
})

test('spotlights the live project and groups the rest', async () => {
  rows = {
    projects: [
      { id: 'a', name: 'Autumn scheme', start_date: '2026-11-23', end_date: '2026-11-27', project_type: 'holiday_project' },
      { id: 'b', name: 'Christmas club', start_date: '2026-12-21', end_date: '2026-12-24' },
      { id: 'c', name: 'October half term', start_date: '2026-10-26', end_date: '2026-10-30' },
    ],
    sessions: [{ id: 's1', project_id: 'a', session_date: '2026-11-23', title: 'Day 1' }, { id: 's2', project_id: 'a', session_date: '2026-11-27', title: 'Day 5' }],
    attendance: [{ session_id: 's1', child_id: 'k1', status: 'signed_out' }],
  }
  const onNavigate = jest.fn()
  render(<ProjectsList org={org} session={{}} onNavigate={onNavigate} />)
  expect(await screen.findByRole('heading', { name: 'Autumn scheme' })).toBeInTheDocument()
  // Inside its dates but with no session today: in progress, not live.
  expect(screen.getByText('In progress')).toBeInTheDocument()
  expect(screen.queryByText('Happening now')).toBeNull()
  expect(screen.queryByText('Live')).toBeNull()
  // The strip at the top says what is on now: nothing today, next up Friday.
  expect(screen.getByText('Nothing on today')).toBeInTheDocument()
  expect(screen.getByText(/Next up: Autumn scheme · Fri 27 Nov/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: /Coming up/ })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: /Finished/ })).toBeInTheDocument()
  expect(screen.getByText('Together so far')).toBeInTheDocument()
  // Christmas is covered by a project, so the nudge offers the next holiday.
  expect(screen.getByText(/February half term 2027 is coming up/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Open project/ }))
  expect(onNavigate).toHaveBeenCalledWith('projects', { projectId: 'a' })
})

test('only a session actually running is live; the rest say on today or name the next session', async () => {
  rows = {
    projects: [
      { id: 'res', name: 'Residential week', start_date: '2026-11-25', end_date: '2026-11-27' },
      { id: 'ran', name: 'Morning club', start_date: '2026-11-23', end_date: '2026-11-27' },
      { id: 'wk', name: 'Weekly club', start_date: '2026-03-08', end_date: '2027-02-17' },
    ],
    sessions: [
      // A residential spanning today is running at any hour of the day.
      { id: 's1', project_id: 'res', session_date: '2026-11-25', end_date: '2026-11-27', session_type: 'residential', start_time: '09:00:00', end_time: '17:00:00', title: 'Residential' },
      // Ran this morning and the register is closed: on today, not live.
      { id: 's2', project_id: 'ran', session_date: '2026-11-26', start_time: '07:30:00', end_time: '08:30:00', closed_at: '2026-11-26T08:31:00Z', title: 'Morning club' },
      { id: 's3', project_id: 'wk', session_date: '2026-11-24', start_time: '18:00:00', end_time: '20:00:00', title: 'Weekly club' },
      { id: 's4', project_id: 'wk', session_date: '2026-12-08', start_time: '18:00:00', end_time: '20:00:00', title: 'Weekly club' },
    ],
    attendance: [],
  }
  render(<ProjectsList org={org} session={{}} onNavigate={jest.fn()} />)
  // The residential is the spotlight and is live now.
  expect(await screen.findByRole('heading', { name: 'Residential week' })).toBeInTheDocument()
  expect(screen.getByText('Live now')).toBeInTheDocument()
  expect(screen.getByText(/Live now — Residential week/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: /In progress/ })).toBeInTheDocument()
  expect(screen.getByText('On today')).toBeInTheDocument()
  expect(screen.getByText('In progress', { selector: 'span' })).toBeInTheDocument()
  expect(screen.getByText(/Next: Tue 8 Dec/)).toBeInTheDocument()
  expect(screen.queryByText('Happening now')).toBeNull()
})
