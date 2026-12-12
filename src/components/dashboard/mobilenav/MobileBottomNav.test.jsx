import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import MobileBottomNav from './MobileBottomNav'

const destinations = [
  { id: 'planner', label: 'Sessions', icon: 'sessions', tab: 'planner' },
  { id: 'registers', label: 'Registers', icon: 'registers', tab: 'registers', badgeKey: 'registers' },
]
const live = (id, extra = {}) => ({
  id, title: id, venueName: 'Fulham Hub', start_time: '16:00:00', end_time: '17:30:00',
  signedIn: 10, total: 14, registerTaken: true, ...extra,
})
const base = {
  tab: 'home', onNavigate: jest.fn(), destinations, badges: {}, dockBadges: {},
  moreBadge: 0, org: { name: 'Riverside Youth Club', logo_url: null }, terms: {},
  onOpenMore: jest.fn(), onNewSession: jest.fn(), onPayments: jest.fn(),
  onCreateForm: jest.fn(), onReportIncident: jest.fn(), onAddVolunteer: jest.fn(),
  onScanQR: jest.fn(), onOpenRegister: jest.fn(), onLogInjury: jest.fn(),
  onMessageFamilies: jest.fn(), onReviewSession: jest.fn(), onViewAccidentBook: jest.fn(),
  canLogInjury: true, canMessage: true,
}
const renderBar = (props = {}) => render(<MobileBottomNav {...base} {...props} />)
const openSheet = () => fireEvent.click(screen.getByRole('button', { name: 'Open quick actions' }))

test('badges: red for jobs, green LIVE for one session, green count at ten', () => {
  const { rerender } = renderBar({
    moment: 'live', liveSessions: [live('Football')],
    dockBadges: { home: { tone: 'red', label: '1' }, sessions: { tone: 'green', label: 'LIVE' }, registers: null },
  })
  expect(screen.getByRole('button', { name: 'Home, 1 needing attention' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sessions, a session is live' })).toBeInTheDocument()
  expect(screen.getByText('LIVE')).toBeInTheDocument()

  rerender(<MobileBottomNav {...base} moment="live"
    liveSessions={Array.from({ length: 10 }, (_, i) => live(`S${i}`))}
    dockBadges={{ home: { tone: 'red', label: '1' }, sessions: { tone: 'green', label: '10' }, registers: { tone: 'red', label: '2' } }} />)
  expect(screen.getByRole('button', { name: 'Sessions, 10 sessions live' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Registers, 2 needing attention' })).toBeInTheDocument()
})

test('no logo: slate disc with a plus and the Launch label beneath', () => {
  const { container } = renderBar()
  expect(screen.getByText('Launch')).toBeInTheDocument()
  expect(container.querySelector('img')).toBeNull()
})

test('with a logo, the disc carries it', () => {
  const { container } = renderBar({ org: { name: 'Riverside', logo_url: 'https://example.test/logo.png' } })
  expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.test/logo.png')
})

test('Launch disc is the big centre tap target, logo scaled with it', () => {
  const { container } = renderBar({ org: { name: 'Riverside', logo_url: 'https://example.test/logo.png' } })
  const disc = screen.getByRole('button', { name: 'Open quick actions' }).firstElementChild
  expect(disc.style.width).toBe('58px')
  expect(disc.style.height).toBe('58px')
  const well = container.querySelector('img').parentElement
  expect(well.style.width).toBe('44px')
  expect(well.style.height).toBe('44px')
})

test('two live: Log an injury forces the picker, your session first, nothing written until picked', () => {
  const onLogInjury = jest.fn()
  renderBar({
    moment: 'live', onLogInjury,
    liveSessions: [live('Cook and Create'), live('Football', { mine: true, lastOpened: true })],
  })
  openSheet()
  fireEvent.click(screen.getByRole('button', { name: /Log an injury/ }))
  expect(onLogInjury).not.toHaveBeenCalled()
  expect(screen.getByText('Log an injury for which session?')).toBeInTheDocument()
  expect(screen.getByText('Your sessions')).toBeInTheDocument()
  expect(screen.getByText(/Nothing is written until you pick/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Cook and Create/ }))
  expect(onLogInjury).toHaveBeenCalledWith(expect.objectContaining({ id: 'Cook and Create' }))
})

test('ten live: picker searches and groups by venue', () => {
  const venues = ['Fulham Hub', 'Watford Leisure Centre', 'Riverside Courts']
  renderBar({
    moment: 'live',
    liveSessions: Array.from({ length: 10 }, (_, i) =>
      live(`Session ${i}`, { venueName: venues[i % 3], mine: i === 0 })),
  })
  openSheet()
  fireEvent.click(screen.getByRole('button', { name: /Message families/ }))
  expect(screen.getByText('Message families from which session?')).toBeInTheDocument()
  expect(screen.getByPlaceholderText(/Search sessions or venues/)).toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/Search sessions or venues/), { target: { value: 'watford' } })
  expect(screen.getByRole('button', { name: /Session 1/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Session 2/ })).toBeNull()
})

test('Registers tab never guesses: one live opens it, several ask', () => {
  const onOpenRegister = jest.fn()
  const { rerender } = renderBar({ moment: 'live', liveSessions: [live('Football')], onOpenRegister })
  fireEvent.click(screen.getByRole('button', { name: 'Registers' }))
  expect(onOpenRegister).toHaveBeenCalledWith(expect.objectContaining({ id: 'Football' }))

  onOpenRegister.mockClear()
  rerender(<MobileBottomNav {...base} moment="live" onOpenRegister={onOpenRegister}
    liveSessions={[live('Football', { mine: true }), live('Cook and Create')]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Registers' }))
  expect(onOpenRegister).not.toHaveBeenCalled()
  expect(screen.getByText('Open which register?')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Cook and Create/ }))
  expect(onOpenRegister).toHaveBeenCalledWith(expect.objectContaining({ id: 'Cook and Create' }))
})

test('quiet day: injury logs as general, sheet leads with New session', () => {
  const onLogInjury = jest.fn()
  renderBar({ moment: 'quiet', liveSessions: [], onLogInjury, nextSession: { title: 'Horse racing', start_time: '09:00:00', location: 'Fulham' } })
  openSheet()
  expect(screen.getByText('No session live')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /New session/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Log an injury/ }))
  expect(onLogInjury).toHaveBeenCalledWith(null)
})

test('just ended: sign out remaining leads, review and message wrap up', () => {
  const ended = live('Football')
  renderBar({ moment: 'ended', liveSessions: [], endedSession: ended, stillSignedIn: 2 })
  openSheet()
  expect(screen.getByText(/Football ended/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Sign out remaining 2/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Review this session/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Message families/ })).toBeInTheDocument()
})
