import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import LaunchActionMenu from './LaunchActionMenu'

const Icon = () => <svg />

test('today’s register leads the menu, above New session', () => {
  const open = jest.fn()
  const onClose = jest.fn()
  render(<LaunchActionMenu open onClose={onClose} reducedMotion actions={[
    { key: 'newSession', label: 'New Session', icon: Icon, onSelect: jest.fn() },
    { key: 'focus:s1', emphasis: 'focus', kind: 'live', label: 'Open live register', hint: 'Youth club · until 19:00', tag: 'Live now', icon: Icon, onSelect: open },
  ]} />)
  const menu = screen.getByRole('menu', { name: 'Quick actions' })
  const buttons = within(menu).getAllByRole('button')
  expect(buttons[0]).toHaveAccessibleName('Live now — Open live register — Youth club · until 19:00')
  expect(within(screen.getByRole('group', { name: 'Happening today' })).getAllByRole('button')).toHaveLength(1)
  fireEvent.click(buttons[0])
  expect(onClose).toHaveBeenCalled()
  expect(open).toHaveBeenCalled()
})

test('with nothing on today, the menu is as before', () => {
  render(<LaunchActionMenu open onClose={jest.fn()} reducedMotion actions={[{ key: 'newSession', label: 'New Session', icon: Icon, onSelect: jest.fn() }]} />)
  expect(screen.queryByRole('group', { name: 'Happening today' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /New Session/ })).toBeInTheDocument()
})
