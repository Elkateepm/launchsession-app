import React from 'react'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import DaySnapshot from './DaySnapshot'

// Rows the snapshot reads for one day: attendance, session_staff and the
// door headcounts, filtered by session id the way PostgREST would.
const mockDb = { attendance: [], session_staff: [], session_headcounts: [] }
jest.mock('../../lib/supabase', () => {
  const from = table => {
    const filters = []
    const q = {
      select: () => q,
      eq: (k, v) => { filters.push(r => r[k] === v); return q },
      in: (k, v) => { filters.push(r => v.includes(r[k])); return q },
      order: () => q,
      range: () => q,
      then: (res, rej) => Promise.resolve({ data: mockDb[table].filter(r => filters.every(f => f(r))), error: null }).then(res, rej),
    }
    return q
  }
  return { supabase: { from } }
})
jest.mock('../../context/ModuleAccessContext', () => ({ useModuleAccess: () => ({ levels: null }) }))
jest.mock('../sessions/SessionPeople', () => ({
  SessionPeopleSheet: ({ session, past, onClose }) => (
    <div role="dialog" aria-label="Who’s coming sheet">{session.title}{past ? ' (past)' : ''}<button onClick={onClose}>Close who</button></div>
  ),
}))

const terms = { session: 'session', sessions: 'sessions', people: 'young people' }
const org = { id: 'o1', primary_color: '#7C3AED' }
// Far in the past and future, so "now" (the real clock) cannot move them.
const PAST = '2020-03-02', FUTURE = '2099-03-03'
const sessions = [
  { id: 'p1', title: 'Football', session_date: PAST, start_time: '10:00:00', end_time: '12:00:00', location: 'Main hall', session_type: 'sport' },
  { id: 'f1', title: 'Art club', session_date: FUTURE, start_time: '17:00:00', end_time: '19:00:00', location: 'Studio', session_type: 'activity' },
  { id: 'f0', title: 'Drama', session_date: FUTURE, start_time: '15:00:00', end_time: '16:00:00', status: 'cancelled' },
]

const renderSnapshot = async (props = {}) => {
  const handlers = { onClose: jest.fn(), onOpenRegister: jest.fn(), onReport: jest.fn(), onPlan: jest.fn(), onCalendar: jest.fn() }
  const utils = render(<DaySnapshot org={org} date={FUTURE} today="2026-12-09" sessions={sessions} terms={terms}
    can={{ registers: true, report: true, people: true }} canPlan peopleAccess={{}} {...handlers} {...props} />)
  // Let the day's people load, so no update lands after a test.
  await act(async () => {})
  return { ...utils, ...handlers }
}

const mockMatchMedia = reduce => {
  window.matchMedia = jest.fn().mockImplementation(q => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }))
}

beforeEach(() => {
  mockMatchMedia(true)
  mockDb.attendance = [
    { session_id: 'f1', status: 'expected' }, { session_id: 'f1', status: 'expected' }, { session_id: 'f1', status: 'expected' },
    { session_id: 'p1', status: 'signed_out' }, { session_id: 'p1', status: 'absent' },
  ]
  mockDb.session_staff = [
    { session_id: 'f1', user_id: 'u1', role: 'lead' }, { session_id: 'f1', user_id: 'u2', role: 'support' },
    { session_id: 'f1', user_id: 'v1', role: 'volunteer' },
  ]
  mockDb.session_headcounts = [{ session_id: 'p1', org_id: 'o1', new_count: 2, returning_count: 4 }]
})

describe('DaySnapshot', () => {
  it('is a labelled dialog listing every session that day with status and people', async () => {
    await renderSnapshot()
    const dialog = screen.getByRole('dialog', { name: 'Tuesday 3 March' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText('1 session · 1 cancelled')).toBeInTheDocument()
    const items = within(dialog).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    const art = within(items[0]).getByRole('article', { name: 'Art club, 17:00–19:00, Upcoming' })
    expect(within(art).getByText('Studio')).toBeInTheDocument()
    await waitFor(() => expect(within(art).getByRole('group', { name: '3 young people expected, 2 staff, 1 volunteer' })).toBeInTheDocument())
    // A cancelled session shows, without numbers or actions.
    const drama = within(items[1]).getByRole('article', { name: /Drama.*Cancelled/ })
    expect(within(drama).queryByRole('button')).toBeNull()
  })

  it('opens the register for an upcoming session and closes itself', async () => {
    const { onOpenRegister, onClose } = await renderSnapshot()
    fireEvent.click(screen.getByRole('button', { name: 'Open register: Art club' }))
    expect(onClose).toHaveBeenCalled()
    expect(onOpenRegister).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' }))
  })

  it('counts people at the door as attended once a session is past, and offers its report', async () => {
    const { onReport } = await renderSnapshot({ date: PAST })
    await waitFor(() => expect(screen.getByRole('group', { name: '7 attended · 6 counted, 0 staff, 0 volunteers' })).toBeInTheDocument())
    expect(screen.getByText('Completed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Session report: Football' }))
    expect(onReport).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
  })

  it('opens Who’s coming over the snapshot, and Esc then closes only that', async () => {
    const { onClose } = await renderSnapshot({ date: PAST })
    fireEvent.click(screen.getByRole('button', { name: 'Who’s coming: Football' }))
    expect(screen.getByRole('dialog', { name: 'Who’s coming sheet' })).toHaveTextContent('Football (past)')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    // Clicking inside the sheet never reaches the snapshot's backdrop.
    fireEvent.click(screen.getByRole('button', { name: 'Close who' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Who’s coming sheet' })).toBeNull()
  })

  it('shows a friendly empty day with Plan a session for that date', async () => {
    const { onPlan, onClose } = await renderSnapshot({ date: '2099-03-04' })
    expect(screen.getByText('A free day')).toBeInTheDocument()
    expect(screen.getByText('Nothing planned')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Plan a session →' }))
    expect(onClose).toHaveBeenCalled()
    expect(onPlan).toHaveBeenCalledWith('2099-03-04')
  })

  it('does not offer to plan a day that has gone, or when the user cannot plan', async () => {
    const { unmount } = await renderSnapshot({ date: '2020-03-03' })
    expect(screen.getByText('Nothing ran this day')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Plan a/ })).toBeNull()
    unmount()
    await renderSnapshot({ date: '2099-03-04', canPlan: false })
    expect(screen.queryByRole('button', { name: /Plan a/ })).toBeNull()
  })

  it('moves between days with the arrows and the arrow keys', async () => {
    await renderSnapshot()
    fireEvent.click(screen.getByRole('button', { name: 'Next day, Wednesday 4 March' }))
    await act(async () => {})
    expect(screen.getByRole('dialog', { name: 'Wednesday 4 March' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    await act(async () => {})
    expect(screen.getByRole('dialog', { name: 'Tuesday 3 March' })).toBeInTheDocument()
  })

  it('closes with Esc, the × button, or a tap outside, and puts focus back', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const first = await renderSnapshot()
    expect(screen.getByRole('button', { name: 'Close snapshot' })).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(first.onClose).toHaveBeenCalledTimes(1)
    first.unmount()
    expect(opener).toHaveFocus()

    const second = await renderSnapshot()
    fireEvent.click(screen.getByRole('button', { name: 'Close snapshot' }))
    expect(second.onClose).toHaveBeenCalledTimes(1)
    second.unmount()

    const third = await renderSnapshot()
    fireEvent.click(screen.getByRole('dialog', { name: 'Tuesday 3 March' }))
    expect(third.onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('day-snapshot-backdrop'))
    expect(third.onClose).toHaveBeenCalledTimes(1)
    opener.remove()
  })

  it('keeps Tab inside the card', async () => {
    await renderSnapshot()
    const close = screen.getByRole('button', { name: 'Close snapshot' })
    const buttons = within(screen.getByRole('dialog', { name: 'Tuesday 3 March' })).getAllByRole('button')
    const last = buttons[buttons.length - 1]
    // jsdom has no layout; make every button count as visible.
    buttons.forEach(b => { b.getClientRects = () => [{}] })
    last.focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(buttons[0]).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
    expect(close).toBeInTheDocument()
  })

  it('animates its rows in, and waits for the close animation, unless motion is reduced', async () => {
    jest.useFakeTimers()
    mockMatchMedia(false)
    const { onClose } = await renderSnapshot()
    const item = screen.getAllByRole('listitem')[0]
    expect(item).toHaveClass('ls-snap-row')
    expect(item.style.animationDelay).toBe('140ms')
    expect(screen.getAllByRole('listitem')[1].style.animationDelay).toBe('210ms')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { jest.advanceTimersByTime(220) })
    expect(onClose).toHaveBeenCalledTimes(1)
    jest.useRealTimers()
  })

  it('reduced motion: no row animation and an instant close', async () => {
    const { onClose } = await renderSnapshot()
    expect(screen.getAllByRole('listitem')[0]).not.toHaveClass('ls-snap-row')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('offers the calendar for the day', async () => {
    const { onCalendar } = await renderSnapshot()
    fireEvent.click(screen.getByRole('button', { name: /Open this day in the calendar/ }))
    expect(onCalendar).toHaveBeenCalledWith(FUTURE)
  })
})
