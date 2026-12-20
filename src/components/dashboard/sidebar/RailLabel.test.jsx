import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { SidebarItem } from './SidebarParts'

test('collapsed rail item names itself the moment it is hovered', () => {
  render(<SidebarItem icon="home" label="Home" collapsed primary="#000" onClick={() => {}} />)
  expect(screen.queryByRole('tooltip')).toBeNull()
  const btn = screen.getByRole('button', { name: 'Home' })
  fireEvent.mouseEnter(btn)
  expect(screen.getByRole('tooltip')).toHaveTextContent('Home')
  fireEvent.mouseLeave(btn)
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('no label when the side bar is open', () => {
  render(<SidebarItem icon="home" label="Home" primary="#000" onClick={() => {}} />)
  fireEvent.mouseEnter(screen.getByRole('button', { name: /Home/ }))
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('hover and keyboard focus lift the icon out, and it settles on leave', () => {
  const { container } = render(<SidebarItem icon="home" label="Home" primary="#000" onClick={() => {}} />)
  const btn = screen.getByRole('button', { name: /Home/ })
  const icon = container.querySelector('.sb-icon')
  expect(icon).not.toHaveAttribute('data-lift')
  fireEvent.mouseEnter(btn)
  expect(icon).toHaveAttribute('data-lift', 'on')
  fireEvent.mouseLeave(btn)
  expect(icon).not.toHaveAttribute('data-lift')
  fireEvent.focus(btn)
  expect(icon).toHaveAttribute('data-lift', 'on')
})
