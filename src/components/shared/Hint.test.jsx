import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import Hint, { hintDismissed } from './Hint'

beforeEach(() => localStorage.clear())

test('a tip shows until "Got it", and stays hidden on this device after', () => {
  const { unmount } = render(<Hint id="t1" title="Taking the register">Tap a name to sign someone in.</Hint>)
  expect(screen.getByRole('note', { name: 'Taking the register' })).toHaveTextContent('Tap a name')
  fireEvent.click(screen.getByRole('button', { name: /Hide the tip/ }))
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
  expect(hintDismissed('t1')).toBe(true)
  unmount()
  render(<Hint id="t1" title="Taking the register">Tap a name.</Hint>)
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
})

test('a tip still shows when the browser refuses storage', () => {
  const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  render(<Hint id="t2">Plan it here.</Hint>)
  expect(screen.getByRole('note')).toHaveTextContent('Plan it here.')
  spy.mockRestore()
})

test('a tip can carry one action', () => {
  const go = jest.fn()
  render(<Hint id="t3" action="Show me" onAction={go}>Something useful.</Hint>)
  fireEvent.click(screen.getByRole('button', { name: 'Show me' }))
  expect(go).toHaveBeenCalled()
})
