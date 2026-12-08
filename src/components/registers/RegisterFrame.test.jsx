import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import RegisterFrame from './RegisterFrame'

test('the frame is brand-coloured with the branding package', () => {
  render(<RegisterFrame org={{ branding_enabled: true, primary_color: '#0E7C3A' }} isMobile onClose={() => {}}><p>inside</p></RegisterFrame>)
  const dialog = screen.getByRole('dialog', { name: 'Register' })
  expect(dialog.getAttribute('data-register-branded')).toBe('true')
  expect(dialog.getAttribute('style')).not.toContain('background: var(--surface)')
  expect(dialog.style.getPropertyValue('--rg-text')).toBe('#fff')
})

test('the frame is white without it, and the × still leaves the register', () => {
  const onClose = jest.fn()
  render(<RegisterFrame org={{ branding_enabled: false, primary_color: '#0E7C3A' }} isMobile onClose={onClose}><p>inside</p></RegisterFrame>)
  const dialog = screen.getByRole('dialog', { name: 'Register' })
  expect(dialog.getAttribute('data-register-branded')).toBe('false')
  expect(dialog.style.getPropertyValue('--rg-solid')).toBe('var(--surface)')
  expect(screen.getByText('inside')).toBeInTheDocument()
  const close = screen.getByRole('button', { name: 'Leave the register (it stays open)' })
  expect(close.style.width).toBe('44px')
  fireEvent.click(close)
  expect(onClose).toHaveBeenCalled()
})
