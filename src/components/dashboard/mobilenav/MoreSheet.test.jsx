import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import MoreSheet from './MoreSheet'
import { moreSections } from './mobileNav'

const ctx = (over = {}) => ({
  hasModule: () => true,
  isAdmin: true,
  isManager: true,
  moduleLevel: () => 'edit',
  hiddenItems: [],
  ...over,
})
const sectionsFor = (over = {}) => moreSections(ctx(over), {
  exclude: ['planner', 'registers'],
  officeTabCount: 3,
})

const base = {
  org: { name: 'Solidarity Sports', logo_url: 'https://example.test/logo.png', primary_color: '#3B5BDB' },
  terms: { People: 'Young People', people: 'young people', session: 'session', sessions: 'sessions' },
  sections: sectionsFor(),
  badges: {},
  onSelect: jest.fn(),
  onClose: jest.fn(),
  onPinsChange: jest.fn(),
}
const renderSheet = (props = {}) => render(<MoreSheet {...base} {...props} />)

test('the organisation leads: its name, its logo, its colours', () => {
  const { container } = renderSheet()
  expect(screen.getByText('Solidarity Sports')).toBeInTheDocument()
  expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.test/logo.png')
  expect(screen.getByRole('dialog', { name: 'More at Solidarity Sports' })).toBeInTheDocument()
})

test('no branding: slate fallback, no logo, still the org name', () => {
  const { container } = renderSheet({ org: { name: 'New Club', logo_url: null } })
  expect(screen.getByText('New Club')).toBeInTheDocument()
  expect(container.querySelector('img')).toBeNull()
})

test('Needs you collapses to All caught up when there is nothing', () => {
  renderSheet()
  expect(screen.getByText(/All caught up/)).toBeInTheDocument()
})

test('Needs you lists the jobs and tapping one goes to its area', () => {
  const onSelect = jest.fn()
  renderSheet({ attention: 2, badges: { volunteers: 1 }, liveCount: 3, onSelect })
  expect(screen.getByText('2 things need attention')).toBeInTheDocument()
  expect(screen.getByText('1 volunteer waiting for a yes')).toBeInTheDocument()
  expect(screen.getByText('3 sessions live now')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /1 volunteer waiting/ }))
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'volunteers', tab: 'volunteers' }))
})

test('search filters by synonym and hides pins and Needs you while typing', () => {
  renderSheet({ attention: 1 })
  fireEvent.change(screen.getByLabelText('Find an area'), { target: { value: 'gift aid' } })
  expect(screen.getByRole('button', { name: 'Fundraising' })).toBeInTheDocument()
  expect(screen.queryByText('Pinned for you')).toBeNull()
  expect(screen.queryByText('Needs you')).toBeNull()
  expect(screen.getByText(/areas? matching/)).toBeInTheDocument()
})

test('search with no match says so and can be cleared', () => {
  renderSheet()
  fireEvent.change(screen.getByLabelText('Find an area'), { target: { value: 'zzzz' } })
  expect(screen.getByText(/Nothing matches/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show everything' }))
  expect(screen.getByText('Pinned for you')).toBeInTheDocument()
})

test('staff never see admin or manager areas, in rows or search', () => {
  renderSheet({ sections: sectionsFor({ isAdmin: false, isManager: false }) })
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Team' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Find an area'), { target: { value: 'billing' } })
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull()
})

test('pins: defaults show, edit mode pins and unpins through the callback', () => {
  const onPinsChange = jest.fn()
  renderSheet({ onPinsChange })
  expect(screen.getByText('Pinned for you')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Edit pins' }))
  // Calendar is a default pin; unpinning it reports the remaining three.
  fireEvent.click(screen.getAllByRole('button', { name: 'Unpin Calendar' })[0])
  expect(onPinsChange).toHaveBeenCalledWith(expect.not.arrayContaining(['calendar']))
  expect(onPinsChange.mock.calls[0][0]).toHaveLength(3)
})

test('a fifth pin is refused with the reason on screen', () => {
  const onPinsChange = jest.fn()
  renderSheet({ onPinsChange })
  fireEvent.click(screen.getByRole('button', { name: 'Edit pins' }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Pin Safeguarding Hub' })[0])
  expect(onPinsChange).not.toHaveBeenCalled()
  expect(screen.getByText(/unpin one first/)).toBeInTheDocument()
})

test('saved pins for areas now hidden do not render', () => {
  renderSheet({
    sections: sectionsFor({ isAdmin: false, isManager: false }),
    savedPins: ['team', 'settings', 'volunteers'],
  })
  expect(screen.queryByRole('button', { name: 'Team' })).toBeNull()
  expect(screen.getAllByRole('button', { name: 'Volunteers' }).length).toBeGreaterThan(0)
})

test('tapping an area selects it; the QR row is an action', () => {
  const onSelect = jest.fn()
  renderSheet({ onSelect })
  fireEvent.click(screen.getByRole('button', { name: 'Accident book' }))
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ tab: 'safeguarding', subTab: 'injuries' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sign-up QR' }))
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ action: 'qr' }))
})

test('live state replaces the hint where a real count exists', () => {
  renderSheet({ stateLines: { fundraising: '£184.20 Gift Aid ready to reclaim' } })
  expect(screen.getByText('£184.20 Gift Aid ready to reclaim')).toBeInTheDocument()
})
