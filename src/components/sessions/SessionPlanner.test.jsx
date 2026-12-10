import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { addDays, format, parseISO } from 'date-fns'
import SessionPlanner from './SessionPlanner'
import * as cardCanvas from './share/cardCanvas'
import { supabase } from '../../lib/supabase'
import { londonDate } from '../../lib/sessionPhase'

jest.mock('../../lib/supabase', () => ({ supabase: {
  auth: { getSession: jest.fn(), getUser: jest.fn(), onAuthStateChange: jest.fn() },
  from: jest.fn(), storage: { from: jest.fn() }, rpc: jest.fn(),
} }))
jest.mock('../../hooks/useOrgSettings', () => ({ useOrgSettings: () => ({ groups: [], refetch: jest.fn() }) }))
jest.mock('../shared/SignedImg', () => () => null)

const org = { id: 'o1', name: 'Example organisation', slogan: 'Every child counts here', primary_color: '#6745db', secondary_color: '#137d68', logo_url: 'https://example.test/logo.png' }
const tomorrow = format(addDays(parseISO(londonDate()), 1), 'yyyy-MM-dd')

function serve(sessions) {
  supabase.from.mockImplementation(table => {
    const result = { data: table === 'sessions' ? sessions : [], error: null }
    const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
    for (const method of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'range', 'limit', 'not', 'is', 'single', 'maybeSingle']) query[method] = jest.fn(() => query)
    return query
  })
}

beforeEach(() => { sessionStorage.clear() })

test('the page carries the organisation logo and name, and says what the page is for', async () => {
  serve([])
  const { container } = render(<SessionPlanner org={org} onNavigate={() => {}} />)
  expect(await screen.findByText('Example organisation')).toBeInTheDocument()
  // The page's own line, not the organisation's slogan repeated on every page.
  expect(screen.getByText('Your plans, people and registers in one place.')).toBeInTheDocument()
  expect(screen.queryByText('Every child counts here')).toBeNull()
  expect(container.querySelector('img[src="https://example.test/logo.png"]')).not.toBeNull()
})

test('the banner names the next session when nothing is live', async () => {
  serve([{ id: 's1', org_id: 'o1', title: 'Football', session_date: tomorrow, start_time: '16:00:00', end_time: '18:00:00', status: 'scheduled' }])
  render(<SessionPlanner org={org} onNavigate={() => {}} />)
  expect(await screen.findByText('Tomorrow · 16:00')).toBeInTheDocument()
  expect(screen.getByText('Next session')).toBeInTheDocument()
})

test('the banner counts sessions that are running now', async () => {
  serve([{ id: 's1', org_id: 'o1', title: 'Drop-in', session_date: londonDate(), start_time: '00:00:00', end_time: '23:59:59', status: 'scheduled' }])
  render(<SessionPlanner org={org} onNavigate={() => {}} />)
  expect(await screen.findByText('1 session running')).toBeInTheDocument()
  expect(screen.getByText('Live now')).toBeInTheDocument()
})

test('delivery shortcuts lead to Registers and Today', async () => {
  serve([])
  const onNavigate = jest.fn()
  render(<SessionPlanner org={org} onNavigate={onNavigate} />)
  const shortcuts = await screen.findByRole('navigation', { name: 'Delivery shortcuts' })
  fireEvent.click(shortcuts.querySelector('button'))
  expect(onNavigate).toHaveBeenCalledWith('registers')
  fireEvent.click(screen.getByRole('button', { name: /Today/ }))
  expect(onNavigate).toHaveBeenCalledWith('today')
})

test('on a phone the shortcuts move into the options menu so the actions fit one row', async () => {
  const width = window.innerWidth
  window.innerWidth = 390
  try {
    serve([])
    const onNavigate = jest.fn()
    render(<SessionPlanner org={org} onNavigate={onNavigate} />)
    await screen.findByText('Example organisation')
    expect(screen.queryByRole('navigation', { name: 'Delivery shortcuts' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More options' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registers' }))
    expect(onNavigate).toHaveBeenCalledWith('registers')
  } finally {
    window.innerWidth = width
  }
})

test('New session opens a fresh page every time it is pressed, not only the first', async () => {
  serve([])
  supabase.rpc.mockResolvedValue({ data: [], error: null })
  localStorage.clear()
  const { rerender } = render(<SessionPlanner org={org} onNavigate={() => {}} autoOpenWizard={1} />)
  expect(await screen.findByRole('heading', { name: 'New session' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(await screen.findByText('Your plans, people and registers in one place.')).toBeInTheDocument()
  // The dashboard counts presses. It used to send true both times, which
  // changed nothing and left the second press doing nothing.
  rerender(<SessionPlanner org={org} onNavigate={() => {}} autoOpenWizard={2} />)
  expect(await screen.findByRole('heading', { name: 'New session' })).toBeInTheDocument()
})

test('an edit link opens that session once, not again each time the list reloads', async () => {
  supabase.rpc.mockResolvedValue({ data: [], error: null })
  const row = { id: 's1', org_id: 'o1', title: 'Football', session_date: tomorrow, start_time: '16:00:00', end_time: '18:00:00', status: 'scheduled' }
  serve([row])
  const { rerender } = render(<SessionPlanner org={org} onNavigate={() => {}} initialEditSessionId="s1" />)
  expect(await screen.findByRole('heading', { name: 'Edit Football' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  rerender(<SessionPlanner org={{ ...org, id: 'o2' }} onNavigate={() => {}} initialEditSessionId="s1" />)
  expect(await screen.findByText('Your plans, people and registers in one place.')).toBeInTheDocument()
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(screen.queryByRole('heading', { name: 'Edit Football' })).toBeNull()
})

test('a template saves with no capacity, and the field says it is optional', async () => {
  serve([])
  const inserts = []
  supabase.from.mockImplementation(table => {
    const result = { data: [], error: null }
    const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
    for (const method of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'range', 'limit', 'not', 'is', 'single', 'maybeSingle']) query[method] = jest.fn(() => query)
    query.insert = jest.fn(payload => { inserts.push([table, payload]); return query })
    query.update = jest.fn(() => query)
    return query
  })
  render(<SessionPlanner org={org} onNavigate={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Templates' }))
  fireEvent.click((await screen.findAllByRole('button', { name: /New Template/ }))[0])
  expect(await screen.findByText(/Max capacity/)).toBeInTheDocument()
  expect(screen.getAllByText('(optional)').length).toBeGreaterThan(0)
  fireEvent.change(screen.getByPlaceholderText('e.g. Friday Football'), { target: { value: 'Friday club' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create template' }))
  await waitFor(() => expect(inserts.length).toBe(1))
  expect(inserts[0][0]).toBe('session_templates')
  expect(inserts[0][1]).toMatchObject({ name: 'Friday club', max_capacity: null, volunteer_limit: null })
})

test('staff can share the selected card and adjust its public details without editing the session', async () => {
  const row = { id: 'share1', org_id: org.id, title: 'Cook and Create', location: 'Club kitchen', session_date: tomorrow, status: 'scheduled', internal_notes: 'Staff only' }
  serve([row, { ...row, id: 'share2', title: 'Football' }])
  const canvas = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  try {
    render(<SessionPlanner org={org} userRole="staff" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Share session · Cook and Create' }))
    expect(screen.getByRole('dialog', { name: 'Share session' })).toBeInTheDocument()
    expect(screen.getByLabelText('Artwork')).toHaveValue('cooking')
    fireEvent.click(screen.getByRole('button', { name: 'Preview message' }))
    expect(screen.getByLabelText('Message to share').value).toContain('Club kitchen')
    fireEvent.click(screen.getByLabelText('Venue'))
    expect(screen.getByLabelText('Message to share').value).not.toMatch(/Club kitchen|Staff only|Football/)
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
    expect(screen.getAllByText(/Club kitchen/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Share session · Football' }))
    expect(screen.getByLabelText('Artwork')).toHaveValue('football')
    expect(screen.getByLabelText('Venue')).toBeChecked()
  } finally { canvas.mockRestore() }
})

test.each([1440, 390])('at %ipx the row previews the same public card it opens', async width => {
  const originalWidth = window.innerWidth
  window.innerWidth = width
  const paint = jest.spyOn(cardCanvas, 'paintCard').mockReturnValue(() => {})
  try {
    const row = { id: 's1', org_id: org.id, title: 'Friday Youth Night', session_date: tomorrow, location: 'Club hall', internal_notes: 'Staff only' }
    serve([row, { ...row, id: 's2', title: 'Football' }])
    render(<SessionPlanner org={org} userRole="staff" />)
    const preview = await screen.findByRole('button', { name: 'Preview and share session · Football' })
    const thumbnail = paint.mock.calls.find(([canvas]) => preview.contains(canvas))[1]
    expect(thumbnail.card).toMatchObject({ title: 'Football', name: org.name, scene: 'football' })
    expect(thumbnail.card.message).toContain('Club hall')
    expect(thumbnail.card.message).not.toContain('Staff only')
    fireEvent.click(preview)
    const dialog = screen.getByRole('dialog', { name: 'Share session' })
    const fullSize = paint.mock.calls.find(([canvas]) => dialog.contains(canvas))[1]
    expect(fullSize).toEqual(thumbnail)
  } finally {
    paint.mockRestore()
    window.innerWidth = originalWidth
  }
})

test('the external share action follows the staff roles used by Share today', async () => {
  serve([{ id: 'private', org_id: org.id, title: 'Football', session_date: tomorrow, status: 'scheduled' }])
  render(<SessionPlanner org={org} userRole="volunteer" />)
  await screen.findByRole('button', { name: 'View session details for Football' })
  expect(screen.queryByRole('button', { name: /share session/i })).not.toBeInTheDocument()
})

test('Manage in Sessions from Home clears a search that would hide the session and rings its card', async () => {
  supabase.rpc.mockResolvedValue({ data: [], error: null })
  sessionStorage.setItem('ls_planner_view_o1', JSON.stringify({ tab: 'cancelled', search: 'nothing matches this' }))
  const scroll = jest.fn()
  Element.prototype.scrollIntoView = scroll
  serve([{ id: 's9', org_id: 'o1', title: 'Swimming Session', session_date: tomorrow, start_time: '16:30:00', end_time: '17:30:00', status: 'scheduled' }])
  const { container } = render(<SessionPlanner org={org} onNavigate={() => {}} initialFocusSessionId="s9" />)
  await waitFor(() => expect(container.querySelector('[data-session-card="s9"]')).toHaveClass('ls-session-card-focus'))
  expect(screen.getByRole('searchbox', { name: /Search/ })).toHaveValue('')
  await waitFor(() => expect(scroll).toHaveBeenCalled())
  expect(document.activeElement).toBe(container.querySelector('[data-session-card="s9"]'))
})
