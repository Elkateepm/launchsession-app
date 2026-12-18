import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import VolunteerDirectory, { asDirectoryEntry } from './VolunteerDirectory'

jest.mock('framer-motion', () => {
  const React = require('react')
  const strip = ({ initial, animate, exit, transition, whileHover, whileTap, layout, ...rest }) => rest
  return { motion: new Proxy({}, { get: (_, tag) => React.forwardRef((p, ref) => React.createElement(tag, { ref, ...strip(p) })) }), AnimatePresence: ({ children }) => children }
})
jest.mock('./VolunteerProfileWindow', () => (props) => <div data-testid="profile-window" data-kind={props.kind} />)
jest.mock('../../lib/jurisdiction', () => ({ useVetting: () => ({ scheme: 'DBS' }), localiseVetting: l => l }))

const base = { org: { id: 'o', name: 'Club' }, sessionStaff: [], sessions: [], training: [], recognition: [] }
const member = { id: 'v1', full_name: 'Amy Ash', email: 'amy@x.org', status: 'active' }
const record = { id: 'r1', first_name: 'Zed', last_name: 'Zane', email: 'zed@x.org', status: 'approved' }

test('asDirectoryEntry gives a record a name and marks it', () => {
  expect(asDirectoryEntry(record)).toMatchObject({ full_name: 'Zed Zane', noLogin: true })
})

test('people added without an invite sit in the directory, with an invite button', () => {
  const onInvite = jest.fn().mockResolvedValue(true)
  render(<VolunteerDirectory {...base} volunteers={[member]} noLogin={[record]} onInvite={onInvite} />)
  expect(screen.getByText('2 volunteers in your organisation · 1 without a login yet')).toBeInTheDocument()
  expect(screen.getByTestId('directory-nologin-r1')).toHaveTextContent('No login yet')
  fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
  expect(onInvite).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', email: 'zed@x.org' }))
})

test('the No login yet filter shows only them; details open the record', () => {
  render(<VolunteerDirectory {...base} volunteers={[member]} noLogin={[record]} initialFilter="no_login" />)
  expect(screen.queryByText('Amy Ash')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Details' }))
  expect(screen.getByTestId('profile-window')).toHaveAttribute('data-kind', 'application')
})

test('no email: says so instead of offering an invite', () => {
  render(<VolunteerDirectory {...base} volunteers={[]} noLogin={[{ ...record, email: '' }]} onInvite={jest.fn()} />)
  expect(screen.queryByRole('button', { name: 'Send invite' })).not.toBeInTheDocument()
  expect(screen.getByText('Add an email to invite')).toBeInTheDocument()
})
