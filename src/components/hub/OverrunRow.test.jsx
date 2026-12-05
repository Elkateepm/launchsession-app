import React from 'react'
import { render, screen } from '@testing-library/react'
import OverrunRow from './OverrunRow'

const session = (extra = {}) => ({
  id: 's1', title: 'Venchie Youth Sessions', session_date: '2026-12-05',
  start_time: '15:00', end_time: '17:00', location: 'Hays Business Centre', ...extra,
})
const stats = (extra = {}) => ({ signedIn: 2, signedOut: 1, expected: 0, absent: 0, ...extra })
const props = (extra = {}) => ({
  session: session(), stats: stats(), staffCount: 3,
  end: new Date(Date.now() - 4 * 3600 * 1000),
  onOpen: jest.fn(), onExpand: jest.fn(), ...extra,
})

test('a walk-in session shows staff on session instead of absent', () => {
  render(<OverrunRow {...props({ session: session({ allow_walk_ins: true }), staffCount: 4 })} />)
  expect(screen.getByText('Staff')).toBeInTheDocument()
  expect(screen.queryByText('Absent')).not.toBeInTheDocument()
  // 2 signed in + 1 signed out attended, 4 staff on the session.
  expect(screen.getByText('4')).toBeInTheDocument()
})

test('a booked session still shows absent', () => {
  render(<OverrunRow {...props({ session: session({ allow_walk_ins: false }), stats: stats({ absent: 2 }) })} />)
  expect(screen.getByText('Absent')).toBeInTheDocument()
  expect(screen.queryByText('Staff')).not.toBeInTheDocument()
  expect(screen.getByText('2')).toBeInTheDocument()
})

test('a walk-in with no names yet still says so', () => {
  render(<OverrunRow {...props({ session: session({ allow_walk_ins: true }), stats: stats({ signedIn: 0, signedOut: 0 }) })} />)
  expect(screen.getByText('No names on the register yet')).toBeInTheDocument()
})
