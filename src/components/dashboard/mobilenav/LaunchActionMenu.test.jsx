import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import LaunchActionMenu from './LaunchActionMenu'

test('the sheet names its session, leads with the job of the moment, and pairs safety', () => {
  const openRegister = jest.fn()
  const logInjury = jest.fn()
  const report = jest.fn()
  render(<LaunchActionMenu
    open onClose={jest.fn()} reducedMotion
    context={{ title: 'Live now: After-School Football', sub: 'Fulham Hub · 18 of 24 signed in', live: true, canChange: false }}
    bigAction={{ label: 'Open register — After-School Football', hint: 'Fulham Hub', onClick: openRegister }}
    actions={[{ key: 'messageFamilies', label: 'Message families', group: 'In this session', onClick: jest.fn() }]}
    safety={{ onLogInjury: logInjury, onReportIncident: report, onViewAccidentBook: jest.fn() }}
  />)
  const menu = screen.getByRole('menu', { name: 'Quick actions' })
  expect(within(menu).getByText('Live now: After-School Football')).toBeInTheDocument()
  const buttons = within(menu).getAllByRole('button')
  expect(buttons[0]).toHaveAccessibleName(/Open register — After-School Football/)
  fireEvent.click(buttons[0])
  expect(openRegister).toHaveBeenCalled()

  // Injury and incident are distinct cards with distinct destinations.
  expect(screen.getByText('Safety — pick the right one')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Log an injury/ }))
  expect(logInjury).toHaveBeenCalled()
  expect(report).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /Report incident/ }))
  expect(report).toHaveBeenCalled()
  expect(screen.getByRole('button', { name: /View accident book/ })).toBeInTheDocument()
})

test('several live: the strip summarises and offers Change', () => {
  const change = jest.fn()
  render(<LaunchActionMenu
    open onClose={jest.fn()} reducedMotion
    context={{ title: '10 sessions live · 142 signed in', sub: '3 venues', live: true, canChange: true }}
    onChangeContext={change}
    bigAction={{ label: 'Open register — Football', onClick: jest.fn() }}
    actions={[]}
    safety={null}
  />)
  expect(screen.getByText('10 sessions live · 142 signed in')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Change' }))
  expect(change).toHaveBeenCalled()
})

test('a quiet day still offers the safety pair', () => {
  render(<LaunchActionMenu
    open onClose={jest.fn()} reducedMotion
    context={{ title: 'No session live', sub: 'Next: Horse racing 09:00', live: false, canChange: false }}
    bigAction={{ label: 'New session', onClick: jest.fn() }}
    actions={[]}
    safety={{ onLogInjury: jest.fn(), onReportIncident: jest.fn() }}
  />)
  expect(screen.getByRole('button', { name: /Log an injury/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Report incident/ })).toBeInTheDocument()
})
